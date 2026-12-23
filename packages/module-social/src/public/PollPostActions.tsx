'use client'

import React, { useActionState } from 'react'
import { useTranslations } from 'next-intl'

import {
  closePollAction,
  votePollAction,
  type SocialPollActionState,
} from '../actions'
import type { PollOption } from '../posts'

const initial: SocialPollActionState = {}

/** Vote / close controls on a poll post card. */
export function PollPostActions({
  postId,
  options,
  closed,
  isAuthor,
  viewerOptionId,
  countsByOption,
}: {
  postId: string
  options: PollOption[]
  closed: boolean
  isAuthor: boolean
  viewerOptionId?: string | null
  countsByOption?: Record<string, number>
}) {
  const t = useTranslations('product:social')
  const [voteState, voteAction, votePending] = useActionState(votePollAction, initial)
  const [closeState, closeAction, closePending] = useActionState(closePollAction, initial)
  const pending = votePending || closePending

  return (
    <div className="sf-social-poll">
      <ul className="sf-social-poll-options">
        {options.map((opt) => {
          const count = countsByOption?.[opt.id] ?? 0
          return (
            <li key={opt.id} className="admin-control-row sf-social-poll-option">
              {closed ? (
                <span>
                  {opt.label}
                  {viewerOptionId === opt.id ? ` ${t('pollYourVote')}` : ''}
                  {` · ${count}`}
                </span>
              ) : (
                <>
                  <form action={voteAction}>
                    <input type="hidden" name="postId" value={postId} />
                    <input type="hidden" name="optionId" value={opt.id} />
                    <button
                      type="submit"
                      className="sf-social-btn"
                      disabled={pending}
                      aria-pressed={viewerOptionId === opt.id}
                    >
                      {viewerOptionId === opt.id ? `✓ ${opt.label}` : opt.label}
                    </button>
                  </form>
                  <span className="layout-muted">{count}</span>
                </>
              )}
            </li>
          )
        })}
      </ul>
      {closed ? (
        <p className="settings-hint">{t('pollClosed')}</p>
      ) : isAuthor ? (
        <form action={closeAction} className="admin-control-row">
          <input type="hidden" name="postId" value={postId} />
          <button type="submit" className="sf-social-btn" disabled={pending}>
            {t('pollClose')}
          </button>
        </form>
      ) : null}
      {voteState.error || closeState.error ? (
        <p className="admin-inline-error" role="alert">
          {voteState.error || closeState.error}
        </p>
      ) : null}
    </div>
  )
}
