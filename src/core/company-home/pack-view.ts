/**
 * Shared helper: may this viewer load a pack's getHomeSummary?
 * App admin bypasses. Otherwise needs view on that pack ACL area.
 */

import type { AccessViewer, AclAdminResourceKey } from '@/core/acl/types'

export function decidePackHomeSummaryAccess(input: {
  isAppAdmin: boolean
  hasPackView: boolean
}): boolean {
  if (input.isAppAdmin) return true
  return input.hasPackView === true
}

export type PackHomeSummaryViewer = Pick<AccessViewer, 'isAppAdmin' | 'isRegistered'>

export type PackViewChecker = (
  viewer: PackHomeSummaryViewer,
  resource: AclAdminResourceKey,
) => boolean | Promise<boolean>
