import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { adminDashboardContributions } from '@/generated/module-registry'

import { placeDashboardInsight } from './layout'
import { compareDashboardWidgetOrder } from './layout-document'
import {
  dashboardAreaToAclKey,
  resolveDashboardWidgets,
  resolveEnabledDashboardModuleIds,
} from './resolve'

describe('dashboardAreaToAclKey', () => {
  it('defaults omit / empty to admin.dashboard', () => {
    assert.equal(dashboardAreaToAclKey(undefined), 'admin.dashboard')
    assert.equal(dashboardAreaToAclKey(''), 'admin.dashboard')
    assert.equal(dashboardAreaToAclKey('dashboard'), 'admin.dashboard')
  })

  it('prefixes short areas and keeps full keys', () => {
    assert.equal(dashboardAreaToAclKey('media'), 'admin.media')
    assert.equal(dashboardAreaToAclKey('admin.email-manager'), 'admin.email-manager')
  })
})

describe('resolveDashboardWidgets', () => {
  it('includes platform:dashboard Core widgets when enabled', () => {
    const widgets = resolveDashboardWidgets({
      enabledModuleIds: ['platform:dashboard'],
      allowedAreas: null,
    })
    const core = widgets.filter((w) => w.moduleId === 'platform:dashboard')
    const ids = core.map((w) => w.id)
    assert.ok(ids.includes('attention.rail'), `expected attention.rail in ${ids.join(',')}`)
    assert.ok(ids.includes('users.strip'), `expected users.strip in ${ids.join(',')}`)
    assert.ok(ids.includes('users.latest'), `expected users.latest in ${ids.join(',')}`)
    assert.ok(ids.includes('system.health'), `expected system.health in ${ids.join(',')}`)
    assert.ok(ids.includes('chrome.posture'), `expected chrome.posture in ${ids.join(',')}`)
    assert.ok(ids.includes('modules.summary'), `expected modules.summary in ${ids.join(',')}`)
    assert.ok(ids.includes('host.pulse'), `expected host.pulse in ${ids.join(',')}`)
    assert.ok(core.every((w) => w.moduleEnabled))
    assert.equal(core[0]?.id, 'attention.rail')
    assert.deepEqual(
      core.map((w) => w.id),
      [
        'attention.rail',
        'users.strip',
        'users.latest',
        'host.pulse',
        'system.health',
        'chrome.posture',
        'modules.summary',
        'security.posture',
        'performance.glance',
      ],
    )
    assert.ok(core[0]!.order < core[1]!.order)
    assert.equal(widgets.find((w) => w.id === 'attention.rail')?.pinned, true)
  })

  it('keeps soft shells when module toggle is off (moduleEnabled false)', () => {
    const widgets = resolveDashboardWidgets({
      enabledModuleIds: [],
      allowedAreas: null,
    })
    assert.ok(widgets.length >= 2, 'expected Core + product soft shells')
    assert.ok(widgets.every((w) => w.moduleEnabled === false))
  })

  it('marks product:media / email-manager enabled independently', () => {
    const widgets = resolveDashboardWidgets({
      enabledModuleIds: ['platform:dashboard', 'product:media'],
      allowedAreas: null,
    })
    const media = widgets.find((w) => w.id === 'media.counts')
    const email = widgets.find((w) => w.id === 'email.sent')
    assert.ok(media, 'expected media.counts contribution')
    assert.equal(media.moduleEnabled, true)
    assert.ok(email, 'expected email.sent contribution')
    assert.equal(email.moduleEnabled, false)
  })

  it('filters by ACL area when allowedAreas is set', () => {
    const denied = resolveDashboardWidgets({
      enabledModuleIds: ['platform:dashboard'],
      allowedAreas: new Set(['admin.nav'] as const),
    })
    assert.equal(
      denied.filter((w) => w.moduleId === 'platform:dashboard').length,
      0,
    )

    const allowed = resolveDashboardWidgets({
      enabledModuleIds: ['platform:dashboard'],
      allowedAreas: new Set(['admin.dashboard'] as const),
    })
    assert.ok(allowed.filter((w) => w.moduleId === 'platform:dashboard').length >= 2)
  })

  it('applies layout: hide, reorder, sizeOverride; ignores unknown ids', () => {
    const widgets = resolveDashboardWidgets({
      enabledModuleIds: ['platform:dashboard', 'product:media'],
      allowedAreas: null,
      layout: {
        version: 1,
        widgets: [
          { id: 'media.counts', enabled: true, order: 1, sizeOverride: 'lg' },
          { id: 'attention.rail', enabled: true, order: 2 },
          { id: 'users.strip', enabled: false, order: 3 },
          { id: 'ghost.card', enabled: true, order: 0 },
        ],
      },
    })
    assert.equal(widgets.some((w) => w.id === 'ghost.card'), false)
    assert.equal(widgets.some((w) => w.id === 'users.strip'), false)
    assert.equal(widgets[0]?.id, 'media.counts')
    assert.equal(widgets[0]?.size, 'lg')
    assert.equal(widgets[1]?.id, 'attention.rail')
  })

  it('keeps attention.rail when layout tries to disable it', () => {
    const widgets = resolveDashboardWidgets({
      enabledModuleIds: ['platform:dashboard'],
      allowedAreas: null,
      layout: {
        version: 1,
        widgets: [
          { id: 'attention.rail', enabled: false, order: 99 },
          { id: 'users.strip', enabled: true, order: 1 },
        ],
      },
    })
    assert.ok(widgets.some((w) => w.id === 'attention.rail'))
    assert.equal(widgets.find((w) => w.id === 'users.strip')?.order, 1)
  })

  it('keeps attention.rail when the saved layout omits it', () => {
    const widgets = resolveDashboardWidgets({
      allowedAreas: null,
      layout: {
        version: 1,
        widgets: [{ id: 'users.strip', enabled: true, order: 1 }],
      },
    })
    assert.ok(widgets.some((w) => w.id === 'attention.rail'))
    assert.ok(widgets.some((w) => w.id === 'users.strip'))
    assert.equal(widgets.some((w) => w.id === 'host.pulse'), false)
  })

  it('null layout matches the full catalog in manifest order and size', () => {
    const widgets = resolveDashboardWidgets({ layout: null, allowedAreas: null })
    const expected = adminDashboardContributions.slice().sort(compareDashboardWidgetOrder)
    assert.deepEqual(
      widgets.map((widget) => ({
        id: widget.id,
        moduleId: widget.moduleId,
        order: widget.order,
        size: widget.size,
      })),
      expected.map((entry) => ({
        id: entry.id,
        moduleId: entry.moduleId,
        order: entry.order,
        size: entry.size,
      })),
    )
  })

  it('drops ACL-denied widgets even when the layout enables them', () => {
    const widgets = resolveDashboardWidgets({
      allowedAreas: new Set(['admin.dashboard'] as const),
      layout: {
        version: 1,
        widgets: [
          { id: 'payments.sales', enabled: true, order: 1 },
          { id: 'events.upcoming', enabled: true, order: 2 },
          { id: 'attention.rail', enabled: true, order: 3 },
        ],
      },
    })
    assert.equal(widgets.some((widget) => widget.id === 'payments.sales'), false)
    assert.equal(widgets.some((widget) => widget.id === 'events.upcoming'), false)
    assert.ok(widgets.some((widget) => widget.id === 'attention.rail'))
  })

  it('keeps a soft shell when layout enables a module that is off', () => {
    const widgets = resolveDashboardWidgets({
      enabledModuleIds: ['platform:dashboard'],
      allowedAreas: null,
      layout: {
        version: 1,
        widgets: [
          { id: 'email.sent', enabled: true, order: 1 },
          { id: 'attention.rail', enabled: true, order: 2 },
        ],
      },
    })
    const email = widgets.find((widget) => widget.id === 'email.sent')
    assert.ok(email)
    assert.equal(email.moduleEnabled, false)
    assert.equal(widgets.find((widget) => widget.id === 'attention.rail')?.moduleEnabled, true)
  })
})

