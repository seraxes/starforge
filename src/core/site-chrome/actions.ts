'use server'

import { revalidatePath } from '@/core/content/defer-revalidate'

import { requireAdminArea } from '@/core/acl/access'
import { invalidateSiteChrome, invalidateSiteSettings } from '@/core/content/revalidate'
import { syncSiteChromeConsentLocalesToFiles } from '@/core/i18n/content-locales'
import { normalizeLocaleTextMap } from '@/core/i18n/locale-text'

import {
  CAPTCHA_PROVIDERS,
  MAIL_PROVIDERS,
  isCaptchaProvider,
  isMailProvider,
} from './defaults'
import { normalizeSiteLogo } from './logo'
import { saveSiteChrome } from './store'
import type { CaptchaProvider, MailProvider } from './types'

function localeMapFromField(raw: FormDataEntryValue | null): ReturnType<typeof normalizeLocaleTextMap> {
  const trimmed = String(raw ?? '').trim()
  if (!trimmed) return {}
  try {
    return normalizeLocaleTextMap(JSON.parse(trimmed) as unknown)
  } catch {
    return {}
  }
}

export type SiteChromeActionState = {
  error?: string
  ok?: boolean
}

function parseBool(formData: FormData, key: string): boolean {
  const raw = formData.get(key)
  return raw === 'on' || raw === 'true' || raw === '1'
}

/**
 * Offline toggle / outline pick.
 * Copy lives on the outline in Layouts — not a hardcoded Chrome message body.
 * Outline must belong to the active skin at render time (else pack `*-offline`).
 * No consent file sync. Proxy + locale soft-lock re-read Chrome from DB
 * (`getSiteChromeForOfflineGate`) so a Turbopack-duplicated process snapshot
 * cannot leave public URLs online. Do not route this through the
 * published-content cache — that path stalled offline toggles.
 */
export async function updateSiteOfflineAction(
  _prev: SiteChromeActionState,
  formData: FormData,
): Promise<SiteChromeActionState> {
  const admin = await requireAdminArea('admin.site-chrome', 'edit')
  if (!admin) {
    return { error: 'Sign in with Chrome access (Users → ACL) or as an app admin.' }
  }

  try {
    await saveSiteChrome({
      offlineEnabled: parseBool(formData, 'offlineEnabled'),
      offlineLayoutId: String(formData.get('offlineLayoutId') ?? '').trim(),
    })
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'Could not save offline settings.'
    return { error: message }
  }

  return { ok: true }
}

