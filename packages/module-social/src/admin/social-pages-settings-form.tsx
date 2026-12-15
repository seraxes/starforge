'use client'

import React, { useActionState, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

import { useNotifySavedOnOk } from '@/app/(frontend)/admin/admin-toast'

import {
  saveSocialPagesSettingsAction,
  setSocialPageVerifiedAction,
  type SocialModerationActionState,
  type SocialSettingsActionState,
} from '../actions'
import {
  PAGE_HANDLE_APPROVAL_MODES,
  type PageHandleApprovalMode,
} from '../handles'
import {
  SOCIAL_CREATOR_ROLES,
  type SocialModuleSettings,
} from '../pack-settings'

type PageRow = {
  id: string
  name: string
  status: string
  categoryId: string
  /** Active handle, or empty when the public address is the id URL. */
  handle: string
  listed: boolean
  ownerUserId: string
  sitePageId: string
  verifiedAt: string
}

type Props = {
  settings: SocialModuleSettings
  pages: PageRow[]
}

const initialSettings: SocialSettingsActionState = {}
const initialModeration: SocialModerationActionState = {}

const CREATOR_LABEL: Record<(typeof SOCIAL_CREATOR_ROLES)[number], string> = {
  members: 'Members',
  staff: 'Staff only',
}

const HANDLE_APPROVAL_LABEL: Record<PageHandleApprovalMode, string> = {
  auto: 'Auto-accept',
  review: 'Require review',
}

function SaveButton({ pending }: { pending: boolean }) {
  return (
    <button
      type="submit"
      className="gantry-toolbar-btn gantry-toolbar-btn-save"
      disabled={pending}
    >
      {pending ? 'Saving…' : 'Save settings'}
    </button>
  )
}

function VerifyPageButton({ pageId, verified }: { pageId: string; verified: boolean }) {
  const router = useRouter()
  const [state, formAction, pending] = useActionState(
    setSocialPageVerifiedAction,
    initialModeration,
  )
  useEffect(() => {
    if (state.ok) router.refresh()
  }, [state, router])

  return (
    <form action={formAction}>
      <input type="hidden" name="pageId" value={pageId} />
      <input type="hidden" name="verified" value={verified ? '0' : '1'} />
      <button type="submit" className="gantry-toolbar-btn" disabled={pending}>
        {pending ? 'Updating…' : verified ? 'Clear verified' : 'Verify'}
      </button>
      {state.error ? <p className="admin-inline-error">{state.error}</p> : null}
    </form>
  )
}

export function SocialPagesSettingsForm({ settings, pages }: Props) {
  const router = useRouter()
  const [state, formAction, pending] = useActionState(
    saveSocialPagesSettingsAction,
    initialSettings,
  )

  useNotifySavedOnOk(state)

  useEffect(() => {
    if (state.ok) router.refresh()
  }, [state, router])

  // Controlled so a successful action form-reset cannot snap back to the
  // mount-time defaultValue before router.refresh brings the saved settings.
  const [pageDraftsPerUser, setPageDraftsPerUser] = useState(
    String(settings.pageDraftsPerUser),
  )
  useEffect(() => {
    setPageDraftsPerUser(String(settings.pageDraftsPerUser))
  }, [settings.pageDraftsPerUser])

  const [pagePublishesPer7Days, setPagePublishesPer7Days] = useState(
    String(settings.pagePublishesPer7Days),
  )
  useEffect(() => {
    setPagePublishesPer7Days(String(settings.pagePublishesPer7Days))
  }, [settings.pagePublishesPer7Days])

  const [pageHandleApprovalMode, setPageHandleApprovalMode] = useState(
    settings.pageHandleApprovalMode,
  )
  useEffect(() => {
    setPageHandleApprovalMode(settings.pageHandleApprovalMode)
  }, [settings.pageHandleApprovalMode])

  const [pageHandleChangeIntervalDays, setPageHandleChangeIntervalDays] = useState(
    String(settings.pageHandleChangeIntervalDays),
  )
  useEffect(() => {
    setPageHandleChangeIntervalDays(String(settings.pageHandleChangeIntervalDays))
  }, [settings.pageHandleChangeIntervalDays])

  const [pageHandlePendingPerUser, setPageHandlePendingPerUser] = useState(
    String(settings.pageHandlePendingPerUser),
  )
  useEffect(() => {
    setPageHandlePendingPerUser(String(settings.pageHandlePendingPerUser))
  }, [settings.pageHandlePendingPerUser])

  const [showPageHeaderOnPage, setShowPageHeaderOnPage] = useState(
    settings.showPageHeaderOnPage,
  )
  useEffect(() => {
    setShowPageHeaderOnPage(settings.showPageHeaderOnPage)
  }, [settings.showPageHeaderOnPage])

  return (
    <>
      <form action={formAction}>
        <div className="page-settings-actions" style={{ marginBottom: '1rem' }}>
          <SaveButton pending={pending} />
        </div>

        <div className="admin-settings-mosaic sf-social-settings">
          <section className="page-settings-panel">
            <header className="page-settings-panel-head">
              <h3>Page wall</h3>
            </header>
            <div className="page-settings-panel-body">
              <label className="settings-field settings-flag">
                <input
                  type="checkbox"
                  name="showPageHeaderOnPage"
                  value="1"
                  checked={showPageHeaderOnPage}
                  disabled={pending}
                  onChange={(event) => setShowPageHeaderOnPage(event.target.checked)}
                />
                <span>Header on the page</span>
              </label>
              <p className="settings-hint">
                Cover, avatar, and menus. The wall stays. When this is off, place Page
                and group header in the Page layout.
              </p>
            </div>
          </section>

          <section className="page-settings-panel">
            <header className="page-settings-panel-head">
              <h3>Pages</h3>
            </header>
            <div className="page-settings-panel-body">
              <label className="settings-field settings-flag">
                <input
                  type="checkbox"
                  name="allowPages"
                  value="1"
                  defaultChecked={settings.allowPages}
                  disabled={pending}
                />
                <span>Pages on</span>
              </label>
              <p className="settings-hint">
                Same switch as Social menu → Pages on{' '}
                <Link href="/admin/social">Social settings</Link>. Off hides the tab and
                returns not found.
              </p>
              <label className="settings-field">
                <span>Who can create one</span>
                <select
                  name="pageWhoCanCreate"
                  defaultValue={settings.pageWhoCanCreate}
                  disabled={pending}
                >
                  {SOCIAL_CREATOR_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {CREATOR_LABEL[role]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="settings-field settings-flag">
                <input
                  type="checkbox"
                  name="pagesNeedApproval"
                  value="1"
                  defaultChecked={settings.pagesNeedApproval}
                  disabled={pending}
                />
                <span>New pages need approval</span>
              </label>
              <label className="settings-field">
                <span>Stored drafts per user</span>
                <input
                  type="number"
                  name="pageDraftsPerUser"
                  min={0}
                  max={50}
                  step={1}
                  value={pageDraftsPerUser}
                  disabled={pending}
                  onChange={(event) => setPageDraftsPerUser(event.target.value)}
                />
              </label>
              <label className="settings-field">
                <span>Page publishes per user per 7 days</span>
                <input
                  type="number"
                  name="pagePublishesPer7Days"
                  min={0}
                  max={50}
                  step={1}
                  value={pagePublishesPer7Days}
                  disabled={pending}
                  onChange={(event) => setPagePublishesPer7Days(event.target.value)}
                />
              </label>
              <label className="settings-field">
                <span>Handle approval mode</span>
                <select
                  name="pageHandleApprovalMode"
                  value={pageHandleApprovalMode}
                  disabled={pending}
                  onChange={(event) =>
                    setPageHandleApprovalMode(
                      event.target.value as PageHandleApprovalMode,
                    )
                  }
                >
                  {PAGE_HANDLE_APPROVAL_MODES.map((mode) => (
                    <option key={mode} value={mode}>
                      {HANDLE_APPROVAL_LABEL[mode]}
                    </option>
                  ))}
                </select>
              </label>
              <p className="settings-hint">
                Auto-accept writes the handle immediately. Require review holds one
                pending request until staff decide on{' '}
                <Link href="/admin/social/pages/handles">Page handles</Link>. Separate
                from “New pages need approval” (verified badge).
              </p>
              <label className="settings-field">
                <span>Handle change interval (days)</span>
                <input
                  type="number"
                  name="pageHandleChangeIntervalDays"
                  min={0}
                  max={365}
                  step={1}
                  value={pageHandleChangeIntervalDays}
                  disabled={pending}
                  onChange={(event) =>
                    setPageHandleChangeIntervalDays(event.target.value)
                  }
                />
              </label>
              <p className="settings-hint">
                Default 30 days (about one month). 0 allows an immediate change. The
                previous active handle becomes retired and stays reserved.
              </p>
              <label className="settings-field">
                <span>Pending handle requests per user</span>
                <input
                  type="number"
                  name="pageHandlePendingPerUser"
                  min={0}
                  max={50}
                  step={1}
                  value={pageHandlePendingPerUser}
                  disabled={pending}
                  onChange={(event) =>
                    setPageHandlePendingPerUser(event.target.value)
                  }
                />
              </label>
              <p className="settings-hint">
                Default 3. Cap is checked in the same transaction as the pending row.
                One pending request per page still applies. 0 = no per-user cap.
              </p>
              <label className="settings-field settings-flag">
                <input
                  type="checkbox"
                  name="allowPageLikes"
                  value="1"
                  defaultChecked={settings.allowPageLikes}
                  disabled={pending}
                />
                <span>Likes</span>
              </label>
            </div>
          </section>
        </div>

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

        <div className="page-settings-actions" style={{ marginTop: '1rem' }}>
          <SaveButton pending={pending} />
        </div>
      </form>

      <div className="admin-settings-mosaic" style={{ marginTop: '1.5rem' }}>
        <section className="page-settings-panel">
          <header className="page-settings-panel-head">
            <h3>Page list</h3>
          </header>
          <div className="page-settings-panel-body">
            <p className="settings-hint">
              Title and Edit open the admin editor (not the public wizard).{' '}
              <Link href="/admin/social/pages/handles">Pending handles</Link>.
            </p>
            {pages.length === 0 ? (
              <p className="layout-muted settings-hint">No pages yet.</p>
            ) : (
              <ul className="admin-inline-actions" style={{ listStyle: 'none', padding: 0 }}>
                {pages.map((row) => {
                  const urlLabel = row.handle
                    ? `/${row.handle}`
                    : 'id URL'
                  return (
                    <li
                      key={row.id}
                      className="admin-control-row"
                      style={{ marginTop: '0.75rem', flexWrap: 'wrap' }}
                    >
                      <span>
                        <Link href={`/admin/social/pages/${row.id}`}>
                          <strong>{row.name || '(untitled)'}</strong>
                        </Link>
                        <span className="settings-hint">
                          {' '}
                          — {row.status}
                          {row.categoryId ? ` · ${row.categoryId}` : ''}
                          {` · ${urlLabel}`}
                          {` · ${row.listed ? 'listed' : 'unlisted'}`}
                          {` · owner ${row.ownerUserId}`}
                          {row.verifiedAt ? ' · verified' : ''}
                        </span>
                      </span>
                      <span className="admin-control-row">
                        <Link
                          href={`/admin/social/pages/${row.id}`}
                          className="gantry-toolbar-btn"
                        >
                          Edit
                        </Link>
                        <Link
                          href={`/feed/p/${encodeURIComponent(row.handle || row.id)}`}
                          className="gantry-toolbar-btn"
                        >
                          View
                        </Link>
                        <VerifyPageButton
                          pageId={row.id}
                          verified={Boolean(row.verifiedAt)}
                        />
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </section>
      </div>
    </>
  )
}
