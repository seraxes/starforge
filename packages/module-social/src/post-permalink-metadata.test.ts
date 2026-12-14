import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { buildPostPermalinkMetadata } from './post-permalink-metadata'

function twitterCard(meta: { twitter?: object | null }): string | undefined {
  const twitter = meta.twitter
  if (!twitter || !('card' in twitter)) return undefined
  const card = (twitter as { card?: unknown }).card
  return typeof card === 'string' ? card : undefined
}

function openGraphType(meta: { openGraph?: object | null }): string | undefined {
  const og = meta.openGraph
  if (!og || !('type' in og)) return undefined
  const kind = (og as { type?: unknown }).type
  return typeof kind === 'string' ? kind : undefined
}

const siteName = 'Airsoft Nexus'
const imageUrl = 'https://cdn.example/sunrise.jpg'

describe('buildPostPermalinkMetadata', () => {
  it('uses the start of a public post body as the title when a guest can read it (success path)', () => {
    const body = 'Sunrise over the field after the match.'
    const meta = buildPostPermalinkMetadata({
      siteName,
      audience: 'public',
      body,
      imageUrl,
      guestCanRead: true,
    })

    assert.equal(meta.title, body)
    assert.equal(meta.description, body)
    assert.equal(String(meta.title).includes(siteName), false)
    assert.equal(meta.openGraph?.title, `${body} — ${siteName}`)
    assert.equal(meta.twitter?.title, `${body} — ${siteName}`)
    assert.equal(meta.openGraph?.description, body)
    assert.equal(meta.twitter?.description, body)
    assert.equal(meta.openGraph?.siteName, siteName)
    assert.equal(openGraphType(meta), 'website')
    assert.deepEqual(meta.openGraph?.images, [{ url: imageUrl, alt: body }])
    assert.deepEqual(meta.twitter?.images, [imageUrl])
    assert.equal(twitterCard(meta), 'summary_large_image')
    assert.equal(meta.robots, undefined)

    const html = buildPostPermalinkMetadata({
      siteName,
      audience: 'public',
      body: '<p>Sunrise over the field after the match.</p>',
      imageUrl,
      guestCanRead: true,
    })
    assert.equal(html.title, body)

    const longBody = 'Sunrise over the field. '.repeat(12).trim()
    const longMeta = buildPostPermalinkMetadata({
      siteName,
      audience: 'public',
      body: longBody,
      imageUrl: null,
      guestCanRead: true,
    })
    const title = String(longMeta.title)
    const description = String(longMeta.description)
    assert.ok(longBody.startsWith(title))
    assert.ok(title.length < longBody.length)
    assert.ok(title.length <= 70)
    assert.ok(longBody.startsWith(description))
    assert.ok(description.length > title.length)
    assert.ok(description.length <= 160)
    assert.equal(longMeta.openGraph?.title, `${title} — ${siteName}`)
    assert.equal(twitterCard(longMeta), 'summary')
    assert.equal(longMeta.openGraph?.images, undefined)
    assert.equal(String(longMeta.title).includes(siteName), false)
  })

  it('omits an only_me post body and image from metadata (failure path)', () => {
    const body = 'Only me: the spare key is under the blue pot.'
    const secretImage = 'https://cdn.example/secret-key.jpg'
    const meta = buildPostPermalinkMetadata({
      siteName,
      audience: 'only_me',
      body,
      imageUrl: secretImage,
      guestCanRead: false,
    })

    const serialized = JSON.stringify(meta)
    assert.equal(serialized.includes(body), false)
    assert.equal(serialized.includes('spare key'), false)
    assert.equal(serialized.includes(secretImage), false)
    assert.equal(meta.title, 'Post')
    assert.equal(meta.robots, 'noindex')
    assert.equal(meta.description, undefined)
    assert.equal(meta.openGraph?.title, `Post — ${siteName}`)
    assert.equal(meta.twitter?.title, `Post — ${siteName}`)
    assert.equal(meta.openGraph?.description, undefined)
    assert.equal(meta.twitter?.description, undefined)
    assert.equal(meta.openGraph?.images, undefined)
    assert.equal(meta.twitter?.images, undefined)
    assert.equal(twitterCard(meta), 'summary')

    for (const audience of ['friends', 'group'] as const) {
      const closed = buildPostPermalinkMetadata({
        siteName,
        audience,
        body,
        imageUrl: secretImage,
        guestCanRead: true,
      })
      const closedSerialized = JSON.stringify(closed)
      assert.equal(closedSerialized.includes(body), false)
      assert.equal(closedSerialized.includes(secretImage), false)
      assert.equal(closed.title, 'Post')
      assert.equal(closed.robots, 'noindex')
    }

    const guestDenied = buildPostPermalinkMetadata({
      siteName,
      audience: 'public',
      body,
      imageUrl: secretImage,
      guestCanRead: false,
    })
    const guestSerialized = JSON.stringify(guestDenied)
    assert.equal(guestSerialized.includes(body), false)
    assert.equal(guestSerialized.includes(secretImage), false)
    assert.equal(guestDenied.title, 'Post')
    assert.equal(guestDenied.robots, 'noindex')
  })
})
