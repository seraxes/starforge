'use client'

import { useActionState, useRef } from 'react'

import { EmojiInsertButton } from '@/modules/rich-editor/api'

import {
  addPageAdminAction,
  createPageWallPostAction,
  likePageAction,
  unlikePageAction,
  type SocialPageActionState,
} from '../actions'

const initial: SocialPageActionState = {}

export function LikePageButton({ pageId }: { pageId: string }) {
  const [state, action, pending] = useActionState(likePageAction, initial)
  return (
    <form action={action}>
      <input type="hidden" name="pageId" value={pageId} />
      <button type="submit" className="sf-social-btn sf-social-btn-primary" disabled={pending}>
        {pending ? 'Liking…' : 'Like page'}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function UnlikePageButton({ pageId }: { pageId: string }) {
  const [state, action, pending] = useActionState(unlikePageAction, initial)
  return (
    <form action={action}>
      <input type="hidden" name="pageId" value={pageId} />
      <button type="submit" className="sf-social-btn" disabled={pending}>
        {pending ? 'Removing…' : 'Unlike'}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function AddPageAdminForm({ pageId }: { pageId: string }) {
  const [state, action, pending] = useActionState(addPageAdminAction, initial)
  return (
    <form action={action} className="sf-social-add-page-admin">
      <input type="hidden" name="pageId" value={pageId} />
      <label className="settings-field">
        <span>Add admin (user id)</span>
        <input type="text" name="targetUserId" required disabled={pending} />
      </label>
      <div className="sf-social-control-row">
        <button type="submit" className="sf-social-btn" disabled={pending}>
          {pending ? 'Adding…' : 'Add admin'}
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

export function PageWallComposer({ pageId }: { pageId: string }) {
  const [state, action, pending] = useActionState(createPageWallPostAction, initial)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  return (
    <form action={action} className="sf-social-page-wall-composer">
      <input type="hidden" name="pageId" value={pageId} />
      <label className="settings-field">
        <span>New wall post</span>
        <textarea ref={bodyRef} name="body" rows={3} required disabled={pending} />
      </label>
      <div className="sf-social-control-row">
        <EmojiInsertButton disabled={pending} targetRef={bodyRef} />
        <button type="submit" className="sf-social-btn sf-social-btn-primary" disabled={pending}>
          {pending ? 'Posting…' : 'Post'}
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
