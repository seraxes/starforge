'use client'

import React, { useActionState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'

import {
  acceptFriendAction,
  cancelFriendAction,
  declineFriendAction,
  requestFriendAction,
  unblockUserAction,
  unfriendAction,
  type SocialPeopleActionState,
} from '../actions'
import type { PeopleFriendButtonStatus } from '../people'

const initial: SocialPeopleActionState = {}

export type FriendButtonStatus = PeopleFriendButtonStatus

export function RequestFriendButton({
  userId,
  status = 'none',
}: {
  userId: string
  /** Server-known friendship state so reload keeps the right label. */
  status?: FriendButtonStatus
}) {
  const t = useTranslations('product:social')
  const router = useRouter()
  const [state, action, pending] = useActionState(requestFriendAction, initial)

  useEffect(() => {
    if (state.ok) router.refresh()
  }, [state.ok, router])

  if (status === 'friends') {
    return (
      <div className="sf-social-people-actions">
        <p className="sf-social-people-action sf-social-people-status layout-muted">
          {t('friendsAlready')}
        </p>
        <UnfriendButton userId={userId} />
      </div>
    )
  }

  if (status === 'outgoing' || state.ok) {
    return (
      <div className="sf-social-people-actions">
        <p className="sf-social-people-action sf-social-people-status layout-muted">
          {t('friendRequestSent')}
        </p>
        <CancelFriendRequestButton userId={userId} />
      </div>
    )
  }

  return (
    <form action={action} className="sf-social-people-action">
      <input type="hidden" name="userId" value={userId} />
      <button type="submit" className="sf-social-people-btn" disabled={pending}>
        {pending ? t('sendingFriendRequest') : t('addFriend')}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function IncomingRequestActions({ userId }: { userId: string }) {
  const t = useTranslations('product:social')
  const router = useRouter()
  const [acceptState, acceptAction, acceptPending] = useActionState(acceptFriendAction, initial)
  const [declineState, declineAction, declinePending] = useActionState(
    declineFriendAction,
    initial,
  )
  const error = acceptState.error || declineState.error

  useEffect(() => {
    if (acceptState.ok || declineState.ok) router.refresh()
  }, [acceptState.ok, declineState.ok, router])

  return (
    <div className="sf-social-people-actions">
      <form action={acceptAction} className="sf-social-people-action">
        <input type="hidden" name="userId" value={userId} />
        <button
          type="submit"
          className="sf-social-people-btn sf-social-people-btn-primary"
          disabled={acceptPending || declinePending}
        >
          {acceptPending ? t('acceptingFriend') : t('acceptFriend')}
        </button>
      </form>
      <form action={declineAction} className="sf-social-people-action">
        <input type="hidden" name="userId" value={userId} />
        <button
          type="submit"
          className="sf-social-people-btn"
          disabled={acceptPending || declinePending}
        >
          {declinePending ? t('decliningFriend') : t('declineFriend')}
        </button>
      </form>
      {error ? (
        <p className="sf-social-inline-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}

export function CancelFriendRequestButton({ userId }: { userId: string }) {
  const t = useTranslations('product:social')
  const router = useRouter()
  const [state, action, pending] = useActionState(cancelFriendAction, initial)

  useEffect(() => {
    if (state.ok) router.refresh()
  }, [state.ok, router])

  return (
    <form action={action} className="sf-social-people-action">
      <input type="hidden" name="userId" value={userId} />
      <button type="submit" className="sf-social-people-btn" disabled={pending}>
        {pending ? t('cancellingFriendRequest') : t('cancelFriendRequest')}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function UnfriendButton({ userId }: { userId: string }) {
  const t = useTranslations('product:social')
  const router = useRouter()
  const [state, action, pending] = useActionState(unfriendAction, initial)

  useEffect(() => {
    if (state.ok) router.refresh()
  }, [state.ok, router])

  return (
    <form action={action} className="sf-social-people-action">
      <input type="hidden" name="userId" value={userId} />
      <button type="submit" className="sf-social-people-btn" disabled={pending}>
        {pending ? t('unfriending') : t('unfriend')}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function UnblockUserButton({ userId }: { userId: string }) {
  const t = useTranslations('product:social')
  const router = useRouter()
  const [state, action, pending] = useActionState(unblockUserAction, initial)

  useEffect(() => {
    if (state.ok) router.refresh()
  }, [state.ok, router])

  return (
    <form action={action} className="sf-social-people-action">
      <input type="hidden" name="userId" value={userId} />
      <button type="submit" className="sf-social-people-btn" disabled={pending}>
        {pending ? t('unblockingUser') : t('unblockUser')}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}
