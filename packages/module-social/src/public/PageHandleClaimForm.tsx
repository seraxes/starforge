'use client'

import React, { useActionState, useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'

import {
  cancelPageHandlePendingAction,
  checkPageHandleAction,
  claimPageHandleAction,
  type SocialPageActionState,
  type SocialPageHandleCheckState,
} from '../actions'

const DEBOUNCE_MS = 400

const initialClaim: SocialPageActionState = {}
const initialCheck: SocialPageHandleCheckState = {}

/**
 * Page settings — claim / change handle with a debounced availability check.
 */
export function PageHandleClaimForm({
  pageId,
  activeHandle,
  pendingHandle,
  canChange,
}: {
  pageId: string
  activeHandle: string | null
  pendingHandle: string | null
  /** False when cool-down refuses a change. */
  canChange: boolean
}) {
  const t = useTranslations('product:social')
  const router = useRouter()
  const [value, setValue] = useState(pendingHandle || activeHandle || '')
  const [claimState, claimAction, claimPending] = useActionState(
    claimPageHandleAction,
    initialClaim,
  )
  const [cancelState, cancelAction, cancelPending] = useActionState(
    cancelPageHandlePendingAction,
    initialClaim,
  )
  const [, startCheckTransition] = useTransition()
  const [check, setCheck] = useState<SocialPageHandleCheckState>(initialCheck)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (claimState.ok || cancelState.ok) router.refresh()
  }, [claimState, cancelState, router])

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [])

  useEffect(() => {
    if (window.location.hash !== '#page-handle') return
    document.getElementById('page-handle')?.scrollIntoView({ block: 'start' })
  }, [])

  function scheduleCheck(next: string) {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      const trimmed = next.trim()
      if (!trimmed) {
        setCheck({})
        return
      }
      const formData = new FormData()
      formData.set('handle', trimmed)
      formData.set('pageId', pageId)
      startCheckTransition(async () => {
        const result = await checkPageHandleAction({}, formData)
        setCheck(result)
      })
    }, DEBOUNCE_MS)
  }

  const fieldError =
    claimState.handleAvailability === 'taken' ||
    claimState.handleAvailability === 'reserved' ||
    claimState.handleAvailability === 'invalid'
      ? claimState.error
      : null

  const availabilityHint = (() => {
    if (check.error) return check.error
    if (!check.ok || !check.availability) return null
    switch (check.availability) {
      case 'available':
        return t('pageHandleAvailable')
      case 'taken':
        return t('pageHandleTaken')
      case 'reserved':
        return t('pageHandleReserved')
      case 'invalid':
        return t('pageHandleInvalid')
      default:
        return null
    }
  })()

  return (
    <section
      id="page-handle"
      className="sf-social-page-settings-block"
      aria-label={t('pageHandleClaimAria')}
    >
      <h2 className="sf-social-section-heading">{t('pageHandleClaimTitle')}</h2>
      {activeHandle ? (
        <p className="layout-muted">
          {t('pageHandleActive', { handle: activeHandle })}
        </p>
      ) : (
        <p className="layout-muted">{t('pageHandleNone')}</p>
      )}
      {pendingHandle ? (
        <div className="sf-social-page-handle-pending">
          <p className="layout-muted">
            {t('pageHandlePending', { handle: pendingHandle })}
          </p>
          <form action={cancelAction}>
            <input type="hidden" name="pageId" value={pageId} />
            <button
              type="submit"
              className="sf-social-btn"
              disabled={cancelPending}
            >
              {cancelPending ? t('working') : t('pageHandleCancelPending')}
            </button>
          </form>
          {cancelState.error ? (
            <p className="sf-social-inline-error" role="alert">
              {cancelState.error}
            </p>
          ) : null}
        </div>
      ) : null}

      {!pendingHandle ? (
        <form action={claimAction} className="sf-social-page-handle-form">
          <input type="hidden" name="pageId" value={pageId} />
          <label className="sf-social-field">
            <span>{t('pageHandleLabel')}</span>
            <input
              type="text"
              name="handle"
              value={value}
              autoComplete="off"
              spellCheck={false}
              disabled={claimPending || (!canChange && Boolean(activeHandle))}
              onChange={(event) => {
                const next = event.target.value
                setValue(next)
                scheduleCheck(next)
              }}
            />
          </label>
          {availabilityHint ? (
            <p
              className={
                check.availability === 'available'
                  ? 'sf-social-inline-ok'
                  : 'sf-social-inline-error'
              }
              role="status"
            >
              {availabilityHint}
            </p>
          ) : null}
          {fieldError ? (
            <p className="sf-social-inline-error" role="alert">
              {fieldError}
            </p>
          ) : claimState.error ? (
            <p className="sf-social-inline-error" role="alert">
              {claimState.error}
            </p>
          ) : null}
          {claimState.ok && claimState.message ? (
            <p className="sf-social-inline-ok" role="status">
              {claimState.message}
            </p>
          ) : null}
          {!canChange && activeHandle ? (
            <p className="layout-muted">{t('pageHandleChangeTooSoon')}</p>
          ) : (
            <button type="submit" className="sf-social-btn" disabled={claimPending}>
              {claimPending ? t('saving') : t('pageHandleSave')}
            </button>
          )}
        </form>
      ) : null}
    </section>
  )
}
