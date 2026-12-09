'use server'

import { revalidatePath } from '@/core/content/defer-revalidate'

import { moduleOnOffAudit, recordAdminAudit } from '@/core/audit'
import {
  dashboardLayoutMatchesDefaults,
  isDashboardWidgetPinned,
  mergeDashboardLayoutWithCatalog,
  mutateDashboardLayoutCard,
  normalizeDashboardLayout,
  type DashboardLayoutCardMutation,
} from '@/core/dashboard/layout-document'
import type { DashboardWidgetSize } from '@/core/dashboard/types'
import { listDashboardCatalogEntries } from '@/core/dashboard/resolve'
import { resolveModuleToggleRequires } from '@/core/modules/requires-graph'
import { MODULE_REQUIRES } from '@/generated/module-registry'
import { requireAdminArea } from '@/core/acl/access'
import { invalidateSiteChrome, invalidateSiteSettings } from '@/core/content/revalidate'
import {
  MODULE_IDS,
  clampAdminAutosaveDebounceMs,
  clampDashboardOnlineWindowMin,
  clampDashboardRefreshIntervalSec,
  clampFormRateLimitMax,
  clampFormRateLimitWindowSec,
  clampNullMissTtlSec,
  clampPublishedCacheTtlSec,
  coercePublishedCacheEnabled,
  coerceRealtimeEnabled,
  featureFlagsFromModuleToggles,
  getSiteSettingsLive,
  isCatalogModuleEnabled,
  listInstalledModuleCatalog,
  moduleToggleOffIds,
  type ModuleToggleMap,
  type SiteSettingsData,
  updateSiteSettings,
} from '@/core/settings'
import { saveSiteChrome } from '@/core/site-chrome/store'

/** Preserve Performance / Dashboard knobs when another Settings topic saves. */
function performanceFieldsFrom(current: SiteSettingsData) {
  return {
    formRateLimitMax: current.formRateLimitMax,
    formRateLimitWindowSec: current.formRateLimitWindowSec,
    publishedCacheEnabled: current.publishedCacheEnabled,
    publishedCacheTtlSec: current.publishedCacheTtlSec,
    nullMissTtlSec: current.nullMissTtlSec,
    dashboardRefreshIntervalSec: current.dashboardRefreshIntervalSec,
    dashboardOnlineWindowMin: current.dashboardOnlineWindowMin,
    dashboardLayout: current.dashboardLayout,
    realtimeEnabled: current.realtimeEnabled,
  }
}

export type SettingsActionState = {
  error?: string
  ok?: boolean
  /**
   * Modules topic only — effective toggles after requires closure.
   * Client form remounts from this; deferred revalidate alone may leave props stale.
   */
  moduleToggles?: ModuleToggleMap
  features?: SiteSettingsData['features']
}

/** One row per module whose effective on/off actually changed. */
async function auditModuleToggleDiff(
  actorId: string,
  before: SiteSettingsData,
  after: SiteSettingsData,
) {
  for (const item of listInstalledModuleCatalog()) {
    if (item.required) continue
    const prev = isCatalogModuleEnabled(before, item.id)
    const next = isCatalogModuleEnabled(after, item.id)
    if (prev === next) continue
    const entry = moduleOnOffAudit(item.id, next)
    if (!entry) continue
    await recordAdminAudit({
      actorId,
      action: entry.action,
      target: entry.target,
    })
  }
}

function parseBool(formData: FormData, key: string): boolean {
  const raw = formData.get(key)
  return raw === 'on' || raw === 'true' || raw === '1'
}

/**
 * Read Site Settings → Modules toggles; required ids forced on.
 * Empty module fieldset → preserve `current` (never wipe every pack to false).
 */
function parseModuleToggles(
  formData: FormData,
  current: ModuleToggleMap,
): ModuleToggleMap {
  const catalog = listInstalledModuleCatalog()
  const ids = formData.getAll('moduleToggleId').map((v) => String(v ?? '').trim()).filter(Boolean)
  const enabledRaw = new Set(
    formData.getAll('moduleToggleEnabled').map((v) => String(v ?? '').trim()).filter(Boolean),
  )

  // No module rows in this submit — keep stored toggles (avoid all-false wipe).
  if (ids.length === 0) {
    return { ...current }
  }

  const map: ModuleToggleMap = { ...current }
  for (const item of catalog) {
    if (item.required) {
      map[item.id] = true
      continue
    }
    if (!ids.includes(item.id)) continue
    map[item.id] = enabledRaw.has(item.id)
  }
  return map
}

