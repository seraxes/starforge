'use client'

import { useRouter } from 'next/navigation'
import React, { startTransition, useActionState, useEffect, useRef, useState } from 'react'

import { MemberMediaPicker } from '@/modules/media/api'

import {
  createStoryAction,
  deleteStoryAction,
  recordStoryViewAction,
  type SocialStoryActionState,
} from '../actions'
import { SocialConfirmDialog } from './SocialConfirmDialog'

const initial: SocialStoryActionState = {}

export function CreateStoryForm({ onPosted }: { onPosted?: () => void }) {
  const [state, action, pending] = useActionState(createStoryAction, initial)
  const [mediaId, setMediaId] = useState('')
  const posted = useRef(false)

  useEffect(() => {
    if (!state.ok || posted.current) return
    posted.current = true
    onPosted?.()
  }, [state.ok, onPosted])

  return (
    <form action={action} className="sf-social-create-story">
      <input type="hidden" name="mediaId" value={mediaId} />
      <div className="settings-field settings-field-wide">
        <span>Photo or video</span>
        {mediaId ? (
          <div className="sf-social-control-row">
            {/* eslint-disable-next-line @next/next/no-img-element -- Media library redirect */}
            <img
              src={`/api/media/${encodeURIComponent(mediaId)}`}
              alt=""
              className="sf-social-story-preview"
            />
            <button
              type="button"
              className="sf-social-btn"
              disabled={pending}
              onClick={() => setMediaId('')}
            >
              Remove
            </button>
          </div>
        ) : (
          <MemberMediaPicker
            key={mediaId || 'empty-story-media'}
            label="Add photo or video"
            value=""
            onChange={(id) => {
              if (id) setMediaId(id)
            }}
            context="social-story"
            chrome="public"
            shape="wide"
            disabled={pending}
            hint="One image or one video. File stays in Media. Expires in 24 hours."
          />
        )}
      </div>
      <div className="sf-social-control-row">
        <button
          type="submit"
          className="sf-social-btn sf-social-btn-primary"
          disabled={pending || !mediaId}
        >
          {pending ? 'Posting…' : 'Post story'}
        </button>
      </div>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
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
