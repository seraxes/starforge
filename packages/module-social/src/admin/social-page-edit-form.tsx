'use client'

import React, { useActionState, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

import { useNotifySavedOnOk } from '@/app/(frontend)/admin/admin-toast'
import { AdminConfirmDialog } from '@/components/admin/AdminConfirmDialog'
import {
  DEFAULT_IMAGE_FRAME,
  MediaPicker,
  normalizeImageFrame,
  type ImageFrame,
} from '@/modules/media/api'

import {
  adminDeleteSocialPageAction,
  adminUpdateSocialPageAction,
  type SocialSettingsActionState,
} from '../actions'
import { PAGE_CATEGORY_IDS, type PageCategoryId } from '../page-categories'
import { PageAvatar } from '../public/PageAvatar'

const initial: SocialSettingsActionState = {}

const CATEGORY_LABEL: Record<PageCategoryId, string> = {
  community: 'Community',
  team: 'Team',
  venue: 'Venue',
  brand: 'Brand',
  organizer: 'Organizer',
  media: 'Media',
  project: 'Project',
}

type Props = {
  page: {
    id: string
    name: string
    description: string
    categoryId: string | null
    avatarMediaId: string | null
    coverMediaId: string | null
    sitePageId: string | null
    status: string
    email: string
    telephone: string
    website: string
    whatsapp: string
    tiktok: string
    instagram: string
    avatarFrame: ImageFrame | null
    coverFrame: ImageFrame | null
  }
  publicHref: string
}

function pageEditFormKey(page: Props['page']): string {
  return [
    page.id,
    page.name,
    page.description,
    page.categoryId ?? '',
    page.avatarMediaId ?? '',
    page.coverMediaId ?? '',
    page.sitePageId ?? '',
    page.email,
    page.telephone,
    page.website,
    page.whatsapp,
    page.tiktok,
    page.instagram,
  ].join('\0')
}

/** Remount after saved props arrive so controlled fields keep the new values. */
export function SocialPageEditForm(props: Props) {
  return <SocialPageEditFormInner key={pageEditFormKey(props.page)} {...props} />
}

function SocialPageEditFormInner({ page, publicHref }: Props) {
  const router = useRouter()
  const [saveState, saveAction, savePending] = useActionState(
    adminUpdateSocialPageAction,
    initial,
  )
  const [deleteState, deleteAction, deletePending] = useActionState(
    adminDeleteSocialPageAction,
    initial,
  )
  const [deleteOpen, setDeleteOpen] = useState(false)
  const deleteFormRef = useRef<HTMLFormElement>(null)

  useNotifySavedOnOk(saveState)

  useEffect(() => {
    if (saveState.ok) router.refresh()
  }, [saveState, router])

  useEffect(() => {
    if (deleteState.ok) router.push('/admin/social/pages')
  }, [deleteState, router])

  const [name, setName] = useState(page.name)
  const [description, setDescription] = useState(page.description)
  const [categoryId, setCategoryId] = useState(page.categoryId ?? '')
  const [sitePageId, setSitePageId] = useState(page.sitePageId ?? '')
  const [email, setEmail] = useState(page.email)
  const [telephone, setTelephone] = useState(page.telephone)
  const [website, setWebsite] = useState(page.website)
  const [whatsapp, setWhatsapp] = useState(page.whatsapp)
  const [tiktok, setTiktok] = useState(page.tiktok)
  const [instagram, setInstagram] = useState(page.instagram)
  const [avatarId, setAvatarId] = useState(page.avatarMediaId ?? '')
  const [coverId, setCoverId] = useState(page.coverMediaId ?? '')
  const [avatarFrame, setAvatarFrame] = useState<ImageFrame>(
    normalizeImageFrame(page.avatarFrame ?? DEFAULT_IMAGE_FRAME),
  )
  const [coverFrame, setCoverFrame] = useState<ImageFrame>(
    normalizeImageFrame(page.coverFrame ?? DEFAULT_IMAGE_FRAME),
  )

  const pending = savePending || deletePending

  return (
    <>
      <form action={saveAction}>
        <input type="hidden" name="pageId" value={page.id} />
        <input type="hidden" name="avatarMediaId" value={avatarId} />
        <input type="hidden" name="coverMediaId" value={coverId} />
        <input
          type="hidden"
          name="avatarFrameJson"
          value={JSON.stringify(avatarFrame)}
        />
        <input
          type="hidden"
          name="coverFrameJson"
          value={JSON.stringify(coverFrame)}
        />

        <div className="page-settings-actions" style={{ marginBottom: '1rem' }}>
          <Link href="/admin/social/pages" className="gantry-toolbar-btn">
            Cancel
          </Link>
          <button
            type="submit"
            className="gantry-toolbar-btn gantry-toolbar-btn-save"
            disabled={pending}
          >
            {savePending ? 'Saving…' : 'Save'}
          </button>
        </div>

        <div className="admin-settings-mosaic sf-social-settings">
          <section className="page-settings-panel">
            <header className="page-settings-panel-head">
              <h3>Page</h3>
            </header>
            <div className="page-settings-panel-body">
              <p className="settings-hint">
                Status <code>{page.status}</code>
                {' · '}
                <Link href={publicHref}>View public page</Link>
              </p>
              <label className="settings-field">
                <span>Name</span>
                <input
                  type="text"
                  name="name"
                  value={name}
                  maxLength={120}
                  required
                  disabled={pending}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <label className="settings-field">
                <span>Description</span>
                <textarea
                  name="description"
                  rows={4}
                  maxLength={500}
                  value={description}
                  disabled={pending}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </label>
              <label className="settings-field">
                <span>Category</span>
                <select
                  name="categoryId"
                  value={categoryId}
                  disabled={pending}
                  onChange={(event) => setCategoryId(event.target.value)}
                >
                  <option value="">—</option>
                  {PAGE_CATEGORY_IDS.map((id) => (
                    <option key={id} value={id}>
                      {CATEGORY_LABEL[id]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="settings-field">
                <span>Site page id (optional)</span>
                <input
                  type="text"
                  name="sitePageId"
                  value={sitePageId}
                  disabled={pending}
                  onChange={(event) => setSitePageId(event.target.value)}
                />
              </label>
              <p className="settings-hint">
                Existing pages may leave email blank. A filled email must be
                valid. Optional contact fields use the same formats as the page
                wizard.
              </p>
              <label className="settings-field">
                <span>Email</span>
                <input
                  type="email"
                  name="email"
                  value={email}
                  disabled={pending}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              <label className="settings-field">
                <span>Telephone</span>
                <input
                  type="tel"
                  name="telephone"
                  value={telephone}
                  disabled={pending}
                  onChange={(event) => setTelephone(event.target.value)}
                />
              </label>
              <label className="settings-field">
                <span>Website</span>
                <input
                  type="url"
                  name="website"
                  value={website}
                  disabled={pending}
                  onChange={(event) => setWebsite(event.target.value)}
                />
              </label>
              <label className="settings-field">
                <span>WhatsApp</span>
                <input
                  type="text"
                  name="whatsapp"
                  value={whatsapp}
                  disabled={pending}
                  onChange={(event) => setWhatsapp(event.target.value)}
                />
              </label>
              <label className="settings-field">
                <span>TikTok</span>
                <input
                  type="text"
                  name="tiktok"
                  value={tiktok}
                  disabled={pending}
                  onChange={(event) => setTiktok(event.target.value)}
                />
              </label>
              <label className="settings-field">
                <span>Instagram</span>
                <input
                  type="text"
                  name="instagram"
                  value={instagram}
                  disabled={pending}
                  onChange={(event) => setInstagram(event.target.value)}
                />
              </label>
              <p className="settings-hint">
                CMS Pages link only. Leave blank when unused. Pan/zoom frames
                stay when the media id is unchanged; a new pick resets the frame.
              </p>
            </div>
          </section>

          <section className="page-settings-panel">
            <header className="page-settings-panel-head">
              <h3>Photos</h3>
            </header>
            <div className="page-settings-panel-body">
              <div className="settings-field">
                <span>Avatar</span>
                <MediaPicker
                  label="Avatar"
                  value={{ mediaId: avatarId }}
                  onChange={(next) => {
                    const id = next.mediaId.trim()
                    setAvatarId(id)
                    if (id !== (page.avatarMediaId ?? '')) {
                      setAvatarFrame(DEFAULT_IMAGE_FRAME)
                    } else {
                      setAvatarFrame(
                        normalizeImageFrame(
                          page.avatarFrame ?? DEFAULT_IMAGE_FRAME,
                        ),
                      )
                    }
                  }}
                  disabled={pending}
                  includeHiddenInputs={false}
                  showPreview={false}
                  allowUrlFallback={false}
                  defaultPurpose="photo"
                />
                <PageAvatar
                  mediaId={avatarId || null}
                  frame={avatarFrame}
                  size={64}
                />
              </div>
              <div className="settings-field">
                <span>Cover</span>
                <MediaPicker
                  label="Cover"
                  value={{ mediaId: coverId }}
                  onChange={(next) => {
                    const id = next.mediaId.trim()
                    setCoverId(id)
                    if (id !== (page.coverMediaId ?? '')) {
                      setCoverFrame(DEFAULT_IMAGE_FRAME)
                    } else {
                      setCoverFrame(
                        normalizeImageFrame(
                          page.coverFrame ?? DEFAULT_IMAGE_FRAME,
                        ),
                      )
                    }
                  }}
                  disabled={pending}
                  includeHiddenInputs={false}
                  showPreview
                  allowUrlFallback={false}
                  defaultPurpose="photo"
                />
              </div>
            </div>
          </section>
        </div>

        {saveState.error ? (
          <p className="admin-inline-error" role="alert">
            {saveState.error}
          </p>
        ) : null}
        {saveState.ok && saveState.message ? (
          <p className="admin-inline-ok" role="status">
            {saveState.message}
          </p>
        ) : null}

        <div className="page-settings-actions" style={{ marginTop: '1rem' }}>
          <Link href="/admin/social/pages" className="gantry-toolbar-btn">
            Cancel
          </Link>
          <button
            type="submit"
            className="gantry-toolbar-btn gantry-toolbar-btn-save"
            disabled={pending}
          >
            {savePending ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>

      <div className="admin-settings-mosaic" style={{ marginTop: '1.5rem' }}>
        <section className="page-settings-panel">
          <header className="page-settings-panel-head">
            <h3>Delete</h3>
          </header>
          <div className="page-settings-panel-body">
            <p className="settings-hint">
              Removes the page, admins, and likes. An active handle becomes
              retired and stays reserved. The publish ledger is kept.
            </p>
            <form ref={deleteFormRef} action={deleteAction}>
              <input type="hidden" name="pageId" value={page.id} />
              <div className="page-settings-actions">
                <button
                  type="button"
                  className="gantry-toolbar-btn"
                  disabled={pending}
                  onClick={() => setDeleteOpen(true)}
                >
                  {deletePending ? 'Deleting…' : 'Delete page'}
                </button>
              </div>
              {deleteState.error ? (
                <p className="admin-inline-error" role="alert">
                  {deleteState.error}
                </p>
              ) : null}
            </form>
            <AdminConfirmDialog
              open={deleteOpen}
              title="Delete page"
              message="Delete this page? An active handle stays reserved. The publish ledger is kept."
              confirmLabel="Delete page"
              cancelLabel="Cancel"
              danger
              onCancel={() => setDeleteOpen(false)}
              onConfirm={() => {
                setDeleteOpen(false)
                deleteFormRef.current?.requestSubmit()
              }}
            />
          </div>
        </section>
      </div>
    </>
  )
}
