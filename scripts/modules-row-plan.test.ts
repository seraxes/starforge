/**
 * Settings → Modules row planner unit tests (M3).
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import type { ModuleCatalogRow } from './lib/module-catalog.mts'
import type { ModulesCheckResult } from './lib/modules-check.mts'
import {
  CORE_PACKAGE_NAME,
  expandModulesInstallAllIds,
  planModulesRows,
  refuseMultiIdModulesClick,
  type PlanModulesRowsInput,
} from './lib/modules-row-plan.mts'

function row(
  partial: Partial<ModuleCatalogRow> & Pick<ModuleCatalogRow, 'id'>,
): ModuleCatalogRow {
  return {
    kind: 'product',
    label: partial.id,
    package: '',
    parentPackage: '',
    version: '1.0.0',
    requires: [],
    locked: false,
    ...partial,
  }
}

const CATALOG: ModuleCatalogRow[] = [
  row({
    id: 'product:media',
    label: 'Media',
    package: '@seraxes/module-media',
    version: '1.0.0',
    locked: true,
  }),
  row({
    id: 'product:forms',
    label: 'Forms',
    package: '@seraxes/module-forms',
    version: '1.0.0',
    locked: true,
  }),
  row({
    id: 'page-content',
    kind: 'particle',
    label: 'Page content',
    version: '1.0.0',
    locked: true,
  }),
  row({
    id: 'product:events',
    label: 'Events',
    package: '@seraxes/module-events',
    version: '2.0.0',
    requires: ['product:forms'],
  }),
  row({
    id: 'event-list',
    kind: 'particle',
    label: 'Event list',
    parentPackage: '@seraxes/module-events',
    version: '2.0.0',
    requires: ['product:events'],
  }),
  row({
    id: 'event-calendar',
    kind: 'particle',
    label: 'Event calendar',
    parentPackage: '@seraxes/module-events',
    version: '2.0.0',
    requires: ['product:events'],
  }),
  row({
    id: 'notice-bar',
    kind: 'particle',
    label: 'Notice bar',
    package: '@seraxes/module-notice-bar',
    version: '1.2.0',
  }),
  row({
    id: 'product:payments',
    label: 'Payments',
    package: '@seraxes/module-payments',
    version: '1.0.0',
    requires: ['product:forms'],
  }),
  row({
    id: 'product:profiles',
    label: 'Profiles',
    package: '@seraxes/module-profiles',
    version: '1.0.0',
    requires: ['product:media'],
  }),
  row({
    id: 'product:social',
    label: 'Social',
    package: '@seraxes/module-social',
    version: '1.0.0',
    requires: ['product:profiles', 'product:media', 'product:forms'],
  }),
  row({
    id: 'social-albums',
    kind: 'particle',
    label: 'Social albums',
    parentPackage: '@seraxes/module-social',
    version: '1.0.0',
    requires: ['product:social'],
  }),
  row({
    id: 'social-pages',
    kind: 'particle',
    label: 'Social pages',
    parentPackage: '@seraxes/module-social',
    version: '1.0.0',
    requires: ['product:social'],
  }),
  row({
    id: 'product:fleet',
    label: 'Fleet',
    version: '0.1.0',
  }),
]

function check(
  overrides: Partial<ModulesCheckResult> = {},
): ModulesCheckResult {
  return {
    catalog: CATALOG,
    coreVersion: '0.2.0',
    checkedAt: '2026-12-07T00:00:00.000Z',
    error: null,
    source: 'stable',
    ...overrides,
  }
}

function plan(partial: Partial<PlanModulesRowsInput> = {}) {
  return planModulesRows({
    check: check(),
    installedCoreVersion: '0.1.0',
    allowlist: ['product:media', 'product:forms', 'page-content'],
    installedPackVersions: {
      '@seraxes/module-media': '1.0.0',
      '@seraxes/module-forms': '1.0.0',
    },
    ...partial,
  })
}

function pack(id: string, result = plan()) {
  const found = result.rows.find((r) => r.id === id)
  assert.ok(found, `expected pack row ${id}`)
  return found
}

describe('modules-row-plan (M3)', () => {
  it('Core newer on stable → update and no remove', () => {
    const result = plan({
      check: check({ coreVersion: '0.2.0' }),
      installedCoreVersion: '0.1.0',
    })
    assert.equal(result.core.kind, 'core')
    assert.equal(result.core.packageName, CORE_PACKAGE_NAME)
    assert.equal(result.core.action, 'update')
    assert.equal(result.core.canRemove, false)
    assert.equal(result.updatesCoreAndPackTogether, false)
    assert.equal(result.maxIdsPerClick, 1)
  })

  it('Core same version → no action', () => {
    const result = plan({
      check: check({ coreVersion: '0.1.18' }),
      installedCoreVersion: '0.1.18',
    })
    assert.equal(result.core.action, 'none')
    assert.equal(result.core.canRemove, false)
  })

  it('Core empty coreVersion → no action', () => {
    const result = plan({
      check: check({ coreVersion: '' }),
      installedCoreVersion: '0.1.0',
    })
    assert.equal(result.core.action, 'none')
  })

  it('missing id → install (id plus requires)', () => {
    const result = plan({
      allowlist: ['product:media', 'product:forms', 'page-content'],
    })
    const events = pack('product:events', result)
    assert.equal(events.action, 'install')
    assert.ok(events.install)
    assert.deepEqual(events.install.ids, ['product:events'])
    assert.deepEqual(events.missingRequires, [])
    assert.equal(events.remove, null)
  })

  it('missing hard require blocks install and names it', () => {
    const result = plan({
      allowlist: ['product:media', 'page-content'],
    })
    const events = pack('product:events', result)
    assert.equal(events.action, 'install')
    assert.equal(events.install, null)
    assert.deepEqual(events.missingRequires, ['product:forms'])
    const list = pack('event-list', result)
    assert.ok(list.missingRequires.includes('product:events'))
    assert.ok(list.missingRequires.includes('product:forms'))
    assert.equal(list.install, null)
  })

  it('older pack version → update', () => {
    const result = plan({
      allowlist: [
        'product:media',
        'product:forms',
        'page-content',
        'product:events',
      ],
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
        '@seraxes/module-forms': '1.0.0',
        '@seraxes/module-events': '1.0.0',
      },
    })
    const events = pack('product:events', result)
    assert.equal(events.action, 'update')
    assert.ok(events.remove)
    assert.equal(events.remove.id, 'product:events')
  })

  it('current optional id → remove', () => {
    const result = plan({
      allowlist: [
        'product:media',
        'product:forms',
        'page-content',
        'notice-bar',
      ],
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
        '@seraxes/module-forms': '1.0.0',
        '@seraxes/module-notice-bar': '1.2.0',
      },
    })
    const notice = pack('notice-bar', result)
    assert.equal(notice.action, 'remove')
    assert.ok(notice.remove)
    assert.equal(notice.remove.packageToRemove, '@seraxes/module-notice-bar')
  })

  it('default pack and a host particle → no remove', () => {
    const result = plan()
    const media = pack('product:media', result)
    const pageContent = pack('page-content', result)
    assert.equal(media.action, 'none')
    assert.equal(media.remove, null)
    assert.equal(media.locked, true)
    assert.equal(pageContent.action, 'none')
    assert.equal(pageContent.remove, null)
    assert.equal(pageContent.locked, true)
  })

  it('still-required id → no remove', () => {
    const catalogWithConsumer: ModuleCatalogRow[] = [
      ...CATALOG,
      row({
        id: 'product:subscriptions',
        label: 'Subscriptions',
        package: '@seraxes/module-subscriptions',
        version: '1.0.0',
        requires: ['product:payments'],
      }),
    ]
    const result = planModulesRows({
      check: check({ catalog: catalogWithConsumer }),
      installedCoreVersion: '0.1.0',
      allowlist: [
        'product:media',
        'product:forms',
        'page-content',
        'product:payments',
        'product:subscriptions',
      ],
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
        '@seraxes/module-forms': '1.0.0',
        '@seraxes/module-payments': '1.0.0',
        '@seraxes/module-subscriptions': '1.0.0',
      },
    })
    const payments = pack('product:payments', result)
    assert.equal(payments.action, 'none')
    assert.equal(payments.remove, null)
  })

  it('last particle of a package → package removed', () => {
    const result = plan({
      allowlist: [
        'product:media',
        'product:forms',
        'page-content',
        'event-list',
      ],
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
        '@seraxes/module-forms': '1.0.0',
        '@seraxes/module-events': '2.0.0',
      },
    })
    const eventList = pack('event-list', result)
    assert.equal(eventList.action, 'remove')
    assert.ok(eventList.remove)
    assert.equal(eventList.remove.packageToRemove, '@seraxes/module-events')
  })

  it('sibling remains → package kept', () => {
    const result = plan({
      allowlist: [
        'product:media',
        'product:forms',
        'page-content',
        'event-list',
        'event-calendar',
      ],
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
        '@seraxes/module-forms': '1.0.0',
        '@seraxes/module-events': '2.0.0',
      },
    })
    const eventList = pack('event-list', result)
    assert.equal(eventList.action, 'remove')
    assert.ok(eventList.remove)
    assert.equal(eventList.remove.packageToRemove, null)
  })

  it('unpackaged id → no install', () => {
    const result = plan({
      allowlist: ['product:media', 'product:forms', 'page-content'],
    })
    const fleet = pack('product:fleet', result)
    assert.equal(fleet.action, 'none')
    assert.equal(fleet.install, null)
    assert.equal(fleet.package, '')
    assert.equal(fleet.parentPackage, '')
  })

  it('refuses more than one id in one click', () => {
    assert.equal(refuseMultiIdModulesClick(['notice-bar']), false)
    assert.equal(refuseMultiIdModulesClick(['a', 'b']), true)
    assert.equal(refuseMultiIdModulesClick([]), true)
  })

  it('pass: Install all expands Social to Profiles, pack, and particles', () => {
    const result = plan({
      allowlist: ['product:media', 'product:forms', 'page-content'],
    })
    const expanded = expandModulesInstallAllIds({
      rootId: 'product:social',
      catalog: CATALOG,
      rows: result.rows,
    })
    assert.equal(expanded.refusedDetail, undefined)
    assert.deepEqual(expanded.ids, [
      'product:profiles',
      'product:social',
      'social-albums',
      'social-pages',
    ])
  })

  it('pass: Install all on installed Social keeps remaining particles only', () => {
    const result = plan({
      allowlist: [
        'product:media',
        'product:forms',
        'page-content',
        'product:profiles',
        'product:social',
      ],
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
        '@seraxes/module-forms': '1.0.0',
        '@seraxes/module-profiles': '1.0.0',
        '@seraxes/module-social': '1.0.0',
      },
    })
    const expanded = expandModulesInstallAllIds({
      rootId: 'product:social',
      catalog: CATALOG,
      rows: result.rows,
    })
    assert.equal(expanded.refusedDetail, undefined)
    assert.deepEqual(expanded.ids, ['social-albums', 'social-pages'])
  })

  it('pass: Install all is empty when the family is already installed', () => {
    const result = plan({
      allowlist: [
        'product:media',
        'product:forms',
        'page-content',
        'product:profiles',
        'product:social',
        'social-albums',
        'social-pages',
      ],
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
        '@seraxes/module-forms': '1.0.0',
        '@seraxes/module-profiles': '1.0.0',
        '@seraxes/module-social': '1.0.0',
      },
    })
    const expanded = expandModulesInstallAllIds({
      rootId: 'product:social',
      catalog: CATALOG,
      rows: result.rows,
    })
    assert.deepEqual(expanded.ids, [])
    assert.equal(expanded.refusedDetail, undefined)
  })

  it('fail: Install all refuses when a hard require cannot install in-pass', () => {
    const catalog: ModuleCatalogRow[] = [
      ...CATALOG.filter((entry) => entry.id !== 'product:profiles'),
      row({
        id: 'product:profiles',
        label: 'Profiles',
        version: '1.0.0',
      }),
    ]
    const result = planModulesRows({
      check: check({ catalog }),
      installedCoreVersion: '0.1.0',
      allowlist: ['product:media', 'product:forms', 'page-content'],
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
        '@seraxes/module-forms': '1.0.0',
      },
    })
    const expanded = expandModulesInstallAllIds({
      rootId: 'product:social',
      catalog,
      rows: result.rows,
    })
    assert.deepEqual(expanded.ids, [])
    assert.match(expanded.refusedDetail ?? '', /Profiles/)
  })
})
