'use client'

import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import React, {
  startTransition,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'

import { MemberMediaPicker } from '@/modules/media/api'

import {
  createStoryAction,
  deleteStoryAction,
  recordStoryViewAction,
  type SocialStoryActionState,
} from '../actions'
import { SocialConfirmDialog } from './SocialConfirmDialog'

const initial: SocialStoryActionState = {}

/**
 * Tools drawn on the story editor. None of these open a panel yet —
 * the buttons stay in the chrome until music, stickers, text, effects,
 * mentions, and the AI label exist.
 */
const STORY_EDITOR_TOOLS = ['music', 'stickers', 'text', 'effects', 'mention', 'ai'] as const

type StoryEditorTool = (typeof STORY_EDITOR_TOOLS)[number]

function StoryToolIcon({ kind }: { kind: StoryEditorTool }) {
  if (kind === 'text') {
    return (
      <span className="sf-social-story-editor-aa" aria-hidden="true">
        Aa
      </span>
    )
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {kind === 'music' ? (
        <>
          <path
            d="M9 18.2a2.4 2.4 0 1 1-1.6-2.26V6.4L19 4.2v9.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="16.6" cy="16" r="2.4" fill="none" stroke="currentColor" strokeWidth="1.75" />
        </>
      ) : null}
      {kind === 'stickers' ? (
        <>
          <rect x="4" y="4" width="16" height="16" rx="4.5" fill="none" stroke="currentColor" strokeWidth="1.75" />
          <circle cx="9.4" cy="10.4" r="1.05" fill="currentColor" />
          <circle cx="14.6" cy="10.4" r="1.05" fill="currentColor" />
          <path
            d="M9 14.3c.75.9 1.75 1.35 3 1.35s2.25-.45 3-1.35"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </>
      ) : null}
      {kind === 'effects' ? (
        <path
          d="M16.5 5.2c2.4 1.1 3.8 3 3.3 5.2-.5 2.2-2.4 3.3-4.4 2.8-1.5-.4-2.4-1.5-2.2-2.8.2-1.1 1.2-1.8 2.3-1.6M7.2 10.4C5 11.2 3.6 13 3.8 15.2c.3 2.6 2.6 4.4 5.6 4.2 3.4-.2 5.8-2.4 5.6-5.4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
      ) : null}
      {kind === 'mention' ? (
        <>
          <circle cx="12" cy="12" r="3.15" fill="none" stroke="currentColor" strokeWidth="1.75" />
          <path
            d="M15.1 12.2v1.2a2.15 2.15 0 0 0 4.3 0V12a7.4 7.4 0 1 0-2.8 5.8"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </>
      ) : null}
      {kind === 'ai' ? (
        <>
          <rect x="3.5" y="6.5" width="11" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="1.75" />
          <path
            d="M12.5 12H20M16.8 8.8 20 12l-3.2 3.2"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : null}
    </svg>
  )
}

function StoryPersonIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="9" r="3.1" fill="currentColor" />
      <path
        d="M6.2 18.6c.9-2.7 3-4.1 5.8-4.1s4.9 1.4 5.8 4.1"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  )
}

function StoryStarIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="m12 3.6 2.2 5.3 5.7.5-4.3 3.7 1.3 5.5L12 15.8 7.1 18.6 8.4 13.1 4.1 9.4l5.7-.5Z"
        fill="currentColor"
      />
    </svg>
  )
}

/**
 * One story editor for every width. The stage is the photo; the round tools
 * are placeholders. Share is the only control that posts.
 */
