import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { storagePrefixForOwnerChain } from '@/core/media/storage-key'

import {
  decideViewerMayManageOrganizerFolders,
  decideViewerMayOpenOrganizerLibrary,
  decideViewerMayUploadToOrganizerLibrary,
  organizerLibraryForcesPipeline,
  organizerLibraryShowsEncodeToggles,
  PUBLIC_ACCOUNT_MEDIA_PATH,
  publicAccountMediaHref,
} from './organizer-library'

const root = path.dirname(fileURLToPath(import.meta.url))

function readSrc(rel: string): string {
  return readFileSync(path.join(root, rel), 'utf8')
}

describe('organizer media library', () => {
  it('success: organizer adds a folder and uploads', () => {
    assert.equal(
      decideViewerMayManageOrganizerFolders({
        isStaff: false,
        viewerUserId: 'org-1',
        ownerUserId: 'org-1',
        isOwnerOrganizer: true,
      }),
      true,
    )
    assert.equal(
      decideViewerMayUploadToOrganizerLibrary({
        isStaff: false,
        viewerUserId: 'org-1',
        ownerUserId: 'org-1',
        isOwnerOrganizer: true,
        isStandingManager: false,
      }),
      true,
    )
    assert.deepEqual(organizerLibraryForcesPipeline(), {
      decodeToWebp: true,
      resize: true,
    })
    assert.equal(PUBLIC_ACCOUNT_MEDIA_PATH, '/account/media')
    const actions = readSrc('organizer-actions.ts')
    assert.match(actions, /createMediaCategory/)
    assert.match(actions, /ownerUserId/)
    assert.match(actions, /ingestImageUpload/)
    assert.match(actions, /decodeToWebp: pipeline.decodeToWebp/)
    assert.match(actions, /recordMemberMedia/)
    const page = readSrc('public/AccountMediaPage.tsx')
    assert.match(page, /OrganizerMediaLibrary/)
    assert.doesNotMatch(page, /\/admin\/media/)
    const schema = readSrc('schema.ts')
    assert.match(schema, /ownerUserId: text\('owner_user_id'\)/)
    const migration = readFileSync(
      path.join(root, '../../core/db/migrations/0117_media_category_owner.sql'),
      'utf8',
    )
    assert.match(migration, /owner_user_id/)
    assert.equal(
      storagePrefixForOwnerChain('org-1', ['covers']),
      'organizers/org-1/covers',
    )
    assert.equal(storagePrefixForOwnerChain('', ['logos']), 'logos')
  })

  it('success: manager uploads and picks', () => {
    assert.equal(
      decideViewerMayOpenOrganizerLibrary({
        isStaff: false,
        viewerUserId: 'mgr-1',
        ownerUserId: 'org-1',
        isOwnerOrganizer: false,
        isStandingManager: true,
      }),
      true,
    )
    assert.equal(
      decideViewerMayUploadToOrganizerLibrary({
        isStaff: false,
        viewerUserId: 'mgr-1',
        ownerUserId: 'org-1',
        isOwnerOrganizer: false,
        isStandingManager: true,
      }),
      true,
    )
    const picker = readSrc('admin/MemberMediaPicker.tsx')
    assert.match(picker, /libraryOwnerUserId/)
    assert.match(picker, /listOrganizerMediaLibraryAction/)
    assert.match(picker, /uploadOrganizerMediaAction/)
    const eventsPicker = readFileSync(
      path.join(root, '../../../packages/module-events/src/event-basic-fields.tsx'),
      'utf8',
    )
    assert.match(eventsPicker, /libraryOwnerUserId/)
  })

  it('failure: manager folder create refused', () => {
    assert.equal(
      decideViewerMayManageOrganizerFolders({
        isStaff: false,
        viewerUserId: 'mgr-1',
        ownerUserId: 'org-1',
        isOwnerOrganizer: false,
      }),
      false,
    )
    const actions = readSrc('organizer-actions.ts')
    assert.match(actions, /Only the organizer may add folders/)
    assert.match(actions, /viewerMayManageOrganizerFolders/)
    const tree = readSrc('admin/MediaCategoryTree.tsx')
    assert.match(tree, /canManage/)
  })

  it('failure: decode/resize toggles absent', () => {
    assert.equal(organizerLibraryShowsEncodeToggles(), false)
    const library = readSrc('public/OrganizerMediaLibrary.tsx')
    assert.doesNotMatch(library, /canChooseDecode/)
    assert.doesNotMatch(library, /canChooseResize/)
    assert.doesNotMatch(library, /Decode to WebP/)
    const picker = readSrc('admin/MemberMediaPicker.tsx')
    assert.doesNotMatch(picker, /canChooseDecode/)
    assert.doesNotMatch(picker, /canChooseResize/)
    assert.doesNotMatch(picker, /name="decodeToWebp"/)
    assert.doesNotMatch(picker, /name="resize"/)
    const page = readSrc('public/AccountMediaPage.tsx')
    assert.doesNotMatch(page, /Media Settings/)
    assert.doesNotMatch(page, /S3/)
  })

  it('failure: another member’s file refused', () => {
    const actions = readFileSync(
      path.join(root, '../../../packages/module-events/src/public-actions.ts'),
      'utf8',
    )
    assert.match(actions, /memberOwnsMedia\(owner, next\)/)
    assert.match(actions, /memberOwnsMedia\(owner, id\)/)
    assert.match(actions, /Choose a cover from the organizer library/)
    assert.equal(
      decideViewerMayOpenOrganizerLibrary({
        isStaff: false,
        viewerUserId: 'member-2',
        ownerUserId: 'org-1',
        isOwnerOrganizer: false,
        isStandingManager: false,
      }),
      false,
    )
    assert.equal(publicAccountMediaHref('org-1'), '/account/media?owner=org-1')
  })
})
