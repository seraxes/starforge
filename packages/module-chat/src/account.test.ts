import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  CHAT_ACCOUNT_REGISTRY,
  CHAT_ACCOUNT_TABLE_NAMES,
  createAccountMemory,
  listRegisteredChatAccountTables,
  listSfChatTablesFromSchemaSource,
} from './account'
import type {
  AccountAttachmentRow,
  AccountConversationRow,
  AccountMemberRow,
  AccountMessageRow,
  AccountPrefRow,
  AccountReportRow,
} from './account'

const schemaPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../src/modules/chat/schema.ts',
)

const now = new Date('2026-12-20T06:00:00.000Z')

function sampleConversation(
  overrides: Partial<AccountConversationRow> = {},
): AccountConversationRow {
  return {
    id: 'cht-1',
    kind: 'dm',
    userLow: 'alice',
    userHigh: 'bob',
    title: '',
    adminUserId: '',
    lastSeq: 1,
    lastPreview: 'hello',
    lastMessageAt: now,
    closedAt: null,
    createdAt: now,
    ...overrides,
  }
}

function sampleMember(
  overrides: Partial<AccountMemberRow> = {},
): AccountMemberRow {
  return {
    id: 'chm-alice',
    conversationId: 'cht-1',
    userId: 'alice',
    joinedAt: now,
    leftAt: null,
    firstVisibleSeq: 1,
    lastReadSeq: 1,
    ...overrides,
  }
}

function sampleMessage(
  overrides: Partial<AccountMessageRow> = {},
): AccountMessageRow {
  return {
    id: 'chmsg-alice',
    conversationId: 'cht-1',
    seq: 1,
    senderId: 'alice',
    body: 'hello',
    clientKey: 'k-1',
    deletedAt: null,
    createdAt: now,
    ...overrides,
  }
}

function samplePref(overrides: Partial<AccountPrefRow> = {}): AccountPrefRow {
  return {
    userId: 'alice',
    dmPolicy: 'everyone',
    chatDisabledAt: null,
    ...overrides,
  }
}

function sampleReport(overrides: Partial<AccountReportRow> = {}): AccountReportRow {
  return {
    id: 'chr-1',
    reporterId: 'bob',
    messageId: 'chmsg-alice',
    reason: 'spam',
    status: 'open',
    snapshot: JSON.stringify([
      { id: 'chmsg-alice', seq: 1, senderId: 'alice', body: 'hello', deleted: false },
    ]),
    senderId: 'alice',
    createdAt: now,
    resolvedAt: null,
    ...overrides,
  }
}

function sampleAttachment(
  overrides: Partial<AccountAttachmentRow> = {},
): AccountAttachmentRow {
  return {
    id: 'chatt-1',
    messageId: 'chmsg-alice',
    mediaId: 'media-alice',
    mime: 'image/png',
    byteSize: 12,
    name: 'shot.png',
    ...overrides,
  }
}

describe('chat account doors', () => {
  it('export returns this user’s rows; hide keeps rows; purge removes memberships, attachments, sender ids, and snapshots', () => {
    const mem = createAccountMemory({ now: () => now })
    mem.seedConversation(sampleConversation())
    mem.seedMember(sampleMember())
    mem.seedMember(
      sampleMember({ id: 'chm-bob', userId: 'bob', lastReadSeq: 0 }),
    )
    mem.seedMessage(sampleMessage())
    mem.seedMessage(
      sampleMessage({
        id: 'chmsg-bob',
        seq: 2,
        senderId: 'bob',
        body: 'reply',
        clientKey: 'k-2',
      }),
    )
    mem.seedPref(samplePref())
    mem.seedReport(sampleReport())
    mem.seedAttachment(sampleAttachment())
    mem.seedAttachment(
      sampleAttachment({
        id: 'chatt-bob',
        messageId: 'chmsg-bob',
        mediaId: 'media-bob',
      }),
    )

    const exported = mem.exportOwn('alice')
    assert.ok(exported)
    assert.equal(exported!.tables.sf_chat_members.length, 1)
    assert.equal(exported!.tables.sf_chat_messages.length, 1)
    assert.equal(exported!.tables.sf_chat_attachments.length, 1)
    assert.equal(exported!.tables.sf_chat_reports.length, 1)

    const hide = mem.hideOwned({ userId: 'alice' })
    assert.equal(hide.ok, true)
    if (!hide.ok) return
    assert.equal(hide.purged, false)
    assert.equal(mem.bag.members.size, 2)
    assert.equal(mem.bag.messages.size, 2)
    assert.equal(mem.bag.reports.size, 1)
    assert.equal(mem.bag.attachments.size, 2)

    const purged = mem.purgeOwn({ userId: 'alice' })
    assert.equal(purged.ok, true)
    assert.equal(
      [...mem.bag.members.values()].some((row) => row.userId === 'alice'),
      false,
    )
    assert.equal(mem.bag.attachments.has('chatt-1'), false)
    assert.equal(mem.bag.attachments.has('chatt-bob'), true)
    assert.equal(mem.bag.messages.get('chmsg-alice')?.senderId, '')
    assert.equal(mem.bag.messages.get('chmsg-alice')?.body, 'hello')
    assert.equal(mem.bag.messages.get('chmsg-bob')?.senderId, 'bob')
    assert.equal(mem.bag.reports.size, 0)
    assert.equal(mem.bag.prefs.has('alice'), false)
    assert.equal(mem.bag.members.has('chm-bob'), true)
  })

  it('staff hide stays refused and the member path never purges', () => {
    let purgeCalls = 0
    let hideCalls = 0
    const mem = createAccountMemory({
      now: () => now,
      onPurge: () => {
        purgeCalls += 1
      },
      onHide: () => {
        hideCalls += 1
      },
    })
    mem.seedMember(sampleMember())
    mem.seedMessage(sampleMessage())

    const hide = mem.hideOwned({ userId: 'alice' })
    assert.equal(hide.ok, true)
    assert.equal(hideCalls, 1)
    assert.equal(purgeCalls, 0)
    assert.equal(mem.bag.members.size, 1)

    const staff = mem.hideOwned({ userId: 'staff-1', isStaff: true })
    assert.deepEqual(staff, { ok: false, reason: 'staff_account' })
    assert.equal(purgeCalls, 0)
    assert.equal(mem.bag.members.size, 1)

    const invalid = mem.hideOwned({ userId: '   ' })
    assert.deepEqual(invalid, { ok: false, reason: 'invalid' })
    assert.equal(mem.exportOwn(''), null)
  })

  it('every Chat-owned table in schema.ts is in the registry', () => {
    const source = readFileSync(schemaPath, 'utf8')
    const fromSchema = listSfChatTablesFromSchemaSource(source)
    const registered = listRegisteredChatAccountTables().slice().sort()
    assert.deepEqual(fromSchema, registered)
    assert.deepEqual([...CHAT_ACCOUNT_TABLE_NAMES].sort(), registered)
    for (const table of fromSchema) {
      const handlers = CHAT_ACCOUNT_REGISTRY.find((row) => row.table === table)
      assert.ok(handlers, `missing registry entry for ${table}`)
      assert.equal(typeof handlers!.exportRows, 'function')
      assert.equal(typeof handlers!.hide, 'function')
      assert.equal(typeof handlers!.purge, 'function')
    }
  })
})
