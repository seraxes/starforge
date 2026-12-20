import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { createAccountMemory } from './account'
import { createChatMemory } from './memory'
import {
  CHAT_MESSAGE_PAGE_DEFAULT,
  CHAT_MESSAGE_PAGE_MAX,
  CHAT_REPORT_REASON_MAX,
  chatDraftLibraryIds,
  clampMessagePageLimit,
  decideDmPolicyWrite,
  decideReportReason,
  decideTombstone,
  inboxPreview,
  isMissingChatTableError,
  purgeGroupOutcome,
  sendAttemptKey,
  sendAttemptSignature,
} from './rules'

function clock(start = Date.UTC(2026, 11, 20, 0, 0, 0)) {
  let tick = 0
  return () => new Date(start + 1000 * tick++)
}

describe('chat inbox preview window', () => {
  it('hides a pre-join preview from a new group member and shows later messages', async () => {
    const mem = createChatMemory({ now: clock() })
    const created = await mem.createGroup({ actorUserId: 'a', title: 'Ops' })
    assert.equal(created.ok, true)
    if (!created.ok) return
    const id = created.conversation.id
    await mem.addGroupMember({ actorUserId: 'a', conversationId: id, userId: 'b' })
    const early = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: id,
      body: 'before you joined',
      clientKey: 'k-early',
    })
    assert.equal(early.ok, true)

    const added = await mem.addGroupMember({ actorUserId: 'a', conversationId: id, userId: 'c' })
    assert.equal(added.ok, true)
    const joined = await mem.listInbox({ actorUserId: 'c' })
    assert.equal(joined.ok, true)
    if (!joined.ok) return
    assert.equal(joined.rows[0]?.lastPreview, '')
    assert.equal(joined.rows[0]?.lastMessageAt, null)
    assert.equal(joined.rows[0]?.unread, 0)

    const veteran = await mem.listInbox({ actorUserId: 'b' })
    assert.equal(veteran.ok, true)
    if (!veteran.ok) return
    assert.equal(veteran.rows[0]?.lastPreview, 'before you joined')

    await mem.sendMessage({
      actorUserId: 'a',
      conversationId: id,
      body: 'welcome',
      clientKey: 'k-late',
    })
    const after = await mem.listInbox({ actorUserId: 'c' })
    assert.equal(after.ok, true)
    if (!after.ok) return
    assert.equal(after.rows[0]?.lastPreview, 'welcome')
    assert.notEqual(after.rows[0]?.lastMessageAt, null)
  })

  it('does not leak the body of a tombstoned latest message', async () => {
    const mem = createChatMemory({ now: clock() })
    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(opened.ok, true)
    if (!opened.ok) return
    await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: 'secret',
      clientKey: 'k-secret',
    })
    // Simulates a tombstone whose preview clear was missed.
    mem.tombstone(opened.conversation.id, 1)
    assert.equal(mem.conversation(opened.conversation.id)?.lastPreview, 'secret')
    const inbox = await mem.listInbox({ actorUserId: 'b' })
    assert.equal(inbox.ok, true)
    if (!inbox.ok) return
    assert.equal(inbox.rows[0]?.lastPreview, '')

    assert.deepEqual(
      inboxPreview({
        lastSeq: 4,
        firstVisibleSeq: 5,
        lastPreview: 'old',
        lastMessageAt: new Date(0),
        tombstones: [],
      }),
      { lastPreview: '', lastMessageAt: null },
    )
    assert.equal(
      inboxPreview({
        lastSeq: 5,
        firstVisibleSeq: 5,
        lastPreview: 'new',
        lastMessageAt: new Date(0),
        tombstones: [],
      }).lastPreview,
      'new',
    )
  })
})

