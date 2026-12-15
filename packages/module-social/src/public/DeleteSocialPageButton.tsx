'use client'

import React, { useActionState, useEffect, useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'

import { withLocalePrefix } from '@/core/i18n/path'

import { deleteSocialPageAction, type SocialPageActionState } from '../actions'
import { SocialConfirmDialog } from './SocialConfirmDialog'

const initial: SocialPageActionState = {}

/** Owner or Social staff. Confirm, then delete, then return to the pages directory. */
export function DeleteSocialPageButton({
  pageId,
  locale,
}: {
  pageId: string
  locale: string
}) {
  const t = useTranslations('product:social')
  const [open, setOpen] = useState(false)
  const [state, action, pending] = useActionState(deleteSocialPageAction, initial)
  const [, startTransition] = useTransition()

  useEffect(() => {
    if (!state.ok) return
    window.location.assign(withLocalePrefix('/feed/pages', locale))
  }, [state.ok, locale])

  return (
    <div className="sf-social-page-delete">
      <button
        type="button"
        className="sf-social-btn sf-social-btn-danger"
        disabled={pending}
        onClick={() => setOpen(true)}
      >
        {pending ? t('pageDeleting') : t('pageDelete')}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
      <SocialConfirmDialog
        open={open}
        title={t('pageDeleteTitle')}
        message={t('pageDeleteMessage')}
        confirmLabel={t('pageDelete')}
        cancelLabel={t('cancel')}
        danger
        onCancel={() => setOpen(false)}
        onConfirm={() => {
          setOpen(false)
          const formData = new FormData()
          formData.set('pageId', pageId)
          startTransition(() => {
            action(formData)
          })
        }}
      />
    </div>
  )
}
