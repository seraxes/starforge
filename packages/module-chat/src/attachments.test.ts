import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { createChatMemory } from './memory'
import {
  chatDraftContextDeniesServe,
  chatDraftIdsStillUnbound,
  decideChatDraftMediaServe,
  decideAttachment,
  decideChatImageAttachment,
  decideChatMediaServe,
  decideSend,
  unboundChatDraftIds,
} from './rules'

describe('chat images', () => {
  it('serves a bound image to a member in the window and stores an empty-body image send', async () => {
    assert.deepEqual(
      decideChatMediaServe({
        bound: true,
        viewerUserId: 'a',
        member: true,
        tombstoned: false,
        seq: 2,
        firstVisibleSeq: 1,
      }),
      { bound: true, allow: true },
    )
    assert.equal(decideSend({ member: true, body: '', attachmentCount: 1 }).ok, true)

    const mem = createChatMemory({
      now: () => new Date('2026-12-20T02:00:00.000Z'),
    })
    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(opened.ok, true)
    if (!opened.ok) return

    mem.recordDraft('a', 'media-1')
    const sent = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: '   ',
      clientKey: 'k-img',
      mediaIds: ['media-1'],
    })
    assert.equal(sent.ok, true)
    if (!sent.ok) return
    assert.equal(sent.message.body, '')
    assert.equal(mem.messageCount(), 1)
    assert.equal(mem.attachmentCount(), 1)
    assert.equal(mem.attachmentsFor(sent.message.id).length, 1)
    assert.equal(mem.attachmentsFor(sent.message.id)[0]?.mediaId, 'media-1')

    const served = await mem.decideChatMediaServeAccess({
      mediaId: 'media-1',
      viewerUserId: 'b',
    })
    assert.deepEqual(served, { bound: true, allow: true })

    const listed = await mem.listMessages({
      actorUserId: 'b',
      conversationId: opened.conversation.id,
    })
    assert.equal(listed.ok, true)
    if (!listed.ok) return
    assert.equal(listed.messages[0]?.attachments.length, 1)
  })

  it('denies a non-member, a seq below firstVisibleSeq, a tombstone, and a fifth image', async () => {
    assert.deepEqual(
      decideChatMediaServe({
        bound: true,
        viewerUserId: 'c',
        member: false,
        tombstoned: false,
        seq: 1,
        firstVisibleSeq: 1,
      }),
      { bound: true, allow: false },
    )
    assert.deepEqual(
      decideChatMediaServe({
        bound: true,
        viewerUserId: 'b',
        member: true,
        tombstoned: false,
        seq: 1,
        firstVisibleSeq: 2,
      }),
      { bound: true, allow: false },
    )
    assert.deepEqual(
      decideChatMediaServe({
        bound: true,
        viewerUserId: 'a',
        member: true,
        tombstoned: true,
        seq: 1,
        firstVisibleSeq: 1,
      }),
      { bound: true, allow: false },
    )
    assert.deepEqual(decideChatImageAttachment({ count: 4, mime: 'image/png', name: 'e.png' }), {
      ok: false,
      reason: 'cap',
    })

    const mem = createChatMemory({
      now: () => new Date('2026-12-20T03:00:00.000Z'),
    })
    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(opened.ok, true)
    if (!opened.ok) return

    mem.recordDraft('a', 'media-keep')
    const kept = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: '',
      clientKey: 'k-keep',
      mediaIds: ['media-keep'],
    })
    assert.equal(kept.ok, true)
    if (!kept.ok) return

    const stranger = await mem.decideChatMediaServeAccess({
      mediaId: 'media-keep',
      viewerUserId: 'c',
    })
    assert.deepEqual(stranger, { bound: true, allow: false })

    mem.setFirstVisibleSeq(opened.conversation.id, 'b', 2)
    const hidden = await mem.decideChatMediaServeAccess({
      mediaId: 'media-keep',
      viewerUserId: 'b',
    })
    assert.deepEqual(hidden, { bound: true, allow: false })

    mem.setFirstVisibleSeq(opened.conversation.id, 'b', 1)
    await mem.tombstoneMessage({ actorUserId: 'a', messageId: kept.message.id })
    const tombstoned = await mem.decideChatMediaServeAccess({
      mediaId: 'media-keep',
      viewerUserId: 'b',
    })
    assert.deepEqual(tombstoned, { bound: true, allow: false })

    for (const id of ['m1', 'm2', 'm3', 'm4', 'm5']) {
      mem.recordDraft('a', id)
    }
    const fifth = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: 'too many',
      clientKey: 'k-five',
      mediaIds: ['m1', 'm2', 'm3', 'm4', 'm5'],
    })
    assert.deepEqual(fifth, { ok: false, reason: 'refused' })
    assert.equal(mem.messageCount(), 1)
    assert.equal(mem.attachmentCount(), 1)
    assert.equal(mem.conversation(opened.conversation.id)?.lastSeq, 1)

    const unbound = await mem.decideChatMediaServeAccess({
      mediaId: 'not-chat',
      viewerUserId: 'a',
    })
    assert.deepEqual(unbound, { bound: false })

    mem.recordDraft('a', 'media-keep')
    const rebound = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: 'again',
      clientKey: 'k-rebind',
      mediaIds: ['media-keep'],
    })
    assert.deepEqual(rebound, { ok: false, reason: 'refused' })
    assert.equal(mem.messageCount(), 1)
    assert.equal(mem.attachmentCount(), 1)

    const stale = unboundChatDraftIds(
      [
        { mediaId: 'old', createdAt: new Date('2026-12-18T00:00:00.000Z') },
        { mediaId: 'fresh', createdAt: new Date('2026-12-20T02:00:00.000Z') },
        { mediaId: 'bound', createdAt: new Date('2026-12-18T00:00:00.000Z') },
      ],
      new Set(['bound']),
      new Date('2026-12-20T03:00:00.000Z'),
    )
    assert.deepEqual(stale, ['old'])
  })

  it('serves an unbound chat-draft to the uploader and keeps a bound image member-window only', async () => {
    assert.deepEqual(
      decideChatDraftMediaServe({
        chatEnabled: true,
        ownerUserId: 'a',
        viewerUserId: 'a',
      }),
      { bound: true, allow: true },
    )

    const mem = createChatMemory({
      now: () => new Date('2026-12-20T04:00:00.000Z'),
    })
    mem.recordDraft('a', 'draft-1')
    const draft = await mem.decideChatMediaServeAccess({
      mediaId: 'draft-1',
      viewerUserId: 'a',
    })
    assert.deepEqual(draft, { bound: true, allow: true })

    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(opened.ok, true)
    if (!opened.ok) return
    const sent = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: '',
      clientKey: 'k-bound-draft',
      mediaIds: ['draft-1'],
    })
    assert.equal(sent.ok, true)
    const bound = await mem.decideChatMediaServeAccess({
      mediaId: 'draft-1',
      viewerUserId: 'b',
    })
    assert.deepEqual(bound, { bound: true, allow: true })
  })

  it('denies another member and a guest on a chat-draft, refuses a second bind, and leaves a draft bound after the first sweep check', async () => {
    assert.deepEqual(
      decideChatDraftMediaServe({
        chatEnabled: true,
        ownerUserId: 'a',
        viewerUserId: 'b',
      }),
      { bound: true, allow: false },
    )
    assert.deepEqual(
      decideChatDraftMediaServe({
        chatEnabled: true,
        ownerUserId: 'a',
        viewerUserId: null,
      }),
      { bound: true, allow: false },
    )
    assert.deepEqual(
      decideChatDraftMediaServe({
        chatEnabled: false,
        ownerUserId: 'a',
        viewerUserId: 'a',
      }),
      { bound: true, allow: false },
    )
    assert.equal(chatDraftContextDeniesServe('chat-draft'), true)
    assert.equal(chatDraftContextDeniesServe('profile-avatar'), false)

    const mem = createChatMemory({
      now: () => new Date('2026-12-20T05:00:00.000Z'),
    })
    mem.recordDraft('a', 'draft-secret')
    const stranger = await mem.decideChatMediaServeAccess({
      mediaId: 'draft-secret',
      viewerUserId: 'b',
    })
    assert.deepEqual(stranger, { bound: true, allow: false })
    const guest = await mem.decideChatMediaServeAccess({
      mediaId: 'draft-secret',
      viewerUserId: null,
    })
    assert.deepEqual(guest, { bound: true, allow: false })

    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(opened.ok, true)
    if (!opened.ok) return
    const first = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: '',
      clientKey: 'k-first-bind',
      mediaIds: ['draft-secret'],
    })
    assert.equal(first.ok, true)
    const second = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: '',
      clientKey: 'k-second-bind',
      mediaIds: ['draft-secret'],
    })
    assert.deepEqual(second, { ok: false, reason: 'refused' })
    assert.equal(mem.messageCount(), 1)
    assert.equal(mem.attachmentCount(), 1)

    const firstCheck = unboundChatDraftIds(
      [{ mediaId: 'late-bind', createdAt: new Date('2026-12-18T00:00:00.000Z') }],
      new Set(),
      new Date('2026-12-20T05:00:00.000Z'),
    )
    assert.deepEqual(firstCheck, ['late-bind'])
    const afterBind = chatDraftIdsStillUnbound(firstCheck, new Set(['late-bind']))
    assert.deepEqual(afterBind, [])
  })

  it('binds a PDF and serves it to a member in the window', async () => {
    assert.equal(
      decideAttachment({ count: 0, mime: 'application/pdf', name: 'note.pdf' }).ok,
      true,
    )
    assert.equal(decideSend({ member: true, body: '', attachmentCount: 1 }).ok, true)

    const mem = createChatMemory({
      now: () => new Date('2026-12-20T06:00:00.000Z'),
    })
    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(opened.ok, true)
    if (!opened.ok) return

    mem.recordDraft('a', 'pdf-1', {
      mime: 'application/pdf',
      byteSize: 24,
      name: 'note.pdf',
    })
    const sent = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: '',
      clientKey: 'k-pdf',
      mediaIds: ['pdf-1'],
    })
    assert.equal(sent.ok, true)
    if (!sent.ok) return
    assert.equal(sent.message.body, '')
    assert.equal(mem.attachmentCount(), 1)
    assert.equal(mem.attachmentsFor(sent.message.id)[0]?.mime, 'application/pdf')

    const served = await mem.decideChatMediaServeAccess({
      mediaId: 'pdf-1',
      viewerUserId: 'b',
    })
    assert.deepEqual(served, { bound: true, allow: true })
  })

  it('refuses a DOCX or SVG bind and does not write', async () => {
    assert.equal(
      decideAttachment({
        count: 0,
        mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        name: 'note.docx',
      }).ok,
      false,
    )
    assert.equal(
      decideAttachment({ count: 0, mime: 'image/svg+xml', name: 'icon.svg' }).ok,
      false,
    )

    const mem = createChatMemory({
      now: () => new Date('2026-12-20T07:00:00.000Z'),
    })
    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(opened.ok, true)
    if (!opened.ok) return

    mem.recordDraft('a', 'docx-1', {
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      byteSize: 24,
      name: 'note.docx',
    })
    const docx = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: 'no',
      clientKey: 'k-docx',
      mediaIds: ['docx-1'],
    })
    assert.deepEqual(docx, { ok: false, reason: 'refused' })

    mem.recordDraft('a', 'svg-1', {
      mime: 'image/svg+xml',
      byteSize: 24,
      name: 'icon.svg',
    })
    const svg = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: 'no',
      clientKey: 'k-svg',
      mediaIds: ['svg-1'],
    })
    assert.deepEqual(svg, { ok: false, reason: 'refused' })
    assert.equal(mem.messageCount(), 0)
    assert.equal(mem.attachmentCount(), 0)
  })
})