describe('chat image picker library', () => {
  it('offers only the member’s own unbound chat-draft uploads', async () => {
    const mem = createChatMemory({ now: clock() })
    mem.recordDraft('a', 'draft-1')
    mem.recordDraft('a', 'draft-2')
    mem.recordDraft('a', 'avatar-1', { context: 'profile-avatar' })
    mem.recordDraft('b', 'other-draft')
    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(opened.ok, true)
    if (!opened.ok) return
    await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: '',
      clientKey: 'k-img',
      mediaIds: ['draft-2'],
    })
    const library = await mem.listChatDraftLibrary({ actorUserId: 'a' })
    assert.deepEqual(library, { ok: true, mediaIds: ['draft-1'] })
    assert.deepEqual(
      chatDraftLibraryIds(
        [
          { mediaId: 'x', context: 'chat-draft' },
          { mediaId: 'y', context: 'profile-avatar' },
        ],
        new Set(),
      ),
      ['x'],
    )
  })

  it('refuses to bind an avatar or another member’s file', async () => {
    const mem = createChatMemory({ now: clock() })
    mem.recordDraft('a', 'avatar-1', { context: 'profile-avatar' })
    mem.recordDraft('b', 'b-draft')
    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(opened.ok, true)
    if (!opened.ok) return
    const avatar = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: '',
      clientKey: 'k-avatar',
      mediaIds: ['avatar-1'],
    })
    assert.deepEqual(avatar, { ok: false, reason: 'refused' })
    const foreign = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: 'hi',
      clientKey: 'k-foreign',
      mediaIds: ['b-draft'],
    })
    assert.deepEqual(foreign, { ok: false, reason: 'refused' })
    assert.equal(mem.messageCount(), 0)
    assert.equal(mem.attachmentCount(), 0)
    const empty = await mem.listChatDraftLibrary({ actorUserId: 'a' })
    assert.deepEqual(empty, { ok: true, mediaIds: [] })
  })
})

describe('chat purge', () => {
  function seedGroup(mem: ReturnType<typeof createAccountMemory>, members: string[]) {
    const at = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, n))
    mem.seedConversation({
      id: 'grp',
      kind: 'group',
      userLow: null,
      userHigh: null,
      title: 'G',
      adminUserId: 'alice',
      lastSeq: 2,
      lastPreview: '',
      lastMessageAt: at(9),
      closedAt: null,
      createdAt: at(0),
    })
    members.forEach((userId, index) => {
      mem.seedMember({
        id: `m-${userId}`,
        conversationId: 'grp',
        userId,
        joinedAt: at(index + 1),
        leftAt: null,
        firstVisibleSeq: 1,
        lastReadSeq: 0,
      })
    })
    for (const [n, senderId] of [
      [1, 'alice'],
      [2, 'bob'],
    ] as const) {
      mem.seedMessage({
        id: `msg-${senderId}`,
        conversationId: 'grp',
        seq: n,
        senderId,
        body: `from ${senderId}`,
        clientKey: `k-${senderId}`,
        deletedAt: null,
        createdAt: at(n + 4),
      })
      mem.seedAttachment({
        id: `att-${senderId}`,
        messageId: `msg-${senderId}`,
        mediaId: `media-${senderId}`,
        mime: 'image/png',
        byteSize: 10,
        name: 'p.png',
      })
    }
  }

  it('lists only the purged member’s chat files and promotes the earliest remaining member', () => {
    const mem = createAccountMemory()
    seedGroup(mem, ['alice', 'carol', 'bob'])
    const purged = mem.purgeOwn({ userId: 'alice', draftMediaIds: ['alice-draft'] })
    assert.equal(purged.ok, true)
    if (!purged.ok) return
    assert.deepEqual(purged.mediaIds?.sort(), ['alice-draft', 'media-alice'])
    assert.equal(mem.bag.attachments.has('att-bob'), true)
    assert.equal(mem.bag.attachments.has('att-alice'), false)
    assert.equal(mem.bag.messages.get('msg-bob')?.body, 'from bob')
    const group = mem.bag.conversations.get('grp')
    assert.equal(group?.adminUserId, 'carol')
    assert.equal(group?.closedAt, null)
  })

  it('closes the group when the purged admin was the last member', () => {
    const mem = createAccountMemory()
    seedGroup(mem, ['alice'])
    const purged = mem.purgeOwn({ userId: 'alice' })
    assert.equal(purged.ok, true)
    const group = mem.bag.conversations.get('grp')
    assert.notEqual(group?.closedAt, null)
    assert.equal(group?.adminUserId, '')
    assert.deepEqual(
      purgeGroupOutcome({ adminUserId: 'x', purgedUserId: 'y', remaining: [] }),
      { closed: true, adminUserId: 'x' },
    )
    assert.deepEqual(
      purgeGroupOutcome({
        adminUserId: 'x',
        purgedUserId: 'y',
        remaining: [{ userId: 'x', joinedAt: new Date(0) }],
      }),
      { closed: false, adminUserId: 'x' },
    )
    const invalid = mem.purgeOwn({ userId: ' ' })
    assert.deepEqual(invalid, { ok: false, reason: 'invalid' })
  })
})

