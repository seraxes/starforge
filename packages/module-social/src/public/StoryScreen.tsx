'use client'

import { useLocale } from 'next-intl'
import React, { startTransition, useActionState, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import {
  muteUserAction,
  previewStoryMusicAction,
  recordStoryViewAction,
  replyToStoryAction,
  reportStoryAction,
  setReactionAction,
  type SocialQuietActionState,
  type SocialStoryReplyActionState,
  type SocialStoryReportActionState,
} from '../actions'
import {
  DEFAULT_REACTION_ICON_COLORS,
  DEFAULT_REACTION_ICONS,
  REACTION_KINDS,
  type ReactionIconColors,
  type ReactionIcons,
  type ReactionKind,
} from '../reactions'
import { storyBackgroundClass, storyEffectMediaClass, storyMediaFrameOrDefault, storyMediaFrameStyle, storyMusicAudibleSrc } from '../stories'
import { STORY_FRAME_MS, storyAfterFrame, storyFrameRemaining } from '../story-frame'
import { storyMenuText, storyShareUrl } from '../story-tray'
import { DeleteStoryButton } from './StoryActions'
import { StoryLayersPaint } from './StoryLayers'
import { StoryStickersPaint } from './StoryStickers'
import { StoryTagsPaint } from './StoryTags'
import { StoryCover, type StoryTrayBubble, type StoryTrayCreate } from './StoryTray'

const EMPTY_STORY_REACTIONS: Readonly<Record<string, ReactionKind>> = {}

/**
 * Full-screen story viewer. Desktop matches Facebook: dark stage, story list
 * on the left, the story in a tall frame. Narrow screens show only the story.
 */
export function StoryScreen({
  items,
  storyId,
  ariaLabel = 'Stories',
  closeLabel = 'Close',
  yourStoryLabel = 'Your story',
  allStoriesLabel = 'All stories',
  createHint = 'Share a photo or video',
  create,
  onClose,
  onOpenStory,
  onCreate,
  deleteStoryLabel,
  deleteStoryMessage,
  onDeleted,
  replyPlaceholder = 'Send message…',
  reactionsLabel = 'Reactions',
  chatEnabled = false,
  allowStoryReactions = false,
  viewerStoryReactions = EMPTY_STORY_REACTIONS,
  muteLabel = 'Mute',
  unmuteLabel = 'Unmute',
  pauseLabel = 'Pause',
  playLabel = 'Play',
  shareLabel = 'Share story',
  copiedLabel = 'Copied',
  menuLabel = 'Story actions',
  copyLinkLabel = 'Copy link to share this story',
  copyLinkHint = "Stories are visible to %name%'s audience for %hours% hours.",
  muteAuthorLabel = 'Mute %name%',
  mutingAuthorLabel = 'Muting…',
  reportLabel = 'Report story',
  reportSpamLabel = 'Spam',
  reportHarassmentLabel = 'Harassment',
  reportSentLabel = 'Reported',
  reportBackLabel = 'Back',
  problemLabel = "Something isn't working",
  problemHint = 'Tell us what went wrong',
  problemSendLabel = 'Send',
  problemPendingLabel = 'Sending…',
  aiChipLabel = 'AI',
  enabledReportReasons = ['spam', 'harassment', 'other'],
  lifetimeHours = 24,
  viewerUserId = '',
  reactionIcons,
  reactionIconColors,
}: {
  items: StoryTrayBubble[]
  storyId: string
  ariaLabel?: string
  closeLabel?: string
  yourStoryLabel?: string
  allStoriesLabel?: string
  createHint?: string
  create?: StoryTrayCreate | null
  onClose: () => void
  onOpenStory: (item: StoryTrayBubble) => void
  onCreate?: () => void
  deleteStoryLabel?: string
  deleteStoryMessage?: string
  onDeleted?: () => void
  /** Shown in the reply field. Hidden when Chat is off. */
  replyPlaceholder?: string
  reactionsLabel?: string
  /** Chat pack on — otherwise the reply box stays hidden. */
  chatEnabled?: boolean
  /** Pack allowReactionsOnStories. */
  allowStoryReactions?: boolean
  /** Viewer's saved reaction kind per story id. */
  viewerStoryReactions?: Readonly<Record<string, ReactionKind>>
  muteLabel?: string
  unmuteLabel?: string
  pauseLabel?: string
  playLabel?: string
  shareLabel?: string
  copiedLabel?: string
  menuLabel?: string
  copyLinkLabel?: string
  /** `%name%` and `%hours%` are filled from the open story. */
  copyLinkHint?: string
  /** `%name%` is the story author. */
  muteAuthorLabel?: string
  mutingAuthorLabel?: string
  reportLabel?: string
  reportSpamLabel?: string
  reportHarassmentLabel?: string
  reportSentLabel?: string
  reportBackLabel?: string
  problemLabel?: string
  problemHint?: string
  problemSendLabel?: string
  problemPendingLabel?: string
  /** Shown when the story has the AI disclosure flag. */
  aiChipLabel?: string
  enabledReportReasons?: readonly string[]
  lifetimeHours?: number
  viewerUserId?: string
  reactionIcons?: ReactionIcons | null
  reactionIconColors?: ReactionIconColors | null
}) {
  const locale = useLocale()
  const titleId = useId()
  const closeRef = useRef<HTMLButtonElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const musicAudioRef = useRef<HTMLAudioElement>(null)
  const [musicPlayback, setMusicPlayback] = useState<{ storyId: string; src: string } | null>(
    null,
  )
  const marked = useRef(new Set<string>())
  const deadline = useRef(0)
  const remaining = useRef(STORY_FRAME_MS)
  const frameStoryId = useRef<string | null>(null)
  const [holdPaused, setHoldPaused] = useState(false)
  const [replyPaused, setReplyPaused] = useState(false)
  const [soundStoryId, setSoundStoryId] = useState<string | null>(null)
  const [soundOn, setSoundOn] = useState(false)
  const [copiedStoryId, setCopiedStoryId] = useState<string | null>(null)
  const [menuStoryId, setMenuStoryId] = useState<string | null>(null)
  const [menuBox, setMenuBox] = useState<{ top: number; right: number } | null>(null)
  const menuRootRef = useRef<HTMLDivElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const menuListRef = useRef<HTMLUListElement>(null)
  const [pickOverride, setPickOverride] = useState<Record<string, ReactionKind | ''>>({})
  const replyInitial: SocialStoryReplyActionState = {}
  const [replyNonce, setReplyNonce] = useState(0)
  const [replyState, replyAction, replyPending] = useActionState(
    async (prev: SocialStoryReplyActionState, formData: FormData) => {
      const result = await replyToStoryAction(prev, formData)
      if (result.ok) setReplyNonce((n) => n + 1)
      return result
    },
    replyInitial,
  )
  const index = items.findIndex((item) => item.storyId === storyId)
  const current = index >= 0 ? items[index] : null
  const musicSrc =
    musicPlayback && musicPlayback.storyId === current?.storyId ? musicPlayback.src : ''
  const prev = index > 0 ? items[index - 1] : null
  const next = index >= 0 && index < items.length - 1 ? items[index + 1] : null
  const menuOpen = Boolean(current && menuStoryId === current.storyId)
  const paused = holdPaused || replyPaused || menuOpen
  const musicProvider = current?.musicProvider?.trim() ?? ''
  const musicTrackId = current?.musicTrackId?.trim() ?? ''

  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevOverflow
    }
  }, [])

  useEffect(() => {
    closeRef.current?.focus()
  }, [current?.storyId])

  useEffect(() => {
    if (!current || current.seen || marked.current.has(current.storyId)) return
    marked.current.add(current.storyId)
    const fd = new FormData()
    fd.set('storyId', current.storyId)
    startTransition(() => {
      void recordStoryViewAction({}, fd)
    })
  }, [current])

  useEffect(() => {
    const now = Date.now()
    remaining.current = STORY_FRAME_MS
    deadline.current = now + STORY_FRAME_MS
    frameStoryId.current = current?.storyId ?? null
  }, [current?.storyId])

  useEffect(() => {
    if (!current) return
    if (paused) {
      remaining.current = storyFrameRemaining(deadline.current, Date.now())
      return
    }
    const now = Date.now()
    deadline.current = now + remaining.current
    const wait = storyFrameRemaining(deadline.current, now)
    const storyIdNow = current.storyId
    const timer = window.setTimeout(() => {
      const following = storyAfterFrame(
        items.map((item) => item.storyId),
        storyIdNow,
      )
      if (!following) {
        onClose()
        return
      }
      const item = items.find((row) => row.storyId === following)
      if (item) onOpenStory(item)
      else onClose()
    }, wait)
    return () => {
      window.clearTimeout(timer)
      if (frameStoryId.current === storyIdNow) {
        remaining.current = storyFrameRemaining(deadline.current, Date.now())
      }
    }
  }, [current, paused, items, onClose, onOpenStory])

  useEffect(() => {
    const node = videoRef.current
    if (!node) return
    if (paused) {
      node.pause()
      return
    }
    const pending = node.play()
    if (pending && typeof pending.then === 'function') pending.catch(() => {})
  }, [paused, current?.storyId, current?.mediaId])

  useEffect(() => {
    if (!current?.storyId || !musicProvider || !musicTrackId) return
    const storyId = current.storyId
    let cancelled = false
    void previewStoryMusicAction(musicProvider, musicTrackId).then((result) => {
      if (cancelled) return
      if (!result.ok) return
      const src = storyMusicAudibleSrc(result)
      if (src) setMusicPlayback({ storyId, src })
    })
    return () => {
      cancelled = true
    }
  }, [current?.storyId, musicProvider, musicTrackId])

  useEffect(() => {
    const node = musicAudioRef.current
    if (!node) return
    const hasTrack = Boolean(musicProvider && musicTrackId)
    const musicSoundOn =
      hasTrack && soundStoryId === current?.storyId && soundOn && Boolean(musicSrc)
    if (!musicSoundOn || paused) {
      node.pause()
      return
    }
    const pending = node.play()
    if (pending && typeof pending.then === 'function') pending.catch(() => {})
  }, [paused, musicSrc, musicProvider, musicTrackId, soundStoryId, soundOn, current?.storyId])

  useEffect(() => {
    if (!copiedStoryId) return
    const timer = window.setTimeout(() => setCopiedStoryId(null), 1600)
    return () => window.clearTimeout(timer)
  }, [copiedStoryId])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        if (menuStoryId) {
          setMenuStoryId(null)
          return
        }
        onClose()
        return
      }
      const target = event.target
      if (target instanceof HTMLElement && target.closest('input, textarea, select')) return
      if (event.key === 'ArrowLeft' && prev) {
        event.preventDefault()
        onOpenStory(prev)
      }
      if (event.key === 'ArrowRight' && next) {
        event.preventDefault()
        onOpenStory(next)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, onOpenStory, prev, next, menuStoryId])

  useEffect(() => {
    if (!menuOpen) return
    function onPointerDown(event: PointerEvent) {
      const target = event.target
      if (!(target instanceof Node)) return
      if (menuRootRef.current?.contains(target)) return
      if (menuListRef.current?.contains(target)) return
      setMenuStoryId(null)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [menuOpen])

  if (typeof document === 'undefined' || !current) return null

  // Narrow once so nested handlers keep a definite story (TS does not carry the guard into closures).
  const story = current
  const icons = reactionIcons ?? DEFAULT_REACTION_ICONS
  const colors = reactionIconColors ?? DEFAULT_REACTION_ICON_COLORS
  const picked = Object.prototype.hasOwnProperty.call(pickOverride, story.storyId)
    ? pickOverride[story.storyId] || null
    : (viewerStoryReactions[story.storyId] ?? null)
  const isVideo = Boolean(story.mimeType?.startsWith('video/'))
  const hasMusic = Boolean(story.musicProvider?.trim() && story.musicTrackId?.trim())
  const soundOnForStory = soundStoryId === story.storyId && soundOn
  const audible = soundOnForStory
  const videoMuted = hasMusic || !soundOnForStory
  const copied = copiedStoryId === story.storyId
  const musicCredit = [story.musicTitle, story.musicArtist]
    .filter((part) => typeof part === 'string' && part.trim())
    .join(' — ')

  function toggleMuted() {
    if (!isVideo && !hasMusic) return
    const choosingThis = soundStoryId !== story.storyId
    const nextOn = choosingThis ? true : !soundOn
    if (choosingThis) {
      setSoundStoryId(story.storyId)
      setSoundOn(true)
    } else {
      setSoundOn((value) => !value)
    }
    if (!hasMusic) return
    const node = musicAudioRef.current
    if (!node) return
    if (nextOn) {
      const pending = node.play()
      if (pending && typeof pending.then === 'function') pending.catch(() => {})
    } else {
      node.pause()
    }
  }

  const copyHint = storyMenuText(copyLinkHint, {
    name: story.label,
    hours: String(lifetimeHours),
  })
  const muteAuthor = storyMenuText(muteAuthorLabel, { name: story.label })

  function toggleMenu() {
    if (menuOpen) {
      setMenuStoryId(null)
      return
    }
    const rect = menuButtonRef.current?.getBoundingClientRect()
    if (rect) {
      setMenuBox({
        top: rect.bottom + 8,
        right: Math.max(8, window.innerWidth - rect.right),
      })
    }
    setMenuStoryId(story.storyId)
  }

  async function copyStoryLink() {
    const url = absoluteStoryUrl(story.storyId)
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      setCopiedStoryId(story.storyId)
      setMenuStoryId(null)
    } catch {
      setCopiedStoryId(null)
    }
  }

  async function shareStory() {
    const url = absoluteStoryUrl(story.storyId)
    if (!url) return
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ url, title: story.label })
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      setCopiedStoryId(story.storyId)
    } catch {
      setCopiedStoryId(null)
    }
  }

  const screen = (
    <div className="sf-social-story-screen">
      <div
        className="sf-social-story-screen-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <button
          ref={closeRef}
          type="button"
          className="sf-social-story-screen-close"
          aria-label={closeLabel}
          onClick={onClose}
        >
          ×
        </button>
        <aside className="sf-social-story-screen-rail" aria-label={ariaLabel}>
          <header className="sf-social-story-screen-rail-head">
            <h2>{ariaLabel}</h2>
          </header>
          {create && onCreate ? (
            <div className="sf-social-story-screen-yours">
              <h3>{yourStoryLabel}</h3>
              <button type="button" className="sf-social-story-screen-create" onClick={onCreate}>
                <span className="sf-social-story-screen-create-avatar">
                  {create.avatarSrc ? (
                    // eslint-disable-next-line @next/next/no-img-element -- Media library redirect
                    <img src={create.avatarSrc} alt="" />
                  ) : (
                    <span className="sf-social-story-screen-create-fallback" aria-hidden="true" />
                  )}
                  <span className="sf-social-story-screen-create-plus" aria-hidden="true">
                    +
                  </span>
                </span>
                <span className="sf-social-story-screen-create-copy">
                  <span className="sf-social-story-screen-create-title">{create.label}</span>
                  <span className="sf-social-story-screen-create-hint">{createHint}</span>
                </span>
              </button>
            </div>
          ) : null}
          <h3 className="sf-social-story-screen-all">{allStoriesLabel}</h3>
          <ul className="sf-social-story-screen-list">
            {items.map((item) => {
              const active = item.storyId === current.storyId
              return (
                <li key={item.key}>
                  <button
                    type="button"
                    className={
                      active
                        ? 'sf-social-story-screen-row is-current'
                        : 'sf-social-story-screen-row'
                    }
                    aria-current={active ? 'true' : undefined}
                    onClick={() => onOpenStory(item)}
                  >
                    <span
                      className={
                        item.seen
                          ? 'sf-social-story-screen-avatar is-seen'
                          : 'sf-social-story-screen-avatar is-unseen'
                      }
                    >
                      <StoryCover
                        mediaId={item.mediaId}
                        mimeType={item.mimeType}
                        background={item.background}
                        className="sf-social-story-screen-avatar-img"
                      />
                    </span>
                    <span className="sf-social-story-screen-name">{item.label}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </aside>
        <div className="sf-social-story-screen-stage">
          {prev ? (
            <button
              type="button"
              className="sf-social-story-screen-nav is-prev"
              aria-label="Previous"
              onClick={() => onOpenStory(prev)}
            >
              ‹
            </button>
          ) : null}
          {next ? (
            <button
              type="button"
              className="sf-social-story-screen-nav is-next"
              aria-label="Next"
              onClick={() => onOpenStory(next)}
            >
              ›
            </button>
          ) : null}
          <article
            className={
              paused
                ? 'sf-social-story-screen-card is-paused'
                : 'sf-social-story-screen-card'
            }
          >
            <div className="sf-social-story-screen-frame">
            <div className="sf-social-story-screen-progress" aria-hidden="true">
              <span
                key={current.storyId}
                style={{ animationDuration: `${STORY_FRAME_MS}ms` }}
              />
            </div>
            {current.mediaId ? (
              isVideo ? (
                <video
                  ref={videoRef}
                  key={current.mediaId}
                  src={`/api/media/${encodeURIComponent(current.mediaId)}`}
                  className={[
                    'sf-social-story-screen-media',
                    storyEffectMediaClass(current.effect),
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  style={storyMediaFrameStyle(
                    storyMediaFrameOrDefault(current.mediaScale, current.mediaX, current.mediaY),
                  )}
                  autoPlay={!paused}
                  muted={videoMuted}
                  playsInline
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- Media library redirect
                <img
                  key={current.mediaId}
                  src={`/api/media/${encodeURIComponent(current.mediaId)}`}
                  alt=""
                  className={[
                    'sf-social-story-screen-media',
                    storyEffectMediaClass(current.effect),
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  style={storyMediaFrameStyle(
                    storyMediaFrameOrDefault(current.mediaScale, current.mediaX, current.mediaY),
                  )}
                />
              )
            ) : (
              <span
                className={[
                  'sf-social-story-screen-media',
                  storyBackgroundClass(current.background),
                ]
                  .filter(Boolean)
                  .join(' ')}
              />
            )}
            {hasMusic ? (
              <audio
                key={story.storyId}
                ref={musicAudioRef}
                src={musicSrc || undefined}
                preload="auto"
                loop
              />
            ) : null}
            <StoryStickersPaint stickers={current.stickers ?? []} />
            <StoryLayersPaint layers={current.layers ?? []} />
            <StoryTagsPaint tags={current.tags ?? []} locale={locale} />
            {current.aiLabeled ? (
              <span className="sf-social-story-ai-chip" aria-label={aiChipLabel}>
                {aiChipLabel}
              </span>
            ) : null}
            <header className="sf-social-story-screen-card-bar">
              <span
                className={
                  current.seen
                    ? 'sf-social-story-screen-avatar is-seen'
                    : 'sf-social-story-screen-avatar is-unseen'
                }
              >
                <StoryCover
                  mediaId={current.mediaId}
                  mimeType={current.mimeType}
                  background={current.background}
                  className="sf-social-story-screen-avatar-img"
                />
              </span>
              <div className="sf-social-story-screen-card-heading">
                <h2 id={titleId} className="sf-social-story-screen-card-title">
                  {current.label}
                </h2>
                {hasMusic && musicCredit ? (
                  <span className="sf-social-story-screen-music">{musicCredit}</span>
                ) : null}
              </div>
              <div className="sf-social-story-screen-tools">
                <button
                  type="button"
                  className="sf-social-story-screen-tool"
                  aria-label={audible ? muteLabel : unmuteLabel}
                  aria-pressed={isVideo || hasMusic ? !audible : undefined}
                  disabled={!isVideo && !hasMusic}
                  onClick={toggleMuted}
                >
                  <i
                    className={audible ? 'fa-solid fa-volume-high' : 'fa-solid fa-volume-xmark'}
                    aria-hidden
                  />
                </button>
                <button
                  type="button"
                  className={
                    holdPaused
                      ? 'sf-social-story-screen-tool is-hold'
                      : 'sf-social-story-screen-tool'
                  }
                  aria-label={holdPaused ? playLabel : pauseLabel}
                  aria-pressed={holdPaused}
                  onClick={() => setHoldPaused((value) => !value)}
                >
                  <i
                    className={holdPaused ? 'fa-solid fa-play' : 'fa-solid fa-pause'}
                    aria-hidden
                  />
                </button>
                <StoryOptionsMenu
                  open={menuOpen}
                  box={menuBox}
                  rootRef={menuRootRef}
                  buttonRef={menuButtonRef}
                  listRef={menuListRef}
                  menuLabel={menuLabel}
                  onToggle={toggleMenu}
                  copyLinkLabel={copied ? copiedLabel : copyLinkLabel}
                  copyLinkHint={copyHint}
                  onCopy={() => {
                    void copyStoryLink()
                  }}
                  canMute={Boolean(
                    current.authorUserId &&
                      viewerUserId &&
                      current.authorUserId !== viewerUserId,
                  )}
                  authorUserId={current.authorUserId ?? ''}
                  muteLabel={muteAuthor}
                  mutingLabel={mutingAuthorLabel}
                  onMuted={onClose}
                  reportLabel={reportLabel}
                  reportSpamLabel={reportSpamLabel}
                  reportHarassmentLabel={reportHarassmentLabel}
                  reportSentLabel={reportSentLabel}
                  reportBackLabel={reportBackLabel}
                  problemLabel={problemLabel}
                  problemHint={problemHint}
                  problemSendLabel={problemSendLabel}
                  problemPendingLabel={problemPendingLabel}
                  enabledReportReasons={enabledReportReasons}
                  ownStory={Boolean(
                    current.authorUserId &&
                      viewerUserId &&
                      current.authorUserId === viewerUserId,
                  )}
                  deletable={Boolean(current.deletable)}
                  storyId={current.storyId}
                  deleteStoryLabel={deleteStoryLabel}
                  deleteStoryMessage={deleteStoryMessage}
                  onDeleted={onDeleted}
                />
              </div>
            </header>
            </div>
            <footer className="sf-social-story-screen-dock">
              {chatEnabled && viewerUserId && story.authorUserId !== viewerUserId ? (
                <form
                  key={`${story.storyId}:${replyNonce}`}
                  className="sf-social-story-screen-reply"
                  action={replyAction}
                >
                  <input type="hidden" name="storyId" value={story.storyId} />
                  <input
                    type="text"
                    name="storyReply"
                    placeholder={replyPlaceholder}
                    aria-label={replyPlaceholder}
                    autoComplete="off"
                    disabled={replyPending}
                    onFocus={() => setReplyPaused(true)}
                    onBlur={() => setReplyPaused(false)}
                  />
                  {replyState.error ? (
                    <p className="admin-inline-error" role="alert">
                      {replyState.error}
                    </p>
                  ) : null}
                </form>
              ) : null}
              {allowStoryReactions && viewerUserId ? (
              <div className="sf-social-story-screen-reactions" role="group" aria-label={reactionsLabel}>
                {REACTION_KINDS.map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    className={
                      picked === kind
                        ? 'sf-social-story-screen-react is-picked'
                        : 'sf-social-story-screen-react'
                    }
                    aria-label={kind}
                    aria-pressed={picked === kind}
                    onClick={() => {
                      const removing = picked === kind
                      const fd = new FormData()
                      fd.set('targetType', 'story')
                      fd.set('targetId', story.storyId)
                      if (removing) fd.set('remove', '1')
                      else fd.set('kind', kind)
                      startTransition(() => {
                        void setReactionAction({}, fd).then((result) => {
                          if (result.error) return
                          setPickOverride((prevPicks) => ({
                            ...prevPicks,
                            [story.storyId]: removing ? '' : kind,
                          }))
                        })
                      })
                    }}
                  >
                    <i
                      className={`sf-social-reaction-glyph ${icons[kind]}`}
                      aria-hidden
                      style={{ color: colors[kind] }}
                    />
                  </button>
                ))}
              </div>
              ) : null}
              <button
                type="button"
                className="sf-social-story-screen-tool sf-social-story-screen-share"
                aria-label={copied ? copiedLabel : shareLabel}
                onClick={() => {
                  void shareStory()
                }}
              >
                <i
                  className={copied ? 'fa-solid fa-check' : 'fa-solid fa-share'}
                  aria-hidden
                />
              </button>
              <span className="sr-only" role="status">
                {copied ? copiedLabel : ''}
              </span>
            </footer>
          </article>
        </div>
      </div>
    </div>
  )

  return createPortal(screen, document.body)
}

function absoluteStoryUrl(storyId: string): string | null {
  const relative = storyShareUrl(
    window.location.pathname,
    window.location.search,
    storyId,
  )
  if (!relative) return null
  return new URL(relative, window.location.origin).href
}

const quietInitial: SocialQuietActionState = {}
const reportInitial: SocialStoryReportActionState = {}

function StoryOptionsMenu({
  open,
  box,
  rootRef,
  buttonRef,
  listRef,
  menuLabel,
  onToggle,
  copyLinkLabel,
  copyLinkHint,
  onCopy,
  canMute,
  authorUserId,
  muteLabel,
  mutingLabel,
  onMuted,
  reportLabel,
  reportSpamLabel,
  reportHarassmentLabel,
  reportSentLabel,
  reportBackLabel,
  problemLabel,
  problemHint,
  problemSendLabel,
  problemPendingLabel,
  enabledReportReasons,
  ownStory,
  deletable,
  storyId,
  deleteStoryLabel,
  deleteStoryMessage,
  onDeleted,
}: {
  open: boolean
  box: { top: number; right: number } | null
  rootRef: React.RefObject<HTMLDivElement | null>
  buttonRef: React.RefObject<HTMLButtonElement | null>
  listRef: React.RefObject<HTMLUListElement | null>
  menuLabel: string
  onToggle: () => void
  copyLinkLabel: string
  copyLinkHint: string
  onCopy: () => void
  canMute: boolean
  authorUserId: string
  muteLabel: string
  mutingLabel: string
  onMuted: () => void
  reportLabel: string
  reportSpamLabel: string
  reportHarassmentLabel: string
  reportSentLabel: string
  reportBackLabel: string
  problemLabel: string
  problemHint: string
  problemSendLabel: string
  problemPendingLabel: string
  enabledReportReasons: readonly string[]
  ownStory: boolean
  deletable: boolean
  storyId: string
  deleteStoryLabel?: string
  deleteStoryMessage?: string
  onDeleted?: () => void
}) {
  const [muteState, muteAction, mutePending] = useActionState(muteUserAction, quietInitial)
  const [reportState, reportAction, reportPending] = useActionState(
    reportStoryAction,
    reportInitial,
  )
  const [panel, setPanel] = useState<'root' | 'report' | 'problem'>('root')
  const [problemNote, setProblemNote] = useState('')
  const closed = useRef(false)

  useEffect(() => {
    if (!muteState.ok || closed.current) return
    closed.current = true
    onMuted()
  }, [muteState.ok, onMuted])

  const abuseReasons = [
    enabledReportReasons.includes('spam')
      ? { reason: 'spam', label: reportSpamLabel }
      : null,
    enabledReportReasons.includes('harassment')
      ? { reason: 'harassment', label: reportHarassmentLabel }
      : null,
  ].filter((row): row is { reason: string; label: string } => row != null)
  const canReport = !ownStory && abuseReasons.length > 0
  const canProblem = enabledReportReasons.includes('other')

  const view = open ? panel : 'root'

  function fileReport(reason: string, note = '') {
    const fd = new FormData()
    fd.set('storyId', storyId)
    fd.set('reason', reason)
    if (note) fd.set('note', note)
    setPanel('root')
    startTransition(() => {
      void reportAction(fd)
    })
  }

  const list =
    open && box ? (
      <ul
        ref={listRef}
        className="sf-social-story-screen-menu-list"
        role="menu"
        style={{ top: box.top, right: box.right }}
      >
        {view === 'root' ? (
          <>
            <li role="none">
              <button type="button" role="menuitem" className="sf-social-story-screen-menu-item" onClick={onCopy}>
                <i className="fa-solid fa-link" aria-hidden />
                <span>
                  <span className="sf-social-story-screen-menu-title">{copyLinkLabel}</span>
                  <span className="sf-social-story-screen-menu-hint">{copyLinkHint}</span>
                </span>
              </button>
            </li>
            {canMute ? (
              <li role="none">
                <button
                  type="button"
                  role="menuitem"
                  className="sf-social-story-screen-menu-item"
                  disabled={mutePending}
                  onClick={() => {
                    const fd = new FormData()
                    fd.set('userId', authorUserId)
                    startTransition(() => {
                      void muteAction(fd)
                    })
                  }}
                >
                  <i className="fa-solid fa-user-slash" aria-hidden />
                  <span className="sf-social-story-screen-menu-title">
                    {mutePending ? mutingLabel : muteLabel}
                  </span>
                </button>
              </li>
            ) : null}
            {canReport ? (
              <li role="none">
                <button
                  type="button"
                  role="menuitem"
                  className="sf-social-story-screen-menu-item"
                  onClick={() => setPanel('report')}
                >
                  <i className="fa-solid fa-flag" aria-hidden />
                  <span className="sf-social-story-screen-menu-title">
                    {reportPending
                      ? problemPendingLabel
                      : reportState.ok
                        ? reportSentLabel
                        : reportLabel}
                  </span>
                </button>
              </li>
            ) : null}
            {canProblem ? (
              <li role="none">
                <button
                  type="button"
                  role="menuitem"
                  className="sf-social-story-screen-menu-item"
                  onClick={() => setPanel('problem')}
                >
                  <i className="fa-solid fa-circle-exclamation" aria-hidden />
                  <span className="sf-social-story-screen-menu-title">{problemLabel}</span>
                </button>
              </li>
            ) : null}
            {deletable ? (
              <li role="none">
                <DeleteStoryButton
                  storyId={storyId}
                  label={deleteStoryLabel}
                  confirmMessage={deleteStoryMessage}
                  className="sf-social-story-screen-menu-item"
                  onDeleted={onDeleted}
                />
              </li>
            ) : null}
          </>
        ) : null}
        {view === 'report' ? (
          <>
            <li role="none">
              <button
                type="button"
                role="menuitem"
                className="sf-social-story-screen-menu-item"
                onClick={() => setPanel('root')}
              >
                <span className="sf-social-story-screen-menu-title">{reportBackLabel}</span>
              </button>
            </li>
            {abuseReasons.map((row) => (
              <li key={row.reason} role="none">
                <button
                  type="button"
                  role="menuitem"
                  className="sf-social-story-screen-menu-item"
                  disabled={reportPending || reportState.ok}
                  onClick={() => fileReport(row.reason)}
                >
                  <span className="sf-social-story-screen-menu-title">
                    {reportPending ? problemPendingLabel : row.label}
                  </span>
                </button>
              </li>
            ))}
          </>
        ) : null}
        {view === 'problem' ? (
          <li role="none">
            <div className="sf-social-story-screen-menu-item">
              <span>
                <span className="sf-social-story-screen-menu-title">{problemLabel}</span>
                <textarea
                  className="sf-social-story-screen-menu-note"
                  value={problemNote}
                  maxLength={500}
                  placeholder={problemHint}
                  aria-label={problemHint}
                  onChange={(event) => setProblemNote(event.target.value)}
                />
                <button
                  type="button"
                  className="sf-social-story-screen-menu-item"
                  disabled={reportPending || !problemNote.trim() || reportState.ok}
                  onClick={() => fileReport('other', problemNote)}
                >
                  <span className="sf-social-story-screen-menu-title">
                    {reportPending ? problemPendingLabel : reportState.ok ? reportSentLabel : problemSendLabel}
                  </span>
                </button>
                <button
                  type="button"
                  className="sf-social-story-screen-menu-item"
                  onClick={() => setPanel('root')}
                >
                  <span className="sf-social-story-screen-menu-title">{reportBackLabel}</span>
                </button>
              </span>
            </div>
          </li>
        ) : null}
        {muteState.error || reportState.error ? (
          <li role="none">
            <p className="sf-social-story-screen-menu-error" role="alert">
              {reportState.error || muteState.error}
            </p>
          </li>
        ) : null}
      </ul>
    ) : null

  return (
    <div className="sf-social-story-screen-menu" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="sf-social-story-screen-menu-toggle"
        aria-label={menuLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setPanel('root')
          onToggle()
        }}
      >
        ···
      </button>
      {list && typeof document !== 'undefined' ? createPortal(list, document.body) : null}
    </div>
  )
}

