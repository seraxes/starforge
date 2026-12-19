import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { decidePublicCoverBind, decidePublicGalleryBind } from './public-manage'

const root = path.dirname(fileURLToPath(import.meta.url))

function readSrc(rel: string): string {
  return readFileSync(path.join(root, rel), 'utf8')
}

describe('events organizer media pickers', () => {
  it('success: event and venue pickers open the organizer library', () => {
    const fields = readSrc('event-basic-fields.tsx')
    assert.match(fields, /libraryOwnerUserId/)
    assert.match(fields, /organizer library/)
    const form = readSrc('public/EventBasicForm.tsx')
    assert.match(form, /libraryOwnerUserId=\{libraryOwnerUserId\}/)
    const venue = readSrc('public/PublicVenueForm.tsx')
    assert.match(venue, /libraryOwnerUserId=\{libraryOwnerUserId\}/)
    const manage = readSrc('public/AccountEventsManagePage.tsx')
    assert.match(manage, /publicAccountMediaHref/)
    assert.match(manage, /Media/)
    const manifest = readFileSync(
      path.join(root, '../../../src/modules/events/manifest.ts'),
      'utf8',
    )
    assert.match(manifest, /href: '\/account\/events\/manage'/)
    const mediaManifest = readFileSync(
      path.join(root, '../../../src/modules/media/manifest.ts'),
      'utf8',
    )
    assert.match(mediaManifest, /path: 'account\/media'/)
    assert.doesNotMatch(mediaManifest, /path: 'admin\/media'/)
  })

  it('success: manager bind uses the organizer owner ledger', () => {
    assert.equal(
      decidePublicCoverBind({
        isStaff: false,
        nextCoverMediaId: 'media-org',
        currentCoverMediaId: '',
        memberOwnsNext: true,
      }),
      true,
    )
    const actions = readSrc('public-actions.ts')
    assert.match(actions, /libraryOwnerUserId: current.organizerUserId/)
    assert.match(actions, /memberOwnsMedia\(owner, next\)/)
  })

  it('failure: another member’s file refused', () => {
    assert.equal(
      decidePublicCoverBind({
        isStaff: false,
        nextCoverMediaId: 'media-other',
        currentCoverMediaId: '',
        memberOwnsNext: false,
      }),
      false,
    )
    assert.equal(
      decidePublicGalleryBind({
        isStaff: false,
        nextGalleryMediaIds: ['media-other'],
        currentGalleryMediaIds: [],
        ownedMediaIds: [],
      }),
      false,
    )
  })
})