describe('chat send idempotency', () => {
  it('reuses one client key per attempt so an image retry stays one row', async () => {
    const mem = createChatMemory({ now: clock() })
    mem.recordDraft('a', 'img-1')
    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(opened.ok, true)
    if (!opened.ok) return
    const conversationId = opened.conversation.id

    let minted = 0
    const mint = () => `key-${++minted}`
    const signature = sendAttemptSignature(conversationId, ' hi ', ['img-1'])
    const first = sendAttemptKey(null, signature, mint)
    const sent = await mem.sendMessage({
      actorUserId: 'a',
      conversationId,
      body: 'hi',
      clientKey: first.key,
      mediaIds: ['img-1'],
    })
    assert.equal(sent.ok, true)

    const retry = sendAttemptKey(first, sendAttemptSignature(conversationId, 'hi', ['img-1']), mint)
    assert.equal(retry.key, first.key)
    const again = await mem.sendMessage({
      actorUserId: 'a',
      conversationId,
      body: 'hi',
      clientKey: retry.key,
      mediaIds: ['img-1'],
    })
    assert.equal(again.ok, true)
    if (!again.ok || !sent.ok) return
    assert.equal(again.reused, true)
    assert.equal(again.message.id, sent.message.id)
    assert.equal(mem.messageCount(), 1)
    assert.equal(mem.attachmentCount(), 1)
    assert.equal(mem.conversation(conversationId)?.lastSeq, 1)
  })

  it('mints a new key when the draft changes and refuses an empty key', async () => {
    let minted = 0
    const mint = () => `key-${++minted}`
    const first = sendAttemptKey(null, sendAttemptSignature('c', 'one', []), mint)
    const changed = sendAttemptKey(first, sendAttemptSignature('c', 'two', []), mint)
    assert.notEqual(changed.key, first.key)

    const mem = createChatMemory({ now: clock() })
    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(opened.ok, true)
    if (!opened.ok) return
    const blank = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: 'hi',
      clientKey: '  ',
    })
    assert.deepEqual(blank, { ok: false, reason: 'empty' })
    assert.equal(mem.messageCount(), 0)
  })
})