export async function updateSiteChromeAction(
  _prev: SiteChromeActionState,
  formData: FormData,
): Promise<SiteChromeActionState> {
  const admin = await requireAdminArea('admin.site-chrome', 'edit')
  if (!admin) {
    return { error: 'Sign in with Chrome access (Users → ACL) or as an app admin.' }
  }

  const emailRaw = String(formData.get('emailProvider') ?? 'console').trim()
  const emailProvider: MailProvider = isMailProvider(emailRaw) ? emailRaw : 'console'
  if (!MAIL_PROVIDERS.some((p) => p.value === emailProvider)) {
    return { error: 'Unknown email provider.' }
  }

  try {
    const consentMessage = String(formData.get('consentMessage') ?? '')
    const consentPrivacyUrl = String(formData.get('consentPrivacyUrl') ?? '')
    const consentPrivacyLinkLabel = String(formData.get('consentPrivacyLinkLabel') ?? '')
    const consentMessageLocales = localeMapFromField(formData.get('consentMessageLocales'))
    const consentPrivacyUrlLocales = localeMapFromField(formData.get('consentPrivacyUrlLocales'))
    const consentPrivacyLinkLabelLocales = localeMapFromField(
      formData.get('consentPrivacyLinkLabelLocales'),
    )

    const logoModeRaw = String(formData.get('logoMode') ?? 'image').trim()
    const logoFontSize = Number(formData.get('logoFontSize'))
    const logoMaxWidth = Number(formData.get('logoMaxWidth'))
    const logoMaxHeight = Number(formData.get('logoMaxHeight'))
    const logo = normalizeSiteLogo({
      mode: logoModeRaw,
      text: String(formData.get('logoText') ?? ''),
      fontFamily: String(formData.get('logoFontFamily') ?? ''),
      fontSize: Number.isFinite(logoFontSize) ? logoFontSize : undefined,
      fontWeight: String(formData.get('logoFontWeight') ?? ''),
      color: String(formData.get('logoColor') ?? ''),
      mediaId: String(formData.get('logoMediaId') ?? ''),
      mediaUrl: String(formData.get('logoMediaUrl') ?? ''),
      alt: String(formData.get('logoAlt') ?? ''),
      maxWidth: Number.isFinite(logoMaxWidth) ? logoMaxWidth : undefined,
      maxHeight: Number.isFinite(logoMaxHeight) ? logoMaxHeight : undefined,
      svgMarkup: String(formData.get('logoSvgMarkup') ?? ''),
      linkUrl: String(formData.get('logoLinkUrl') ?? ''),
    })

    // Captcha lives under Site Settings → Security (preserve existing values).
    // Offline fields are owned by updateSiteOfflineAction (separate form).
    await saveSiteChrome({
      emailEnabled: parseBool(formData, 'emailEnabled'),
      emailProvider,
      emailFrom: String(formData.get('emailFrom') ?? ''),
      siteName: String(formData.get('siteName') ?? ''),
      logo,
      defaultDescription: String(formData.get('defaultDescription') ?? ''),
      defaultOgImage: String(formData.get('defaultOgImage') ?? ''),
      robotsMeta: String(formData.get('robotsMeta') ?? ''),
      robotsTxt: String(formData.get('robotsTxt') ?? ''),
      contentRights: String(formData.get('contentRights') ?? ''),
      cookieDomain: String(formData.get('cookieDomain') ?? ''),
      cookiePath: String(formData.get('cookiePath') ?? '/'),
      consentMessage,
      consentPrivacyUrl,
      consentPrivacyLinkLabel,
    })

    await syncSiteChromeConsentLocalesToFiles({
      consentMessage,
      consentPrivacyUrl,
      consentPrivacyLinkLabel,
      consentMessageLocales,
      consentPrivacyUrlLocales,
      consentPrivacyLinkLabelLocales,
    })
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'Could not save Chrome.'
    return { error: message }
  }

  // Tag invalidation only — same rule as Localization. Do not revalidatePath.
  await invalidateSiteChrome()
  await invalidateSiteSettings()
  return { ok: true }
}

/**
 * Site Settings → Security: captcha enable + provider + auth surfaces.
 * Storage remains `sf_site_chrome` (no migration); Site Chrome form no longer edits these.
 * Only wired providers (None / Turnstile) are accepted — unwired stubs stay hidden.
 * Honeypot / rate-limit / headers stubs on the Security page are UI-only until persisted.
 */
export async function updateSecurityCaptchaAction(
  _prev: SiteChromeActionState,
  formData: FormData,
): Promise<SiteChromeActionState> {
  const admin = await requireAdminArea('admin.settings', 'manage')
  if (!admin) {
    return { error: 'Sign in with Settings manage access (Users → ACL) or as an app admin.' }
  }

  const captchaRaw = String(formData.get('captchaProvider') ?? 'none').trim()
  const captchaProvider: CaptchaProvider = isCaptchaProvider(captchaRaw)
    ? captchaRaw
    : 'none'

  // Reject unwired providers (recaptcha/hcaptcha) — fail closed at the admin boundary.
  if (!CAPTCHA_PROVIDERS.some((p) => p.value === captchaProvider)) {
    return {
      error:
        'Unknown or unwired captcha provider. Choose None or Cloudflare Turnstile.',
    }
  }

  try {
    await saveSiteChrome({
      captchaEnabled: parseBool(formData, 'captchaEnabled'),
      captchaProvider,
      captchaOnRegister: parseBool(formData, 'captchaOnRegister'),
      captchaOnAuthRecovery: parseBool(formData, 'captchaOnAuthRecovery'),
    })
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'Could not save captcha settings.'
    return { error: message }
  }

  await invalidateSiteChrome()
  // Same rule as updateSiteChromeAction — no public layout revalidatePath.
  revalidatePath('/admin/settings/security')
  revalidatePath('/admin/forms')
  revalidatePath('/register')
  revalidatePath('/forgot-password')
  revalidatePath('/forgot-username')
  revalidatePath('/login')
  revalidatePath('/admin')
  return { ok: true }
}

/** @deprecated Prefer updateSecurityCaptchaAction (Integrations → Security rename). */
export const updateCaptchaIntegrationAction = updateSecurityCaptchaAction
