import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  applyDashboardLayout,
  dashboardLayoutMatchesDefaults,
  defaultDashboardLayout,
  isDashboardWidgetPinned,
  mergeDashboardLayoutWithCatalog,
  mutateDashboardLayoutCard,
  normalizeDashboardLayout,
} from './layout-document'

const catalog = [
  { id: 'attention.rail', order: 5, size: 'lg' as const },
  { id: 'users.strip', order: 10, size: 'lg' as const },
  { id: 'media.counts', order: 44, size: 'sm' as const },
]

describe('normalizeDashboardLayout', () => {
  it('returns null for empty / invalid', () => {
    assert.equal(normalizeDashboardLayout(null), null)
    assert.equal(normalizeDashboardLayout({}), null)
    assert.equal(normalizeDashboardLayout({ widgets: [] }), null)
  })

  it('forces pinned widgets enabled and drops bad rows', () => {
    const doc = normalizeDashboardLayout({
      version: 1,
      widgets: [
        { id: 'attention.rail', enabled: false, order: 1 },
        { id: 'users.strip', enabled: true, order: 2, sizeOverride: 'md' },
        { id: 'users.strip', enabled: true, order: 3 },
        { id: '', enabled: true, order: 4 },
        { enabled: true, order: 5 },
      ],
    })
    assert.ok(doc)
    assert.equal(doc.widgets.length, 2)
    assert.equal(doc.widgets[0]?.id, 'attention.rail')
    assert.equal(doc.widgets[0]?.enabled, true)
    assert.equal(doc.widgets[1]?.sizeOverride, 'md')
  })
})

describe('defaultDashboardLayout + merge', () => {
  it('defaults enable every catalog id', () => {
    const doc = defaultDashboardLayout(catalog)
    assert.equal(doc.widgets.length, 3)
    assert.ok(doc.widgets.every((w) => w.enabled))
  })

  it('appends new catalog widgets disabled (pinned stays on)', () => {
    const stored = normalizeDashboardLayout({
      version: 1,
      widgets: [
        { id: 'attention.rail', enabled: true, order: 1 },
        { id: 'users.strip', enabled: false, order: 2 },
        { id: 'ghost.card', enabled: true, order: 99 },
      ],
    })
    const merged = mergeDashboardLayoutWithCatalog(stored, catalog)
    assert.equal(
      merged.widgets.some((w) => w.id === 'ghost.card'),
      false,
    )
    assert.equal(merged.widgets.find((w) => w.id === 'users.strip')?.enabled, false)
    assert.equal(merged.widgets.find((w) => w.id === 'media.counts')?.enabled, false)
    assert.equal(merged.widgets.find((w) => w.id === 'attention.rail')?.enabled, true)
  })
})

describe('applyDashboardLayout', () => {
  it('hides disabled, reorders, and applies sizeOverride', () => {
    const layout = normalizeDashboardLayout({
      version: 1,
      widgets: [
        { id: 'media.counts', enabled: true, order: 1, sizeOverride: 'lg' },
        { id: 'attention.rail', enabled: true, order: 2 },
        { id: 'users.strip', enabled: false, order: 3 },
      ],
    })
    const applied = applyDashboardLayout(
      [
        { id: 'attention.rail', order: 5, size: 'lg' as const, title: 'A' },
        { id: 'users.strip', order: 10, size: 'lg' as const, title: 'U' },
        { id: 'media.counts', order: 44, size: 'sm' as const, title: 'M' },
      ],
      layout,
    )
    assert.deepEqual(
      applied.map((w) => ({ id: w.id, order: w.order, size: w.size })),
      [
        { id: 'media.counts', order: 1, size: 'lg' },
        { id: 'attention.rail', order: 2, size: 'lg' },
      ],
    )
  })

  it('null layout keeps catalog order', () => {
    const applied = applyDashboardLayout(
      [
        { id: 'users.strip', order: 10, size: 'lg' as const },
        { id: 'attention.rail', order: 5, size: 'lg' as const },
      ],
      null,
    )
    assert.deepEqual(
      applied.map((w) => w.id),
      ['attention.rail', 'users.strip'],
    )
  })
})

describe('isDashboardWidgetPinned', () => {
  it('pins attention.rail only', () => {
    assert.equal(isDashboardWidgetPinned('attention.rail'), true)
    assert.equal(isDashboardWidgetPinned('users.strip'), false)
  })
})

describe('mutateDashboardLayoutCard', () => {
  const base = mergeDashboardLayoutWithCatalog(
    normalizeDashboardLayout({
      version: 1,
      widgets: [
        { id: 'attention.rail', enabled: true, order: 10 },
        { id: 'users.strip', enabled: true, order: 20 },
        { id: 'media.counts', enabled: true, order: 30 },
      ],
    }),
    catalog,
  )

  it('setSize applies override and clears when matching catalog', () => {
    const withLg = mutateDashboardLayoutCard(base, catalog, {
      type: 'setSize',
      widgetId: 'media.counts',
      size: 'lg',
    })
    assert.equal(withLg?.widgets.find((w) => w.id === 'media.counts')?.sizeOverride, 'lg')

    const cleared = mutateDashboardLayoutCard(withLg!, catalog, {
      type: 'setSize',
      widgetId: 'media.counts',
      size: 'sm',
    })
    assert.equal(cleared?.widgets.find((w) => w.id === 'media.counts')?.sizeOverride, undefined)
  })

  it('move swaps among enabled and refuses past the edge', () => {
    const moved = mutateDashboardLayoutCard(base, catalog, {
      type: 'move',
      widgetId: 'users.strip',
      direction: -1,
    })
    const enabled = (moved?.widgets ?? [])
      .filter((w) => w.enabled)
      .sort((a, b) => a.order - b.order)
    assert.deepEqual(
      enabled.map((w) => w.id),
      ['users.strip', 'attention.rail', 'media.counts'],
    )

    assert.equal(
      mutateDashboardLayoutCard(base, catalog, {
        type: 'move',
        widgetId: 'attention.rail',
        direction: -1,
      }),
      null,
    )
  })

  it('hide disables non-pinned and refuses pinned', () => {
    const hidden = mutateDashboardLayoutCard(base, catalog, {
      type: 'hide',
      widgetId: 'users.strip',
    })
    assert.equal(hidden?.widgets.find((w) => w.id === 'users.strip')?.enabled, false)

    assert.equal(
      mutateDashboardLayoutCard(base, catalog, {
        type: 'hide',
        widgetId: 'attention.rail',
      }),
      null,
    )
  })
})

describe('dashboardLayoutMatchesDefaults', () => {
  it('detects defaults vs sizeOverride', () => {
    const defaults = defaultDashboardLayout(catalog)
    assert.equal(dashboardLayoutMatchesDefaults(defaults, catalog), true)
    const tweaked = {
      ...defaults,
      widgets: defaults.widgets.map((w) =>
        w.id === 'media.counts' ? { ...w, sizeOverride: 'lg' as const } : w,
      ),
    }
    assert.equal(dashboardLayoutMatchesDefaults(tweaked, catalog), false)
  })
})
