'use client'

import React, { useActionState, useState } from 'react'

import { MemberMediaPicker } from '@/modules/media/api'

import {
  addAlbumItemAction,
  createAlbumAction,
  deleteAlbumAction,
  removeAlbumItemAction,
  type SocialAlbumActionState,
} from '../actions'
import type { AlbumItemRecord, AlbumOwnerType, AlbumRecord } from '../albums'

const initial: SocialAlbumActionState = {}

function albumMediaSrc(mediaId: string): string {
  return `/api/media/${encodeURIComponent(mediaId)}`
}

function AlbumThumb({ mediaId, label }: { mediaId: string; label: string }) {
  return (
    <a
      href={albumMediaSrc(mediaId)}
      target="_blank"
      rel="noreferrer"
      className="sf-social-album-thumb-link"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- Media ids are runtime URLs */}
      <img
        src={albumMediaSrc(mediaId)}
        alt={label}
        className="sf-social-album-thumb"
        width={120}
        height={120}
      />
    </a>
  )
}

export function CreateAlbumForm({
  ownerType,
  ownerId,
}: {
  ownerType: AlbumOwnerType
  ownerId: string
}) {
  const [state, action, pending] = useActionState(createAlbumAction, initial)
  const [coverMediaId, setCoverMediaId] = useState('')
  return (
    <form action={action} className="sf-social-create-album">
      <input type="hidden" name="ownerType" value={ownerType} />
      <input type="hidden" name="ownerId" value={ownerId} />
      <input type="hidden" name="coverMediaId" value={coverMediaId} />
      <label className="settings-field">
        <span>Album title</span>
        <input type="text" name="title" maxLength={120} required disabled={pending} />
      </label>
      <div className="settings-field settings-field-wide">
        <span>Cover (optional)</span>
        <MemberMediaPicker
          label="Choose cover"
          value={coverMediaId}
          onChange={setCoverMediaId}
          context="social-album-cover"
          chrome="public"
          shape="wide"
          disabled={pending}
          hint="File stays in Media."
        />
      </div>
      <button type="submit" className="sf-social-btn sf-social-btn-primary" disabled={pending}>
        {pending ? 'Creating…' : 'Create album'}
      </button>
      {state.error ? (
        <p className="admin-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function AddAlbumItemForm({ albumId }: { albumId: string }) {
  const [state, action, pending] = useActionState(addAlbumItemAction, initial)
  const [mediaId, setMediaId] = useState('')
  return (
    <form action={action} className="sf-social-add-album-item">
      <input type="hidden" name="albumId" value={albumId} />
      <input type="hidden" name="mediaId" value={mediaId} />
      <div className="settings-field settings-field-wide">
        <span>Add photo or video</span>
        <MemberMediaPicker
          key={mediaId || `empty-album-${albumId}`}
          label="Choose file"
          value={mediaId}
          onChange={setMediaId}
          context="social-album-item"
          chrome="public"
          shape="wide"
          disabled={pending}
          acceptVideo
          hint="File stays in Media."
        />
      </div>
      <button type="submit" className="sf-social-btn sf-social-btn-primary" disabled={pending || !mediaId}>
        {pending ? 'Adding…' : 'Add to album'}
      </button>
      {state.error ? (
        <p className="admin-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

function RemoveAlbumItemForm({
  albumId,
  mediaId,
}: {
  albumId: string
  mediaId: string
}) {
  const [state, action, pending] = useActionState(removeAlbumItemAction, initial)
  return (
    <form action={action} className="sf-social-album-item-remove">
      <input type="hidden" name="albumId" value={albumId} />
      <input type="hidden" name="mediaId" value={mediaId} />
      <button
        type="submit"
        className="sf-social-btn sf-social-btn-ghost"
        disabled={pending}
      >
        {pending ? 'Removing…' : 'Remove'}
      </button>
      {state.error ? (
        <p className="admin-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

function DeleteAlbumForm({ albumId }: { albumId: string }) {
  const [state, action, pending] = useActionState(deleteAlbumAction, initial)
  return (
    <form action={action} className="sf-social-album-delete">
      <input type="hidden" name="albumId" value={albumId} />
      <button
        type="submit"
        className="sf-social-btn sf-social-btn-danger"
        disabled={pending}
      >
        {pending ? 'Deleting…' : 'Delete album'}
      </button>
      {state.error ? (
        <p className="admin-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function AlbumList({
  albums,
  itemsByAlbum,
  canManage,
}: {
  albums: AlbumRecord[]
  itemsByAlbum: Map<string, AlbumItemRecord[]>
  canManage: boolean
}) {
  if (albums.length === 0) {
    return <p className="layout-muted">No albums yet.</p>
  }
  return (
    <ul className="sf-social-album-list">
      {albums.map((album) => {
        const items = itemsByAlbum.get(album.id) ?? []
        return (
          <li key={album.id} className="sf-social-album">
            <h3 className="sf-social-section-heading">{album.title}</h3>
            {album.coverMediaId ? (
              <AlbumThumb mediaId={album.coverMediaId} label={`${album.title} cover`} />
            ) : null}
            {items.length === 0 ? (
              <p className="layout-muted">No files yet.</p>
            ) : (
              <ul className="sf-social-album-items">
                {items.map((item) => (
                  <li key={item.id} className="sf-social-album-item">
                    <AlbumThumb mediaId={item.mediaId} label={album.title} />
                    {canManage ? (
                      <RemoveAlbumItemForm albumId={album.id} mediaId={item.mediaId} />
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {canManage ? (
              <>
                <AddAlbumItemForm albumId={album.id} />
                <DeleteAlbumForm albumId={album.id} />
              </>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}
