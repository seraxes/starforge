/**
 * Company home row — each pack's getHomeSummary returns these.
 * The page renders labels from the pack; it does not hardcode them.
 */

export type CompanyHomeTone = 'default' | 'warning'

export type CompanyHomeRow = {
  key: string
  label: string
  count: number
  href: string
  tone: CompanyHomeTone
}

/** Door ids the Company home page loads. A disabled door still omits that pack. */
export const COMPANY_HOME_DOOR_IDS = [
  'onboarding-api-server',
  'fleet-api',
  'support-api',
  'resources-api',
  'inspection-api',
] as const

export type CompanyHomeDoorId = (typeof COMPANY_HOME_DOOR_IDS)[number]

/** Pack ACL areas that unlock Company home for non–app-admins. */
export const COMPANY_HOME_ACL_KEYS = [
  'admin.onboarding',
  'admin.fleet',
  'admin.support',
  'admin.resources',
] as const
