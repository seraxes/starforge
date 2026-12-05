/**
 * Pure Company home access. App admin, or view on any company pack area.
 */

import type { AclAdminResourceKey } from '@/core/acl/types'

import { COMPANY_HOME_ACL_KEYS } from './types'

export type CompanyHomeAccessInput = {
  isAppAdmin: boolean
  /** True when the viewer holds view (or higher) on that pack area. */
  packView: Partial<Record<(typeof COMPANY_HOME_ACL_KEYS)[number], boolean>>
}

/** True when the viewer may open /admin/company. */
export function decideCompanyHomeAccess(input: CompanyHomeAccessInput): boolean {
  if (input.isAppAdmin) return true
  for (const key of COMPANY_HOME_ACL_KEYS) {
    if (input.packView[key] === true) return true
  }
  return false
}

export function companyHomeAclKeys(): readonly AclAdminResourceKey[] {
  return COMPANY_HOME_ACL_KEYS as readonly AclAdminResourceKey[]
}
