/**
 * Settings → Modules manager list (M4).
 * Injects a check result + planModulesRows; does not call GitHub.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import type { ModuleCatalogRow } from '@/core/modules/modules-admin/catalog-row'
import type { ModulesCheckResult } from '@/core/modules/modules-admin/check-result'
import {
  CORE_PACKAGE_NAME,
  planModulesRows,
} from '@/core/modules/modules-admin/row-plan'
import { buildModulesAdminView } from '@/core/modules/modules-admin/view-model'

import { ModulesManagerList } from './modules-manager-list'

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
]

function check(
  overrides: Partial<ModulesCheckResult> = {},
): ModulesCheckResult {
  return {
    catalog: CATALOG,
    coreVersion: '0.2.0',
    checkedAt: '2026-12-07T12:00:00.000Z',
    error: null,
    ...overrides,
  }
}

function buildView(opts?: {
  installedCoreVersion?: string
  installedPackVersions?: Record<string, string>
  allowlist?: string[]
}) {
  const result = check()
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
    assert.equal(
      view.rows.find((r) => r.id === 'product:media'),
      undefined,
    )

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
    )
    assert.match(noticeSlice, />Install</)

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

  it('shows percent and the current task on the left of the Core Update button', () => {
    const view = buildView()
    const html = renderToStaticMarkup(
      <ModulesManagerList
        view={view}
        isAppAdmin
        progress={{
          target: 'core',
          label: 'Downloading core package',
          percent: 12,
        }}
        rowFormAction={async () => undefined}
      />,
    )
    const coreSlice = html.slice(
      html.indexOf('data-module-id="core"'),
      html.indexOf('modules-core-bundled'),
    )
    assert.match(coreSlice, /settings-modules-progress/)
    assert.match(coreSlice, /12%/)
    assert.match(coreSlice, /Downloading core package/)
    const progressAt = coreSlice.indexOf('settings-modules-progress')
    const buttonAt = coreSlice.indexOf('>Update<')
    assert.ok(progressAt >= 0 && buttonAt > progressAt)
  })
})
