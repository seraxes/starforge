'use client'

import React, { useActionState, useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'

import { MemberMediaPicker, type MemberMediaPick } from '@/modules/media/api'
import { insertTextIntoValue } from '@/modules/rich-editor/api'

import { createTextPostAction, type SocialFeedActionState } from '../actions'
import {
  POST_MEDIA_IMAGE_MAX,
  classifyMediaMime,
  decidePostAttachments,
} from '../posts'
import { SocialAvatar } from './SocialAvatar'
import { SocialEmojiInsertButton } from './SocialEmojiInsert'
import { useDismissible } from './useDismissible'
import {
  bodyWithoutUrl,
  firstHttpUrl,
  stageBlockHasContent,
  stageCanPost,
  stageNeedsReplace,
  stageReplacePrompt,
  stageSubmitFields,
  type StageBlock,
  type StageBlockKind,
} from '../stage'

const initial: SocialFeedActionState = {}

export type FeedComposerOwnedGroup = {
  id: string
  name: string
}

type PendingReplace =
  | { source: 'instrument'; kind: StageBlockKind }
  | { source: 'paste'; url: string; body: string }

function InstrumentIcon({ kind }: { kind: StageBlockKind | 'emoji' }) {
  if (kind === 'media') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <rect x="3" y="5" width="18" height="14" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.75" />
        <circle cx="9" cy="10" r="1.75" fill="currentColor" />
        <path d="M3 16.5 8.5 12l3.5 3 3-2.5L21 16.5" fill="none" stroke="currentColor" strokeWidth="1.75" />
      </svg>
    )
  }
  if (kind === 'link') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path
          d="M9.5 14.5 14.5 9.5M8 12H6.5a3.5 3.5 0 0 1 0-7H10a3.5 3.5 0 0 1 3.3 2.3M16 12h1.5a3.5 3.5 0 0 0 0-7H14a3.5 3.5 0 0 0-3.3 2.3"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
      </svg>
    )
  }
  if (kind === 'poll') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M7 19V11M12 19V5M17 19v-6" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      </svg>
    )
  }
  if (kind === 'place') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path
          d="M12 21s6-5.2 6-10a6 6 0 1 0-12 0c0 4.8 6 10 6 10Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
        />
        <circle cx="12" cy="11" r="2" fill="currentColor" />
      </svg>
    )
  }
  if (kind === 'challenge') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path
          d="M8 4h8v3.2c0 2.4-1.6 4.3-4 4.8-2.4-.5-4-2.4-4-4.8V4Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
        />
        <path d="M12 12v3.5M9 20h6M10 15.5h4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="8.25" fill="none" stroke="currentColor" strokeWidth="1.75" />
      <path
        d="M8.5 13.5c.9 1.2 2.1 1.8 3.5 1.8s2.6-.6 3.5-1.8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <circle cx="9.25" cy="10" r="1" fill="currentColor" />
      <circle cx="14.75" cy="10" r="1" fill="currentColor" />
    </svg>
  )
}

/**
 * Home-feed stage. Quiet prompt grows in place into the editor card.
 * One exclusive block: photos, link, vote, place, or challenge. Words ride along.
 */