describe('chat DM policy and staff disable', () => {
  it('saves the member DM policy and lets staff disable and re-enable chat', async () => {
    const mem = createChatMemory({ now: clock() })
    const saved = await mem.setDmPolicy({ actorUserId: 'b', dmPolicy: 'nobody' })
    assert.deepEqual(saved, { ok: true, prefs: { dmPolicy: 'nobody', chatDisabled: false } })
    const start = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.deepEqual(start, { ok: false, reason: 'refused' })

    await mem.setDmPolicy({ actorUserId: 'b', dmPolicy: 'everyone' })
    const pair = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(pair.ok, true)
    if (!pair.ok) return
    const message = await mem.sendMessage({
      actorUserId: 'b',
      conversationId: pair.conversation.id,
      body: 'reported',
      clientKey: 'k-report-b',
    })
    assert.equal(message.ok, true)
    if (!message.ok) return
    const report = await mem.reportMessage({
      actorUserId: 'a',
      messageId: message.message.id,
      reason: 'spam',
    })
    assert.equal(report.ok, true)
    if (!report.ok) return
    await mem.resolveChatReport({
      reportId: report.report.id,
      status: 'resolved',
      isAppAdmin: true,
    })
    await mem.setDmPolicy({ actorUserId: 'b', dmPolicy: 'nobody' })

    const disabled = await mem.setChatDisabled({ userId: 'b', disabled: true, isAppAdmin: true })
    assert.equal(disabled.ok, true)
    assert.notEqual(mem.prefs('b')?.chatDisabledAt, null)
    assert.equal(mem.prefs('b')?.dmPolicy, 'nobody')
    const listed = await mem.listChatDisabled({ userIds: ['a', 'b'], canManageChat: true })
    assert.deepEqual(listed, { ok: true, disabledUserIds: ['b'] })

    const kept = await mem.setDmPolicy({ actorUserId: 'b', dmPolicy: 'everyone' })
    assert.deepEqual(kept, { ok: true, prefs: { dmPolicy: 'everyone', chatDisabled: true } })

    const cleared = await mem.setChatDisabled({ userId: 'b', disabled: false, canManageChat: true })
    assert.deepEqual(cleared, { ok: true, userId: 'b', chatDisabledAt: null })
    const reopened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(reopened.ok, true)
    const own = await mem.getOwnChatPrefs({ actorUserId: 'b' })
    assert.deepEqual(own, { ok: true, prefs: { dmPolicy: 'everyone', chatDisabled: false } })
  })

  it('refuses an unknown policy, a rate-limited write, and a non-staff disable', async () => {
    assert.deepEqual(decideDmPolicyWrite('friends'), { ok: false, reason: 'refused' })
    assert.deepEqual(decideDmPolicyWrite(7), { ok: false, reason: 'refused' })
    const mem = createChatMemory({ now: clock(), consume: async () => false })
    const bad = await mem.setDmPolicy({ actorUserId: 'b', dmPolicy: 'friends' })
    assert.deepEqual(bad, { ok: false, reason: 'refused' })
    const limited = await mem.setDmPolicy({ actorUserId: 'b', dmPolicy: 'nobody' })
    assert.deepEqual(limited, { ok: false, reason: 'rate_limited' })
    assert.equal(mem.prefs('b'), null)

    const member = await mem.setChatDisabled({ userId: 'b', disabled: true })
    assert.deepEqual(member, { ok: false, reason: 'refused' })
    const stranger = await mem.setChatDisabled({
      userId: 'nobody',
      disabled: true,
      isAppAdmin: true,
    })
    assert.deepEqual(stranger, { ok: false, reason: 'refused' })
    const list = await mem.listChatDisabled({ userIds: ['b'] })
    assert.deepEqual(list, { ok: false, reason: 'refused' })
    assert.equal(mem.prefs('b'), null)
  })
})

