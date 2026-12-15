import { pathnameWithoutLocale } from '@/core/i18n/path'

import { parsePageWizardPath } from './wizard/paths'

/**
 * Social nav view href for the page wizard.
 * Page key for `/feed/pages/new`, `/feed/pages/new/[step]`,
 * `/feed/pages/d/[id]`, and `/feed/pages/d/[id]/[step]`.
 * Not a public menu link.
 */
export const SOCIAL_PAGE_WIZARD_LAYOUT_HREF = '/feed/pages/new/[step]'

/**
 * True when this pathname is a page wizard route.
 * `/feed/pages`, page walls, and extra segments stay off this view.
 */
export function isPageWizardPathname(pathname: string | null | undefined): boolean {
  if (pathname == null) return false
  const trimmed = String(pathname).trim()
  if (!trimmed) return false
  const path = pathnameWithoutLocale(trimmed)
  return parsePageWizardPath(path).kind !== 'unknown'
}
