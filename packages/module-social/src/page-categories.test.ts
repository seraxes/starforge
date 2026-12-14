import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  PAGE_CATEGORY_ICON_KEYS,
  PAGE_CATEGORY_IDS,
  PAGE_CATEGORY_TABS,
  isPageCategoryIconKey,
  isPageCategoryTab,
  listPageCategories,
  resolvePageCategory,
} from './page-categories'

describe('social page categories', () => {
  it('refuses an unknown id', () => {
    assert.deepEqual(resolvePageCategory('field'), {
      ok: false,
      reason: 'unknown_category',
    })
    assert.deepEqual(resolvePageCategory('arena'), {
      ok: false,
      reason: 'unknown_category',
    })
    assert.deepEqual(resolvePageCategory('Field/Arena'), {
      ok: false,
      reason: 'unknown_category',
    })
    assert.deepEqual(resolvePageCategory(''), {
      ok: false,
      reason: 'unknown_category',
    })
  })

  it('ships exactly the seven platform rows with label keys and known tabs', () => {
    const rows = listPageCategories()
    assert.deepEqual(
      rows.map((row) => row.id),
      [...PAGE_CATEGORY_IDS],
    )
    assert.equal(rows.length, 7)

    for (const row of rows) {
      assert.ok(row.labelKey.startsWith('pageCategory'))
      assert.ok(row.labelKey.endsWith('Label'))
      assert.ok(row.subtitleKey.startsWith('pageCategory'))
      assert.ok(row.subtitleKey.endsWith('Subtitle'))
      assert.ok(isPageCategoryIconKey(row.icon))
      assert.ok(row.defaultTabs.length > 0)
      for (const tab of row.defaultTabs) {
        assert.ok(isPageCategoryTab(tab), `unknown tab ${tab} on ${row.id}`)
      }
      assert.ok(
        row.defaultTabs.every((tab) =>
          (PAGE_CATEGORY_TABS as readonly string[]).includes(tab),
        ),
      )
      const resolved = resolvePageCategory(row.id)
      assert.equal(resolved.ok, true)
      if (!resolved.ok) return
      assert.equal(resolved.category.id, row.id)
    }

    assert.ok(PAGE_CATEGORY_ICON_KEYS.includes('people'))
    assert.equal(
      rows.some((row) => String(row.id) === 'field' || String(row.id) === 'arena'),
      false,
    )
  })

  it('keeps Field/Arena out of the catalog', () => {
    const ids = listPageCategories().map((row) => String(row.id))
    assert.equal(ids.includes('field'), false)
    assert.equal(ids.includes('arena'), false)
    assert.equal(ids.includes('field-arena'), false)
  })
})
