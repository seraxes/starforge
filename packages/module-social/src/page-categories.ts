/**
 * product:social page categories — platform config for the page wizard.
 *
 * Seven fixed types. Not CMS categories and not group categories.
 * Field/Arena is not a type (a field is a venue). Adding a category is a new
 * row here plus new message-pack keys — not a schema change.
 */

export const PAGE_CATEGORY_TABS = [
  'wall',
  'members',
  'about',
  'calendar',
] as const
export type PageCategoryTab = (typeof PAGE_CATEGORY_TABS)[number]

export const PAGE_CATEGORY_ICON_KEYS = [
  'people',
  'flag',
  'pin',
  'tag',
  'calendar',
  'play',
  'bolt',
] as const
export type PageCategoryIconKey = (typeof PAGE_CATEGORY_ICON_KEYS)[number]

export const PAGE_CATEGORY_IDS = [
  'community',
  'team',
  'venue',
  'brand',
  'organizer',
  'media',
  'project',
] as const
export type PageCategoryId = (typeof PAGE_CATEGORY_IDS)[number]

export type PageCategoryConfig = {
  id: PageCategoryId
  /** Message-pack key under `product:social` (HU + EN). */
  labelKey: string
  /** Message-pack key under `product:social` (HU + EN). */
  subtitleKey: string
  icon: PageCategoryIconKey
  /** Copied onto the page at publish. Calendar still hides when Events is off. */
  defaultTabs: readonly PageCategoryTab[]
}

export type PageCategoryRefuseReason = 'unknown_category'

export type ResolvePageCategoryResult =
  | { ok: true; category: PageCategoryConfig }
  | { ok: false; reason: PageCategoryRefuseReason }

const PAGE_CATEGORIES: readonly PageCategoryConfig[] = [
  {
    id: 'community',
    labelKey: 'pageCategoryCommunityLabel',
    subtitleKey: 'pageCategoryCommunitySubtitle',
    icon: 'people',
    defaultTabs: ['wall', 'members', 'about'],
  },
  {
    id: 'team',
    labelKey: 'pageCategoryTeamLabel',
    subtitleKey: 'pageCategoryTeamSubtitle',
    icon: 'flag',
    defaultTabs: ['wall', 'members', 'about'],
  },
  {
    id: 'venue',
    labelKey: 'pageCategoryVenueLabel',
    subtitleKey: 'pageCategoryVenueSubtitle',
    icon: 'pin',
    defaultTabs: ['wall', 'about', 'calendar'],
  },
  {
    id: 'brand',
    labelKey: 'pageCategoryBrandLabel',
    subtitleKey: 'pageCategoryBrandSubtitle',
    icon: 'tag',
    defaultTabs: ['wall', 'about'],
  },
  {
    id: 'organizer',
    labelKey: 'pageCategoryOrganizerLabel',
    subtitleKey: 'pageCategoryOrganizerSubtitle',
    icon: 'calendar',
    defaultTabs: ['wall', 'about', 'calendar'],
  },
  {
    id: 'media',
    labelKey: 'pageCategoryMediaLabel',
    subtitleKey: 'pageCategoryMediaSubtitle',
    icon: 'play',
    defaultTabs: ['wall', 'about'],
  },
  {
    id: 'project',
    labelKey: 'pageCategoryProjectLabel',
    subtitleKey: 'pageCategoryProjectSubtitle',
    icon: 'bolt',
    defaultTabs: ['wall', 'about'],
  },
]

const BY_ID = new Map<PageCategoryId, PageCategoryConfig>(
  PAGE_CATEGORIES.map((row) => [row.id, row]),
)

export function isPageCategoryId(value: string): value is PageCategoryId {
  return (PAGE_CATEGORY_IDS as readonly string[]).includes(value)
}

export function isPageCategoryTab(value: string): value is PageCategoryTab {
  return (PAGE_CATEGORY_TABS as readonly string[]).includes(value)
}

export function isPageCategoryIconKey(
  value: string,
): value is PageCategoryIconKey {
  return (PAGE_CATEGORY_ICON_KEYS as readonly string[]).includes(value)
}

/** All platform page categories in display order. */
export function listPageCategories(): readonly PageCategoryConfig[] {
  return PAGE_CATEGORIES
}

/** Resolve a category id. Unknown → refused. */
export function resolvePageCategory(id: string): ResolvePageCategoryResult {
  const trimmed = String(id ?? '').trim()
  if (!isPageCategoryId(trimmed)) {
    return { ok: false, reason: 'unknown_category' }
  }
  const category = BY_ID.get(trimmed)
  if (!category) {
    return { ok: false, reason: 'unknown_category' }
  }
  return { ok: true, category }
}
