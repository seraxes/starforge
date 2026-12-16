/**
 * Settings → Modules manager list (M4).
 * Injects a check result + planModulesRows; does not call GitHub.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import type { ModuleCatalogRow } from '@/core/modules/modules-admin/catalog-row'
import {
  modulesCatalogForPage,
  type ModulesCheckResult,
} from '@/core/modules/modules-admin/check-result'
import { checkModulesRowConfirm } from '@/core/modules/modules-admin/row-confirm'
import {
  CORE_PACKAGE_NAME,
  planModulesRows,
} from '@/core/modules/modules-admin/row-plan'
import { applyModulesTaskProgressAudit } from '@/core/modules/modules-admin/task-progress-audit'
import {
  parseModulesTaskProgress,
  type ModulesTaskProgress,
} from '@/core/modules/modules-admin/task-progress'
import {
  buildModulesAdminView,
  modulesCheckPresentedError,
  shouldAutoCheckModules,
} from '@/core/modules/modules-admin/view-model'

import {
  formatModulesTaskElapsed,
  modulesUpdateAllIds,
  ModulesManagerList,
} from './modules-manager-list'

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
    version: '0.1.0',
    locked: true,
  }),
  row({
    id: 'product:fleet',
    label: 'Fleet',
    version: '0.3.0',
  }),
  row({
    id: 'social',
    kind: 'particle',
    label: 'Social',
    version: '0.1.0',
    locked: true,
  }),
]

function check(
  overrides: Partial<ModulesCheckResult> = {},
): ModulesCheckResult {
  return {
    catalog: CATALOG,
    coreVersion: '0.2.0',
    checkedAt: '2026-12-07T12:00:00.000Z',
    error: null,
    source: 'stable',
    ...overrides,
  }
}

function buildView(opts?: {
  installedCoreVersion?: string
  installedPackVersions?: Record<string, string>
  allowlist?: string[]
  check?: Partial<ModulesCheckResult>
}) {
  const result = check(opts?.check)
  const allowlist =
    opts?.allowlist ?? ['product:media', 'product:forms', 'product:events']
  const plan = planModulesRows({
    check: result,
    installedCoreVersion: opts?.installedCoreVersion ?? '0.1.0',
    allowlist,
    installedPackVersions: opts?.installedPackVersions ?? {
      '@seraxes/module-media': '1.0.0',
      '@seraxes/module-forms': '1.0.0',
      '@seraxes/module-events': '1.0.0',
    },
  })
  return buildModulesAdminView({
    plan,
    check: result,
    allowlist,
  })
}

describe('modules manager list (M4)', () => {
  it('nests default/core rows under Core; optional packs keep Install/Update/Remove', () => {
    const view = buildView()

    assert.equal(view.core.action, 'update')
    assert.equal(view.core.canRemove, false)
    assert.equal(view.core.packageName, CORE_PACKAGE_NAME)

    assert.ok(view.coreBundled.some((r) => r.id === 'product:media'))
    assert.ok(view.coreBundled.some((r) => r.id === 'product:forms'))
    assert.ok(view.coreBundled.some((r) => r.id === 'page-content'))
    assert.ok(view.coreBundled.some((r) => r.id === 'social'))
    assert.equal(
      view.rows.find((r) => r.id === 'product:media'),
      undefined,
    )
    assert.equal(
      view.coreBundled.find((r) => r.id === 'product:fleet'),
      undefined,
    )
    const fleet = view.rows.find((r) => r.id === 'product:fleet')
    assert.ok(fleet)
    assert.equal(fleet.unpackaged, true)
    assert.equal(fleet.locked, false)
    assert.equal(fleet.action, 'none')

    const events = view.rows.find((r) => r.id === 'product:events')
    const notice = view.rows.find((r) => r.id === 'notice-bar')
    assert.ok(events)
    assert.ok(notice)
    assert.equal(events.action, 'update')
    assert.ok(events.remove)
    assert.equal(notice.action, 'install')

    const adminHtml = renderToStaticMarkup(
      <ModulesManagerList
        view={view}
        isAppAdmin
        checkNowFormAction={async () => undefined}
        rowFormAction={async () => undefined}
      />,
    )

    assert.match(adminHtml, /data-module-id="core"/)
    assert.match(adminHtml, /modules-core-bundled/)
    assert.match(adminHtml, /Show core modules \/ particles/)
    assert.match(adminHtml, /<details class="settings-modules-core-disclosure"/)
    assert.doesNotMatch(adminHtml, /<details[^>]*\sopen[\s>]/)
    assert.match(adminHtml, /data-core-bundled="1"/)
    assert.match(adminHtml, /Installed 0\.1\.0 · available 0\.2\.0/)
    assert.match(adminHtml, /Installed 1\.0\.0 · available 2\.0\.0/)
    assert.match(adminHtml, /settings-modules-row-actions page-settings-actions/)

    const coreSlice = adminHtml.slice(
      adminHtml.indexOf('data-module-id="core"'),
      adminHtml.indexOf('data-module-id="product:events"'),
    )
    assert.match(coreSlice, /data-module-id="product:media"/)
    assert.match(coreSlice, /data-module-id="page-content"/)
    assert.match(coreSlice, /data-module-id="social"/)
    assert.doesNotMatch(coreSlice, /data-module-id="product:fleet"/)
    assert.match(coreSlice, />Update</)
    assert.doesNotMatch(coreSlice, /data-modules-update="disabled"/)
    assert.doesNotMatch(coreSlice, />Remove</)
    assert.doesNotMatch(coreSlice, />Install</)

    const eventsSlice = adminHtml.slice(
      adminHtml.indexOf('data-module-id="product:events"'),
      adminHtml.indexOf('data-module-id="notice-bar"'),
    )
    assert.match(eventsSlice, />Update</)
    assert.match(eventsSlice, />Remove</)
    assert.match(eventsSlice, /available 2\.0\.0/)
    assert.doesNotMatch(eventsSlice, /data-modules-update="disabled"/)

    const noticeSlice = adminHtml.slice(
      adminHtml.indexOf('data-module-id="notice-bar"'),
      adminHtml.indexOf('data-module-id="product:fleet"'),
    )
    assert.match(noticeSlice, />Install</)
    const fleetSlice = adminHtml.slice(
      adminHtml.indexOf('data-module-id="product:fleet"'),
    )
    assert.match(fleetSlice, /Not packaged/)
    assert.doesNotMatch(fleetSlice, /data-core-bundled="1"/)
    assert.doesNotMatch(fleetSlice, />Install</)
    assert.match(eventsSlice, /data-testid="modules-pack-pass"/)
    assert.match(adminHtml, /data-testid="modules-apply-selected"/)

    const memberHtml = renderToStaticMarkup(
      <ModulesManagerList view={view} isAppAdmin={false} />,
    )
    assert.match(memberHtml, /data-module-id="core"/)
    assert.match(memberHtml, /Last checked/)
    assert.doesNotMatch(memberHtml, /modules-check-now/)
    assert.doesNotMatch(memberHtml, />Install</)
    assert.doesNotMatch(memberHtml, />Update</)
    assert.doesNotMatch(memberHtml, />Remove</)
  })

  it('offers Update and Remove when stable still lists Fleet, Inspection, and Support unpackaged', () => {
    const stableCatalog: ModuleCatalogRow[] = [
      row({
        id: 'product:media',
        label: 'Media',
        package: '@seraxes/module-media',
        locked: true,
      }),
      row({
        id: 'product:fleet',
        label: 'Fleet',
        version: '0.3.0',
        requires: ['product:media'],
      }),
      row({
        id: 'product:inspection',
        label: 'Inspection',
        version: '0.1.0',
        requires: ['product:media'],
      }),
      row({
        id: 'product:support',
        label: 'Support',
        version: '0.6.0',
        requires: ['product:media'],
      }),
    ]
    const shipped: ModuleCatalogRow[] = [
      row({
        id: 'product:fleet',
        label: 'Fleet',
        package: '@seraxes/module-fleet',
        version: '0.3.0',
        requires: ['product:media'],
        core: '^0.1.61',
      }),
      row({
        id: 'product:inspection',
        label: 'Inspection',
        package: '@seraxes/module-inspection',
        version: '0.1.0',
        requires: ['product:media'],
        core: '^0.1.61',
      }),
      row({
        id: 'product:support',
        label: 'Support',
        package: '@seraxes/module-support',
        version: '0.6.0',
        requires: ['product:media'],
        core: '^0.1.61',
      }),
    ]
    const merged = modulesCatalogForPage(
      check({ catalog: stableCatalog, source: 'stable' }),
      shipped,
    )
    const allowlist = [
      'product:media',
      'product:fleet',
      'product:inspection',
      'product:support',
    ]
    const plan = planModulesRows({
      check: merged,
      installedCoreVersion: '0.1.61',
      allowlist,
      installedPackVersions: {
        '@seraxes/module-fleet': '0.3.0',
        '@seraxes/module-inspection': '0.1.0',
        '@seraxes/module-support': '0.6.0',
      },
    })
    const view = buildModulesAdminView({ plan, check: merged, allowlist })
    for (const id of [
      'product:fleet',
      'product:inspection',
      'product:support',
    ] as const) {
      const pack = view.rows.find((entry) => entry.id === id)
      assert.ok(pack, id)
      assert.equal(pack.unpackaged, false)
      assert.equal(pack.locked, false)
      assert.equal(pack.action, 'remove')
      assert.equal(pack.remove?.packageToRemove, shipped.find((entry) => entry.id === id)?.package)
    }

    const html = renderToStaticMarkup(
      <ModulesManagerList
        view={view}
        isAppAdmin
        rowFormAction={async () => undefined}
      />,
    )
    const ids = ['product:fleet', 'product:inspection', 'product:support']
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i]!
      const start = html.indexOf(`data-module-id="${id}"`)
      const end =
        i + 1 < ids.length
          ? html.indexOf(`data-module-id="${ids[i + 1]}"`)
          : html.length
      const slice = html.slice(start, end)
      assert.match(slice, />Update</)
      assert.match(slice, /data-modules-update="disabled"/)
      assert.match(slice, />Remove</)
      assert.doesNotMatch(slice, /Not packaged/)
    }
  })

  it('shows Install all for a pack with related particles and hard deps', () => {
    const view = buildView({
      allowlist: ['product:media', 'product:forms', 'page-content'],
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
        '@seraxes/module-forms': '1.0.0',
      },
    })
    const html = renderToStaticMarkup(
      <ModulesManagerList
        view={view}
        isAppAdmin
        checkNowFormAction={async () => undefined}
        rowFormAction={async () => undefined}
      />,
    )
    assert.match(
      html,
      /Install all on a pack pulls its hard dependencies and related particles/,
    )
    const eventsSlice = html.slice(
      html.indexOf('data-module-id="product:events"'),
      html.indexOf('data-module-id="event-list"'),
    )
    assert.match(eventsSlice, /data-testid="modules-install-all"/)
    assert.match(eventsSlice, /data-modules-install-all="product:events"/)
    assert.match(eventsSlice, /Install all \(3\)/)
    assert.match(
      eventsSlice,
      /name="modulesAction"[^>]*value="batch"|value="batch"[^>]*name="modulesAction"/,
    )
    assert.match(
      eventsSlice,
      /name="moduleIds"[^>]*value="product:events"|value="product:events"[^>]*name="moduleIds"/,
    )
    assert.match(eventsSlice, /value="event-list"/)
    assert.match(eventsSlice, /value="event-calendar"/)
    assert.doesNotMatch(html, /data-modules-install-all="event-list"/)
    assert.doesNotMatch(html, /data-modules-install-all="notice-bar"/)
  })

  it('Update all submits every pack that can update and stays disabled when none can', () => {
    const ready = buildView()
    const readyIds = modulesUpdateAllIds(ready.rows)
    assert.ok(readyIds.includes('product:events'))
    assert.equal(readyIds.includes('notice-bar'), false)
    assert.equal(readyIds.includes('product:fleet'), false)
    const readyHtml = renderToStaticMarkup(
      <ModulesManagerList
        view={ready}
        isAppAdmin
        rowFormAction={async () => undefined}
      />,
    )
    assert.match(readyHtml, /data-testid="modules-update-all"/)
    assert.match(readyHtml, new RegExp(`Update all \\(${readyIds.length}\\)`))
    for (const id of readyIds) {
      assert.match(readyHtml, new RegExp(`name="moduleIds"[^>]*value="${id}"`))
    }
    const pass = readyHtml.slice(readyHtml.indexOf('settings-modules-pass-row'))
    const applyAt = pass.indexOf('data-testid="modules-apply-selected"')
    const updateAt = pass.indexOf('data-testid="modules-update-all"')
    assert.ok(applyAt >= 0 && updateAt > applyAt)

    const current = buildView({
      allowlist: ['product:media', 'product:forms', 'product:events', 'notice-bar'],
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
        '@seraxes/module-forms': '1.0.0',
        '@seraxes/module-events': '2.0.0',
        '@seraxes/module-notice-bar': '1.2.0',
      },
    })
    assert.deepEqual(modulesUpdateAllIds(current.rows), [])
    const currentHtml = renderToStaticMarkup(
      <ModulesManagerList
        view={current}
        isAppAdmin
        rowFormAction={async () => undefined}
      />,
    )
    assert.match(
      currentHtml,
      /disabled[^>]*data-testid="modules-update-all"|data-testid="modules-update-all"[^>]*disabled/,
    )
    assert.match(currentHtml, />Update all</)
  })

  it('greys out Install and names missing hard dependencies', () => {
    const catalog: ModuleCatalogRow[] = [
      ...CATALOG,
      row({
        id: 'product:profiles',
        label: 'Profiles',
        package: '@seraxes/module-profiles',
        requires: ['product:forms'],
      }),
      row({
        id: 'product:social',
        label: 'Social',
        package: '@seraxes/module-social',
        requires: ['product:profiles', 'product:forms'],
      }),
    ]
    const result = check({ catalog })
    const allowlist = ['product:media', 'product:forms']
    const plan = planModulesRows({
      check: result,
      installedCoreVersion: '0.1.0',
      allowlist,
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
        '@seraxes/module-forms': '1.0.0',
      },
    })
    const view = buildModulesAdminView({ plan, check: result, allowlist })
    const html = renderToStaticMarkup(
      <ModulesManagerList
        view={view}
        isAppAdmin
        rowFormAction={async () => undefined}
      />,
    )
    const profiles = html.slice(
      html.indexOf('data-module-id="product:profiles"'),
      html.indexOf('data-module-id="product:social"'),
    )
    const social = html.slice(html.indexOf('data-module-id="product:social"'))
    assert.doesNotMatch(profiles, /data-modules-needs/)
    assert.doesNotMatch(profiles, /data-modules-update="disabled"/)
    assert.match(profiles, />Install</)
    assert.match(social, /Needs Profiles/)
    assert.match(social, /data-modules-needs="1"/)
    assert.match(social, /data-modules-update="disabled"/)
    assert.match(social, />Install</)
  })

  it('greys out Update when already latest and omits available version', () => {
    const view = buildView({
      installedCoreVersion: '0.2.0',
      allowlist: ['product:media', 'product:forms', 'product:events', 'notice-bar'],
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
        '@seraxes/module-forms': '1.0.0',
        '@seraxes/module-events': '2.0.0',
        '@seraxes/module-notice-bar': '1.2.0',
      },
    })

    assert.equal(view.core.action, 'none')
    const events = view.rows.find((r) => r.id === 'product:events')
    const notice = view.rows.find((r) => r.id === 'notice-bar')
    assert.ok(events)
    assert.ok(notice)
    assert.equal(events.action, 'remove')
    assert.equal(notice.action, 'remove')

    const html = renderToStaticMarkup(
      <ModulesManagerList
        view={view}
        isAppAdmin
        checkNowFormAction={async () => undefined}
        rowFormAction={async () => undefined}
      />,
    )

    const coreSlice = html.slice(
      html.indexOf('data-module-id="core"'),
      html.indexOf('data-module-id="product:events"'),
    )
    assert.match(coreSlice, /Installed 0\.2\.0/)
    assert.doesNotMatch(coreSlice, /available/)
    assert.match(coreSlice, /data-modules-update="disabled"/)
    assert.match(coreSlice, /settings-modules-action-disabled/)

    const eventsSlice = html.slice(
      html.indexOf('data-module-id="product:events"'),
      html.indexOf('data-module-id="notice-bar"'),
    )
    assert.match(eventsSlice, /Installed 2\.0\.0/)
    assert.doesNotMatch(eventsSlice, /available/)
    assert.match(eventsSlice, /data-modules-update="disabled"/)
    assert.match(eventsSlice, /settings-modules-action-disabled/)
    assert.match(eventsSlice, />Remove</)
  })

  it('does not offer a colored Update when installed version is unknown', () => {
    const view = buildView({
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
        '@seraxes/module-forms': '1.0.0',
        // events on allowlist but version not resolved → no orange Update
      },
    })
    const events = view.rows.find((r) => r.id === 'product:events')
    assert.ok(events)
    assert.equal(events.installedVersion, null)

    const html = renderToStaticMarkup(
      <ModulesManagerList
        view={view}
        isAppAdmin
        checkNowFormAction={async () => undefined}
        rowFormAction={async () => undefined}
      />,
    )
    const eventsSlice = html.slice(
      html.indexOf('data-module-id="product:events"'),
      html.indexOf('data-module-id="notice-bar"'),
    )
    assert.match(eventsSlice, /data-modules-update="disabled"/)
    assert.doesNotMatch(eventsSlice, /available/)
  })

  it('puts modules-task-progress testid only on the active installer console', () => {
    const view = buildView()
    const idle = renderToStaticMarkup(
      <ModulesManagerList
        view={view}
        isAppAdmin
        rowFormAction={async () => undefined}
      />,
    )
    assert.equal(
      idle.match(/data-testid="modules-task-progress"/g)?.length ?? 0,
      0,
    )

    const html = renderToStaticMarkup(
      <ModulesManagerList
        view={view}
        isAppAdmin
        progress={{
          target: 'notice-bar',
          label: 'Starting',
          percent: 0,
        }}
        rowFormAction={async () => undefined}
      />,
    )
    assert.equal(
      html.match(/data-testid="modules-task-progress"/g)?.length ?? 0,
      1,
    )
    const noticeSlice = html.slice(html.indexOf('data-module-id="notice-bar"'))
    assert.match(noticeSlice, /data-testid="modules-task-progress"/)
    const coreSlice = html.slice(
      html.indexOf('data-module-id="core"'),
      html.indexOf('data-module-id="notice-bar"'),
    )
    assert.doesNotMatch(coreSlice, /data-testid="modules-task-progress"/)
  })

  it('shows percent and the current task on the left of the Core Update button', () => {
    const view = buildView()
    const html = renderToStaticMarkup(
      <ModulesManagerList
        view={view}
        isAppAdmin
        progress={{
          target: 'core',
          label: 'Building',
          percent: 80,
          startedAt: '2026-12-15T00:00:00.000Z',
          steps: [
            { key: 'download', label: 'Downloading core package' },
            { key: 'migrate', label: 'Migrating database' },
          ],
        }}
        rowFormAction={async () => undefined}
      />,
    )
    const coreSlice = html.slice(
      html.indexOf('data-module-id="core"'),
      html.indexOf('modules-core-bundled'),
    )
    assert.match(coreSlice, /settings-modules-progress/)
    assert.match(coreSlice, /settings-modules-progress-live/)
    assert.match(coreSlice, /settings-modules-progress-stack/)
    assert.match(coreSlice, /settings-modules-progress-chat/)
    assert.match(coreSlice, /settings-modules-progress-done-line/)
    assert.match(coreSlice, /Downloading core package/)
    assert.match(coreSlice, /Migrating database/)
    assert.match(coreSlice, /settings-modules-progress-active-line/)
    assert.match(coreSlice, /settings-modules-progress-shimmer/)
    assert.match(coreSlice, /settings-modules-progress-elapsed/)
    assert.match(coreSlice, /data-testid="modules-task-elapsed"/)
    assert.match(coreSlice, /80%/)
    assert.match(coreSlice, /Building/)

    const doneHtml = renderToStaticMarkup(
      <ModulesManagerList
        view={view}
        isAppAdmin
        progress={{
          target: 'core',
          label: 'Complete',
          percent: 100,
          complete: true,
          startedAt: '2026-12-15T00:00:00.000Z',
          endedAt: '2026-12-15T00:01:05.000Z',
          steps: [{ key: 'build', label: 'Building' }],
        }}
        rowFormAction={async () => undefined}
      />,
    )
    const doneSlice = doneHtml.slice(
      doneHtml.indexOf('data-module-id="core"'),
      doneHtml.indexOf('modules-core-bundled'),
    )
    assert.match(doneSlice, /settings-modules-progress-active-line/)
    assert.match(doneSlice, /settings-modules-progress-complete/)
    assert.match(doneSlice, /settings-modules-progress-elapsed/)
    assert.match(doneSlice, /1:05/)
    assert.match(doneSlice, /100%/)
    assert.match(doneSlice, /Complete/)
    assert.match(doneSlice, /Building/)
    assert.doesNotMatch(doneSlice, /settings-modules-progress-shimmer/)
    const progressAt = coreSlice.indexOf('settings-modules-progress')
    const buttonAt = coreSlice.indexOf('>Update<')
    assert.ok(progressAt >= 0 && buttonAt > progressAt)
  })

  it('formats Install / Update elapsed as m:ss or h:mm:ss', () => {
    assert.equal(formatModulesTaskElapsed(0), '0:00')
    assert.equal(formatModulesTaskElapsed(5_000), '0:05')
    assert.equal(formatModulesTaskElapsed(65_000), '1:05')
    assert.equal(formatModulesTaskElapsed(3_725_000), '1:02:05')
  })

  it('omits the elapsed timer when startedAt is missing', () => {
    const html = renderToStaticMarkup(
      <ModulesManagerList
        view={buildView()}
        isAppAdmin
        progress={{
          target: 'core',
          label: 'Building',
          percent: 40,
        }}
        rowFormAction={async () => undefined}
      />,
    )
    assert.doesNotMatch(html, /data-testid="modules-task-elapsed"/)
  })

  it('shows a row error in the Core progress console, not as a free-floating list error', () => {
    const view = buildView()
    const html = renderToStaticMarkup(
      <ModulesManagerList
        view={view}
        isAppAdmin
        progress={{
          target: 'core',
          label: '',
          percent: 0,
          error: 'Command requires actorId',
        }}
        rowFormAction={async () => undefined}
      />,
    )
    const coreSlice = html.slice(
      html.indexOf('data-module-id="core"'),
      html.indexOf('modules-core-bundled'),
    )
    assert.match(coreSlice, /settings-modules-progress-error/)
    assert.doesNotMatch(coreSlice, /settings-modules-progress-live/)
    assert.match(coreSlice, /Command requires actorId/)
    assert.match(coreSlice, /role="alert"/)
    assert.doesNotMatch(coreSlice, /12%/)
    const eventsSlice = html.slice(html.indexOf('data-module-id="product:events"'))
    assert.doesNotMatch(eventsSlice, /Command requires actorId/)
  })

  it('shows from stable or from the local catalog next to last checked', () => {
    const stableHtml = renderToStaticMarkup(
      <ModulesManagerList
        view={buildView({ check: { source: 'stable' } })}
        isAppAdmin
      />,
    )
    assert.match(stableHtml, /data-testid="modules-last-checked"/)
    assert.match(stableHtml, /from stable/)
    assert.doesNotMatch(stableHtml, /from the local catalog/)

    const localHtml = renderToStaticMarkup(
      <ModulesManagerList
        view={buildView({ check: { source: 'local' } })}
        isAppAdmin
      />,
    )
    assert.match(localHtml, /from the local catalog/)
    assert.doesNotMatch(localHtml, /from stable/)

    const nullHtml = renderToStaticMarkup(
      <ModulesManagerList
        view={buildView({ check: { source: null } })}
        isAppAdmin
      />,
    )
    assert.doesNotMatch(nullHtml, /from stable/)
    assert.doesNotMatch(nullHtml, /from the local catalog/)
  })

  it('runs the first check only for an app admin who has never checked', () => {
    assert.equal(
      shouldAutoCheckModules({ isAppAdmin: true, hasChecked: false }),
      true,
    )
    assert.equal(
      shouldAutoCheckModules({ isAppAdmin: true, hasChecked: true }),
      false,
    )
    assert.equal(
      shouldAutoCheckModules({ isAppAdmin: false, hasChecked: false }),
      false,
    )
  })

  it('shows the stable error instead of a bare modules:check exit code', () => {
    assert.equal(
      modulesCheckPresentedError({
        spawnError: 'modules:check exited with code 1',
        resultError: 'Failed to download module-catalog.json from stable (404)',
      }),
      'Failed to download module-catalog.json from stable (404)',
    )
    assert.equal(
      modulesCheckPresentedError({
        spawnError:
          'modules-check: check failed at 2026-12-14T10:00:00.000Z: Failed to download package.json from stable (401)',
        resultError: null,
      }),
      'Failed to download package.json from stable (401)',
    )
    assert.equal(
      modulesCheckPresentedError({
        spawnError: 'modules:check exited with code 1',
        resultError: null,
      }),
      'Could not refresh the module list.',
    )
  })

  it('shows Checking for updates while the first check runs', () => {
    const view = buildView({
      check: {
        catalog: [],
        coreVersion: '',
        checkedAt: new Date(0).toISOString(),
        error: null,
        source: null,
      },
    })
    assert.equal(view.hasChecked, false)
    const html = renderToStaticMarkup(
      <ModulesManagerList
        view={view}
        isAppAdmin
        checking
        checkNowFormAction={async () => undefined}
      />,
    )
    assert.match(html, /Checking for updates/)
    assert.match(html, /Checking…/)
    assert.doesNotMatch(html, />Never</)
    assert.match(html, /disabled/)
  })

  it('still shows the check error text when the last check failed', () => {
    const view = buildView({
      check: {
        error: 'injected download failure',
        source: null,
      },
    })
    const html = renderToStaticMarkup(
      <ModulesManagerList view={view} isAppAdmin />,
    )
    assert.match(html, /data-testid="modules-last-checked"/)
    const checkedAt = html.indexOf('data-testid="modules-last-checked"')
    const checkedEnd = html.indexOf('</span>', checkedAt)
    const checkedSlice = html.slice(checkedAt, checkedEnd)
    assert.match(checkedSlice, /Last check error:.*injected download failure/)
    assert.doesNotMatch(checkedSlice, / from stable/)
    assert.doesNotMatch(checkedSlice, /from the local catalog/)
  })

  it('rejects a confirm value other than the module id; Core Update needs none', () => {
    assert.equal(
      checkModulesRowConfirm({
        action: 'remove',
        moduleId: 'product:events',
        confirm: 'product:forms',
      }).ok,
      false,
    )
    assert.equal(
      checkModulesRowConfirm({
        action: 'core-update',
        confirm: '',
      }).ok,
      true,
    )
    assert.equal(
      checkModulesRowConfirm({
        action: 'remove',
        moduleId: 'product:events',
        confirm: 'product:events',
      }).ok,
      true,
    )
  })

  it('Remove uses a hidden modulesConfirm for the dialog; Install and Core Update have none', () => {
    const view = buildView()
    const html = renderToStaticMarkup(
      <ModulesManagerList
        view={view}
        isAppAdmin
        checkNowFormAction={async () => undefined}
        rowFormAction={async () => undefined}
      />,
    )

    const eventsSlice = html.slice(
      html.indexOf('data-module-id="product:events"'),
      html.indexOf('data-module-id="notice-bar"'),
    )
    assert.match(eventsSlice, />Remove</)
    assert.match(eventsSlice, /name="modulesConfirm"/)
    assert.match(
      eventsSlice,
      /type="hidden"[^>]*name="modulesConfirm"|name="modulesConfirm"[^>]*type="hidden"/,
    )
    assert.doesNotMatch(eventsSlice, /Type .+ to confirm/)
    assert.doesNotMatch(eventsSlice, /<label class="settings-field">[\s\S]*Confirm/)

    const noticeSlice = html.slice(
      html.indexOf('data-module-id="notice-bar"'),
    )
    assert.match(noticeSlice, />Install</)
    assert.doesNotMatch(noticeSlice, /name="modulesConfirm"/)

    const coreSlice = html.slice(
      html.indexOf('data-module-id="core"'),
      html.indexOf('data-module-id="product:events"'),
    )
    assert.match(coreSlice, />Update</)
    assert.doesNotMatch(coreSlice, /name="modulesConfirm"/)
    assert.doesNotMatch(coreSlice, /Type core to confirm/)
  })

  it('parses accepted/done/failed state and still parses a file with no state', () => {
    const accepted = parseModulesTaskProgress(
      JSON.stringify({
        target: 'core',
        action: 'core-update',
        label: 'Starting',
        percent: 0,
        at: '2026-12-08T00:00:00.000Z',
        state: 'accepted',
        actorId: 'admin-1',
      }),
    )
    assert.equal(accepted?.state, 'accepted')
    assert.equal(accepted?.actorId, 'admin-1')

    const legacy = parseModulesTaskProgress(
      JSON.stringify({
        target: 'product:events',
        action: 'install',
        label: 'Building',
        percent: 84,
        at: '2026-12-08T00:00:00.000Z',
      }),
    )
    assert.equal(legacy?.state, undefined)
    assert.equal(legacy?.label, 'Building')

    assert.equal(
      parseModulesTaskProgress(
        JSON.stringify({
          target: 'core',
          action: 'core-update',
          label: 'Working',
          percent: 10,
          at: '2026-12-08T00:00:00.000Z',
          state: 'nope',
        }),
      ),
      null,
    )
  })

  it('pass: done progress for the signed-in user records one audit; second read none; failed none', async () => {
    const rows: Array<{ action: string; targetId: string }> = []
    let progress: ModulesTaskProgress = {
      target: 'product:events',
      action: 'install',
      label: 'Done',
      percent: 100,
      at: '2026-12-08T00:00:00.000Z',
      state: 'done',
      actorId: 'admin-1',
    }

    const readOnce = async () => {
      const result = await applyModulesTaskProgressAudit({
        progress,
        userId: 'admin-1',
        record: async (input) => {
          rows.push({
            action: input.action,
            targetId: input.target.id,
          })
        },
        markAudited: (next) => {
          progress = { ...next, audited: true }
        },
      })
      progress = result.progress
      return result
    }

    const first = await readOnce()
    assert.equal(first.recorded, true)
    assert.deepEqual(rows, [
      { action: 'module.install', targetId: 'product:events' },
    ])

    const second = await readOnce()
    assert.equal(second.recorded, false)
    assert.equal(rows.length, 1)

    progress = {
      target: 'core',
      action: 'core-update',
      label: 'Core update failed.',
      percent: 22,
      at: '2026-12-08T00:00:00.000Z',
      state: 'failed',
      actorId: 'admin-1',
      error: 'Core update failed.',
    }
    const failed = await applyModulesTaskProgressAudit({
      progress,
      userId: 'admin-1',
      record: async (input) => {
        rows.push({
          action: input.action,
          targetId: input.target.id,
        })
      },
      markAudited: () => {
        throw new Error('must not mark failed progress audited')
      },
    })
    assert.equal(failed.recorded, false)
    assert.equal(rows.length, 1)
  })
})