export function CreateStoryForm({
  onPosted,
  onClose,
  heading = 'New story',
}: {
  onPosted?: () => void
  onClose?: () => void
  heading?: string
}) {
  const t = useTranslations('product:social')
  const titleId = useId()
  const backRef = useRef<HTMLButtonElement>(null)
  const [state, action, pending] = useActionState(createStoryAction, initial)
  const [mediaId, setMediaId] = useState('')
  const posted = useRef(false)
  const toolLabel: Record<StoryEditorTool, string> = {
    music: t('storyToolMusic'),
    stickers: t('storyToolStickers'),
    text: t('storyToolText'),
    effects: t('storyToolEffects'),
    mention: t('storyToolMention'),
    ai: t('storyToolAiLabel'),
  }

  useEffect(() => {
    if (!state.ok || posted.current) return
    posted.current = true
    onPosted?.()
  }, [state.ok, onPosted])

  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    backRef.current?.focus()
    return () => {
      document.body.style.overflow = prevOverflow
    }
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !onClose) return
      if (document.querySelector('.sf-member-media-library-modal')) return
      event.preventDefault()
      onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  if (typeof document === 'undefined') return null

  const editor = (
    <form
      action={action}
      className={
        mediaId ? 'sf-social-story-editor is-ready' : 'sf-social-story-editor'
      }
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className="sf-social-story-editor-sheet">
        <h2 id={titleId} className="sf-social-story-editor-title">
          {heading}
        </h2>
        <header className="sf-social-story-editor-top">
          <button
            ref={backRef}
            type="button"
            className="sf-social-story-editor-iconbtn"
            aria-label={t('storyBack')}
            onClick={onClose}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path
                d="M15 5 8 12l7 7"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <button
            type="button"
            className="sf-social-story-editor-iconbtn"
            aria-label={t('closeStoryPanel')}
            onClick={onClose}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path
                d="M7 7l10 10M17 7 7 17"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </header>

        <div className="sf-social-story-editor-stage">
          {mediaId ? (
            // eslint-disable-next-line @next/next/no-img-element -- Media library redirect
            <img
              src={`/api/media/${encodeURIComponent(mediaId)}`}
              alt=""
              className="sf-social-story-editor-media"
            />
          ) : null}
          <div className="sf-social-story-editor-pick">
            <input type="hidden" name="mediaId" value={mediaId} />
            <MemberMediaPicker
              key={mediaId || 'empty-story-media'}
              label={t('storyCreateHint')}
              value={mediaId}
              onChange={(id) => setMediaId(id)}
              context="social-story"
              chrome="public"
              shape="wide"
              showPreview={false}
              disabled={pending}
              hint={t('storyMediaHint')}
            />
          </div>
        </div>

        <footer className="sf-social-story-editor-dock">
          <div className="sf-social-story-editor-tools" role="toolbar" aria-label={t('storyEditorTools')}>
            {STORY_EDITOR_TOOLS.map((kind) => (
              <button
                key={kind}
                type="button"
                className="sf-social-story-editor-tool"
                disabled
                aria-label={toolLabel[kind]}
                title={toolLabel[kind]}
              >
                <StoryToolIcon kind={kind} />
              </button>
            ))}
          </div>
          <div className="sf-social-story-editor-sharebar">
            <button
              type="button"
              className="sf-social-story-editor-chip is-friends"
              disabled
              aria-label={t('audienceFriends')}
            >
              <StoryPersonIcon />
              <span>{t('audienceFriends')}</span>
            </button>
            <button
              type="button"
              className="sf-social-story-editor-chip is-nearby"
              disabled
              aria-label={t('storyNearby')}
            >
              <StoryStarIcon />
              <span>{t('storyNearby')}</span>
            </button>
            <button
              type="submit"
              className="sf-social-story-editor-share"
              disabled={pending || !mediaId}
            >
              {pending ? t('storySharing') : t('storyShare')}
            </button>
          </div>
          {state.error ? (
            <p className="sf-social-story-editor-error" role="alert">
              {state.error}
            </p>
          ) : null}
        </footer>
      </div>
    </form>
  )

  return createPortal(editor, document.body)
}

export function DeleteStoryButton({
  storyId,
  label = 'Delete story',
  confirmMessage = 'Delete this story? It leaves your story row.',
  className,
  onDeleted,
}: {
  storyId: string
  label?: string
  confirmMessage?: string
  className?: string
  onDeleted?: () => void
}) {
  const router = useRouter()
  const [state, action, pending] = useActionState(deleteStoryAction, initial)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const deleted = useRef(false)

  useEffect(() => {
    if (!state.ok || deleted.current) return
    deleted.current = true
    onDeleted?.()
    router.refresh()
  }, [state.ok, onDeleted, router])

  return (
    <>
      <button
        type="button"
        className={className ?? 'sf-social-btn'}
        disabled={pending}
        onClick={() => setConfirmOpen(true)}
      >
        {pending ? 'Deleting…' : label}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
      <SocialConfirmDialog
        open={confirmOpen}
        title={label}
        message={confirmMessage}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        danger
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false)
          const fd = new FormData()
          fd.set('storyId', storyId)
          startTransition(() => {
            void action(fd)
          })
        }}
      />
    </>
  )
}

export function MarkStorySeenButton({ storyId }: { storyId: string }) {
  const [state, action, pending] = useActionState(recordStoryViewAction, initial)
  return (
    <form action={action} className="sf-social-story-seen-form">
      <input type="hidden" name="storyId" value={storyId} />
      <button type="submit" className="sf-social-btn" disabled={pending}>
        {pending ? 'Marking…' : 'Mark seen'}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}