async function revalidateSettingsPaths() {
  await invalidateSiteSettings()
  revalidatePath('/', 'layout')
  // Left sidebar is built in admin/layout — mark that layout stale so Modules
  // on/off drops disabled packs from the accordion without a hard reload.
  revalidatePath('/admin', 'layout')
  revalidatePath('/register')
  revalidatePath('/login')
  revalidatePath('/admin/settings')
  revalidatePath('/admin/settings/dashboard')
  revalidatePath('/admin/settings/admin-ux')
  revalidatePath('/admin/settings/auth')
  revalidatePath('/admin/settings/security')
  revalidatePath('/admin/settings/performance')
  revalidatePath('/admin/nav')
  revalidatePath('/admin/forms')
  revalidatePath('/admin/email')
  revalidatePath('/admin/email/templates')
  revalidatePath('/admin/layouts')
  revalidatePath('/admin/outlines')
  revalidatePath('/admin/page-settings')
  revalidatePath('/admin')
}

/**
 * Site Settings → Modules: module on/off + primary nav assignment.
 * Preserves Admin UX debounce from the current global.
 */
export async function updateSiteSettingsAction(
  _prev: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const admin = await requireAdminArea('admin.settings', 'manage')
  if (!admin) {
    return { error: 'Sign in with Settings manage access (Users → ACL) or as an app admin.' }
  }

  // Live read — published SWR cache can still serve the prior row after save.
  const current = await getSiteSettingsLive()
  const siteName = String(formData.get('siteName') ?? '').trim() || current.siteName
  const primaryNavMenuId =
    String(formData.get('primaryNavMenuId') ?? '').trim() || current.primaryNavMenuId
  const catalog = listInstalledModuleCatalog()
  const parsedToggles = parseModuleToggles(formData, current.moduleToggles)
  const previous: Record<string, boolean> = {}
  const requested: Record<string, boolean> = {}
  const labels: Record<string, string> = {}
  for (const item of catalog) {
    previous[item.id] = isCatalogModuleEnabled(current, item.id)
    requested[item.id] = isCatalogModuleEnabled(
      { ...current, moduleToggles: parsedToggles },
      item.id,
    )
    labels[item.id] = item.label
  }
  const turningOff = moduleToggleOffIds(previous, requested)
  if (turningOff.length > 1) {
    return {
      error: `Refused to turn off ${turningOff.length} modules at once. Change one switch at a time.`,
    }
  }
  const resolved = resolveModuleToggleRequires({
    previous,
    requested,
    nodes: Object.entries(MODULE_REQUIRES).map(([id, requires]) => ({ id, requires })),
    labels,
  })
  if ('error' in resolved) {
    return { error: resolved.error }
  }
  const moduleToggles = { ...parsedToggles, ...resolved.toggles }
  const features = featureFlagsFromModuleToggles(moduleToggles, catalog)

  try {
    await updateSiteSettings({
      siteName,
      primaryNavMenuId,
      adminAutosaveDebounceMs: current.adminAutosaveDebounceMs,
      ...performanceFieldsFrom(current),
      keepLegacyPrimaryNav: true,
      features,
      moduleToggles,
    })
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'Could not save site settings.'
    return { error: message }
  }

  const actorId = admin.user?.id?.trim()
  if (actorId) {
    await auditModuleToggleDiff(actorId, current, {
      ...current,
      moduleToggles,
      features,
    })
  }

  await revalidateSettingsPaths()
  return { ok: true, moduleToggles, features }
}

/** Site Settings → Admin UX: autosave debounce only. */
export async function updateAdminUxSettingsAction(
  _prev: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const admin = await requireAdminArea('admin.settings', 'manage')
  if (!admin) {
    return { error: 'Sign in with Settings manage access (Users → ACL) or as an app admin.' }
  }

  const current = await getSiteSettingsLive()
  const adminAutosaveDebounceMs = clampAdminAutosaveDebounceMs(
    formData.get('adminAutosaveDebounceMs'),
  )

  try {
    await updateSiteSettings({
      siteName: current.siteName,
      primaryNavMenuId: current.primaryNavMenuId,
      adminAutosaveDebounceMs,
      ...performanceFieldsFrom(current),
      keepLegacyPrimaryNav: true,
      features: current.features,
      moduleToggles: current.moduleToggles,
    })
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'Could not save Admin UX settings.'
    return { error: message }
  }

  await revalidateSettingsPaths()
  return { ok: true }
}

