'use client'

import React, { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'

import type { MediaCategoryNode } from '@/core/media/categories'
import { flattenCategoryOptions } from '@/core/media/categories'
import type { ResolvedMedia } from '@/core/media/resolve'

import { MediaCategoryTree } from '../admin/MediaCategoryTree'
import {
  MEDIA_IMAGE_ACCEPT,
  MEDIA_IMAGE_MIME,
  createFileDropHandlers,
  firstAcceptedImageFile,
} from '../admin/media-drop'
import {
  createOrganizerMediaFolderAction,
  deleteOrganizerMediaAction,
  deleteOrganizerMediaFolderAction,
  listOrganizerMediaLibraryAction,
  renameOrganizerMediaFolderAction,
  uploadOrganizerMediaAction,
} from '../organizer-actions'

type Props = {
  ownerUserId: string
  initialDocs: ResolvedMedia[]
  initialTree: MediaCategoryNode[]
  canManageFolders: boolean
}

export function OrganizerMediaLibrary({
  ownerUserId,
  initialDocs,
  initialTree,
  canManageFolders,
}: Props) {
  const router = useRouter()
  const [docs, setDocs] = useState(initialDocs)
  const [tree, setTree] = useState(initialTree)
  const [category, setCategory] = useState('all')
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [pending, startTransition] = useTransition()
  const [dropTarget, setDropTarget] = useState(false)
  const fileRef = React.useRef<HTMLInputElement>(null)
  const folderOptions = useMemo(() => flattenCategoryOptions(tree), [tree])
  const busy = pending || uploading

  async function reload(nextCategory = category) {
    const res = await listOrganizerMediaLibraryAction({
      ownerUserId,
      categoryId: nextCategory,
    })
    if (res.error) {
      setError(res.error)
      return
    }
    setDocs(res.docs ?? [])
    setTree(res.tree ?? [])
  }

  function runFolder(
    action: (prev: { error?: string }, fd: FormData) => Promise<{ error?: string; ok?: boolean; message?: string }>,
    fields: Record<string, string>,
  ) {
    const fd = new FormData()
    fd.set('libraryOwnerUserId', ownerUserId)
    for (const [key, value] of Object.entries(fields)) fd.set(key, value)
    startTransition(() => {
      void action({}, fd).then(async (res) => {
        if (res.error) {
          setError(res.error)
          setOk(null)
          return
        }
        setError(null)
        setOk(res.message || 'Saved.')
        await reload()
        router.refresh()
      })
    })
  }

  async function onFile(file: File | undefined) {
    if (!file) return
    if (!MEDIA_IMAGE_MIME.has((file.type || '').toLowerCase())) {
      setError('Use a PNG, JPEG, GIF, or WebP image.')
      return
    }
    setError(null)
    setUploading(true)
    try {
      const fd = new FormData()
      fd.set('file', file)
      fd.set('libraryOwnerUserId', ownerUserId)
      fd.set('context', 'organizer-library')
      fd.set('alt', file.name.replace(/\.[^.]+$/, '') || 'Image')
      if (category !== 'all') fd.set('category', category)
      const res = await uploadOrganizerMediaAction({}, fd)
      if (res.error) {
        setError(res.error)
        return
      }
      setOk(res.message || 'Uploaded.')
      await reload()
      router.refresh()
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const drop = createFileDropHandlers({
    disabled: busy,
    onDraggingChange: setDropTarget,
    onFiles: (files) => {
      const file = firstAcceptedImageFile(files, MEDIA_IMAGE_MIME)
      if (!file) {
        setError('Use a PNG, JPEG, GIF, or WebP image.')
        return
      }
      void onFile(file)
    },
  })

  return (
    <div className="sf-organizer-media">
      <div className="sf-organizer-media-layout">
        <MediaCategoryTree
          tree={tree}
          activeId={category}
          busy={busy}
          canManage={canManageFolders}
          onSelect={(id) => {
            setCategory(id)
            startTransition(() => {
              void reload(id)
            })
          }}
          onCreate={({ title, parentId }) =>
            runFolder(createOrganizerMediaFolderAction, {
              title,
              parentId: parentId || '',
            })
          }
          onRename={({ id, title }) =>
            runFolder(renameOrganizerMediaFolderAction, { id, title })
          }
          onDelete={(id) => {
            runFolder(deleteOrganizerMediaFolderAction, { id })
            if (category === id) setCategory('all')
          }}
        />
        <div
          className={[
            'sf-organizer-media-main',
            'sf-media-dropzone',
            dropTarget ? 'is-dragging' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          {...drop}
        >
          <div className="sf-organizer-media-upload">
            <input
              ref={fileRef}
              type="file"
              accept={MEDIA_IMAGE_ACCEPT}
              className="sf-member-media-file"
              disabled={busy}
              onChange={(e) => void onFile(e.target.files?.[0])}
            />
            <button
              type="button"
              className="sf-public-btn sf-public-btn-primary"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
            >
              {uploading ? 'Uploading…' : 'Upload'}
            </button>
            {category !== 'all' ? (
              <p className="settings-hint">
                Uploads land in{' '}
                {folderOptions.find((folder) => folder.id === category)?.title ||
                  'this folder'}
                .
              </p>
            ) : (
              <p className="settings-hint">
                Drop a PNG, JPEG, GIF, or WebP, or upload into the selected folder.
              </p>
            )}
          </div>
          {error ? (
            <p className="admin-inline-error" role="alert">
              {error}
            </p>
          ) : null}
          {ok ? (
            <p className="settings-hint" role="status">
              {ok}
            </p>
          ) : null}
          <div className="sf-member-media-grid" data-pending={busy ? '1' : '0'}>
            {docs.length === 0 && !busy ? (
              <p className="settings-hint">No images in this folder yet.</p>
            ) : null}
            {docs.map((doc) => (
              <figure key={doc.id} className="sf-organizer-media-tile">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={doc.sizes?.thumbnail || doc.url} alt={doc.alt || ''} />
                {canManageFolders ? (
                  <button
                    type="button"
                    className="sf-public-btn sf-public-btn-ghost"
                    disabled={busy}
                    onClick={() => {
                      const fd = new FormData()
                      fd.set('id', doc.id)
                      fd.set('libraryOwnerUserId', ownerUserId)
                      startTransition(() => {
                        void deleteOrganizerMediaAction({}, fd).then(async (res) => {
                          if (res.error) {
                            setError(res.error)
                            return
                          }
                          setOk(res.message || 'Deleted.')
                          await reload()
                        })
                      })
                    }}
                  >
                    Delete
                  </button>
                ) : null}
              </figure>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