describe('chat reports', () => {
  async function reportable(opts?: Parameters<typeof createChatMemory>[0]) {
    const mem = createChatMemory({ now: clock(), ...opts })
    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(opened.ok, true)
    if (!opened.ok) throw new Error('open failed')
    const sent = await mem.sendMessage({
      actorUserId: 'b',
      conversationId: opened.conversation.id,
      body: 'rude',
      clientKey: 'k-rude',
    })
    if (!sent.ok) throw new Error('send failed')
    return { mem, messageId: sent.message.id }
  }

  it('stores the chosen reason and refuses a second open report without writing', async () => {
    const { mem, messageId } = await reportable()
    const first = await mem.reportMessage({ actorUserId: 'a', messageId, reason: 'harassment' })
    assert.equal(first.ok, true)
    if (!first.ok) return
    assert.equal(first.report.reason, 'harassment')
    const second = await mem.reportMessage({ actorUserId: 'a', messageId, reason: 'spam' })
    assert.deepEqual(second, { ok: false, reason: 'refused' })
    assert.equal(mem.reportCount(), 1)

    await mem.resolveChatReport({ reportId: first.report.id, status: 'resolved', isAppAdmin: true })
    const afterResolve = await mem.reportMessage({ actorUserId: 'a', messageId, reason: 'spam' })
    assert.equal(afterResolve.ok, true)
    assert.equal(mem.reportCount(), 2)
  })

  it('refuses a free-text or oversized reason and a rate-limited reporter', async () => {
    assert.deepEqual(decideReportReason('x'.repeat(CHAT_REPORT_REASON_MAX + 1)), {
      ok: false,
      reason: 'refused',
    })
    assert.deepEqual(decideReportReason('Spam'), { ok: true, reason: 'spam' })
    const { mem, messageId } = await reportable()
    const free = await mem.reportMessage({
      actorUserId: 'a',
      messageId,
      reason: 'I just do not like them',
    })
    assert.deepEqual(free, { ok: false, reason: 'refused' })
    assert.equal(mem.reportCount(), 0)

    const keys: string[] = []
    const limited = await reportable({
      consume: async (key) => {
        keys.push(key)
        return !key.startsWith('chat-report:')
      },
    })
    const refused = await limited.mem.reportMessage({
      actorUserId: 'a',
      messageId: limited.messageId,
      reason: 'spam',
    })
    assert.deepEqual(refused, { ok: false, reason: 'rate_limited' })
    assert.equal(limited.mem.reportCount(), 0)
    assert.ok(keys.includes('chat-report:a'))
  })
})

describe('chat message paging', () => {
  it('returns the newest page with hasMore and pages back to the window start', async () => {
    const mem = createChatMemory({ now: clock() })
    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(opened.ok, true)
    if (!opened.ok) return
    for (let n = 1; n <= 7; n += 1) {
      await mem.sendMessage({
        actorUserId: 'a',
        conversationId: opened.conversation.id,
        body: `m${n}`,
        clientKey: `k${n}`,
      })
    }
    const latest = await mem.listMessages({
      actorUserId: 'b',
      conversationId: opened.conversation.id,
      limit: 3,
    })
    assert.equal(latest.ok, true)
    if (!latest.ok) return
    assert.deepEqual(latest.messages.map((row) => row.seq), [5, 6, 7])
    assert.equal(latest.hasMore, true)
    const older = await mem.listMessages({
      actorUserId: 'b',
      conversationId: opened.conversation.id,
      limit: 3,
      beforeSeq: 5,
    })
    assert.equal(older.ok, true)
    if (!older.ok) return
    assert.deepEqual(older.messages.map((row) => row.seq), [2, 3, 4])
    mem.setFirstVisibleSeq(opened.conversation.id, 'b', 3)
    const windowed = await mem.listMessages({
      actorUserId: 'b',
      conversationId: opened.conversation.id,
      limit: 3,
      beforeSeq: 5,
    })
    assert.equal(windowed.ok, true)
    if (!windowed.ok) return
    assert.deepEqual(windowed.messages.map((row) => row.seq), [3, 4])
    assert.equal(windowed.hasMore, false)
  })

  it('clamps the page size and keeps a stranger out', async () => {
    assert.equal(clampMessagePageLimit(undefined), CHAT_MESSAGE_PAGE_DEFAULT)
    assert.equal(clampMessagePageLimit(10_000), CHAT_MESSAGE_PAGE_MAX)
    assert.equal(clampMessagePageLimit(0), 1)
    const mem = createChatMemory({ now: clock() })
    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(opened.ok, true)
    if (!opened.ok) return
    const stranger = await mem.listMessages({
      actorUserId: 'c',
      conversationId: opened.conversation.id,
      beforeSeq: 10,
    })
    assert.deepEqual(stranger, { ok: false, reason: 'not_member' })
  })
})

