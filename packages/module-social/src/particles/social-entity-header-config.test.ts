import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  groupWallShowsHeader,
  pageWallShowsHeader,
} from '../group-page-layout'
import {
  normalizeSocialModuleSettings,
  socialGroupsSettingsFromForm,
  socialPagesSettingsFromForm,
} from '../pack-settings'
import {
  defaultSocialEntityHeaderConfig,
  readSocialEntityHeaderConfig,
} from './social-entity-header-config'

describe('readSocialEntityHeaderConfig', () => {
  it('returns an empty heading for empty config — success', () => {
    const defaults = defaultSocialEntityHeaderConfig()
    assert.equal(defaults.heading, '')
    assert.deepEqual(readSocialEntityHeaderConfig({}), defaults)
    assert.deepEqual(readSocialEntityHeaderConfig(undefined), defaults)
  })

  it('keeps a valid heading and an empty heading string', () => {
    assert.deepEqual(readSocialEntityHeaderConfig({ heading: 'About' }), {
      heading: 'About',
    })
    assert.deepEqual(readSocialEntityHeaderConfig({ heading: '' }), {
      heading: '',
    })
  })

  it('ignores a non-string heading — failure path', () => {
    assert.deepEqual(readSocialEntityHeaderConfig({ heading: 4 }), {
      heading: '',
    })
  })
})

describe('page and group wall header flags', () => {
  it('shows the header when the flag is missing or true', () => {
    assert.equal(pageWallShowsHeader(undefined), true)
    assert.equal(pageWallShowsHeader(null), true)
    assert.equal(pageWallShowsHeader({}), true)
    assert.equal(pageWallShowsHeader({ showPageHeaderOnPage: true }), true)
    assert.equal(groupWallShowsHeader(undefined), true)
    assert.equal(groupWallShowsHeader({ showGroupHeaderOnPage: true }), true)
  })

  it('hides the header when the flag is false', () => {
    assert.equal(pageWallShowsHeader({ showPageHeaderOnPage: false }), false)
    assert.equal(groupWallShowsHeader({ showGroupHeaderOnPage: false }), false)
  })
})

describe('page and group header admin form', () => {
  it('stores false when the checkbox is absent, and the wall hides the header', () => {
    const pages = socialPagesSettingsFromForm(new FormData())
    const groups = socialGroupsSettingsFromForm(new FormData())
    assert.equal(pages.showPageHeaderOnPage, false)
    assert.equal(groups.showGroupHeaderOnPage, false)
    assert.equal(
      pageWallShowsHeader({
        showPageHeaderOnPage: pages.showPageHeaderOnPage as boolean,
      }),
      false,
    )
    assert.equal(
      groupWallShowsHeader({
        showGroupHeaderOnPage: groups.showGroupHeaderOnPage as boolean,
      }),
      false,
    )
  })

  it('keeps true when the stored value is omitted, and stores true for a posted 1', () => {
    const coerced = normalizeSocialModuleSettings({})
    assert.equal(coerced.showPageHeaderOnPage, true)
    assert.equal(coerced.showGroupHeaderOnPage, true)
    assert.equal(pageWallShowsHeader(coerced), true)
    assert.equal(groupWallShowsHeader(coerced), true)

    const pagesForm = new FormData()
    pagesForm.set('showPageHeaderOnPage', '1')
    const groupsForm = new FormData()
    groupsForm.set('showGroupHeaderOnPage', '1')
    assert.equal(socialPagesSettingsFromForm(pagesForm).showPageHeaderOnPage, true)
    assert.equal(socialGroupsSettingsFromForm(groupsForm).showGroupHeaderOnPage, true)
  })
})

describe('social-entity-header module', () => {
  it('renders the page and group header, not the wall — failure path', () => {
    const here = dirname(fileURLToPath(import.meta.url))
    const source = readFileSync(join(here, 'social-entity-header-module.ts'), 'utf8')
    assert.equal(source.includes('SocialPageHeader'), true)
    assert.equal(source.includes('SocialGroupHeader'), true)
    assert.equal(source.includes('SocialEntityTabs'), true)
    assert.equal(source.includes('FeedPostList'), false)
    assert.equal(source.includes('AlbumList'), false)
  })

  it('loads through the host shim so Next can resolve next/headers — success', () => {
    const here = dirname(fileURLToPath(import.meta.url))
    const shim = readFileSync(
      join(here, '../../../../src/modules/social/particles/social-entity-header-module.ts'),
      'utf8',
    )
    assert.match(
      shim,
      /export \{ socialEntityHeaderModule \} from '@seraxes\/module-social\/particles\/social-entity-header-module'/,
    )
    assert.equal(shim.includes('new Function'), false)
  })
})
