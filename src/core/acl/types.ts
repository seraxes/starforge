/**
 * User groups + ACL foundation types (SF-41).
 *
 * Built-in nav access levels `public` / `registered` are not groups.
 * Custom levels use `group:<groupId>` against `sf_user_groups.id`.
 */

import type { AclGrantLevel } from './levels'

/** Admin-area resources for the Users → ACL permission matrix. */
export const ACL_ADMIN_RESOURCES = [
  { key: 'admin.dashboard', label: 'Dashboard' },
  { key: 'admin.users', label: 'Users — accounts' },
  { key: 'admin.groups', label: 'Users — groups' },
  { key: 'admin.settings', label: 'Settings (Modules)' },
  { key: 'admin.site-chrome', label: 'Chrome' },
  { key: 'admin.localization', label: 'Localization' },
  { key: 'admin.environment', label: 'Environment (.env.local)' },
  { key: 'admin.nav', label: 'Navigation manager' },
  { key: 'admin.forms', label: 'Forms' },
  { key: 'admin.email-manager', label: 'Email Manager' },
  { key: 'admin.payments', label: 'Payments' },
  { key: 'admin.payments-merchant', label: 'Payments — merchant (organizer/vendor)' },
  { key: 'admin.subscriptions', label: 'Subscriptions' },
  { key: 'admin.events', label: 'Events' },
  { key: 'admin.profiles', label: 'Profiles' },
  { key: 'admin.social', label: 'Social' },
  { key: 'admin.ads', label: 'Ads' },
  { key: 'admin.chat', label: 'Chat' },
  { key: 'admin.marketplace', label: 'Marketplace' },
  { key: 'admin.onboarding', label: 'Onboarding' },
  { key: 'admin.documents', label: 'Documents' },
  { key: 'admin.fleet', label: 'Fleet' },
  { key: 'admin.support', label: 'Support' },
  { key: 'admin.resources', label: 'Resources' },
  { key: 'admin.inspection', label: 'Inspection' },
  { key: 'admin.maps', label: 'Maps' },
  { key: 'admin.media', label: 'Media library' },
  { key: 'admin.redirects', label: 'Redirects' },
  { key: 'admin.layouts', label: 'Layouts' },
  { key: 'admin.page-settings', label: 'Page settings' },
  { key: 'admin.cms', label: 'Payload CMS' },
  { key: 'admin.pages', label: 'Pages' },
  { key: 'admin.audit', label: 'Audit log' },
] as const

export type AclAdminResourceKey = (typeof ACL_ADMIN_RESOURCES)[number]['key']

export const ACL_ADMIN_RESOURCE_KEYS: AclAdminResourceKey[] = ACL_ADMIN_RESOURCES.map(
  (r) => r.key,
)

export function isAclAdminResourceKey(value: unknown): value is AclAdminResourceKey {
  return (
    typeof value === 'string' &&
    (ACL_ADMIN_RESOURCE_KEYS as readonly string[]).includes(value)
  )
}

export type UserGroup = {
  id: string
  label: string
  description: string | null
  /** Parent group id, or null for a root. */
  parentId: string | null
  /** Nesting depth in the tree (0 = root). Set by `listUserGroups`. */
  depth: number
  createdAt: Date
  updatedAt: Date
  memberCount: number
}

export type UserGroupOption = {
  id: string
  label: string
}

/** Viewer context for nav / ACL checks. */
export type AccessViewer = {
  /** Signed-in core user id, or null for anonymous. */
  userId: string | null
  /** True when signed in (any role). */
  isRegistered: boolean
  /**
   * Global app admin (role admin / bootstrap admin email).
   * Bypasses group ACL grants and ownership-gated member actions
   * (`sf-staff-bypass`). Developer-admins are app admins.
   */
  isAppAdmin: boolean
  /** Group ids this user belongs to. */
  groupIds: string[]
}

export type AclPermissionRow = {
  resource: AclAdminResourceKey
  label: string
  /** Highest useful grant. Null means the group cannot open the area. */
  level: AclGrantLevel | null
  /** True when `level` is view, edit, or manage. */
  allowed: boolean
}