describe('chat tombstone by sender', () => {
  it('lets an active sender remove their message', async () => {
    const mem = createChatMemory({ now: clock() })
    const created = await mem.createGroup({ actorUserId: 'a', title: 'T' })
    if (!created.ok) throw new Error('create failed')
    await mem.addGroupMember({ actorUserId: 'a', conversationId: created.conversation.id, userId: 'b' })
    const sent = await mem.sendMessage({
      actorUserId: 'b',
      conversationId: created.conversation.id,
      body: 'oops',
      clientKey: 'k-oops',
    })
    if (!sent.ok) throw new Error('send failed')
    const removed = await mem.tombstoneMessage({ actorUserId: 'b', messageId: sent.message.id })
    assert.equal(removed.ok, true)
    assert.notEqual(mem.message(sent.message.id)?.deletedAt, null)
  })

  it('refuses a sender who left the conversation', async () => {
    const mem = createChatMemory({ now: clock() })
    const created = await mem.createGroup({ actorUserId: 'a', title: 'T' })
    if (!created.ok) throw new Error('create failed')
    await mem.addGroupMember({ actorUserId: 'a', conversationId: created.conversation.id, userId: 'b' })
    const sent = await mem.sendMessage({
      actorUserId: 'b',
      conversationId: created.conversation.id,
      body: 'keep',
      clientKey: 'k-keep',
    })
    if (!sent.ok) throw new Error('send failed')
    const left = await mem.leaveGroup({ actorUserId: 'b', conversationId: created.conversation.id })
    assert.equal(left.ok, true)
    const refused = await mem.tombstoneMessage({ actorUserId: 'b', messageId: sent.message.id })
    assert.equal(refused.ok, false)
    assert.equal(mem.message(sent.message.id)?.deletedAt, null)
    assert.equal(mem.message(sent.message.id)?.body, 'keep')
    assert.deepEqual(
      decideTombstone({ isSender: true, isStaff: false, hasOpenReport: false, senderActive: false }),
      { ok: false, reason: 'refused' },
    )
  })
})

describe('chat missing-table check', () => {
  it('matches only an undefined sf_chat_* relation', () => {
    assert.equal(isMissingChatTableError(new Error('relation "sf_chat_attachments" does not exist')), true)
    assert.equal(
      isMissingChatTableError(
        Object.assign(new Error('Failed query'), {
          cause: Object.assign(new Error('relation "sf_chat_messages" does not exist'), {
            code: '42P01',
          }),
        }),
      ),
      true,
    )
  })

  it('does not swallow other relation or column errors', () => {
    assert.equal(isMissingChatTableError(new Error('relation "sf_media_assets" does not exist')), false)
    assert.equal(isMissingChatTableError(new Error('column "x" of relation "sf_chat_messages" does not exist')), false)
    assert.equal(isMissingChatTableError(new Error('permission denied for relation sf_chat_members')), false)
    assert.equal(isMissingChatTableError(new Error('connection terminated')), false)
  })
})

describe('chat draft sweep race', () => {
  it('deletes an old unbound draft and keeps one that binds while the sweep waits', async () => {
    const old = new Date(Date.UTC(2026, 11, 18))
    const now = new Date(Date.UTC(2026, 11, 20))
    const mem = createChatMemory({ now: () => now })
    mem.recordDraft('a', 'stale', { createdAt: old })
    mem.recordDraft('a', 'racing', { createdAt: old })
    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    if (!opened.ok) throw new Error('open failed')

    // Send holds the bind lock on its second draft lookup (inside the transaction).
    const release = mem.holdDraftLookup(2)
    const sending = mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: '',
      clientKey: 'k-race',
      mediaIds: ['racing'],
    })
    await new Promise((resolve) => setImmediate(resolve))
    const sweeping = mem.sweepDrafts(now)
    await new Promise((resolve) => setImmediate(resolve))
    release()
    const [sent, swept] = await Promise.all([sending, sweeping])
    assert.equal(sent.ok, true)
    assert.equal(swept.deleted, 1)
    assert.equal(mem.hasDraft('stale'), false)
    assert.equal(mem.hasDraft('racing'), true)
    assert.equal(mem.attachmentCount(), 1)
  })

  it('refuses a send whose draft the sweep deleted while it waited, without writing', async () => {
    const old = new Date(Date.UTC(2026, 11, 18))
    const now = new Date(Date.UTC(2026, 11, 20))
    const mem = createChatMemory({ now: () => now })
    mem.recordDraft('a', 'doomed', { createdAt: old })
    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    if (!opened.ok) throw new Error('open failed')

    let unblock: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      unblock = resolve
    })
    const sweeping = mem.sweepDrafts(now, async (mediaId) => {
      await gate
      mem.dropDraft(mediaId)
    })
    await new Promise((resolve) => setImmediate(resolve))
    const sending = mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: '',
      clientKey: 'k-doomed',
      mediaIds: ['doomed'],
    })
    await new Promise((resolve) => setImmediate(resolve))
    unblock()
    const [swept, sent] = await Promise.all([sweeping, sending])
    assert.equal(swept.deleted, 1)
    assert.deepEqual(sent, { ok: false, reason: 'refused' })
    assert.equal(mem.messageCount(), 0)
    assert.equal(mem.attachmentCount(), 0)
    assert.equal(mem.conversation(opened.conversation.id)?.lastSeq, 0)
  })
})

