'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'

import { connectRealtime } from '@/core/realtime/client'
import { MemberMediaPicker } from '@/modules/media/api'
import { EmojiInsertButton } from '@/modules/rich-editor/api'
import {
  CHAT_DM_POLICIES,
  CHAT_REPORT_REASONS,
  dmSeen,
  latestOwnSeq,
  needsHistoryFetch,
  sendAttemptKey,
  sendAttemptSignature,
  showsPerMessageSeen,
  type ChatReportReason,
  type ChatSendAttempt,
  type DmPolicy,
} from '@/modules/chat/api'

import {
  addChatGroupMemberAction,
  createChatGroupAction,
  leaveChatGroupAction,
  listChatDraftImagesAction,
  loadInboxAction,
  loadOwnChatPrefsAction,
  loadThreadAction,
  markReadAction,
  openChatDmAction,
  removeChatGroupMemberAction,
  renameChatGroupAction,
  reportChatMessageAction,
  searchChatPeopleAction,
  sendChatMessageAction,
  setDmPolicyAction,
  tombstoneChatMessageAction,
  uploadChatDocumentAction,
} from '../actions'
import type {
  ChatInboxItemView,
  ChatLabels,
  ChatPersonHit,
  ChatThreadView,
} from '../view'

type Props = {
  locale: string
  actorUserId: string
  inboxHref: string
  emojiEnabled: boolean
  mediaEnabled: boolean
  labels: ChatLabels
  initialInbox: ChatInboxItemView[]
  initialThread: ChatThreadView | null
  startError: 'refused' | 'rate_limited' | null
}

type DraftAttach = {
  id: string
  name: string
  mime: string
}

const CHAT_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
])

function isChatImageAttachment(mime: string): boolean {
  const value = (mime || '').trim().toLowerCase()
  if (!value) return true
  return CHAT_IMAGE_MIME.has(value)
}

function isRefusedChatDocument(file: File): boolean {
  const name = (file.name || '').toLowerCase()
  const mime = (file.type || '').toLowerCase()
  if (name.endsWith('.docx') || name.endsWith('.doc') || name.endsWith('.svg')) {
    return true
  }
  if (
    mime === 'application/msword' ||
    mime ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mime === 'image/svg+xml'
  ) {
    return true
  }
  return false
}

/** Keep older pages the member already loaded when the latest page refetches. */
function mergeLatestPage(prev: ChatThreadView | null, next: ChatThreadView): ChatThreadView {
  if (!prev || prev.conversationId !== next.conversationId) return next
  const first = next.messages[0]?.seq
  if (first == null) return next
  const older = prev.messages.filter((row) => row.seq < first)
  if (older.length === 0) return next
  return { ...next, messages: [...older, ...next.messages], hasMore: prev.hasMore }
}

function mintClientKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `k-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function formatWhen(value: string | null, locale: string): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString(locale)
}

export function ChatApp({
  locale,
  actorUserId,
  inboxHref,
  emojiEnabled,
  mediaEnabled,
  labels,
  initialInbox,
  initialThread,
  startError,
}: Props) {
  const [inbox, setInbox] = useState(initialInbox)
  const [thread, setThread] = useState(initialThread)
  const [draft, setDraft] = useState('')
  const [draftFiles, setDraftFiles] = useState<DraftAttach[]>([])
  const [draftMediaId, setDraftMediaId] = useState('')
  const [attachError, setAttachError] = useState(false)
  const documentRef = useRef<HTMLInputElement | null>(null)
  const mediaIds = draftFiles.map((row) => row.id)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<ChatPersonHit[]>([])
  const [searching, setSearching] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<'refused' | 'rate_limited' | null>(startError)
  const [failCopy, setFailCopy] = useState<'send' | 'action'>('send')
  const [groupTitle, setGroupTitle] = useState('')
  const [renameTitle, setRenameTitle] = useState(initialThread?.title ?? '')
  const [addQuery, setAddQuery] = useState('')
  const [addHits, setAddHits] = useState<ChatPersonHit[]>([])
  const [addSearching, setAddSearching] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const sendAttemptRef = useRef<ChatSendAttempt | null>(null)
  const [reportingId, setReportingId] = useState<string | null>(null)
  const [reportReason, setReportReason] = useState<ChatReportReason>('spam')
  const [reportSent, setReportSent] = useState(false)
  const [dmPolicy, setDmPolicy] = useState<DmPolicy | null>(null)
  const [dmPolicySaved, setDmPolicySaved] = useState(false)
  const openId = thread?.conversationId ?? null
  const lastSeqRef = useRef(thread?.lastSeq ?? 0)

  const refetchInbox = useCallback(async () => {
    const result = await loadInboxAction(locale)
    if (result.ok) setInbox(result.rows)
  }, [locale])

  const refetchThread = useCallback(async (conversationId: string) => {
    const result = await loadThreadAction(conversationId)
    if (!result.ok) return
    setThread((prev) => mergeLatestPage(prev, result.thread))
    await markReadAction(conversationId, result.thread.lastSeq)
    await refetchInbox()
  }, [refetchInbox])

  useEffect(() => {
    let live = true
    void loadOwnChatPrefsAction().then((result) => {
      if (live && result.ok) setDmPolicy(result.dmPolicy)
    })
    return () => {
      live = false
    }
  }, [])

  async function loadEarlier() {
    if (!thread || pending || !thread.hasMore) return
    const beforeSeq = thread.messages[0]?.seq
    if (beforeSeq == null) return
    setPending(true)
    const result = await loadThreadAction(thread.conversationId, { beforeSeq })
    setPending(false)
    if (!result.ok) return
    setThread((prev) => {
      if (!prev || prev.conversationId !== result.thread.conversationId) return prev
      const known = new Set(prev.messages.map((row) => row.id))
      const older = result.thread.messages.filter((row) => !known.has(row.id))
      return { ...prev, messages: [...older, ...prev.messages], hasMore: result.thread.hasMore }
    })
  }

  async function saveDmPolicy() {
    if (!dmPolicy || pending) return
    setPending(true)
    setError(null)
    setFailCopy('action')
    setDmPolicySaved(false)
    const result = await setDmPolicyAction(dmPolicy)
    setPending(false)
    if (!result.ok) {
      setError(result.reason === 'rate_limited' ? 'rate_limited' : 'refused')
      return
    }
    setDmPolicy(result.dmPolicy)
    setDmPolicySaved(true)
  }

  useEffect(() => {
    lastSeqRef.current = thread?.lastSeq ?? 0
  }, [thread?.lastSeq])

  useEffect(() => {
    setRenameTitle(thread?.title ?? '')
    setAddQuery('')
    setAddHits([])
  }, [thread?.conversationId, thread?.title])

  useEffect(() => {
    if (!openId) return
    void markReadAction(openId, thread?.lastSeq).then(() => refetchInbox())
  }, [openId, thread?.lastSeq, refetchInbox])

  useEffect(() => {
    const handle = connectRealtime({
      channels: [`user:${actorUserId}`],
      onOpen: () => {
        void refetchInbox()
        if (openId) void refetchThread(openId)
      },
      onEvent: (event) => {
        if (event.type !== 'chat.message') return
        const payload = event.payload
        const conversationId =
          typeof payload.conversationId === 'string' ? payload.conversationId : ''
        const seq = typeof payload.seq === 'number' ? payload.seq : 0
        void refetchInbox()
        if (!openId || conversationId !== openId) return
        if (needsHistoryFetch(lastSeqRef.current, seq) || seq > lastSeqRef.current) {
          void refetchThread(openId)
        }
      },
    })
    return () => handle.close()
  }, [actorUserId, openId, refetchInbox, refetchThread])

  useEffect(() => {
    function onFocus() {
      void refetchInbox()
      if (openId) void refetchThread(openId)
    }
    function onVisible() {
      if (document.visibilityState === 'visible') onFocus()
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [openId, refetchInbox, refetchThread])

  useEffect(() => {
    const q = query.trim()
    if (!q) return
    const timer = window.setTimeout(() => {
      setSearching(true)
      void searchChatPeopleAction(q).then((result) => {
        setSearching(false)
        if (result.ok) setHits(result.hits)
      })
    }, 200)
    return () => window.clearTimeout(timer)
  }, [query])

  useEffect(() => {
    const q = addQuery.trim()
    if (!q) return
    const timer = window.setTimeout(() => {
      setAddSearching(true)
      void searchChatPeopleAction(q).then((result) => {
        setAddSearching(false)
        if (result.ok) setAddHits(result.hits)
      })
    }, 200)
    return () => window.clearTimeout(timer)
  }, [addQuery])

  const seen = useMemo(() => {
    if (!thread || !showsPerMessageSeen(thread.kind)) return false
    const latest = latestOwnSeq(
      thread.messages.map((row) => ({
        seq: row.seq,
        senderId: row.senderId,
        deletedAt: row.deleted ? row.createdAt : null,
      })),
      actorUserId,
    )
    return dmSeen({
      kind: thread.kind,
      latestOwnSeq: latest,
      otherLastReadSeq: thread.otherLastReadSeq ?? 0,
    })
  }, [actorUserId, thread])

  const latestOwn = thread
    ? latestOwnSeq(
        thread.messages.map((row) => ({
          seq: row.seq,
          senderId: row.senderId,
          deletedAt: row.deleted ? row.createdAt : null,
        })),
        actorUserId,
      )
    : null

  async function tombstoneOwn(messageId: string) {
    if (!openId || pending) return
    setPending(true)
    setError(null)
    const result = await tombstoneChatMessageAction(messageId)
    setPending(false)
    if (!result.ok) {
      setError(result.reason === 'rate_limited' ? 'rate_limited' : 'refused')
      return
    }
    await refetchThread(openId)
  }

  function startReport(messageId: string) {
    setReportingId(messageId)
    setReportReason('spam')
    setReportSent(false)
  }

  async function submitReport() {
    if (!openId || pending || !reportingId) return
    setPending(true)
    setError(null)
    setFailCopy('action')
    const result = await reportChatMessageAction(reportingId, reportReason)
    setPending(false)
    if (!result.ok) {
      setError(result.reason === 'rate_limited' ? 'rate_limited' : 'refused')
      return
    }
    setReportingId(null)
    setReportSent(true)
  }

  async function send() {
    if (!thread || pending || thread.closed) return
    const body = draft.trim()
    if (!body && mediaIds.length === 0) return
    const attempt = sendAttemptKey(
      sendAttemptRef.current,
      sendAttemptSignature(thread.conversationId, body, mediaIds),
      () => mintClientKey(),
    )
    sendAttemptRef.current = attempt
    setPending(true)
    setError(null)
    setFailCopy('send')
    let result: Awaited<ReturnType<typeof sendChatMessageAction>>
    try {
      result = await sendChatMessageAction({
        conversationId: thread.conversationId,
        body,
        clientKey: attempt.key,
        mediaIds,
      })
    } catch {
      setPending(false)
      setError('refused')
      return
    }
    setPending(false)
    if (!result.ok) {
      setError(result.reason === 'rate_limited' ? 'rate_limited' : 'refused')
      return
    }
    sendAttemptRef.current = null
    setDraft('')
    setDraftFiles([])
    setDraftMediaId('')
    setAttachError(false)
    await refetchThread(thread.conversationId)
  }

  function addMedia(mediaId: string) {
    const id = mediaId.trim()
    if (!id) return
    setDraftFiles((current) => {
      if (current.some((row) => row.id === id) || current.length >= 4) return current
      return [...current, { id, name: '', mime: 'image/png' }]
    })
    setDraftMediaId('')
    setAttachError(false)
  }

  async function addDocument(file: File | undefined) {
    if (!file || pending) return
    if (draftFiles.length >= 4) return
    if (isRefusedChatDocument(file)) {
      setAttachError(true)
      if (documentRef.current) documentRef.current.value = ''
      return
    }
    setPending(true)
    setAttachError(false)
    setError(null)
    const formData = new FormData()
    formData.set('file', file)
    const result = await uploadChatDocumentAction(formData)
    setPending(false)
    if (documentRef.current) documentRef.current.value = ''
    if (!result.ok) {
      setAttachError(true)
      return
    }
    setDraftFiles((current) => {
      if (current.some((row) => row.id === result.mediaId) || current.length >= 4) {
        return current
      }
      return [
        ...current,
        { id: result.mediaId, name: result.name, mime: result.mime },
      ]
    })
  }

  async function startWith(userId: string) {
    setPending(true)
    setError(null)
    setFailCopy('send')
    const result = await openChatDmAction(userId)
    setPending(false)
    if (!result.ok) {
      setError(result.reason === 'rate_limited' ? 'rate_limited' : 'refused')
      return
    }
    setQuery('')
    setHits([])
    window.location.assign(`${inboxHref}/${result.conversationId}`)
  }

  async function createGroup() {
    const title = groupTitle.trim()
    if (!title || pending) return
    setPending(true)
    setError(null)
    setFailCopy('action')
    const result = await createChatGroupAction(title)
    setPending(false)
    if (!result.ok) {
      setError(result.reason === 'rate_limited' ? 'rate_limited' : 'refused')
      return
    }
    setGroupTitle('')
    window.location.assign(`${inboxHref}/${result.conversationId}`)
  }

  async function renameOpenGroup() {
    if (!thread || pending) return
    setPending(true)
    setError(null)
    setFailCopy('action')
    const result = await renameChatGroupAction(thread.conversationId, renameTitle)
    setPending(false)
    if (!result.ok) {
      setError(result.reason === 'rate_limited' ? 'rate_limited' : 'refused')
      return
    }
    await refetchThread(thread.conversationId)
  }

  async function addMember(userId: string) {
    if (!thread || pending) return
    setPending(true)
    setError(null)
    setFailCopy('action')
    const result = await addChatGroupMemberAction(thread.conversationId, userId)
    setPending(false)
    if (!result.ok) {
      setError(result.reason === 'rate_limited' ? 'rate_limited' : 'refused')
      return
    }
    setAddQuery('')
    setAddHits([])
    await refetchThread(thread.conversationId)
  }

  async function removeMember(userId: string) {
    if (!thread || pending) return
    setPending(true)
    setError(null)
    setFailCopy('action')
    const result = await removeChatGroupMemberAction(thread.conversationId, userId)
    setPending(false)
    if (!result.ok) {
      setError(result.reason === 'rate_limited' ? 'rate_limited' : 'refused')
      return
    }
    await refetchThread(thread.conversationId)
  }

  async function leaveOpenGroup() {
    if (!thread || pending) return
    setPending(true)
    setError(null)
    setFailCopy('action')
    const result = await leaveChatGroupAction(thread.conversationId)
    setPending(false)
    if (!result.ok) {
      setError(result.reason === 'rate_limited' ? 'rate_limited' : 'refused')
      return
    }
    window.location.assign(inboxHref)
  }

  const view = thread ? 'thread' : 'list'

  return (
    <section
      className={`sf-chat-shell is-${view}`}
      data-chat-inbox-refetch="store"
    >
      <aside className="sf-chat-inbox" aria-label={labels.title}>
        <header className="sf-chat-inbox-head">
          <h1>{labels.title}</h1>
        </header>
        <div className="sf-chat-new">
          <label className="sf-chat-search">
            <span>{labels.newMessage}</span>
            <input
              type="search"
              value={query}
              placeholder={labels.searchPlaceholder}
              aria-label={labels.searchPeople}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {query.trim() ? (
            <ul className="sf-chat-people">
              {hits.length === 0 && !searching ? (
                <li className="sf-chat-people-empty">{labels.noPeople}</li>
              ) : (
                hits.map((hit) => (
                  <li key={hit.userId}>
                    <button
                      type="button"
                      className="sf-public-btn"
                      disabled={pending}
                      onClick={() => void startWith(hit.userId)}
                    >
                      {hit.name}
                      {hit.handle ? ` @${hit.handle}` : ''}
                    </button>
                  </li>
                ))
              )}
            </ul>
          ) : null}
          <label className="sf-chat-search">
            <span>{labels.newGroup}</span>
            <input
              type="text"
              value={groupTitle}
              placeholder={labels.groupTitle}
              aria-label={labels.groupTitle}
              onChange={(event) => setGroupTitle(event.target.value)}
            />
          </label>
          <button
            type="button"
            className="sf-public-btn"
            disabled={pending || !groupTitle.trim()}
            onClick={() => void createGroup()}
          >
            {labels.createGroup}
          </button>
          {dmPolicy ? (
            <form
              className="sf-chat-dm-policy"
              onSubmit={(event) => {
                event.preventDefault()
                void saveDmPolicy()
              }}
            >
              <label className="sf-chat-search">
                <span>{labels.dmPolicyLabel}</span>
                <select
                  value={dmPolicy}
                  disabled={pending}
                  onChange={(event) => {
                    setDmPolicy(event.target.value as DmPolicy)
                    setDmPolicySaved(false)
                  }}
                >
                  {CHAT_DM_POLICIES.map((policy) => (
                    <option key={policy} value={policy}>
                      {labels.dmPolicies[policy]}
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit" className="sf-public-btn" disabled={pending}>
                {labels.dmPolicySave}
              </button>
              {dmPolicySaved ? (
                <span className="sf-chat-notice" role="status">
                  {labels.dmPolicySaved}
                </span>
              ) : null}
            </form>
          ) : null}
        </div>
        {error ? (
          <p className="sf-chat-error" role="alert">
            {error === 'rate_limited'
              ? labels.rateLimited
              : failCopy === 'action'
                ? labels.actionFailed
                : labels.genericFailure}
          </p>
        ) : null}
        {inbox.length === 0 ? (
          <p className="sf-chat-empty">{labels.emptyInbox}</p>
        ) : (
          <ul className="sf-chat-list">
            {inbox.map((row) => (
              <li key={row.conversationId}>
                <Link
                  href={row.href}
                  className={
                    row.conversationId === openId
                      ? 'sf-chat-row is-active'
                      : 'sf-chat-row'
                  }
                >
                  {row.avatarSrc ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      className="sf-chat-avatar"
                      src={row.avatarSrc}
                      alt=""
                    />
                  ) : (
                    <span className="sf-chat-avatar is-empty" aria-hidden="true" />
                  )}
                  <span className="sf-chat-row-body">
                    <span className="sf-chat-row-top">
                      <span className="sf-chat-row-name">{row.name}</span>
                      <time
                        className="sf-chat-row-time"
                        dateTime={row.lastMessageAt ?? undefined}
                      >
                        {formatWhen(row.lastMessageAt, locale)}
                      </time>
                    </span>
                    <span className="sf-chat-row-preview">{row.lastPreview}</span>
                  </span>
                  {row.unread > 0 ? (
                    <span className="sf-chat-unread" aria-label={labels.unread}>
                      {row.unread}
                    </span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </aside>
      <div className="sf-chat-thread">
        {thread ? (
          <>
            <header className="sf-chat-thread-head">
              <Link href={inboxHref} className="sf-chat-back sf-public-btn">
                {labels.back}
              </Link>
              <h2>
                {inbox.find((row) => row.conversationId === thread.conversationId)
                  ?.name || thread.title || labels.title}
              </h2>
            </header>
            {thread.kind === 'group' ? (
              <div className="sf-chat-group-tools">
                {thread.actorIsAdmin && !thread.closed ? (
                  <form
                    className="sf-chat-rename"
                    onSubmit={(event) => {
                      event.preventDefault()
                      void renameOpenGroup()
                    }}
                  >
                    <label className="sf-chat-search">
                      <span>{labels.groupTitle}</span>
                      <input
                        type="text"
                        value={renameTitle}
                        onChange={(event) => setRenameTitle(event.target.value)}
                      />
                    </label>
                    <button
                      type="submit"
                      className="sf-public-btn"
                      disabled={pending || !renameTitle.trim()}
                    >
                      {labels.renameGroup}
                    </button>
                  </form>
                ) : null}
                <p className="sf-chat-members-label">{labels.members}</p>
                <ul className="sf-chat-members">
                  {thread.members.map((member) => (
                    <li key={member.userId}>
                      <span>
                        {member.name}
                        {member.admin ? ` · ${labels.admin}` : ''}
                      </span>
                      {thread.actorIsAdmin &&
                      !thread.closed &&
                      member.userId !== actorUserId ? (
                        <button
                          type="button"
                          className="sf-public-btn"
                          disabled={pending}
                          onClick={() => void removeMember(member.userId)}
                        >
                          {labels.removeMember}
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
                {thread.actorIsAdmin && !thread.closed ? (
                  <div className="sf-chat-add-member">
                    <label className="sf-chat-search">
                      <span>{labels.addMember}</span>
                      <input
                        type="search"
                        value={addQuery}
                        placeholder={labels.searchPlaceholder}
                        aria-label={labels.searchPeople}
                        onChange={(event) => setAddQuery(event.target.value)}
                      />
                    </label>
                    {addQuery.trim() ? (
                      <ul className="sf-chat-people">
                        {addHits.filter(
                          (hit) =>
                            !thread.members.some((member) => member.userId === hit.userId),
                        ).length === 0 && !addSearching ? (
                          <li className="sf-chat-people-empty">{labels.noPeople}</li>
                        ) : (
                          addHits
                            .filter(
                              (hit) =>
                                !thread.members.some(
                                  (member) => member.userId === hit.userId,
                                ),
                            )
                            .map((hit) => (
                              <li key={hit.userId}>
                                <button
                                  type="button"
                                  className="sf-public-btn"
                                  disabled={pending}
                                  onClick={() => void addMember(hit.userId)}
                                >
                                  {hit.name}
                                  {hit.handle ? ` @${hit.handle}` : ''}
                                </button>
                              </li>
                            ))
                        )}
                      </ul>
                    ) : null}
                  </div>
                ) : null}
                {!thread.closed ? (
                  <button
                    type="button"
                    className="sf-public-btn"
                    disabled={pending}
                    onClick={() => void leaveOpenGroup()}
                  >
                    {labels.leaveGroup}
                  </button>
                ) : (
                  <p className="sf-chat-closed">{labels.closed}</p>
                )}
              </div>
            ) : null}
            {thread.hasMore ? (
              <button
                type="button"
                className="sf-public-btn sf-chat-load-earlier"
                disabled={pending}
                onClick={() => void loadEarlier()}
              >
                {labels.loadEarlier}
              </button>
            ) : null}
            {reportSent ? (
              <p className="sf-chat-notice" role="status">
                {labels.reportSent}
              </p>
            ) : null}
            <ol className="sf-chat-messages">
              {thread.messages.map((row) => (
                <li
                  key={row.id}
                  className={row.own ? 'sf-chat-bubble is-own' : 'sf-chat-bubble'}
                >
                  <p>{row.deleted ? labels.removed : row.body}</p>
                  {!row.deleted && row.attachments.length > 0 ? (
                    <ul className="sf-chat-attachments">
                      {row.attachments.map((item) => (
                        <li key={item.mediaId}>
                          {isChatImageAttachment(item.mime) ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={item.src} alt={item.name} />
                          ) : (
                            <a
                              className="sf-chat-document"
                              href={item.src}
                              download={item.name || undefined}
                            >
                              {item.name || item.mediaId}
                            </a>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {!row.deleted ? (
                    <span className="sf-chat-msg-actions">
                      {row.own ? (
                        <button
                          type="button"
                          className="sf-public-btn"
                          disabled={pending}
                          onClick={() => void tombstoneOwn(row.id)}
                        >
                          {labels.remove}
                        </button>
                      ) : reportingId === row.id ? (
                        <span className="sf-chat-report">
                          <label>
                            <span>{labels.reportReason}</span>
                            <select
                              value={reportReason}
                              disabled={pending}
                              onChange={(event) =>
                                setReportReason(event.target.value as ChatReportReason)
                              }
                            >
                              {CHAT_REPORT_REASONS.map((reason) => (
                                <option key={reason} value={reason}>
                                  {labels.reportReasons[reason]}
                                </option>
                              ))}
                            </select>
                          </label>
                          <button
                            type="button"
                            className="sf-public-btn"
                            disabled={pending}
                            onClick={() => void submitReport()}
                          >
                            {labels.reportSubmit}
                          </button>
                          <button
                            type="button"
                            className="sf-public-btn"
                            disabled={pending}
                            onClick={() => setReportingId(null)}
                          >
                            {labels.reportCancel}
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="sf-public-btn"
                          disabled={pending}
                          onClick={() => startReport(row.id)}
                        >
                          {labels.report}
                        </button>
                      )}
                    </span>
                  ) : null}
                  {seen &&
                  row.own &&
                  latestOwn != null &&
                  row.seq === latestOwn ? (
                    <span className="sf-chat-seen">{labels.seen}</span>
                  ) : null}
                </li>
              ))}
            </ol>
            <form
              className="sf-chat-composer"
              onSubmit={(event) => {
                event.preventDefault()
                void send()
              }}
            >
              <textarea
                ref={textareaRef}
                value={draft}
                rows={2}
                placeholder={labels.composerPlaceholder}
                disabled={thread.closed}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || event.shiftKey) return
                  event.preventDefault()
                  void send()
                }}
              />
              {mediaEnabled ? (
                <div className="sf-chat-attach">
                  {draftFiles.length > 0 ? (
                    <ul className="sf-chat-attach-list">
                      {draftFiles.map((item) => (
                        <li key={item.id}>
                          {isChatImageAttachment(item.mime) ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={`/api/media/${encodeURIComponent(item.id)}`}
                              alt=""
                            />
                          ) : (
                            <span className="sf-chat-document">{item.name}</span>
                          )}
                          <button
                            type="button"
                            className="sf-public-btn"
                            disabled={pending}
                            onClick={() =>
                              setDraftFiles((current) =>
                                current.filter((row) => row.id !== item.id),
                              )
                            }
                          >
                            {isChatImageAttachment(item.mime)
                              ? labels.removeImage
                              : labels.removeDocument}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {draftFiles.length < 4 ? (
                    <>
                      <MemberMediaPicker
                        key={mediaIds.join(',') || 'chat-draft'}
                        label={labels.attachImage}
                        value={draftMediaId}
                        onChange={addMedia}
                        context="chat-draft"
                        chrome="public"
                        shape="wide"
                        disabled={pending}
                        showPreview={false}
                        loadLibrary={listChatDraftImagesAction}
                      />
                      <label className="sf-chat-document-attach">
                        <span>{labels.attachDocument}</span>
                        <input
                          ref={documentRef}
                          type="file"
                          accept=".pdf,.txt,application/pdf,text/plain"
                          disabled={pending || thread.closed}
                          onChange={(event) =>
                            void addDocument(event.target.files?.[0])
                          }
                        />
                      </label>
                    </>
                  ) : null}
                  {attachError ? (
                    <p className="sf-chat-error" role="alert">
                      {labels.documentRefused}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {emojiEnabled ? (
                <EmojiInsertButton
                  targetRef={textareaRef}
                  disabled={pending}
                  onInsert={(emoji) => {
                    const field = textareaRef.current
                    if (!field) {
                      setDraft((current) => `${current}${emoji}`)
                      return
                    }
                    const start = field.selectionStart ?? draft.length
                    const end = field.selectionEnd ?? draft.length
                    setDraft((current) => `${current.slice(0, start)}${emoji}${current.slice(end)}`)
                  }}
                />
              ) : null}
              <button
                type="submit"
                className="sf-public-btn sf-public-btn-primary"
                disabled={
                  pending ||
                  thread.closed ||
                  (!draft.trim() && mediaIds.length === 0)
                }
              >
                {labels.send}
              </button>
            </form>
          </>
        ) : (
          <p className="sf-chat-pick">{labels.pickConversation}</p>
        )}
      </div>
    </section>
  )
}