/** Site Settings → Performance: Form rate-limit + published-cache knobs (non-secret). */
export async function updatePerformanceSettingsAction(
  _prev: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const admin = await requireAdminArea('admin.settings', 'manage')
  if (!admin) {
    return { error: 'Sign in with Settings manage access (Users → ACL) or as an app admin.' }
  }

  const current = await getSiteSettingsLive()
  const formRateLimitMax = clampFormRateLimitMax(formData.get('formRateLimitMax'))
  const formRateLimitWindowSec = clampFormRateLimitWindowSec(
    formData.get('formRateLimitWindowSec'),
  )
  const publishedCacheEnabled = coercePublishedCacheEnabled(
    formData.get('publishedCacheEnabled') ?? false,
  )
  const publishedCacheTtlSec = clampPublishedCacheTtlSec(
    formData.get('publishedCacheTtlSec'),
  )
  const nullMissTtlSec = clampNullMissTtlSec(formData.get('nullMissTtlSec'))
  const realtimeEnabled = coerceRealtimeEnabled(
    formData.get('realtimeEnabled') ?? false,
  )

  try {
    await updateSiteSettings({
      siteName: current.siteName,
      primaryNavMenuId: current.primaryNavMenuId,
      adminAutosaveDebounceMs: current.adminAutosaveDebounceMs,
      formRateLimitMax,
      formRateLimitWindowSec,
      publishedCacheEnabled,
      publishedCacheTtlSec,
      nullMissTtlSec,
      // Dashboard knobs live under Settings → Dashboard.
      dashboardRefreshIntervalSec: current.dashboardRefreshIntervalSec,
      dashboardOnlineWindowMin: current.dashboardOnlineWindowMin,
      dashboardLayout: current.dashboardLayout,
      realtimeEnabled,
      keepLegacyPrimaryNav: true,
      features: current.features,
      moduleToggles: current.moduleToggles,
    })
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'Could not save Performance settings.'
    return { error: message }
  }

  await revalidateSettingsPaths()
  return { ok: true }
}

/**
 * Site Settings → Dashboard: refresh / online window + editable card layout.
 */
export async function updateDashboardSettingsAction(
  _prev: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const admin = await requireAdminArea('admin.settings', 'manage')
  if (!admin) {
    return { error: 'Sign in with Settings manage access (Users → ACL) or as an app admin.' }
  }

  const current = await getSiteSettingsLive()
  const dashboardRefreshIntervalSec = clampDashboardRefreshIntervalSec(
    formData.get('dashboardRefreshIntervalSec'),
  )
  const dashboardOnlineWindowMin = clampDashboardOnlineWindowMin(
    formData.get('dashboardOnlineWindowMin'),
  )

  const resetLayout = formData.get('dashboardLayoutReset') === '1'
  let dashboardLayout = current.dashboardLayout
  if (resetLayout) {
    dashboardLayout = null
  } else {
    const raw = formData.get('dashboardLayoutJson')
    if (typeof raw === 'string' && raw.trim()) {
      try {
        const parsed = JSON.parse(raw) as unknown
        const catalog = listDashboardCatalogEntries().map((entry) => ({
          id: entry.id,
          order: entry.order,
          size: entry.size,
        }))
        const normalized = normalizeDashboardLayout(parsed)
        if (!normalized) {
          return { error: 'Dashboard layout JSON is invalid.' }
        }
        const merged = mergeDashboardLayoutWithCatalog(normalized, catalog)
        // Force pinned on before persist.
        dashboardLayout = {
          version: 1,
          widgets: merged.widgets.map((w) => ({
            ...w,
            enabled: isDashboardWidgetPinned(w.id) ? true : w.enabled,
          })),
        }
        if (dashboardLayoutMatchesDefaults(dashboardLayout, catalog)) {
          dashboardLayout = null
        }
      } catch {
        return { error: 'Could not parse Dashboard layout.' }
      }
    }
  }

  try {
    await updateSiteSettings({
      siteName: current.siteName,
      primaryNavMenuId: current.primaryNavMenuId,
      adminAutosaveDebounceMs: current.adminAutosaveDebounceMs,
      ...performanceFieldsFrom({
        ...current,
        dashboardRefreshIntervalSec,
        dashboardOnlineWindowMin,
        dashboardLayout,
      }),
      keepLegacyPrimaryNav: true,
      features: current.features,
      moduleToggles: current.moduleToggles,
    })
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'Could not save Dashboard settings.'
    return { error: message }
  }

  await revalidateSettingsPaths()
  return { ok: true }
}

export type DashboardLayoutCardActionInput = {
  widgetId: string
  op: 'setSize' | 'moveUp' | 'moveDown' | 'hide'
  size?: DashboardWidgetSize
}

/**
 * `/admin` card cog: size / move / hide on the instance Dashboard layout.
 * Same Settings manage gate as Customize.
 */