describe('chat audit follow-up', () => {
  it('refuses a DM or group add when the other account is gone', async () => {
    const mem = createChatMemory({
      now: clock(),
      userExists: async (userId) => userId !== 'gone',
    })
    const dm = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'gone' })
    assert.deepEqual(dm, { ok: false, reason: 'refused' })
    const created = await mem.createGroup({ actorUserId: 'a', title: 'Ops' })
    assert.equal(created.ok, true)
    if (!created.ok) return
    const added = await mem.addGroupMember({
      actorUserId: 'a',
      conversationId: created.conversation.id,
      userId: 'gone',
    })
    assert.deepEqual(added, { ok: false, reason: 'refused' })
  })

  it('deletes a tombstoned attachment and keeps the sender on a resolved report', async () => {
    const mem = createChatMemory({ now: clock() })
    mem.recordDraft('a', 'pic')
    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(opened.ok, true)
    if (!opened.ok) return
    const sent = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: '',
      clientKey: 'k-pic',
      mediaIds: ['pic'],
    })
    assert.equal(sent.ok, true)
    if (!sent.ok) return
    assert.equal(mem.hasDraft('pic'), true)
    const reported = await mem.reportMessage({
      actorUserId: 'b',
      messageId: sent.message.id,
      reason: 'spam',
    })
    assert.equal(reported.ok, true)
    if (!reported.ok) return
    assert.equal(reported.report.senderId, 'a')
    await mem.resolveChatReport({
      reportId: reported.report.id,
      status: 'resolved',
      isAppAdmin: true,
    })
    assert.equal(mem.report(reported.report.id)?.senderId, 'a')
    assert.equal(mem.report(reported.report.id)?.snapshot, '[]')
    const removed = await mem.tombstoneMessage({
      actorUserId: 'a',
      messageId: sent.message.id,
    })
    assert.equal(removed.ok, true)
    assert.equal(mem.hasDraft('pic'), false)
    const inbox = await mem.listInbox({ actorUserId: 'b' })
    assert.equal(inbox.ok, true)
    if (!inbox.ok) return
    assert.equal('lastSeq' in (inbox.rows[0] ?? {}), false)
  })

  it('pages the report queue', async () => {
    const mem = createChatMemory({ now: clock() })
    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(opened.ok, true)
    if (!opened.ok) return
    for (const n of [1, 2, 3]) {
      const sent = await mem.sendMessage({
        actorUserId: 'a',
        conversationId: opened.conversation.id,
        body: `m${n}`,
        clientKey: `k-${n}`,
      })
      assert.equal(sent.ok, true)
      if (!sent.ok) return
      const reported = await mem.reportMessage({
        actorUserId: 'b',
        messageId: sent.message.id,
        reason: 'spam',
      })
      assert.equal(reported.ok, true)
    }
    const page = await mem.listChatReports({ isAppAdmin: true, limit: 2 })
    assert.equal(page.ok, true)
    if (!page.ok) return
    assert.equal(page.reports.length, 2)
  })
})
