'use client'

import React, { useActionState } from 'react'

import {
  syncLocalMediaToS3Action,
  type MediaActionState,
} from '@/core/media/actions'
import type { MediaStorageInfo } from '@/core/media/storage'

import { useNotifySavedOnOk } from '@/app/(frontend)/admin/admin-toast'

const initialState: MediaActionState = {}

export function MediaS3SyncPanel({ storage }: { storage: MediaStorageInfo }) {
  const [state, formAction, pending] = useActionState(syncLocalMediaToS3Action, initialState)
  useNotifySavedOnOk(state, { toastErrors: true })

  return (
    <form action={formAction} className="settings-form settings-form-wide">
      <div className="admin-settings-mosaic">
        <fieldset className="settings-fieldset">
          <legend>Sync local files to S3</legend>
          <p className="settings-hint">
            Copies files under <code>media/</code> that are not already in the bucket. Files already
            in S3 are skipped. Local copies stay on disk.
          </p>
          <p className="settings-hint">
            Storage: <strong>{storage.label}</strong>
            {storage.detail ? ` — ${storage.detail}` : ''}
          </p>
          {state.error ? (
            <p className="admin-inline-error" role="alert">
              {state.error}
            </p>
          ) : null}
          {state.ok && state.message ? (
            <p className="admin-inline-ok" role="status">
              {state.message}
            </p>
          ) : null}
          <div className="page-settings-actions">
            <button type="submit" className="gantry-toolbar-btn gantry-toolbar-btn-save" disabled={pending}>
              {pending ? 'Syncing…' : 'Sync to S3'}
            </button>
          </div>
        </fieldset>
      </div>
    </form>
  )
}
