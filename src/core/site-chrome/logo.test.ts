import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  DEFAULT_SITE_LOGO_IMAGE_URL,
  defaultSiteLogoSettings,
  normalizeSiteLogo,
} from './logo'
import { sanitizeSiteLogoSvg } from './sanitize-logo-svg'
import { normalizeSiteChrome } from './normalize'

describe('normalizeSiteLogo', () => {
  it('defaults to the starter brand image URL', () => {
    const logo = normalizeSiteLogo(undefined)
    assert.equal(logo.mode, 'image')
    assert.equal(logo.mediaUrl, DEFAULT_SITE_LOGO_IMAGE_URL)
    assert.equal(logo.linkUrl, '/')
  })

  it('keeps text mode with color and size', () => {
    const logo = normalizeSiteLogo({
      mode: 'text',
      text: ' Acme ',
      fontFamily: ' Georgia ',
      fontSize: 32.4,
      fontWeight: '600',
      color: '#2a3340',
    })
    assert.equal(logo.mode, 'text')
    assert.equal(logo.text, 'Acme')
    assert.equal(logo.fontFamily, 'Georgia')
    assert.equal(logo.fontSize, 32)
    assert.equal(logo.fontWeight, 600)
    assert.equal(logo.color, '#2a3340')
  })

  it('strips invalid text color', () => {
    const logo = normalizeSiteLogo({
      mode: 'text',
      color: 'expression(alert(1))',
    })
    assert.equal(logo.color, '')
  })

  it('sanitizes svg markup and rejects script', () => {
    const logo = normalizeSiteLogo({
      mode: 'svg',
      svgMarkup:
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>alert(1)</script><path d="M0 0h10v10z"/></svg>',
    })
    assert.equal(logo.mode, 'svg')
    assert.ok(logo.svgMarkup.includes('<svg'))
    assert.ok(logo.svgMarkup.includes('<path'))
    assert.equal(logo.svgMarkup.includes('<script'), false)
  })
})

describe('sanitizeSiteLogoSvg', () => {
  it('returns empty for non-svg roots', () => {
    assert.equal(sanitizeSiteLogoSvg('<path d="M0 0"/>'), '')
    assert.equal(sanitizeSiteLogoSvg(''), '')
  })

  it('keeps a simple logo svg', () => {
    const out = sanitizeSiteLogoSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="#123"/></svg>',
    )
    assert.ok(out.startsWith('<svg'))
    assert.ok(out.includes('<circle'))
  })
})

describe('normalizeSiteChrome logo field', () => {
  it('fills logo defaults when missing from legacy Chrome JSON', () => {
    const chrome = normalizeSiteChrome({ siteName: 'Test' })
    assert.deepEqual(chrome.logo, defaultSiteLogoSettings())
  })

  it('keeps a saved svg logo', () => {
    const chrome = normalizeSiteChrome({
      siteName: 'Test',
      logo: {
        mode: 'svg',
        svgMarkup:
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8"/></svg>',
      },
    })
    assert.equal(chrome.logo.mode, 'svg')
    assert.ok(chrome.logo.svgMarkup.includes('<rect'))
  })
})
