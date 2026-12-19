import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { decideViewerMayEditEvent } from './edit-access'
import {
  decidePublicRegistrantDeskForViewer,
  decidePublicRegistrantDeskVisible,
  decidePublicRegistrantOfferAdd,
  decidePublicRegistrationOnEvent,
  findRegistrationForUserOnThisEvent,
  publicRegistrantSearchMatches,
} from './public-registrants'

const root = path.dirname(fileURLToPath(import.meta.url))

function readSrc(rel: string): string {
  return readFileSync(path.join(root, rel), 'utf8')
}

const organizerEvent = {
  isStaff: false,
  organizerUserId: 'org-1',
  standingManagerIds: ['mgr-1'],
}

const thisEventRows = [
  { id: 'reg-this', eventId: 'evt-1', userId: 'member-1' },
  { id: 'reg-other', eventId: 'evt-2', userId: 'member-1' },
]

describe('public event registrant desk', () => {
  it('success: organizer and manager search a username and save that registration', () => {
    assert.equal(
      decidePublicRegistrantDeskForViewer({
        ...organizerEvent,
        viewerUserId: 'org-1',
      }),
      true,
    )
    assert.equal(
      decidePublicRegistrantDeskForViewer({
        ...organizerEvent,
        viewerUserId: 'mgr-1',
      }),
      true,
    )
    assert.equal(
      decideViewerMayEditEvent({
        ...organizerEvent,
        viewerUserId: 'org-1',
      }),
      true,
    )
    assert.equal(
      publicRegistrantSearchMatches({
        query: 'alex',
        name: 'Alex Rider',
        email: 'alex@example.test',
        handle: 'alex',
      }),
      true,
    )
    const found = findRegistrationForUserOnThisEvent(
      thisEventRows,
      'member-1',
      'evt-1',
    )
    assert.equal(found?.id, 'reg-this')
    assert.equal(
      decidePublicRegistrationOnEvent({
        registrationEventId: found?.eventId,
        pageEventId: 'evt-1',
      }),
      true,
    )
    assert.equal(
      decidePublicRegistrantOfferAdd({
        userId: 'member-1',
        registrationId: found?.id,
      }),
      false,
    )

    const page = readSrc('public/EventDetailPage.tsx')
    assert.match(page, /viewerMayEditEvent/)
    assert.match(page, /loadPublicRegistrantDesk/)
    assert.match(page, /EventRegistrantDesk/)
    assert.doesNotMatch(page, /requireAdminArea/)

    const desk = readSrc('public/EventRegistrantDesk.tsx')
    assert.match(desk, /searchPublicEventRegistrantsAction/)
    assert.match(desk, /updatePublicEventRegistrationAction/)
    assert.match(desk, /Username/)
    assert.match(desk, /Check in/)

    const actions = readSrc('public-actions.ts')
    assert.match(actions, /searchPublicPersonas/)
    assert.match(actions, /getPersonaByHandle/)
    assert.match(actions, /updateEventRegistration/)
    assert.match(actions, /createEventRegistration/)
    assert.match(actions, /checkInRegistration/)
    assert.match(actions, /checkEventsWriteRateLimit/)
    assert.match(actions, /decidePublicRegistrationOnEvent/)
    assert.doesNotMatch(actions, /requireAdminArea/)

    const search = readSrc('public-registrants-server.ts')
    assert.match(search, /searchPublicPersonas/)
    assert.match(search, /getPersonaByHandle/)
    assert.match(search, /getPersonas/)
    assert.match(search, /listProfileDirectory/)

    const schema = readFileSync(
      path.join(root, '../../../src/modules/events/schema.ts'),
      'utf8',
    )
    const registrationsTable = schema.slice(
      schema.indexOf('export const sfEventRegistrations'),
    )
    assert.doesNotMatch(registrationsTable, /handle/)

    const admin = readSrc('admin/EventsRegistrantsPage.tsx')
    assert.match(admin, /RegistrantsManager/)
    const adminRoute = readFileSync(
      path.join(
        root,
        '../../../src/app/(frontend)/admin/(modules)/events/registrants/page.tsx',
      ),
      'utf8',
    )
    assert.match(adminRoute, /EventsRegistrantsPage/)
  })

  it('failure: stranger sees no desk', () => {
    assert.equal(
      decidePublicRegistrantDeskForViewer({
        ...organizerEvent,
        viewerUserId: 'stranger-1',
      }),
      false,
    )
    assert.equal(decidePublicRegistrantDeskVisible(false), false)
    const page = readSrc('public/EventDetailPage.tsx')
    assert.match(page, /mayEditEvent/)
    assert.match(page, /registrantDesk \?/)
    const search = readSrc('public-registrants-server.ts')
    assert.match(search, /viewerMayEditEvent/)
    const actions = readSrc('public-actions.ts')
    assert.match(actions, /requirePublicEventEditor/)
    assert.match(actions, /searchPublicEventRegistrants/)
  })

  it('failure: edit of another event’s registration refused', () => {
    assert.equal(
      decidePublicRegistrationOnEvent({
        registrationEventId: 'evt-2',
        pageEventId: 'evt-1',
      }),
      false,
    )
    const found = findRegistrationForUserOnThisEvent(
      thisEventRows,
      'member-1',
      'evt-1',
    )
    assert.notEqual(found?.id, 'reg-other')
    const actions = readSrc('public-actions.ts')
    const updateFn = actions.slice(
      actions.indexOf('export async function updatePublicEventRegistrationAction'),
    )
    assert.match(updateFn, /That registration is not on this event/)
    assert.match(updateFn, /decidePublicRegistrationOnEvent/)
    const checkInFn = actions.slice(
      actions.indexOf('export async function checkInPublicEventRegistrationAction'),
    )
    assert.match(checkInFn, /decidePublicRegistrationOnEvent/)
  })
})