export function FeedComposer({
  ownedGroups = [],
  defaultAudience = 'friends',
  authorName = 'You',
  authorAvatarSrc = null,
  allowText = true,
  allowMedia = false,
  allowPostVideo = true,
  allowLink = false,
  allowPoll = false,
  allowCheckin = false,
  allowChallenge = false,
  challengeMinLengthDays = 1,
  challengeMaxLengthDays = 7,
  allowChallengeWindow24 = true,
  allowChallengeWindow48 = true,
  maxImages = POST_MEDIA_IMAGE_MAX,
  imageMaxWidth = 720,
  imageMaxHeight = 540,
}: {
  ownedGroups?: FeedComposerOwnedGroup[]
  /** Pack default. Group falls back to friends when the author owns no group. */
  defaultAudience?: string
  authorName?: string
  authorAvatarSrc?: string | null
  allowText?: boolean
  allowMedia?: boolean
  /** Pack allowPostVideo. false keeps the picker image-only. */
  allowPostVideo?: boolean
  allowLink?: boolean
  allowPoll?: boolean
  allowCheckin?: boolean
  allowChallenge?: boolean
  challengeMinLengthDays?: number
  challengeMaxLengthDays?: number
  allowChallengeWindow24?: boolean
  allowChallengeWindow48?: boolean
  maxImages?: number
  imageMaxWidth?: number
  imageMaxHeight?: number
}) {
  const t = useTranslations('product:social')
  const [state, formAction, pending] = useActionState(createTextPostAction, initial)
  const [open, setOpen] = useState(false)
  const [body, setBody] = useState('')
  const [block, setBlock] = useState<StageBlock | null>(null)
  const [pendingReplace, setPendingReplace] = useState<PendingReplace | null>(null)
  const [tool, setTool] = useState<StageBlockKind | null>(null)
  const [linkDraft, setLinkDraft] = useState('')
  const [linkError, setLinkError] = useState('')
  const [draftMediaId, setDraftMediaId] = useState('')
  const [mediaKinds, setMediaKinds] = useState<Record<string, string | null>>({})
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const groupAllowed = ownedGroups.length > 0
  const imageCap = Math.min(
    POST_MEDIA_IMAGE_MAX,
    Number.isInteger(maxImages) && maxImages > 0 ? maxImages : POST_MEDIA_IMAGE_MAX,
  )
  const initialAudience =
    defaultAudience === 'group' && !groupAllowed
      ? 'friends'
      : defaultAudience === 'public' ||
          defaultAudience === 'only_me' ||
          defaultAudience === 'group' ||
          defaultAudience === 'friends'
        ? defaultAudience
        : 'friends'
  const [audience, setAudience] = useState(initialAudience)
  const [audienceOpen, setAudienceOpen] = useState(false)
  const audienceRef = useDismissible<HTMLSpanElement>(audienceOpen, () =>
    setAudienceOpen(false),
  )

  const expanded = open || body.trim().length > 0 || block !== null
  const mediaIds = block?.kind === 'media' ? block.mediaIds : []
  const hasVideo = mediaIds.some((id) => classifyMediaMime(mediaKinds[id]) === 'video')
  const atMax = hasVideo || mediaIds.length >= imageCap
  const fields = stageSubmitFields(block)
  const canPost = stageCanPost({ body, block, allowText })
  const canCollapse = expanded && !pending && body.trim().length === 0 && block === null && !tool

  useEffect(() => {
    if (!state.ok) return
    setBody('')
    setBlock(null)
    setOpen(false)
    setTool(null)
    setPendingReplace(null)
    setLinkDraft('')
    setLinkError('')
    setDraftMediaId('')
    setMediaKinds({})
  }, [state.ok, state.postId])

  function startKind(kind: StageBlockKind) {
    setOpen(true)
    setTool(kind)
    setLinkError('')
    if (kind === 'media') {
      setBlock((current) => (current?.kind === 'media' ? current : { kind: 'media', mediaIds: [] }))
      return
    }
    if (kind === 'link') {
      setLinkDraft(block?.kind === 'link' ? block.url : '')
      return
    }
    if (kind === 'poll') {
      setBlock((current) =>
        current?.kind === 'poll' ? current : { kind: 'poll', options: ['', ''] },
      )
      return
    }
    if (kind === 'challenge') {
      const minDays =
        Number.isInteger(challengeMinLengthDays) && challengeMinLengthDays > 0
          ? challengeMinLengthDays
          : 1
      const windowHours = allowChallengeWindow24 ? 24 : 48
      setBlock((current) =>
        current?.kind === 'challenge'
          ? current
          : {
              kind: 'challenge',
              lengthDays: Math.max(minDays, windowHours === 48 ? 2 : 1),
              acceptWindowHours: windowHours,
              mediaId: '',
            },
      )
      return
    }
    setBlock((current) => (current?.kind === 'place' ? current : { kind: 'place', label: '' }))
  }

  function chooseInstrument(kind: StageBlockKind) {
    if (stageNeedsReplace(block, kind)) {
      setPendingReplace({ source: 'instrument', kind })
      setOpen(true)
      return
    }
    startKind(kind)
  }

  function confirmReplace() {
    if (!pendingReplace) return
    if (pendingReplace.source === 'paste') {
      setBody(pendingReplace.body)
      setBlock({ kind: 'link', url: pendingReplace.url })
      setTool(null)
      setOpen(true)
      setPendingReplace(null)
      return
    }
    setBlock(null)
    setPendingReplace(null)
    startKind(pendingReplace.kind)
  }

  function removeBlock() {
    if (block?.kind === 'link' && block.url && !body.includes(block.url)) {
      setBody((current) => (current.trim() ? `${current.trim()}\n${block.url}` : block.url))
    }
    setBlock(null)
    setTool(null)
    setLinkDraft('')
    setPendingReplace(null)
  }

  function applyLink(url: string, nextBody: string) {
    if (block && block.kind !== 'link' && stageBlockHasContent(block)) {
      setPendingReplace({ source: 'paste', url, body: nextBody })
      setOpen(true)
      return
    }
    setBody(nextBody)
    setBlock({ kind: 'link', url })
    setTool(null)
    setLinkDraft('')
    setLinkError('')
    setOpen(true)
  }

  function commitLinkDraft() {
    const url = firstHttpUrl(linkDraft.trim())
    if (!url || url !== linkDraft.trim()) {
      setLinkError(t('composerLinkInvalid'))
      return
    }
    applyLink(url, bodyWithoutUrl(body, url))
  }

  const audienceLabel: Record<string, string> = {
    friends: t('audienceFriends'),
    public: t('audiencePublic'),
    only_me: t('audienceOnlyMe'),
    group: t('audienceGroup'),
  }

  function onPaste(event: React.ClipboardEvent<HTMLTextAreaElement>) {
    if (!allowLink) return
    const pasted = event.clipboardData.getData('text')
    const url = firstHttpUrl(pasted)
    if (!url) return
    event.preventDefault()
    const el = event.currentTarget
    const nextBody = body.slice(0, el.selectionStart) + pasted + body.slice(el.selectionEnd)
    const cleaned = bodyWithoutUrl(nextBody, url)
    if (block && block.kind !== 'link' && stageBlockHasContent(block)) {
      setBody(nextBody)
      setPendingReplace({ source: 'paste', url, body: cleaned })
      setOpen(true)
      return
    }
    applyLink(url, cleaned)
  }

  function addMedia(mediaId: string, picked?: MemberMediaPick) {
    const id = mediaId.trim()
    if (!id) return
    const mimeType = picked?.mimeType ?? null
    setMediaKinds((prevKinds) => {
      const nextKinds = { ...prevKinds, [id]: mimeType }
      setBlock((current) => {
        const ids = current?.kind === 'media' ? current.mediaIds : []
        if (ids.includes(id)) {
          return current?.kind === 'media' ? current : { kind: 'media', mediaIds: ids }
        }
        const nextIds = [...ids, id]
        const mimeFor = (mediaKey: string) =>
          mediaKey === id ? mimeType : (nextKinds[mediaKey] ?? prevKinds[mediaKey] ?? null)
        const mimesKnown = nextIds.every((mediaKey) => Boolean(mimeFor(mediaKey)))
        if (mimesKnown) {
          const decided = decidePostAttachments(
            nextIds,
            (mediaKey) => ({ mediaId: mediaKey, mimeType: mimeFor(mediaKey) }),
            { maxImages: imageCap, allowVideo: allowPostVideo },
          )
          if (!decided.ok) {
            return current?.kind === 'media' ? current : { kind: 'media', mediaIds: ids }
          }
        } else if (ids.length >= imageCap) {
          return current?.kind === 'media' ? current : { kind: 'media', mediaIds: ids }
        }
        return { kind: 'media', mediaIds: nextIds }
      })
      return nextKinds
    })
    setDraftMediaId('')
    setOpen(true)
  }

  function removeMedia(mediaId: string) {
    setBlock((current) => {
      if (current?.kind !== 'media') return current
      const mediaIdsNext = current.mediaIds.filter((id) => id !== mediaId)
      return mediaIdsNext.length > 0 ? { kind: 'media', mediaIds: mediaIdsNext } : null
    })
    setMediaKinds((current) => {
      const next = { ...current }
      delete next[mediaId]
      return next
    })
  }

  function collapse() {
    setOpen(false)
    setAudienceOpen(false)
    setTool(null)
    setPendingReplace(null)
    setLinkDraft('')
    setLinkError('')
  }

  const audiences = [
    { id: 'friends', label: t('audienceFriends') },
    { id: 'public', label: t('audiencePublic') },
    { id: 'only_me', label: t('audienceOnlyMe') },
    ...(groupAllowed ? [{ id: 'group', label: t('audienceGroup') }] : []),
  ]

  const instruments: Array<{ kind: StageBlockKind; label: string; enabled: boolean; disabled: boolean }> = [
    {
      kind: 'media',
      label: t('composerPhoto'),
      enabled: allowMedia,
      disabled: pending || (block?.kind === 'media' && atMax),
    },
    {
      kind: 'link',
      label: t('composerLink'),
      enabled: allowLink,
      disabled: pending,
    },
    {
      kind: 'poll',
      label: t('composerVote'),
      enabled: allowPoll,
      disabled: pending,
    },
    {
      kind: 'place',
      label: t('composerPlace'),
      enabled: allowCheckin,
      disabled: pending,
    },
    {
      kind: 'challenge',
      label: t('composerChallenge'),
      enabled: allowChallenge,
      disabled: pending,
    },
  ]

  function renderInstruments(opts: { showEmoji: boolean }) {
    return (
      <div className="sf-social-stage-instruments" role="toolbar" aria-label={t('composerAddToPost')}>
        {opts.showEmoji ? (
          <SocialEmojiInsertButton
            disabled={pending}
            targetRef={bodyRef}
            buttonClassName="sf-social-stage-instrument sf-social-stage-instrument--emoji"
            className="sf-social-stage-emoji"
            aria-label={t('composerFeeling')}
            onInsert={(emoji) => {
              setOpen(true)
              const el = bodyRef.current
              const start = el?.selectionStart ?? body.length
              const end = el?.selectionEnd ?? start
              const { value, caret } = insertTextIntoValue(body, emoji, start, end)
              setBody(value)
              requestAnimationFrame(() => {
                const field = bodyRef.current
                if (!field) return
                field.focus()
                field.setSelectionRange(caret, caret)
              })
            }}
          />
        ) : null}
        {instruments
          .filter((item) => item.enabled)
          .map((item) => (
            <button
              key={item.kind}
              type="button"
              className={`sf-social-stage-instrument sf-social-stage-instrument--${item.kind}${tool === item.kind || block?.kind === item.kind ? ' is-active' : ''}`}
              disabled={item.disabled}
              title={item.label}
              aria-label={item.label}
              aria-pressed={tool === item.kind || block?.kind === item.kind}
              onClick={() => chooseInstrument(item.kind)}
            >
              <InstrumentIcon kind={item.kind} />
            </button>
          ))}
      </div>
    )
  }

  return (
    <form
      action={formAction}
      className={`sf-social-stage sf-social-feed-item${expanded ? ' is-open' : ''}`}
      style={
        {
          '--sf-social-media-max-width': `${imageMaxWidth}px`,
          '--sf-social-media-max-height': `${imageMaxHeight}px`,
        } as React.CSSProperties
      }
      onSubmit={(event) => {
        if (!canPost || pending) event.preventDefault()
      }}
    >
      {expanded ? (
        <header className="sf-social-feed-item-head sf-social-stage-head">
          <SocialAvatar src={authorAvatarSrc} size={40} label={authorName} />
          <div className="sf-social-feed-author">
            <span>{authorName}</span>
            <span className="sf-social-stage-audience-wrap" ref={audienceRef}>
              <button
                type="button"
                className="sf-social-stage-audience"
                aria-expanded={audienceOpen}
                aria-haspopup="listbox"
                disabled={pending}
                onClick={() => setAudienceOpen((value) => !value)}
              >
                {`${audienceLabel[audience] ?? t('audienceFriends')} ▾`}
              </button>
              {audienceOpen ? (
                <ul className="sf-social-stage-audience-menu" role="listbox">
                  {audiences.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={audience === item.id}
                        onClick={() => {
                          setAudience(item.id)
                          setAudienceOpen(false)
                        }}
                      >
                        {item.label}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              {audience === 'group' && groupAllowed ? (
                <select
                  name="groupId"
                  className="sf-social-stage-group"
                  required
                  disabled={pending}
                  defaultValue={ownedGroups[0]?.id}
                  aria-label={t('composerGroupAriaLabel')}
                >
                  {ownedGroups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </select>
              ) : null}
            </span>
          </div>
          {canCollapse ? (
            <button
              type="button"
              className="sf-social-btn sf-social-btn-ghost sf-social-stage-collapse"
              disabled={pending}
              aria-label={t('composerCollapse')}
              onClick={collapse}
            >
              ×
            </button>
          ) : null}
        </header>
      ) : (
        <div className="sf-social-stage-prompt">
          <SocialAvatar src={authorAvatarSrc} size={40} label={authorName} />
          <button
            type="button"
            className="sf-social-stage-prompt-hit"
            disabled={pending}
            onClick={() => {
              setOpen(true)
              requestAnimationFrame(() => bodyRef.current?.focus())
            }}
          >
            {t('composerPlaceholder')}
          </button>
          {renderInstruments({ showEmoji: true })}
        </div>
      )}

      <div className={`sf-social-feed-body${expanded ? '' : ' is-collapsed'}`}>
        <textarea
          ref={bodyRef}
          name="body"
          className="sf-social-stage-caption"
          rows={expanded ? 3 : 1}
          maxLength={8000}
          placeholder={t('composerPlaceholder')}
          value={body}
          disabled={pending}
          tabIndex={expanded ? 0 : -1}
          aria-hidden={!expanded}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setBody(event.target.value)
            setOpen(true)
          }}
          onPaste={onPaste}
        />

        {block?.kind === 'link' ? (
          <p className="sf-social-feed-link">
            <a href={block.url} rel="noopener noreferrer" target="_blank">
              {block.url}
            </a>
            <button
              type="button"
              className="sf-social-btn sf-social-btn-ghost"
              disabled={pending}
              onClick={removeBlock}
            >
              {t('remove')}
            </button>
          </p>
        ) : null}

        {block?.kind === 'poll' ? (
          <div className="sf-social-poll">
            <ul className="sf-social-poll-options">
              {block.options.map((option, index) => (
                <li key={index} className="sf-social-poll-option">
                  <input
                    type="text"
                    value={option}
                    maxLength={120}
                    placeholder={t('composerOptionN', { n: index + 1 })}
                    disabled={pending}
                    aria-label={t('composerOptionN', { n: index + 1 })}
                    onChange={(event) => {
                      const value = event.target.value
                      setBlock((current) => {
                        if (current?.kind !== 'poll') return current
                        const options = current.options.slice()
                        options[index] = value
                        return { kind: 'poll', options }
                      })
                    }}
                  />
                </li>
              ))}
            </ul>
            <div className="sf-social-stage-poll-actions">
              {block.options.length < 10 ? (
                <button
                  type="button"
                  className="sf-social-btn sf-social-btn-ghost"
                  disabled={pending}
                  onClick={() =>
                    setBlock((current) =>
                      current?.kind === 'poll'
                        ? { kind: 'poll', options: [...current.options, ''] }
                        : current,
                    )
                  }
                >
                  {t('composerAddOption')}
                </button>
              ) : null}
              <button
                type="button"
                className="sf-social-btn sf-social-btn-ghost"
                disabled={pending}
                onClick={removeBlock}
              >
                {t('composerRemoveVote')}
              </button>
            </div>
          </div>
        ) : null}

        {block?.kind === 'place' ? (
          <p className="sf-social-feed-checkin">
            <span className="layout-muted">{t('composerCheckedInAt')}</span>
            <input
              type="text"
              value={block.label}
              maxLength={200}
              placeholder={t('composerPlaceName')}
              disabled={pending}
              aria-label={t('composerPlaceAriaLabel')}
              onChange={(event) => setBlock({ kind: 'place', label: event.target.value })}
            />
            <button
              type="button"
              className="sf-social-btn sf-social-btn-ghost"
              disabled={pending}
              onClick={removeBlock}
            >
              {t('remove')}
            </button>
          </p>
        ) : null}

        {block?.kind === 'challenge' ? (
          <div className="sf-social-challenge-compose">
            <label className="sf-social-challenge-field">
              <span>{t('challengeLengthDays')}</span>
              <select
                className="sf-social-stage-group"
                value={block.lengthDays}
                disabled={pending}
                onChange={(event) => {
                  const lengthDays = Number(event.target.value)
                  setBlock((current) =>
                    current?.kind === 'challenge' ? { ...current, lengthDays } : current,
                  )
                }}
              >
                {Array.from(
                  {
                    length:
                      Math.max(challengeMaxLengthDays, challengeMinLengthDays) -
                      Math.min(challengeMinLengthDays, challengeMaxLengthDays) +
                      1,
                  },
                  (_, index) => Math.min(challengeMinLengthDays, challengeMaxLengthDays) + index,
                )
                  .filter(
                    (days) =>
                      days >= challengeMinLengthDays && days <= challengeMaxLengthDays,
                  )
                  .map((days) => (
                    <option key={days} value={days}>
                      {t('challengeLengthDaysN', { n: days })}
                    </option>
                  ))}
              </select>
            </label>
            <label className="sf-social-challenge-field">
              <span>{t('challengeAcceptWindow')}</span>
              <select
                className="sf-social-stage-group"
                value={block.acceptWindowHours}
                disabled={pending}
                onChange={(event) => {
                  const acceptWindowHours = Number(event.target.value)
                  setBlock((current) =>
                    current?.kind === 'challenge'
                      ? { ...current, acceptWindowHours }
                      : current,
                  )
                }}
              >
                {allowChallengeWindow24 ? (
                  <option value={24}>{t('challengeWindow24')}</option>
                ) : null}
                {allowChallengeWindow48 ? (
                  <option value={48}>{t('challengeWindow48')}</option>
                ) : null}
              </select>
            </label>
            {block.mediaId ? (
              <ul className="sf-social-feed-media">
                <li className="sf-social-feed-media-item">
                  {/* eslint-disable-next-line @next/next/no-img-element -- Media library redirect */}
                  <img src={`/api/media/${encodeURIComponent(block.mediaId)}`} alt="" />
                  <button
                    type="button"
                    className="sf-social-btn sf-social-btn-ghost sf-social-stage-media-remove"
                    disabled={pending}
                    onClick={() =>
                      setBlock((current) =>
                        current?.kind === 'challenge' ? { ...current, mediaId: '' } : current,
                      )
                    }
                  >
                    {t('remove')}
                  </button>
                </li>
              </ul>
            ) : (
              <MemberMediaPicker
                key="challenge-open-media"
                label={t('challengeAddOpeningMedia')}
                value={draftMediaId}
                onChange={(mediaId) => {
                  const id = mediaId.trim()
                  if (!id) return
                  setBlock((current) =>
                    current?.kind === 'challenge' ? { ...current, mediaId: id } : current,
                  )
                  setDraftMediaId('')
                }}
                context="social-post"
                chrome="public"
                shape="wide"
                disabled={pending}
                acceptVideo={allowPostVideo}
              />
            )}
            <button
              type="button"
              className="sf-social-btn sf-social-btn-ghost"
              disabled={pending}
              onClick={removeBlock}
            >
              {t('remove')}
            </button>
          </div>
        ) : null}

        {block?.kind === 'media' && block.mediaIds.length > 0 ? (
          <ul className="sf-social-feed-media">
            {block.mediaIds.map((id) => (
              <li key={id} className="sf-social-feed-media-item">
                {classifyMediaMime(mediaKinds[id]) === 'video' ? (
                  <video
                    src={`/api/media/${encodeURIComponent(id)}`}
                    playsInline
                    preload="metadata"
                    muted
                  />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element -- Media library redirect
                  <img src={`/api/media/${encodeURIComponent(id)}`} alt="" />
                )}
                <button
                  type="button"
                  className="sf-social-btn sf-social-btn-ghost sf-social-stage-media-remove"
                  disabled={pending}
                  onClick={() => removeMedia(id)}
                >
                  {t('remove')}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {expanded ? (
        <div className="sf-social-stage-bar">
          <span className="sf-social-stage-add-label">{t('composerAddToPost')}</span>
          {renderInstruments({ showEmoji: true })}
          <button
            type="submit"
            className="sf-social-btn sf-social-btn-primary sf-social-stage-post"
            disabled={pending || !canPost}
          >
            {pending ? t('posting') : t('post')}
          </button>
        </div>
      ) : null}

      {tool === 'link' && block?.kind !== 'link' ? (
        <div className="sf-social-stage-tool">
          <input
            type="url"
            className="sf-social-stage-link-input"
            placeholder="https://"
            value={linkDraft}
            disabled={pending}
            autoComplete="off"
            aria-label={t('composerLinkAriaLabel')}
            onChange={(event) => {
              setLinkDraft(event.target.value)
              setLinkError('')
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return
              event.preventDefault()
              commitLinkDraft()
            }}
          />
          <button
            type="button"
            className="sf-social-btn"
            disabled={pending}
            onClick={commitLinkDraft}
          >
            {t('composerAddLink')}
          </button>
        </div>
      ) : null}

      {tool === 'media' && allowMedia && !atMax ? (
        <div className="sf-social-stage-tool">
          <MemberMediaPicker
            key={mediaIds.join(',') || 'empty-media'}
            label={
              mediaIds.length === 0
                ? allowPostVideo
                  ? t('composerAddMedia')
                  : t('composerAddPhoto')
                : t('composerAddAnotherPhoto')
            }
            value={draftMediaId}
            onChange={addMedia}
            context="social-post"
            chrome="public"
            shape="wide"
            disabled={pending}
            acceptVideo={allowPostVideo}
            hint={
              allowPostVideo
                ? t('composerMediaHintVideo', { max: imageCap })
                : t('composerMediaHint', { max: imageCap })
            }
          />
        </div>
      ) : null}

      {pendingReplace ? (
        <p className="sf-social-stage-replace" role="status">
          {pendingReplace.source === 'paste'
            ? stageReplacePrompt(block?.kind ?? 'media', 'link')
            : stageReplacePrompt(block?.kind ?? 'media', pendingReplace.kind)}
          <button
            type="button"
            className="sf-social-btn"
            disabled={pending}
            onClick={confirmReplace}
          >
            {t('replace')}
          </button>
          <button
            type="button"
            className="sf-social-btn sf-social-btn-ghost"
            disabled={pending}
            onClick={() => setPendingReplace(null)}
          >
            {t('cancel')}
          </button>
        </p>
      ) : null}

      <input type="hidden" name="audience" value={audience} />
      <input type="hidden" name="linkUrl" value={fields.linkUrl} />
      <input type="hidden" name="placeLabel" value={fields.placeLabel} />
      <input type="hidden" name="pollOptions" value={fields.pollOptions} />
      <input type="hidden" name="mediaIdsJson" value={JSON.stringify(fields.mediaIds)} />
      <input type="hidden" name="challengeLengthDays" value={fields.challengeLengthDays} />
      <input
        type="hidden"
        name="challengeAcceptWindowHours"
        value={fields.challengeAcceptWindowHours}
      />
      <input type="hidden" name="challengeMediaId" value={fields.challengeMediaId} />

      {linkError ? (
        <p className="sf-social-inline-error" role="alert">
          {linkError}
        </p>
      ) : null}
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
      {state.ok && !expanded ? (
        <p className="sf-social-inline-ok" role="status">
          {t('posted')}
        </p>
      ) : null}
    </form>
  )
}
