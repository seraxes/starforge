/**
 * Postgres integration tests for product:events and product:subscriptions CHECK constraints
 * and the last-seat registration race.
 * Run via npm run test:db (after npm run db:migrate).
 */
import 'dotenv/config'

import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, describe, it } from 'node:test'

import { eq, inArray } from 'drizzle-orm'

import { db } from '@/core/db'
import { createEventRegistration } from '@seraxes/module-events/registrations'
import { EVENT_FULL_WAITLIST_CLOSED } from '@seraxes/module-events/registration-status'
import { sfEventRegistrations, sfEvents } from '@/modules/events/schema'
import { sfSubPeriods, sfSubPlans } from '@/modules/subscriptions/schema'

function uid(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '')}`
}

function dbErrorMessage(error: unknown): string {
  if (!(error instanceof Error)) return String(error)
  const cause = error.cause instanceof Error ? error.cause.message : ''
  return `${error.message} ${cause}`.toLowerCase()
}

async function expectDbFailure(run: () => Promise<unknown>, pattern: RegExp): Promise<void> {
  try {
    await run()
    assert.fail('expected database operation to fail')
  } catch (error) {
    assert.match(dbErrorMessage(error), pattern)
  }
}

async function deleteEventGraph(eventId: string): Promise<void> {
  await db.delete(sfEventRegistrations).where(eq(sfEventRegistrations.eventId, eventId))
  await db.delete(sfEvents).where(eq(sfEvents.id, eventId))
}

describe('events db — registration CHECK', () => {
  it('success: inserts a valid registration row', async () => {
    const eventId = uid('evt')
    await db.insert(sfEvents).values({
      id: eventId,
      title: 'DB test',
      status: 'published',
      capacity: 10,
      waitlistEnabled: true,
      startsAt: new Date('2030-06-01T10:00:00.000Z'),
      endsAt: new Date('2030-06-01T18:00:00.000Z'),
    })

    const regId = uid('reg')
    try {
      await db.insert(sfEventRegistrations).values({
        id: regId,
        eventId,
        name: 'Guest',
        email: `guest-${randomUUID()}@example.com`,
        guests: 1,
        status: 'registered',
      })
      const [row] = await db
        .select()
        .from(sfEventRegistrations)
        .where(eq(sfEventRegistrations.id, regId))
        .limit(1)
      assert.equal(row?.status, 'registered')
      assert.equal(row?.guests, 1)
    } finally {
      await deleteEventGraph(eventId)
    }
  })

  it('failure: CHECK rejects invalid registration status', async () => {
    const eventId = uid('evt')
    await db.insert(sfEvents).values({
      id: eventId,
      title: 'DB test',
      status: 'published',
      capacity: 1,
      waitlistEnabled: true,
    })

    try {
      await expectDbFailure(
        () =>
          db.insert(sfEventRegistrations).values({
            id: uid('reg'),
            eventId,
            name: 'Guest',
            email: `guest-${randomUUID()}@example.com`,
            guests: 1,
            status: 'bogus',
          }),
        /check|violates|constraint/,
      )
    } finally {
      await deleteEventGraph(eventId)
    }
  })
})

describe('events db — last seat', () => {
  it('success: first registration takes the last seat', async () => {
    const eventId = uid('evt')
    await db.insert(sfEvents).values({
      id: eventId,
      title: 'Last seat',
      status: 'published',
      capacity: 1,
      waitlistEnabled: false,
      startsAt: new Date('2030-07-01T10:00:00.000Z'),
      endsAt: new Date('2030-07-01T18:00:00.000Z'),
    })

    try {
      const result = await createEventRegistration({
        eventId,
        name: 'Alice',
        email: `alice-${randomUUID()}@example.com`,
        admin: true,
      })
      assert.ok(!('error' in result), 'error' in result ? result.error : 'registration failed')
      if ('error' in result) return
      assert.equal(result.registration.status, 'registered')

      const rows = await db
        .select()
        .from(sfEventRegistrations)
        .where(eq(sfEventRegistrations.eventId, eventId))
      assert.equal(rows.length, 1)
      assert.equal(rows[0]?.status, 'registered')
    } finally {
      await deleteEventGraph(eventId)
    }
  })

  it('failure: second registration is refused when the last seat is taken and waitlist is closed', async () => {
    const eventId = uid('evt')
    await db.insert(sfEvents).values({
      id: eventId,
      title: 'Last seat',
      status: 'published',
      capacity: 1,
      waitlistEnabled: false,
      startsAt: new Date('2030-07-01T10:00:00.000Z'),
      endsAt: new Date('2030-07-01T18:00:00.000Z'),
    })

    try {
      const first = await createEventRegistration({
        eventId,
        name: 'Alice',
        email: `alice-${randomUUID()}@example.com`,
        admin: true,
      })
      assert.ok(!('error' in first), 'error' in first ? first.error : 'first registration failed')

      const second = await createEventRegistration({
        eventId,
        name: 'Bob',
        email: `bob-${randomUUID()}@example.com`,
        admin: true,
      })
      assert.ok('error' in second)
      if (!('error' in second)) return
      assert.equal(second.error, EVENT_FULL_WAITLIST_CLOSED)

      const rows = await db
        .select()
        .from(sfEventRegistrations)
        .where(eq(sfEventRegistrations.eventId, eventId))
      assert.equal(rows.length, 1)
      assert.equal(rows[0]?.status, 'registered')
    } finally {
      await deleteEventGraph(eventId)
    }
  })

  it('two overlapping registrations leave one winner', async () => {
    const eventId = uid('evt')
    await db.insert(sfEvents).values({
      id: eventId,
      title: 'Last seat',
      status: 'published',
      capacity: 1,
      waitlistEnabled: true,
      startsAt: new Date('2030-07-01T10:00:00.000Z'),
      endsAt: new Date('2030-07-01T18:00:00.000Z'),
    })

    try {
      const [first, second] = await Promise.all([
        createEventRegistration({
          eventId,
          name: 'Alice',
          email: `alice-${randomUUID()}@example.com`,
          admin: true,
        }),
        createEventRegistration({
          eventId,
          name: 'Bob',
          email: `bob-${randomUUID()}@example.com`,
          admin: true,
        }),
      ])

      assert.ok(!('error' in first), 'error' in first ? first.error : 'first registration failed')
      assert.ok(!('error' in second), 'error' in second ? second.error : 'second registration failed')
      if ('error' in first || 'error' in second) return

      const rows = await db
        .select()
        .from(sfEventRegistrations)
        .where(eq(sfEventRegistrations.eventId, eventId))
      const statuses = rows.map((r) => r.status).sort()
      assert.deepEqual(statuses, ['registered', 'waitlisted'])
      assert.equal(rows.filter((r) => r.status === 'registered').length, 1)
    } finally {
      await deleteEventGraph(eventId)
    }
  })
})

describe('subscriptions db — period CHECK', () => {
  it('success: inserts a valid period row', async () => {
    const planId = uid('plan')
    const periodId = uid('per')
    await db.insert(sfSubPlans).values({
      id: planId,
      title: 'DB test plan',
    })

    const startsAt = new Date('2030-01-01T00:00:00.000Z')
    const endsAt = new Date('2030-02-01T00:00:00.000Z')

    try {
      await db.insert(sfSubPeriods).values({
        id: periodId,
        planId,
        userId: uid('usr'),
        status: 'active',
        startsAt,
        endsAt,
        source: 'purchase',
      })
      const [row] = await db.select().from(sfSubPeriods).where(eq(sfSubPeriods.id, periodId)).limit(1)
      assert.equal(row?.status, 'active')
      assert.equal(row?.source, 'purchase')
    } finally {
      await db.delete(sfSubPeriods).where(eq(sfSubPeriods.id, periodId))
      await db.delete(sfSubPlans).where(eq(sfSubPlans.id, planId))
    }
  })

  it('failure: CHECK rejects invalid period status', async () => {
    const planId = uid('plan')
    await db.insert(sfSubPlans).values({
      id: planId,
      title: 'DB test plan',
    })

    const periodId = uid('per')
    const startsAt = new Date('2030-01-01T00:00:00.000Z')
    const endsAt = new Date('2030-02-01T00:00:00.000Z')

    try {
      await expectDbFailure(
        () =>
          db.insert(sfSubPeriods).values({
            id: periodId,
            planId,
            userId: uid('usr'),
            status: 'cancelled',
            startsAt,
            endsAt,
          }),
        /check|violates|constraint/,
      )
    } finally {
      await db.delete(sfSubPeriods).where(inArray(sfSubPeriods.id, [periodId]))
      await db.delete(sfSubPlans).where(eq(sfSubPlans.id, planId))
    }
  })
})

after(async () => {
  const { pool } = await import('@/core/db')
  await pool.end()
})