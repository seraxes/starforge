/**
 * Pure driver-home tile seed planner.
 * Inserts missing My requests / My items urls for the active status only.
 * Never rewrites an existing tile. Unit tests hit this module without a database.
 * ensureSeededStatuses applies the plan.
 */

export type SeededDashboardTileSpec = {
  title: string
  icon: ''
  url: string
  sortOrder: number
  published: true
  staffOnly: false
  statusIds: string[]
}

const SEEDED_DASHBOARD_TILES: ReadonlyArray<{ title: string; url: string }> = [
  { title: 'My requests', url: '/account/requests' },
  { title: 'My items', url: '/account/items' },
]

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

/**
 * Plan My requests / My items inserts for missing urls only.
 * Empty activeStatusId plans nothing. An existing trimmed url is left alone.
 */
export function planEnsureSeededDashboardTiles(input: {
  existingUrls: ReadonlyArray<string>
  activeStatusId: string
  maxSortOrder: number
}): { tilesToInsert: SeededDashboardTileSpec[] } {
  const activeStatusId = asTrimmed(input.activeStatusId)
  if (!activeStatusId) return { tilesToInsert: [] }

  const haveUrls = new Set(
    input.existingUrls.map((url) => asTrimmed(url)).filter(Boolean),
  )

  let nextSort =
    typeof input.maxSortOrder === 'number' && Number.isFinite(input.maxSortOrder)
      ? Math.floor(input.maxSortOrder)
      : -1

  const tilesToInsert: SeededDashboardTileSpec[] = []
  for (const seed of SEEDED_DASHBOARD_TILES) {
    if (haveUrls.has(seed.url)) continue
    nextSort += 1
    tilesToInsert.push({
      title: seed.title,
      icon: '',
      url: seed.url,
      sortOrder: nextSort,
      published: true,
      staffOnly: false,
      statusIds: [activeStatusId],
    })
    haveUrls.add(seed.url)
  }

  return { tilesToInsert }
}
