'use client'

import React, { useActionState, useState } from 'react'
import { useTranslations } from 'next-intl'

import { MemberMediaPicker } from '@/modules/media/api'

import {
  acceptChallengeAction,
  declineChallengeAction,
  inviteToChallengeAction,
  likeChallengeEntryAction,
  submitChallengeEntryAction,
  type SocialChallengeActionState,
} from '../actions'

const initial: SocialChallengeActionState = {}

export type ChallengeCardEntry = {
  id: string
  userId: string
  name: string
  status: string
  mediaId: string | null
  likeCount: number
  isCreator: boolean
}

export type ChallengeInviteFriend = {
  userId: string
  name: string
}

/** Invite, accept, decline, submit, and spectator like on a challenge card. */
export function ChallengePostActions({
  challengeId,
  entries,
  friends,
  viewerEntryStatus,
  canInvite,
  canAccept,
  canDecline,
  canSubmit,
  canLike,
  viewerLikeEntryId,
  locked,
  allowPostVideo = true,
}: {
  challengeId: string
  entries: ChallengeCardEntry[]
  friends: ChallengeInviteFriend[]
  viewerEntryStatus: string | null
  canInvite: boolean
  canAccept: boolean
  canDecline: boolean
  canSubmit: boolean
  canLike: boolean
  viewerLikeEntryId: string | null
  locked: boolean
  allowPostVideo?: boolean
}) {
  const t = useTranslations('product:social')
  const [inviteState, inviteAction, invitePending] = useActionState(
    inviteToChallengeAction,
    initial,
  )
  const [acceptState, acceptAction, acceptPending] = useActionState(
    acceptChallengeAction,
    initial,
  )
  const [declineState, declineAction, declinePending] = useActionState(
    declineChallengeAction,
    initial,
  )
  const [submitState, submitAction, submitPending] = useActionState(
    submitChallengeEntryAction,
    initial,
  )
  const [likeState, likeAction, likePending] = useActionState(
    likeChallengeEntryAction,
    initial,
  )
  const [inviteeUserId, setInviteeUserId] = useState(friends[0]?.userId ?? '')
  const [entryMediaId, setEntryMediaId] = useState('')
  const pending =
    invitePending || acceptPending || declinePending || submitPending || likePending
  const error =
    inviteState.error ||
    acceptState.error ||
    declineState.error ||
    submitState.error ||
    likeState.error

  return (
    <div className="sf-social-challenge">
      <p className="sf-social-challenge-kicker">{t('challengeLabel')}</p>
      {viewerEntryStatus ? (
        <p className="layout-muted sf-social-challenge-status">
          {t('challengeYourStatus', { status: viewerEntryStatus })}
        </p>
      ) : null}
      <ul className="sf-social-challenge-entries">
        {entries.map((entry) => (
          <li key={entry.id} className="sf-social-challenge-entry">
            <div className="sf-social-challenge-entry-head">
              <strong>{entry.name}</strong>
              <span className="layout-muted">{entry.status}</span>
            </div>
            {entry.mediaId ? (
              // eslint-disable-next-line @next/next/no-img-element -- Media library redirect
              <img
                src={`/api/media/${encodeURIComponent(entry.mediaId)}`}
                alt=""
                className="sf-social-challenge-entry-media"
              />
            ) : null}
            {canLike && entry.status === 'submitted' ? (
              <form action={likeAction}>
                <input type="hidden" name="challengeId" value={challengeId} />
                <input type="hidden" name="entryId" value={entry.id} />
                <button
                  type="submit"
                  className="sf-social-btn"
                  disabled={pending || locked}
                  aria-pressed={viewerLikeEntryId === entry.id}
                >
                  {viewerLikeEntryId === entry.id
                    ? t('challengeLiked', { count: entry.likeCount })
                    : t('challengeLike', { count: entry.likeCount })}
                </button>
              </form>
            ) : (
              <span className="layout-muted">
                {t('challengeLikeCount', { count: entry.likeCount })}
              </span>
            )}
          </li>
        ))}
      </ul>

      {canInvite && friends.length > 0 ? (
        <form action={inviteAction} className="sf-social-challenge-invite">
          <input type="hidden" name="challengeId" value={challengeId} />
          <select
            name="inviteeUserId"
            className="sf-social-stage-group"
            value={inviteeUserId}
            disabled={pending}
            aria-label={t('challengeInviteFriend')}
            onChange={(event) => setInviteeUserId(event.target.value)}
          >
            {friends.map((friend) => (
              <option key={friend.userId} value={friend.userId}>
                {friend.name}
              </option>
            ))}
          </select>
          <button type="submit" className="sf-social-btn" disabled={pending || !inviteeUserId}>
            {t('challengeInvite')}
          </button>
        </form>
      ) : null}

      {canAccept || canDecline ? (
        <div className="sf-social-challenge-respond">
          {canAccept ? (
            <form action={acceptAction}>
              <input type="hidden" name="challengeId" value={challengeId} />
              <button type="submit" className="sf-social-btn sf-social-btn-primary" disabled={pending}>
                {t('challengeAccept')}
              </button>
            </form>
          ) : null}
          {canDecline ? (
            <form action={declineAction}>
              <input type="hidden" name="challengeId" value={challengeId} />
              <button type="submit" className="sf-social-btn" disabled={pending}>
                {t('challengeDecline')}
              </button>
            </form>
          ) : null}
        </div>
      ) : null}

      {canSubmit ? (
        <form action={submitAction} className="sf-social-challenge-submit">
          <input type="hidden" name="challengeId" value={challengeId} />
          <input type="hidden" name="mediaId" value={entryMediaId} />
          {entryMediaId ? (
            // eslint-disable-next-line @next/next/no-img-element -- Media library redirect
            <img
              src={`/api/media/${encodeURIComponent(entryMediaId)}`}
              alt=""
              className="sf-social-challenge-entry-media"
            />
          ) : (
            <MemberMediaPicker
              label={t('challengeAddEntry')}
              value={entryMediaId}
              onChange={(mediaId) => setEntryMediaId(mediaId.trim())}
              context="social-post"
              chrome="public"
              shape="wide"
              disabled={pending}
              acceptVideo={allowPostVideo}
            />
          )}
          <button
            type="submit"
            className="sf-social-btn sf-social-btn-primary"
            disabled={pending || !entryMediaId}
          >
            {t('challengeSubmit')}
          </button>
        </form>
      ) : null}

      {error ? (
        <p className="sf-social-inline-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}
