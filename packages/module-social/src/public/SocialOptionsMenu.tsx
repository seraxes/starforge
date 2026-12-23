'use client'

import React, { useActionState, useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'

import {
  blockUserAction,
  deleteCommentAction,
  deletePostAction,
  editPostAction,
  hideGroupCommentAction,
  hideGroupWallPostAction,
  muteUserAction,
  reportCommentAction,
  reportPostAction,
  unmuteUserAction,
  type SocialCommentActionState,
  type SocialFeedActionState,
  type SocialGroupActionState,
  type SocialPeopleActionState,
  type SocialPostReportActionState,
  type SocialQuietActionState,
} from '../actions'
import { SocialEmojiInsertButton } from './SocialEmojiInsert'
import { useHideItem } from './HideableShell'
import { useQuietHidePost } from './QuietPostShell'
import { SocialConfirmDialog } from './SocialConfirmDialog'
import { useDismissible } from './useDismissible'

const feedInitial: SocialFeedActionState = {}
const commentInitial: SocialCommentActionState = {}
const peopleInitial: SocialPeopleActionState = {}
const quietInitial: SocialQuietActionState = {}
const reportInitial: SocialPostReportActionState = {}
const groupInitial: SocialGroupActionState = {}
const DEFAULT_REPORT_REASONS = ['spam', 'harassment'] as const

type ConfirmKind = 'delete' | 'block' | null

function abuseReportReasons(
  enabledReportReasons: readonly string[],
  spamLabel: string,
  harassmentLabel: string,
): Array<{ reason: string; label: string }> {
  return [
    enabledReportReasons.includes('spam')
      ? { reason: 'spam', label: spamLabel }
      : null,
    enabledReportReasons.includes('harassment')
      ? { reason: 'harassment', label: harassmentLabel }
      : null,
  ].filter((row): row is { reason: string; label: string } => row != null)
}

/**
 * Post ··· menu.
 * Own post: Edit + Delete.
 * Someone else’s: Hide this post + Mute + Block + Report; staff also get Edit + Delete.
 */
export function PostOptionsMenu({
  postId,
  viewerUserId,
  authorUserId,
  authorName,
  canModerate = false,
  canHideGroupWall = false,
  isMuted = false,
  enabledReportReasons = DEFAULT_REPORT_REASONS,
  onEdit,
}: {
  postId: string
  viewerUserId: string
  authorUserId: string
  authorName: string
  /** App admin / developer / Social staff — Edit/Delete any post. */
  canModerate?: boolean
  /** Group moderator or Social staff — hide another member’s wall post. */
  canHideGroupWall?: boolean
  /** Viewer already muted this author. */
  isMuted?: boolean
  /** Pack report reasons; spam / harassment follow the member report flow. */
  enabledReportReasons?: readonly string[]
  /** Opens the inline edit form. */
  onEdit?: () => void
}) {
  const t = useTranslations('product:social')
  const router = useRouter()
  const hide = useQuietHidePost()
  const [open, setOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [confirm, setConfirm] = useState<ConfirmKind>(null)
  const rootRef = useDismissible<HTMLDivElement>(open, () => {
    setOpen(false)
    setReportOpen(false)
  })
  const [deleteState, deleteAction, deletePending] = useActionState(
    deletePostAction,
    feedInitial,
  )
  const [blockState, blockAction, blockPending] = useActionState(
    blockUserAction,
    peopleInitial,
  )
  const [muteState, muteAction, mutePending] = useActionState(
    muteUserAction,
    quietInitial,
  )
  const [unmuteState, unmuteAction, unmutePending] = useActionState(
    unmuteUserAction,
    quietInitial,
  )
  const [reportState, reportAction, reportPending] = useActionState(
    reportPostAction,
    reportInitial,
  )
  const [hideGroupState, hideGroupAction, hideGroupPending] = useActionState(
    hideGroupWallPostAction,
    groupInitial,
  )
  const [pending, startTransition] = useTransition()
  const isAuthor = viewerUserId.trim() === authorUserId.trim()
  const canManage = isAuthor || canModerate
  const showQuietTools = !isAuthor
  const reportReasons = abuseReportReasons(
    enabledReportReasons,
    t('storyReportSpam'),
    t('storyReportHarassment'),
  )
  const canReport = showQuietTools && reportReasons.length > 0
  const busy =
    deletePending ||
    blockPending ||
    mutePending ||
    unmutePending ||
    reportPending ||
    hideGroupPending ||
    pending

  useEffect(() => {
    if (!deleteState.ok) return
    setOpen(false)
    setReportOpen(false)
    setConfirm(null)
    router.refresh()
  }, [deleteState, router])

  useEffect(() => {
    if (!blockState.ok) return
    setOpen(false)
    setReportOpen(false)
    setConfirm(null)
    router.refresh()
  }, [blockState, router])

  useEffect(() => {
    if (!muteState.ok && !unmuteState.ok) return
    setOpen(false)
    setReportOpen(false)
    router.refresh()
  }, [muteState, unmuteState, router])

  useEffect(() => {
    if (!reportState.ok) return
    setOpen(false)
    setReportOpen(false)
    router.refresh()
  }, [reportState, router])

  useEffect(() => {
    if (!hideGroupState.ok) return
    setOpen(false)
    setReportOpen(false)
    router.refresh()
  }, [hideGroupState, router])

  return (
    <div className="sf-social-post-menu" ref={rootRef}>
      <button
        type="button"
        className="ghost sf-social-post-menu-toggle"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={t('postOptions')}
        onClick={() => {
          setOpen((value) => !value)
          setReportOpen(false)
        }}
      >
        ···
      </button>
      {open ? (
        <ul className="sf-social-post-menu-list" role="menu">
          {reportOpen && canReport ? (
            <>
              <li role="none">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => setReportOpen(false)}
                >
                  {t('storyReportBack')}
                </button>
              </li>
              {reportReasons.map((row) => (
                <li key={row.reason} role="none">
                  <button
                    type="button"
                    role="menuitem"
                    disabled={busy || Boolean(reportState.ok)}
                    onClick={() => {
                      const fd = new FormData()
                      fd.set('postId', postId)
                      fd.set('reason', row.reason)
                      startTransition(() => {
                        void reportAction(fd)
                      })
                    }}
                  >
                    {row.label}
                  </button>
                </li>
              ))}
            </>
          ) : (
            <>
              {canManage ? (
                <>
                  <li role="none">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpen(false)
                        onEdit?.()
                      }}
                    >
                      {t('editPost')}
                    </button>
                  </li>
                  <li role="none">
                    <button
                      type="button"
                      role="menuitem"
                      disabled={busy}
                      onClick={() => {
                        setOpen(false)
                        setConfirm('delete')
                      }}
                    >
                      {deletePending ? t('deleting') : t('deletePost')}
                    </button>
                  </li>
                </>
              ) : null}
              {canHideGroupWall ? (
                <li role="none">
                  <button
                    type="button"
                    role="menuitem"
                    disabled={busy}
                    onClick={() => {
                      setOpen(false)
                      const fd = new FormData()
                      fd.set('postId', postId)
                      startTransition(() => {
                        void hideGroupAction(fd)
                      })
                    }}
                  >
                    {hideGroupPending
                      ? t('hidingGroupWallPost')
                      : t('hideGroupWallPost')}
                  </button>
                </li>
              ) : null}
              {showQuietTools ? (
                <>
                  <li role="none">
                    <button
                      type="button"
                      role="menuitem"
                      disabled={busy}
                      onClick={() => {
                        setOpen(false)
                        hide()
                      }}
                    >
                      {t('hideThisPost')}
                    </button>
                  </li>
                  <li role="none">
                    <button
                      type="button"
                      role="menuitem"
                      disabled={busy}
                      onClick={() => {
                        setOpen(false)
                        const fd = new FormData()
                        fd.set('userId', authorUserId)
                        startTransition(() => {
                          void (isMuted ? unmuteAction(fd) : muteAction(fd))
                        })
                      }}
                    >
                      {mutePending || unmutePending
                        ? isMuted
                          ? t('unmuting')
                          : t('muting')
                        : isMuted
                          ? t('unmuteAuthor', { name: authorName })
                          : t('muteAuthor', { name: authorName })}
                    </button>
                  </li>
                  <li role="none">
                    <button
                      type="button"
                      role="menuitem"
                      disabled={busy}
                      onClick={() => {
                        setOpen(false)
                        setConfirm('block')
                      }}
                    >
                      {blockPending ? t('blocking') : t('blockAuthor', { name: authorName })}
                    </button>
                  </li>
                  {canReport ? (
                    <li role="none">
                      <button
                        type="button"
                        role="menuitem"
                        disabled={busy}
                        onClick={() => setReportOpen(true)}
                      >
                        {reportState.ok ? t('storyReportSent') : t('postReport')}
                      </button>
                    </li>
                  ) : null}
                </>
              ) : null}
            </>
          )}
        </ul>
      ) : null}
      {deleteState.error ? (
        <p className="admin-inline-error" role="alert">
          {deleteState.error}
        </p>
      ) : null}
      {blockState.error ? (
        <p className="admin-inline-error" role="alert">
          {blockState.error}
        </p>
      ) : null}
      {muteState.error || unmuteState.error ? (
        <p className="admin-inline-error" role="alert">
          {muteState.error || unmuteState.error}
        </p>
      ) : null}
      {reportState.error ? (
        <p className="admin-inline-error" role="alert">
          {reportState.error}
        </p>
      ) : null}
      {hideGroupState.error ? (
        <p className="admin-inline-error" role="alert">
          {hideGroupState.error}
        </p>
      ) : null}
      <SocialConfirmDialog
        open={confirm === 'delete'}
        title={t('deletePost')}
        message={t('deletePostMessage')}
        confirmLabel={t('delete')}
        cancelLabel={t('cancel')}
        danger
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null)
          const fd = new FormData()
          fd.set('postId', postId)
          startTransition(() => {
            void deleteAction(fd)
          })
        }}
      />
      <SocialConfirmDialog
        open={confirm === 'block'}
        title={t('blockAuthor', { name: authorName })}
        message={t('blockAuthorMessage', { name: authorName })}
        confirmLabel={t('block')}
        cancelLabel={t('cancel')}
        danger
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null)
          const fd = new FormData()
          fd.set('userId', authorUserId)
          startTransition(() => {
            void blockAction(fd)
          })
        }}
      />
    </div>
  )
}