export async function updateDashboardLayoutCardAction(
  input: DashboardLayoutCardActionInput,
): Promise<SettingsActionState> {
  const admin = await requireAdminArea('admin.settings', 'manage')
  if (!admin) {
    return { error: 'Sign in with Settings manage access (Users → ACL) or as an app admin.' }
  }

  const widgetId = typeof input.widgetId === 'string' ? input.widgetId.trim() : ''
  if (!widgetId) return { error: 'Missing card id.' }

  let mutation: DashboardLayoutCardMutation
  if (input.op === 'hide') {
    mutation = { type: 'hide', widgetId }
  } else if (input.op === 'moveUp') {
    mutation = { type: 'move', widgetId, direction: -1 }
  } else if (input.op === 'moveDown') {
    mutation = { type: 'move', widgetId, direction: 1 }
  } else if (input.op === 'setSize') {
    const size =
      input.size === 'sm' || input.size === 'md' || input.size === 'lg' ? input.size : null
    mutation = { type: 'setSize', widgetId, size }
  } else {
    return { error: 'Unknown Dashboard card action.' }
  }

  const current = await getSiteSettingsLive()
  const catalog = listDashboardCatalogEntries().map((entry) => ({
    id: entry.id,
    order: entry.order,
    size: entry.size,
  }))
  const base = mergeDashboardLayoutWithCatalog(current.dashboardLayout, catalog)
  const next = mutateDashboardLayoutCard(base, catalog, mutation)
  if (!next) {
    return { error: 'Could not apply that card change.' }
  }

  const dashboardLayout = dashboardLayoutMatchesDefaults(next, catalog) ? null : next

  try {
    await updateSiteSettings({
      siteName: current.siteName,
      primaryNavMenuId: current.primaryNavMenuId,
      adminAutosaveDebounceMs: current.adminAutosaveDebounceMs,
      ...performanceFieldsFrom({
        ...current,
        dashboardLayout,
      }),
      keepLegacyPrimaryNav: true,
      features: current.features,
      moduleToggles: current.moduleToggles,
    })
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'Could not save Dashboard card options.'
    return { error: message }
  }

  await revalidateSettingsPaths()
  return { ok: true }
}

/**
 * Site Settings → Auth & registration: registration enable + public auth option toggles.
 * Registration writes the same `product:registration` module toggle + feature flag as Modules.
 * Auth option surfaces (forgot / magic / OTP / remember / 2FA / email verification)
 * live on Site Chrome JSON (no Payload migration) — same storage pattern as Security captcha.
 */
export async function updateAuthSettingsAction(
  _prev: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const admin = await requireAdminArea('admin.settings', 'manage')
  if (!admin) {
    return { error: 'Sign in with Settings manage access (Users → ACL) or as an app admin.' }
  }

  const current = await getSiteSettingsLive()
  const registrationOn = parseBool(formData, 'registrationEnabled')
  const moduleToggles: ModuleToggleMap = {
    ...current.moduleToggles,
    [MODULE_IDS.registration]: registrationOn,
  }
  // Preserve other feature flags — only flip registration (also mirrored on the module row).
  const features = {
    ...current.features,
    registration: registrationOn,
  }

  try {
    await updateSiteSettings({
      siteName: current.siteName,
      primaryNavMenuId: current.primaryNavMenuId,
      adminAutosaveDebounceMs: current.adminAutosaveDebounceMs,
      ...performanceFieldsFrom(current),
      keepLegacyPrimaryNav: true,
      features,
      moduleToggles,
    })
    await saveSiteChrome({
      authForgotPasswordEnabled: parseBool(formData, 'authForgotPasswordEnabled'),
      authForgotUsernameEnabled: parseBool(formData, 'authForgotUsernameEnabled'),
      authMagicLinkEnabled: parseBool(formData, 'authMagicLinkEnabled'),
      authEmailOtpEnabled: parseBool(formData, 'authEmailOtpEnabled'),
      authRememberMeEnabled: parseBool(formData, 'authRememberMeEnabled'),
      authTwoFactorEnabled: parseBool(formData, 'authTwoFactorEnabled'),
      authGoogleSignInEnabled: parseBool(formData, 'authGoogleSignInEnabled'),
      authAppleSignInEnabled: parseBool(formData, 'authAppleSignInEnabled'),
      authFacebookSignInEnabled: parseBool(formData, 'authFacebookSignInEnabled'),
      authRequireEmailVerification: parseBool(formData, 'authRequireEmailVerification'),
      authPostLoginUrl: String(formData.get('authPostLoginUrl') ?? '').trim(),
      authPostRegisterUrl: String(formData.get('authPostRegisterUrl') ?? '').trim(),
      authPostLogoutUrl: String(formData.get('authPostLogoutUrl') ?? '').trim(),
    })
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'Could not save auth settings.'
    return { error: message }
  }

  const actorId = admin.user?.id?.trim()
  if (actorId) {
    await auditModuleToggleDiff(actorId, current, {
      ...current,
      moduleToggles,
      features,
    })
  }

  await invalidateSiteChrome()
  await revalidateSettingsPaths()
  revalidatePath('/login')
  revalidatePath('/forgot-password')
  revalidatePath('/forgot-username')
  revalidatePath('/account/security')
  revalidatePath('/admin/settings/auth')
  return { ok: true }
}
