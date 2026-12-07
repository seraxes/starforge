/**
 * Base-install starter plan.
 *
 * One logo, one welcome page, one primary menu item. Not the demo seed:
 * no users, no passwords, no extra brochure pages.
 * An applied marker or an existing page/menu keeps later runs from rewriting content.
 */

export const BASE_STARTER_SETTINGS_ID = 'core:base-starter'

/** Static mark served from `public/brand`. The Logo particle binds this URL. */
export const BASE_STARTER_LOGO_URL = '/brand/starforge-logo.svg'

export const BASE_STARTER_PAGE_SLUG = 'home'
export const BASE_STARTER_PAGE_TITLE = 'Welcome'
export const BASE_STARTER_MENU_ITEM_ID = 'starter-welcome'
export const BASE_STARTER_MENU_LABEL = 'Welcome'

export const BASE_STARTER_PAGE_BODY = [
  '<h2>Welcome</h2>',
  '<p>This site is ready. Edit this page, the logo, and the menu from the admin.</p>',
].join('\n')

export type BaseStarterSnapshot = {
  alreadyApplied: boolean
  pageCount: number
  menuItemCount: number
  homeExists: boolean
  rootIsSet: boolean
}

export type BaseStarterPlan = {
  action: 'skip' | 'apply'
  reason: string
  /** Insert the welcome page. Only on a site with no pages and no menu items. */
  writesPage: boolean
  /** Insert the Main menu item. Empty menu, and a home page exists or will be created. */
  writesMenu: boolean
  /** Point `/{locale}` at that menu item when no root is set yet. */
  setsRoot: boolean
  /** Write the marker so a later run does not recreate deleted content. */
  writesMarker: boolean
  runsDemoSeed: false
  setsAllowProductionSeed: false
}

export function baseStarterWelcomePage(): {
  slug: string
  status: 'published'
  title: string
  body: string
  metaTitle: string
  metaDescription: string
  metaMediaId: string
  tags: string
} {
  return {
    slug: BASE_STARTER_PAGE_SLUG,
    status: 'published',
    title: BASE_STARTER_PAGE_TITLE,
    body: BASE_STARTER_PAGE_BODY,
    metaTitle: BASE_STARTER_PAGE_TITLE,
    metaDescription: 'A starting page for this site. Edit it under Admin → Pages.',
    metaMediaId: '',
    tags: '',
  }
}

/**
 * Decide what an empty install may write.
 * Already applied → skip. A site that already has pages or a filled menu
 * only receives the marker. A crash after the page insert can still fill an empty menu.
 */
export function planBaseStarter(snapshot: BaseStarterSnapshot): BaseStarterPlan {
  const idle = {
    runsDemoSeed: false as const,
    setsAllowProductionSeed: false as const,
  }

  if (snapshot.alreadyApplied) {
    return {
      action: 'skip',
      reason: 'Base starter already applied',
      writesPage: false,
      writesMenu: false,
      setsRoot: false,
      writesMarker: false,
      ...idle,
    }
  }

  const writesPage = snapshot.pageCount === 0 && snapshot.menuItemCount === 0
  const writesMenu =
    snapshot.menuItemCount === 0 && (writesPage || snapshot.homeExists)

  if (!writesPage && !writesMenu) {
    return {
      action: 'apply',
      reason: 'Site already has pages or a menu — marker only',
      writesPage: false,
      writesMenu: false,
      setsRoot: false,
      writesMarker: true,
      ...idle,
    }
  }

  return {
    action: 'apply',
    reason: writesPage
      ? 'Empty site — welcome page and primary menu'
      : 'Welcome page exists and the primary menu is empty',
    writesPage,
    writesMenu,
    setsRoot: writesMenu && !snapshot.rootIsSet,
    writesMarker: true,
    ...idle,
  }
}
