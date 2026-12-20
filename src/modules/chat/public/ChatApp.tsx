'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'

import { connectRealtime } from '@/core/realtime/client'
import { EmojiInsertButton } from '@/modules/rich-editor/api'
import {
  dmSeen,
  latestOwnSeq,
  needsHistoryFetch,
  showsPerMessageSeen,
} from '@/modules/chat/api'

import {
  loadInboxAction,
  loadThreadAction,
  markReadAction,
  openChatDmAction,
  searchChatPeopleAction,
  sendChatMessageAction,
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
  labels: ChatLabels
  initialInbox: ChatInboxItemView[]
  initialThread: ChatThreadView | null
  startError: 'refused' | 'rate_limited' | null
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
  labels,
  initialInbox,
  initialThread,
  startError,
}: Props) {
  const [inbox, setInbox] = useState(initialInbox)
  const [thread, setThread] = useState(initialThread)
  const [draft, setDraft] = useState('')
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<ChatPersonHit[]>([])
  const [searching, setSearching] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<'refused' | 'rate_limited' | null>(startError)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const openId = thread?.conversationId ?? null
  const lastSeqRef = useRef(thread?.lastSeq ?? 0)

  const refetchInbox = useCallback(async () => {
    const result = await loadInboxAction(locale)
    if (result.ok) setInbox(result.rows)
  }, [locale])

  const refetchThread = useCallback(async (conversationId: string) => {
    const result = await loadThreadAction(conversationId)
    if (!result.ok) return
    setThread(result.thread)
    await markReadAction(conversationId, result.thread.lastSeq)
    await refetchInbox()
  }, [refetchInbox])

  useEffect(() => {
    lastSeqRef.current = thread?.lastSeq ?? 0
  }, [thread?.lastSeq])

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

  async function send() {
    if (!thread || pending) return
    const body = draft.trim()
    if (!body) return
    setPending(true)
    setError(null)
    const result = await sendChatMessageAction({
      conversationId: thread.conversationId,
      body,
      clientKey: crypto.randomUUID(),
    })
    setPending(false)
    if (!result.ok) {
      setError(result.reason === 'rate_limited' ? 'rate_limited' : 'refused')
      return
    }
    setDraft('')
    await refetchThread(thread.conversationId)
  }

  async function startWith(userId: string) {
    setPending(true)
    setError(null)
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
        </div>
        {error ? (
          <p className="sf-chat-error" role="alert">
            {error === 'rate_limited' ? labels.rateLimited : labels.genericFailure}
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
            <ol className="sf-chat-messages">
              {thread.messages.map((row) => (
                <li
                  key={row.id}
                  className={row.own ? 'sf-chat-bubble is-own' : 'sf-chat-bubble'}
                >
                  <p>{row.deleted ? labels.removed : row.body}</p>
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
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || event.shiftKey) return
                  event.preventDefault()
                  void send()
                }}
              />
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
                disabled={pending || !draft.trim()}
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