/**
 * Reply ··· on the right.
 * Own / staff: Edit/Delete when allowed.
 * Someone else’s: Hide + Mute + Block + Report (kept even when staff can also edit).
 */
export function CommentOptionsMenu({
  commentId,
  postId,
  authorUserId,
  authorName,
  viewerUserId,
  canEdit,
  canDelete,
  canHideGroupComment = false,
  isMuted = false,
  enabledReportReasons = DEFAULT_REPORT_REASONS,
  onEdit,
}: {
  commentId: string
  postId: string
  authorUserId: string
  authorName: string
  viewerUserId: string | null
  canEdit: boolean
  canDelete: boolean
  /** Group moderator or Social staff — hide another member’s wall comment. */
  canHideGroupComment?: boolean
  isMuted?: boolean
  /** Pack report reasons; spam / harassment follow the member report flow. */
  enabledReportReasons?: readonly string[]
  onEdit?: () => void
}) {
  const t = useTranslations('product:social')
  const router = useRouter()
  const hide = useHideItem()
  const [open, setOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [confirm, setConfirm] = useState<ConfirmKind>(null)
  const rootRef = useDismissible<HTMLDivElement>(open, () => {
    setOpen(false)
    setReportOpen(false)
  })
  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteCommentAction,
    commentInitial,
  )
  const [blockState, blockAction, blockPending] = useActionState(
    blockUserAction,
    peopleInitial,
  )
  const [muteState, muteAction, mutePending] = useActionState(
    muteUserAction,
    quietInitial,
  )
  const [unmuteState, unmuteAction, unmutePending] = useActionState(
    unmuteUserAction,
    quietInitial,
  )
  const [reportState, reportAction, reportPending] = useActionState(
    reportCommentAction,
    reportInitial,
  )
  const [hideGroupState, hideGroupAction, hideGroupPending] = useActionState(
    hideGroupCommentAction,
    commentInitial,
  )
  const [pending, startTransition] = useTransition()

  const isOwn = Boolean(viewerUserId) && viewerUserId === authorUserId
  const showQuietTools = Boolean(viewerUserId) && !isOwn
  const reportReasons = abuseReportReasons(
    enabledReportReasons,
    t('storyReportSpam'),
    t('storyReportHarassment'),
  )
  const canReport = showQuietTools && reportReasons.length > 0
  const busy =
    deletePending ||
    blockPending ||
    mutePending ||
    unmutePending ||
    reportPending ||
    hideGroupPending ||
    pending

  useEffect(() => {
    if (!deleteState.ok) return
    setOpen(false)
    setReportOpen(false)
    setConfirm(null)
    router.refresh()
  }, [deleteState, router])

  useEffect(() => {
    if (!blockState.ok) return
    setOpen(false)
    setReportOpen(false)
    setConfirm(null)
    router.refresh()
  }, [blockState, router])

  useEffect(() => {
    if (!muteState.ok && !unmuteState.ok) return
    setOpen(false)
    setReportOpen(false)
    router.refresh()
  }, [muteState, unmuteState, router])

  useEffect(() => {
    if (!reportState.ok) return
    setOpen(false)
    setReportOpen(false)
    router.refresh()
  }, [reportState, router])

  useEffect(() => {
    if (!hideGroupState.ok) return
    setOpen(false)
    setReportOpen(false)
    router.refresh()
  }, [hideGroupState, router])

  if (!canEdit && !canDelete && !showQuietTools && !canHideGroupComment) return null

  return (
    <div className="sf-social-post-menu sf-social-comment-menu" ref={rootRef}>
      <button
        type="button"
        className="ghost sf-social-post-menu-toggle"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={t('commentOptions')}
        onClick={() => {
          setOpen((value) => !value)
          setReportOpen(false)
        }}
      >
        ···
      </button>
      {open ? (
        <ul className="sf-social-post-menu-list" role="menu">
          {reportOpen && canReport ? (
            <>
              <li role="none">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => setReportOpen(false)}
                >
                  {t('storyReportBack')}
                </button>
              </li>
              {reportReasons.map((row) => (
                <li key={row.reason} role="none">
                  <button
                    type="button"
                    role="menuitem"
                    disabled={busy || Boolean(reportState.ok)}
                    onClick={() => {
                      const fd = new FormData()
                      fd.set('postId', postId)
                      fd.set('commentId', commentId)
                      fd.set('reason', row.reason)
                      startTransition(() => {
                        void reportAction(fd)
                      })
                    }}
                  >
                    {row.label}
                  </button>
                </li>
              ))}
            </>
          ) : (
            <>
              {canEdit ? (
                <li role="none">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpen(false)
                      onEdit?.()
                    }}
                  >
                    {t('edit')}
                  </button>
                </li>
              ) : null}
              {canDelete ? (
                <li role="none">
                  <button
                    type="button"
                    role="menuitem"
                    disabled={busy}
                    onClick={() => {
                      setOpen(false)
                      setConfirm('delete')
                    }}
                  >
                    {deletePending ? t('deleting') : t('delete')}
                  </button>
                </li>
              ) : null}
              {canHideGroupComment ? (
                <li role="none">
                  <button
                    type="button"
                    role="menuitem"
                    disabled={busy}
                    onClick={() => {
                      setOpen(false)
                      const fd = new FormData()
                      fd.set('commentId', commentId)
                      startTransition(() => {
                        void hideGroupAction(fd)
                      })
                    }}
                  >
                    {hideGroupPending
                      ? t('hidingGroupComment')
                      : t('hideGroupComment')}
                  </button>
                </li>
              ) : null}
              {showQuietTools ? (
                <>
                  <li role="none">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpen(false)
                        hide()
                      }}
                    >
                      {t('hide')}
                    </button>
                  </li>
                  <li role="none">
                    <button
                      type="button"
                      role="menuitem"
                      disabled={busy}
                      onClick={() => {
                        setOpen(false)
                        const fd = new FormData()
                        fd.set('userId', authorUserId)
                        startTransition(() => {
                          void (isMuted ? unmuteAction(fd) : muteAction(fd))
                        })
                      }}
                    >
                      {mutePending || unmutePending
                        ? isMuted
                          ? t('unmuting')
                          : t('muting')
                        : isMuted
                          ? t('unmuteAuthor', { name: authorName })
                          : t('muteAuthor', { name: authorName })}
                    </button>
                  </li>
                  <li role="none">
                    <button
                      type="button"
                      role="menuitem"
                      disabled={busy}
                      onClick={() => {
                        setOpen(false)
                        setConfirm('block')
                      }}
                    >
                      {blockPending ? t('blocking') : t('blockAuthor', { name: authorName })}
                    </button>
                  </li>
                  {canReport ? (
                    <li role="none">
                      <button
                        type="button"
                        role="menuitem"
                        disabled={busy}
                        onClick={() => setReportOpen(true)}
                      >
                        {reportState.ok ? t('storyReportSent') : t('commentReport')}
                      </button>
                    </li>
                  ) : null}
                </>
              ) : null}
            </>
          )}
        </ul>
      ) : null}
      {deleteState.error ? (
        <p className="admin-inline-error" role="alert">
          {deleteState.error}
        </p>
      ) : null}
      {blockState.error ? (
        <p className="admin-inline-error" role="alert">
          {blockState.error}
        </p>
      ) : null}
      {muteState.error || unmuteState.error ? (
        <p className="admin-inline-error" role="alert">
          {muteState.error || unmuteState.error}
        </p>
      ) : null}
      {reportState.error ? (
        <p className="admin-inline-error" role="alert">
          {reportState.error}
        </p>
      ) : null}
      {hideGroupState.error ? (
        <p className="admin-inline-error" role="alert">
          {hideGroupState.error}
        </p>
      ) : null}
      <SocialConfirmDialog
        open={confirm === 'delete'}
        title={t('deleteComment')}
        message={t('deleteCommentMessage')}
        confirmLabel={t('delete')}
        cancelLabel={t('cancel')}
        danger
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null)
          const fd = new FormData()
          fd.set('commentId', commentId)
          startTransition(() => {
            void deleteAction(fd)
          })
        }}
      />
      <SocialConfirmDialog
        open={confirm === 'block'}
        title={t('blockAuthor', { name: authorName })}
        message={t('blockAuthorMessage', { name: authorName })}
        confirmLabel={t('block')}
        cancelLabel={t('cancel')}
        danger
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null)
          const fd = new FormData()
          fd.set('userId', authorUserId)
          startTransition(() => {
            void blockAction(fd)
          })
        }}
      />
    </div>
  )
}

