'use server'

import { revalidatePath } from '@/core/content/defer-revalidate'

import { getAccessViewer, viewerMayAccessAdminResource } from '@/core/acl/access'
import { decideCompanyHomeAccess } from '@/core/company-home/access'
import {
  decideLeavingMoveAccess,
  planMoveToInactive,
} from '@/core/company-home/leaving-rules'
import { COMPANY_HOME_ACL_KEYS } from '@/core/company-home/types'

export type LeavingMoveActionState = {
  error?: string
  ok?: boolean
  message?: string
}

/**
 * Move the person to the Onboarding status whose key is inactive.
 * Writes only through writeOnboardingIdentityFacts. Does not clear phone,
 * driver code, or station. Does not bypass icon / unlock gates on that write.
 * The Leaving page stores nothing.
 */
export async function moveLeavingToInactiveAction(
  _prev: LeavingMoveActionState,
  formData: FormData,
): Promise<LeavingMoveActionState> {
  const viewer = await getAccessViewer()
  if (!viewer.isRegistered) {
    return { error: 'Sign in required.' }
  }

  const packView: Partial<Record<(typeof COMPANY_HOME_ACL_KEYS)[number], boolean>> = {}
  for (const key of COMPANY_HOME_ACL_KEYS) {
    packView[key] = await viewerMayAccessAdminResource(viewer, key, 'view').catch(() => false)
  }
  if (!decideCompanyHomeAccess({ isAppAdmin: Boolean(viewer.isAppAdmin), packView })) {
    return { error: 'Not allowed.' }
  }

  const hasOnboardingEdit = await viewerMayAccessAdminResource(
    viewer,
    'admin.onboarding',
    'edit',
  ).catch(() => false)
  if (
    !decideLeavingMoveAccess({
      isAppAdmin: Boolean(viewer.isAppAdmin),
      hasOnboardingEdit,
    })
  ) {
    return { error: 'Not allowed to change onboarding status.' }
  }

  const userId = String(formData.get('userId') ?? '').trim()
  if (!userId) return { error: 'User id is required.' }

  const { loadModuleDoor } = await import('@/generated/module-registry.server')
  const door = await loadModuleDoor('onboarding-api-server')
  if (
    !door ||
    typeof door.getOnboardingIdentityFacts !== 'function' ||
    typeof door.listOnboardingStatuses !== 'function' ||
    typeof door.writeOnboardingIdentityFacts !== 'function'
  ) {
    return { error: 'Onboarding is not available.' }
  }

  const factsResult = await (
    door.getOnboardingIdentityFacts as (id: string) => Promise<unknown>
  )(userId)
  const statusesResult = await (
    door.listOnboardingStatuses as () => Promise<unknown>
  )()

  if (
    !factsResult ||
    typeof factsResult !== 'object' ||
    (factsResult as { ok?: unknown }).ok === false
  ) {
    return { error: 'Onboarding is disabled or the person was not found.' }
  }
  if (
    !statusesResult ||
    typeof statusesResult !== 'object' ||
    (statusesResult as { ok?: unknown }).ok === false
  ) {
    return { error: 'Onboarding statuses are not available.' }
  }

  const factsValue = (factsResult as { ok?: unknown; value?: unknown }).value ?? null
  const statusesValue = (statusesResult as { ok?: unknown; value?: unknown }).value
  if (!factsValue || typeof factsValue !== 'object') {
    return { error: 'Person identity facts were not found.' }
  }
  if (!Array.isArray(statusesValue)) {
    return { error: 'Onboarding statuses are not available.' }
  }

  const factsRow = factsValue as Record<string, unknown>
  const facts = {
    statusId: String(factsRow.statusId ?? '').trim(),
    driverCode: String(factsRow.driverCode ?? '').trim(),
    phone: String(factsRow.phone ?? '').trim(),
    stationId: String(factsRow.stationId ?? '').trim(),
    homeRunAllow: factsRow.homeRunAllow === true,
    homeRunFreeKm:
      typeof factsRow.homeRunFreeKm === 'number' && Number.isFinite(factsRow.homeRunFreeKm)
        ? Math.floor(factsRow.homeRunFreeKm)
        : 0,
    trainer: factsRow.trainer === true,
    clearquote: String(factsRow.clearquote ?? '').trim(),
  }

  const planned = planMoveToInactive({
    facts,
    statuses: statusesValue as Array<{ id?: unknown; key?: unknown }>,
  })
  if (!planned.ok) {
    return { error: 'Inactive status is not configured.' }
  }

  const writeResult = await (
    door.writeOnboardingIdentityFacts as (
      id: string,
      input: Record<string, unknown>,
    ) => Promise<unknown>
  )(userId, {
    statusId: planned.write.statusId,
    driverCode: planned.write.driverCode,
    phone: planned.write.phone,
    stationId: planned.write.stationId,
    homeRunAllow: planned.write.homeRunAllow,
    homeRunFreeKm: planned.write.homeRunFreeKm,
    trainer: planned.write.trainer,
    clearquote: planned.write.clearquote,
  })

  if (!writeResult || typeof writeResult !== 'object') {
    return { error: 'Status write failed.' }
  }
  const doorBag = writeResult as { ok?: unknown; reason?: unknown; value?: unknown }
  if (doorBag.ok === false) {
    return { error: 'Onboarding is disabled.' }
  }
  const inner = doorBag.value as { ok?: unknown; error?: unknown } | undefined
  if (inner && inner.ok === false) {
    return { error: String(inner.error ?? 'Status write failed.') }
  }

  revalidatePath(`/admin/company/leaving`)
  return { ok: true, message: 'Moved to inactive.' }
}
