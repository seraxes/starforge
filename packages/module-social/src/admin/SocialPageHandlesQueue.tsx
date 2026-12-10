'use client'

import React, { useActionState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

import {
  approveSocialPageHandleAction,
  rejectSocialPageHandleAction,
  type SocialModerationActionState,
} from '../actions'

export type SocialPageHandleQueueRow = {
  pageId: string
  pageName: string
  handle: string
  requesterUserId: string
  createdAt: string
  pageStatus: string
}

const initial: SocialModerationActionState = {}

function HandleRowActions({ pageId }: { pageId: string }) {
  const router = useRouter()
  const [approveState, approveAction, approvePending] = useActionState(
    approveSocialPageHandleAction,
    initial,
  )
  const [rejectState, rejectAction, rejectPending] = useActionState(
    rejectSocialPageHandleAction,
    initial,
  )

  useEffect(() => {
    if (approveState.ok || rejectState.ok) router.refresh()
  }, [approveState, rejectState, router])

  return (
    <div className="page-settings-actions">
      {approveState.error ? (
        <p className="admin-inline-error">{approveState.error}</p>
      ) : null}
      {approveState.ok ? <p className="admin-inline-ok">Approved.</p> : null}
      {rejectState.error ? (
        <p className="admin-inline-error">{rejectState.error}</p>
      ) : null}
      {rejectState.ok ? <p className="admin-inline-ok">Rejected.</p> : null}
      <div className="admin-control-row">
        <form action={approveAction}>
          <input type="hidden" name="pageId" value={pageId} />
          <button
            type="submit"
            className="gantry-toolbar-btn-save"
            disabled={approvePending || rejectPending}
          >
            Approve
          </button>
        </form>
        <form action={rejectAction}>
          <input type="hidden" name="pageId" value={pageId} />
          <button
            type="submit"
            className="gantry-toolbar-btn"
            disabled={approvePending || rejectPending}
          >
            Reject
          </button>
        </form>
      </div>
    </div>
  )
}

/** Pending page-handle queue for /admin/social/pages/handles. */
export function SocialPageHandlesQueue({
  rows,
}: {
  rows: SocialPageHandleQueueRow[]
}) {
  if (rows.length === 0) {
    return (
      <div className="admin-settings-mosaic">
        <div className="page-settings-panel">
          <div className="page-settings-panel-head">
            <h3>Pending handles</h3>
          </div>
          <div className="page-settings-panel-body">
            <p className="layout-muted settings-hint">
              No pending page handle requests.
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="admin-settings-mosaic">
      {rows.map((row) => (
        <div key={`${row.pageId}:${row.handle}`} className="page-settings-panel">
          <div className="page-settings-panel-head">
            <h3>
              <code>/{row.handle}</code>
              {' · '}
              <Link href={`/admin/social/pages/${row.pageId}`}>
                {row.pageName || row.pageId}
              </Link>
            </h3>
          </div>
          <div className="page-settings-panel-body">
            <p>
              Requester <code>{row.requesterUserId}</code>
              {' · '}
              page <code>{row.pageStatus}</code>
              {' · '}
              <time dateTime={row.createdAt}>
                {row.createdAt.slice(0, 16).replace('T', ' ')}
              </time>
            </p>
            <HandleRowActions pageId={row.pageId} />
          </div>
        </div>
      ))}
    </div>
  )
}