/** Inline post body editor opened from ··· Edit post. */
export function PostEditForm({
  postId,
  plainBody,
  onCancel,
}: {
  postId: string
  plainBody: string
  onCancel: () => void
}) {
  const t = useTranslations('product:social')
  const router = useRouter()
  const [editState, editAction, editPending] = useActionState(editPostAction, feedInitial)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const onCancelRef = React.useRef(onCancel)
  onCancelRef.current = onCancel

  useEffect(() => {
    if (!editState.ok) return
    onCancelRef.current()
    router.refresh()
  }, [editState, router])

  return (
    <form action={editAction} className="sf-social-post-edit">
      <input type="hidden" name="postId" value={postId} />
      <textarea
        ref={bodyRef}
        name="body"
        className="sf-social-stage-caption"
        rows={3}
        maxLength={8000}
        defaultValue={plainBody}
        disabled={editPending}
        aria-label={t('editPost')}
        required
      />
      <div className="sf-social-post-edit-actions">
        <SocialEmojiInsertButton disabled={editPending} targetRef={bodyRef} />
        <button type="submit" className="sf-social-btn sf-social-btn-primary" disabled={editPending}>
          {editPending ? t('saving') : t('save')}
        </button>
        <button
          type="button"
          className="sf-social-btn sf-social-btn-ghost"
          disabled={editPending}
          onClick={onCancel}
        >
          {t('cancel')}
        </button>
      </div>
      {editState.error ? (
        <p className="admin-inline-error" role="alert">
          {editState.error}
        </p>
      ) : null}
    </form>
  )
}
