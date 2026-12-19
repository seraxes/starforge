import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { decideViewerMayAssignStandingManagers } from './edit-access'
import {
  adminEventEditPath,
  decidePublicCoverBind,
  decidePublicCreate,
  decidePublicEdit,
  decidePublicFeaturedWrite,
  decidePublicGalleryBind,
  decidePublicPaymentsSection,
  decideViewerMayOpenManageDesk,
  publicBasicFieldsFromForm,
  publicBasicUpdateInput,
  publicEventStatusFromIntent,
  publicEventWriteInput,
  publicEventsManageEditPath,
  publicSaveStatus,
  resolvePublicCategoryId,
  validatePublicBasicFields,
} from './public-manage'

const root = path.dirname(fileURLToPath(import.meta.url))

function readSrc(rel: string): string {
  return readFileSync(path.join(root, rel), 'utf8')
}

describe('public events manage routes', () => {
  it('success: organizer create starts as draft and edit stays on the public URL', () => {
    assert.equal(publicEventStatusFromIntent('draft'), 'draft')
    assert.equal(publicEventStatusFromIntent(''), 'draft')
    assert.equal(
      publicEventsManageEditPath('evt-1'),
      '/account/events/manage/evt-1',
    )
    const fields = publicBasicFieldsFromForm({
      get(name: string) {
        const values: Record<string, string> = {
          title: 'Night game',
          categoryId: 'cat-1',
          startsAt: '2026-12-20T18:00',
          timezone: 'Europe/Budapest',
        }
        return values[name] ?? ''
      },
    })
    const validated = validatePublicBasicFields({
      fields,
      publishedCategoryIds: ['cat-1'],
      allowedVenueIds: [],
    })
    assert.equal('error' in validated, false)
    if ('error' in validated) return
    assert.equal(validated.fields.title, 'Night game')
    const update = publicBasicUpdateInput({
      id: 'evt-1',
      fields: validated.fields,
      status: 'draft',
    })
    assert.equal(update.status, 'draft')
    assert.equal('waitlistEnabled' in update, false)
    assert.equal('galleryMediaIds' in update, false)
    assert.equal(update.registrationOpensAt, '')
    assert.equal(update.registrationClosesAt, '')
    const closed = publicEventWriteInput({
      id: 'evt-1',
      fields: validated.fields,
      status: 'draft',
      openSections: [],
      formData: {
        get() {
          return ''
        },
      },
      isStaff: false,
      paymentsAllowed: false,
    })
    assert.equal('waitlistEnabled' in closed, false)
    assert.equal('galleryMediaIds' in closed, false)
    assert.equal('listed' in closed, false)
    assert.equal('priceRules' in closed, false)
  })

  it('success: organizer with events.manage may publish and edit own event', () => {
    assert.equal(
      decidePublicCreate({ isStaff: false, hasEventsManage: true }),
      true,
    )
    assert.equal(publicEventStatusFromIntent('publish'), 'published')
    assert.equal(
      decidePublicEdit({
        isStaff: false,
        viewerUserId: 'org-1',
        organizerUserId: 'org-1',
        standingManagerIds: [],
      }),
      true,
    )
    assert.equal(
      decideViewerMayOpenManageDesk({
        isStaff: false,
        hasEventsManage: true,
        isStandingManager: false,
        organizesAnyEvent: false,
      }),
      true,
    )
  })

  it('failure: stranger is refused create, edit, and the manage desk', () => {
    assert.equal(
      decidePublicCreate({ isStaff: false, hasEventsManage: false }),
      false,
    )
    assert.equal(
      decidePublicEdit({
        isStaff: false,
        viewerUserId: 'stranger',
        organizerUserId: 'org-1',
        standingManagerIds: ['mgr-1'],
      }),
      false,
    )
    assert.equal(
      decideViewerMayOpenManageDesk({
        isStaff: false,
        hasEventsManage: false,
        isStandingManager: false,
        organizesAnyEvent: false,
      }),
      false,
    )
  })

  it('failure: staff Edit stays /admin/events/[id]', () => {
    assert.equal(adminEventEditPath('evt-1'), '/admin/events/evt-1')
    const list = readSrc('admin/events-manager.tsx')
    assert.match(list, /href=\{`\/admin\/events\/\$\{row\.id\}`\}/)
    assert.doesNotMatch(list, /account\/events\/manage/)
    const editor = readSrc('admin/event-editor.tsx')
    assert.match(editor, /\/admin\/events/)
    assert.doesNotMatch(editor, /account\/events\/manage/)
  })

  it('failure: public routes use the public session and skip requireAdminArea', () => {
    const actions = readSrc('public-actions.ts')
    assert.match(actions, /getAccessViewer/)
    assert.doesNotMatch(actions, /requireAdminArea/)
    for (const file of [
      'public/AccountEventsManagePage.tsx',
      'public/AccountEventsNewPage.tsx',
      'public/AccountEventsManageEditPage.tsx',
      'public/AccountEventsManageTeamPage.tsx',
      'public/manage-load.ts',
    ]) {
      const src = readSrc(file)
      assert.doesNotMatch(src, /requireAdminArea/)
    }
  })

  it('failure: a manager may edit and may not assign other managers', () => {
    assert.equal(
      decidePublicEdit({
        isStaff: false,
        viewerUserId: 'mgr-1',
        organizerUserId: 'org-1',
        standingManagerIds: ['mgr-1'],
      }),
      true,
    )
    assert.equal(
      decideViewerMayAssignStandingManagers({
        isStaff: false,
        viewerUserId: 'mgr-1',
        organizerUserId: 'org-1',
        hasEventsManage: false,
      }),
      false,
    )
  })

  it('success: sole published category auto-selects; cover bind keeps an unchanged id', () => {
    assert.deepEqual(
      resolvePublicCategoryId({ requested: '', publishedCategoryIds: ['cat-only'] }),
      { id: 'cat-only' },
    )
    assert.equal(
      decidePublicCoverBind({
        isStaff: false,
        nextCoverMediaId: 'media-1',
        currentCoverMediaId: 'media-1',
        memberOwnsNext: false,
      }),
      true,
    )
  })

  it('failure: category is required when the site has published categories', () => {
    const result = resolvePublicCategoryId({
      requested: '',
      publishedCategoryIds: ['cat-1', 'cat-2'],
    })
    assert.equal('error' in result, true)
  })

  it('success: opening a section saves those fields', () => {
    const fields = publicBasicFieldsFromForm({
      get(name: string) {
        const values: Record<string, string> = {
          title: 'Night game',
          categoryId: 'cat-1',
          startsAt: '2026-12-20T18:00',
          timezone: 'Europe/Budapest',
        }
        return values[name] ?? ''
      },
    })
    const form = {
      get(name: string) {
        const values: Record<string, string> = {
          listed: '0',
          status: 'cancelled',
          accessTagsJson: '["registered"]',
          waitlistEnabled: '1',
          requireApproval: '1',
          signupNote: 'Bring kit',
          termsUrl: '/terms',
          currency: 'HUF',
          galleryMediaIdsJson: '["media-g1"]',
          selfCancelEnabled: '1',
          organizerPartyIdsJson: '["party-1"]',
          merchantUserId: 'org-1',
        }
        return values[name] ?? ''
      },
    }
    const written = publicEventWriteInput({
      id: 'evt-1',
      fields,
      status: publicSaveStatus({
        intent: 'draft',
        listingOpen: true,
        statusField: 'cancelled',
      }),
      openSections: [
        'listing',
        'registration',
        'tickets',
        'gallery',
        'selfService',
        'people',
        'payments',
      ],
      formData: form,
      isStaff: true,
      paymentsAllowed: true,
    })
    assert.equal(written.status, 'cancelled')
    assert.equal(written.listed, '0')
    assert.equal(written.waitlistEnabled, '1')
    assert.equal(written.requireApproval, '1')
    assert.equal(written.signupNote, 'Bring kit')
    assert.equal(written.currency, 'HUF')
    assert.deepEqual(written.galleryMediaIds, ['media-g1'])
    assert.equal(written.selfCancelEnabled, '1')
    assert.equal(written.organizerPartyIds, '["party-1"]')
    assert.equal(written.merchantUserId, 'org-1')
    assert.equal(written.featured, '0')
  })

  it('failure: closed sections keep stored values', () => {
    const fields = publicBasicFieldsFromForm({
      get(name: string) {
        const values: Record<string, string> = {
          title: 'Night game',
          startsAt: '2026-12-20T18:00',
        }
        return values[name] ?? ''
      },
    })
    const written = publicEventWriteInput({
      id: 'evt-1',
      fields,
      status: 'draft',
      openSections: [],
      formData: {
        get(name: string) {
          const values: Record<string, string> = {
            listed: '0',
            waitlistEnabled: '0',
            galleryMediaIdsJson: '[]',
            merchantUserId: '',
            featured: '1',
          }
          return values[name] ?? ''
        },
      },
      isStaff: true,
      paymentsAllowed: true,
    })
    assert.equal('listed' in written, false)
    assert.equal('waitlistEnabled' in written, false)
    assert.equal('galleryMediaIds' in written, false)
    assert.equal('merchantUserId' in written, false)
    assert.equal('featured' in written, false)
    assert.equal('priceRules' in written, false)
    assert.equal('organizerPartyIds' in written, false)
  })

  it('failure: featured stays staff-only and payments hide without collect', () => {
    assert.equal(
      decidePublicFeaturedWrite({ isStaff: false, listingOpen: true }),
      false,
    )
    assert.equal(
      decidePublicPaymentsSection({ isStaff: false, organizerHasCollect: false }),
      false,
    )
    const fields = publicBasicFieldsFromForm({
      get(name: string) {
        return name === 'title' ? 'Night game' : name === 'startsAt' ? '2026-12-20T18:00' : ''
      },
    })
    const written = publicEventWriteInput({
      id: 'evt-1',
      fields,
      status: 'draft',
      openSections: ['listing', 'payments'],
      formData: {
        get(name: string) {
          return name === 'featured' ? '1' : name === 'merchantUserId' ? 'org-1' : ''
        },
      },
      isStaff: false,
      paymentsAllowed: false,
    })
    assert.equal('featured' in written, false)
    assert.equal('merchantUserId' in written, false)
  })

  it('failure: stranger gallery bind is refused; unchanged ids stay', () => {
    assert.equal(
      decidePublicGalleryBind({
        isStaff: false,
        nextGalleryMediaIds: ['media-other'],
        currentGalleryMediaIds: [],
        ownedMediaIds: [],
      }),
      false,
    )
    assert.equal(
      decidePublicGalleryBind({
        isStaff: false,
        nextGalleryMediaIds: ['media-1'],
        currentGalleryMediaIds: ['media-1'],
        ownedMediaIds: [],
      }),
      true,
    )
  })

  it('success: public form keeps basics open and starts extra sections collapsed', () => {
    const form = readSrc('public/EventBasicForm.tsx')
    assert.match(form, /sf-events-manage-basic/)
    assert.match(form, /More listing/)
    assert.match(form, /Tickets and pricing/)
    assert.match(form, /openSectionsJson/)
    assert.match(form, /Registration opens \(optional\)/)
    assert.match(form, /Registration closes \(optional\)/)
    assert.match(form, /MemberMediaPicker|EventMemberGalleryField/)
    assert.doesNotMatch(form, /EventEditor/)
    assert.doesNotMatch(form, /TiersManager/)
    const categoryAt = form.indexOf('<EventCategoryField')
    const coverAt = form.indexOf('<EventMemberCoverField')
    const scheduleAt = form.indexOf('<EventScheduleFields')
    assert.equal(categoryAt >= 0 && coverAt > categoryAt && scheduleAt > coverAt, true)
    const actions = readSrc('public-actions.ts')
    assert.match(actions, /viewerMayEditEvent/)
    assert.match(actions, /createTicketTier/)
    assert.doesNotMatch(actions, /requireAdminArea/)
    const edit = readSrc('public/AccountEventsManageEditPage.tsx')
    assert.match(edit, /PUBLIC_EVENTS_MANAGE_PATH/)
    assert.match(edit, /publicEventsManageEditPath/)
    assert.doesNotMatch(edit, /\/admin\/events/)
    assert.doesNotMatch(edit, /AccountNav/)
    const manage = readSrc('public/AccountEventsManagePage.tsx')
    assert.doesNotMatch(manage, /AccountNav/)
    const manifest = readFileSync(
      path.join(root, '../../../src/modules/events/manifest.ts'),
      'utf8',
    )
    assert.match(manifest, /label: 'Event manager'/)
    assert.match(manifest, /href: '\/account\/events\/manage'/)
  })
})