describe('placeDashboardInsight', () => {
  it('keeps layout order — size no longer relocates sm cards', () => {
    const placed = placeDashboardInsight([
      { id: 'attention.rail', order: 10, size: 'lg' },
      { id: 'users.strip', order: 20, size: 'lg' },
      { id: 'users.latest', order: 30, size: 'lg' },
      { id: 'payments.sales', order: 40, size: 'lg' },
      { id: 'email.sent', order: 100, size: 'sm' },
      { id: 'marketplace.listings', order: 180, size: 'sm' },
    ])
    assert.deepEqual(
      placed.before.map((widget) => widget.id),
      [
        'attention.rail',
        'users.strip',
        'users.latest',
        'payments.sales',
        'email.sent',
        'marketplace.listings',
      ],
    )
    assert.equal(placed.insight.length, 0)
    assert.equal(placed.after.length, 0)
  })

  it('leaves the grid unchanged when nothing is compact', () => {
    const placed = placeDashboardInsight([
      { id: 'users.strip', order: 10, size: 'lg' },
      { id: 'users.latest', order: 20, size: 'lg' },
    ])
    assert.deepEqual(
      placed.before.map((widget) => widget.id),
      ['users.strip', 'users.latest'],
    )
    assert.equal(placed.insight.length, 0)
    assert.equal(placed.after.length, 0)
  })
})

describe('resolveEnabledDashboardModuleIds', () => {
  it('derives from contributions + catalog predicate', () => {
    const enabled = resolveEnabledDashboardModuleIds(
      (id) => id === 'platform:dashboard',
    )
    assert.ok(enabled.has('platform:dashboard'))
    assert.equal(enabled.has('product:media'), false)
  })
})
