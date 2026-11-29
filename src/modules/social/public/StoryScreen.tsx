'use client'

import React, { startTransition, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { recordStoryViewAction } from '../actions'
import {
  DEFAULT_REACTION_ICON_COLORS,
  DEFAULT_REACTION_ICONS,
  REACTION_KINDS,
  type ReactionIconColors,
  type ReactionIcons,
  type ReactionKind,
} from '../reactions'
import { STORY_FRAME_MS, storyAfterFrame } from '../story-frame'
import { DeleteStoryButton } from './StoryActions'
import { StoryMedia, type StoryTrayBubble, type StoryTrayCreate } from './StoryTray'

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
  /** Shown in the reply field. Sending waits until chat exists. */
  replyPlaceholder?: string
  reactionsLabel?: string
  reactionIcons?: ReactionIcons | null
  reactionIconColors?: ReactionIconColors | null
}) {
  const titleId = useId()
  const closeRef = useRef<HTMLButtonElement>(null)
  const marked = useRef(new Set<string>())
  const deadline = useRef(0)
  const [paused, setPaused] = useState(false)
  const [pickedByStory, setPickedByStory] = useState<Record<string, ReactionKind>>({})
  const index = items.findIndex((item) => item.storyId === storyId)
  const current = index >= 0 ? items[index] : null
  const prev = index > 0 ? items[index - 1] : null
  const next = index >= 0 && index < items.length - 1 ? items[index + 1] : null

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
    deadline.current = Date.now() + STORY_FRAME_MS
  }, [current?.storyId])

  useEffect(() => {
    if (!current || paused) return
    const wait = Math.max(0, deadline.current - Date.now())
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
    return () => window.clearTimeout(timer)
  }, [current, paused, items, onClose, onOpenStory])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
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
  }, [onClose, onOpenStory, prev, next])

  if (typeof document === 'undefined' || !current) return null

  const icons = reactionIcons ?? DEFAULT_REACTION_ICONS
  const colors = reactionIconColors ?? DEFAULT_REACTION_ICON_COLORS
  const picked = pickedByStory[current.storyId] ?? null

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
                      <StoryMedia
                        mediaId={item.mediaId}
                        mimeType={item.mimeType}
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
            {current.mimeType?.startsWith('video/') ? (
              <video
                key={current.mediaId}
                src={`/api/media/${encodeURIComponent(current.mediaId)}`}
                className="sf-social-story-screen-media"
                autoPlay
                muted
                playsInline
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- Media library redirect
              <img
                key={current.mediaId}
                src={`/api/media/${encodeURIComponent(current.mediaId)}`}
                alt=""
                className="sf-social-story-screen-media"
              />
            )}
            <header className="sf-social-story-screen-card-bar">
              <span
                className={
                  current.seen
                    ? 'sf-social-story-screen-avatar is-seen'
                    : 'sf-social-story-screen-avatar is-unseen'
                }
              >
                <StoryMedia
                  mediaId={current.mediaId}
                  mimeType={current.mimeType}
                  className="sf-social-story-screen-avatar-img"
                />
              </span>
              <h2 id={titleId} className="sf-social-story-screen-card-title">
                {current.label}
              </h2>
              {current.deletable ? (
                <DeleteStoryButton
                  storyId={current.storyId}
                  label={deleteStoryLabel}
                  confirmMessage={deleteStoryMessage}
                  className="sf-social-story-screen-delete"
                  onDeleted={onDeleted}
                />
              ) : null}
            </header>
            </div>
            <footer className="sf-social-story-screen-dock">
              <form
                className="sf-social-story-screen-reply"
                onSubmit={(event) => event.preventDefault()}
              >
                <input
                  type="text"
                  name="storyReply"
                  placeholder={replyPlaceholder}
                  aria-label={replyPlaceholder}
                  autoComplete="off"
                  onFocus={() => setPaused(true)}
                  onBlur={() => setPaused(false)}
                />
              </form>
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
                    onClick={() =>
                      setPickedByStory((prevPicks) => {
                        const nextPicks = { ...prevPicks }
                        if (nextPicks[current.storyId] === kind) delete nextPicks[current.storyId]
                        else nextPicks[current.storyId] = kind
                        return nextPicks
                      })
                    }
                  >
                    <i
                      className={`sf-social-reaction-glyph ${icons[kind]}`}
                      aria-hidden
                      style={{ color: colors[kind] }}
                    />
                  </button>
                ))}
              </div>
            </footer>
          </article>
        </div>
      </div>
    </div>
  )

  return createPortal(screen, document.body)
}
