import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  defaultSocialHeaderConfig,
  readSocialHeaderConfig,
} from './social-header-config'

describe('readSocialHeaderConfig', () => {
  it('returns an empty heading for empty config — success (H1)', () => {
    const defaults = defaultSocialHeaderConfig()
    assert.equal(defaults.heading, '')
    assert.deepEqual(readSocialHeaderConfig({}), defaults)
    assert.deepEqual(readSocialHeaderConfig(undefined), defaults)
  })

  it('keeps a valid heading', () => {
    assert.deepEqual(readSocialHeaderConfig({ heading: 'About' }), {
      heading: 'About',
    })
  })

  it('keeps an empty heading string', () => {
    assert.deepEqual(readSocialHeaderConfig({ heading: '' }), {
      heading: '',
    })
  })
})

describe('social-header module (H1)', () => {
  it('does not render AlbumList — failure path', () => {
    const here = dirname(fileURLToPath(import.meta.url))
    const source = readFileSync(join(here, 'social-header-module.ts'), 'utf8')
    assert.equal(source.includes('AlbumList'), false)
  })
})
