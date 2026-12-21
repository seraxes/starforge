'use client'

import React, {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from 'react'
import { createPortal } from 'react-dom'

import type { ResolvedMedia } from '@/core/media/resolve'

import {
  claimFrameEditor,
  frameClaimAction,
  subscribeFrameEditorClaim,
} from '../frame-overlay'
import {
  DEFAULT_IMAGE_FRAME,
  mediaFrameSrc,
  normalizeImageFrame,
  type ImageFrame,
  type ImageFrameShape,
} from '../image-frame'
import type { MediaCategoryNode } from '@/core/media/categories'
import {
  isAdminLibraryVideoFile,
  mediaLibraryPreviewKind,
  mediaVideoPosterSrc,
} from '@/core/media/library-files'

import {
  listMemberMediaAction,
  uploadMemberMediaAction,
} from '../member-actions'
import {
  listOrganizerMediaLibraryAction,
  uploadOrganizerMediaAction,
} from '../organizer-actions'
import { FramedImage } from './FramedImage'
import { ImageFrameEditor } from './ImageFrameEditor'
import {
  MEDIA_IMAGE_ACCEPT,
  MEDIA_IMAGE_MIME,
  MEDIA_VIDEO_ACCEPT,
  createFileDropHandlers,
  firstAcceptedMemberFile,
} from './media-drop'

/** Mime and filename from the upload or library row the member just picked. */
export type MemberMediaPick = {
  mimeType?: string | null
  filename?: string | null
}

export type MemberMediaPickerProps = {
  label: string
  /** Current Payload Media id ('' = none). */
  value: string
  onChange: (mediaId: string, picked?: MemberMediaPick) => void
  /** Crop / focus for the visible area (optional — omit when no frame needed). */
  frame?: ImageFrame
  onFrameChange?: (frame: ImageFrame) => void
  /** Upload surface label stored on the ownership ledger (`profile-avatar`, …). */
  context: string
  disabled?: boolean
  hint?: string
  /** Preview + editor shape — avatars are square/circle, covers are wide. */
  shape?: ImageFrameShape
  /** `public` = site buttons; `admin` = Gantry toolbar buttons. */
  chrome?: 'public' | 'admin'
  /** Max MB shown in the hint copy (server enforces the real limit). */
  maxMb?: number
  /** When false, omit the inline thumbnail (parent shows its own list / frame). */
  showPreview?: boolean
  /**
   * Skip the inline preview and buttons. The parent opens the library or
   * Adjust dialog; Apply, Cancel, and Remove report back through the callbacks.
   */
  dialogsOnly?: boolean
  /** Bump `nonce` to open that dialog again. */
  dialogRequest?: { kind: 'library' | 'frame'; nonce: number } | null
  onDialogClose?: () => void
  /** Adjust dialog only. Opens the library without closing the edit session. */
  frameReplaceLabel?: string
  frameRemoveLabel?: string
  onFrameRemove?: () => void
  /**
   * Organizer library owner. When set, the picker lists and uploads into that
   * library (folders included). Decode / Resize stay automated.
   */
  libraryOwnerUserId?: string
  /**
   * Replaces the member library list. A consumer pack passes its own action
   * when only some of the member’s uploads may be picked (Chat drafts).
   */
  loadLibrary?: () => Promise<{ error?: string; docs?: ResolvedMedia[] }>
  /**
   * When true, this picker may upload and list one member video through the
   * dedicated member video door. Default stays image-only.
   */
  acceptVideo?: boolean
}

function flattenFolderButtons(
  nodes: MediaCategoryNode[],
  depth = 0,
): Array<{ id: string; label: string }> {
  const out: Array<{ id: string; label: string }> = []
  for (const node of nodes) {
    out.push({
      id: node.id,
      label: `${'\u00A0'.repeat(depth * 2)}${node.title}`,
    })
    if (node.children.length) out.push(...flattenFolderButtons(node.children, depth + 1))
  }
  return out
}

function btnClass(chrome: 'public' | 'admin', variant: 'primary' | 'ghost'): string {
  if (chrome === 'admin') {
    return variant === 'primary'
      ? 'gantry-toolbar-btn gantry-toolbar-btn-save'
      : 'gantry-toolbar-btn gantry-toolbar-btn-muted'
  }
  return variant === 'primary' ? 'sf-public-btn sf-public-btn-primary' : 'sf-public-btn sf-public-btn-ghost'
}

/**
 * Inline image control for **members** (non-admins). Upload a new image through
 * the shared Media pipeline, or re-use one of your own earlier uploads via a
 * library popup. Optional social-style frame editor (pan + zoom) when
 * `onFrameChange` is provided.
 *
 * Decode to WebP / Resize stay automated here — those toggles are admin-only
 * (Media library / MediaPicker / Media → Settings).
 */
export function MemberMediaPicker({
  label,
  value,
  onChange,
  frame,
  onFrameChange,
  context,
  disabled,
  hint,
  shape = 'square',
  chrome = 'public',
  maxMb = 5,
  showPreview = true,
  dialogsOnly = false,
  dialogRequest = null,
  onDialogClose,
  frameReplaceLabel,
  frameRemoveLabel,
  onFrameRemove,
  libraryOwnerUserId,
  loadLibrary,
  acceptVideo = false,
}: MemberMediaPickerProps) {
  const fileRef = useRef<HTMLInputElement>(null)
  const frameId = useId()
  const libraryId = `${frameId}:library`
  const libraryTitleId = useId()
  const [error, setError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [own, setOwn] = useState<ResolvedMedia[]>([])
  const [folderTree, setFolderTree] = useState<MediaCategoryNode[]>([])
  const [folderId, setFolderId] = useState('all')
  const [loading, startLoading] = useTransition()
  const organizerLibrary = Boolean(libraryOwnerUserId?.trim())
  const videoAllowed = acceptVideo && !organizerLibrary
  const [editorOpen, setEditorOpen] = useState(false)
  const [portal, setPortal] = useState<HTMLElement | null>(null)
  const [dropTarget, setDropTarget] = useState<'actions' | 'library' | null>(null)
  const [boundVideo, setBoundVideo] = useState(false)

  // Always the original file for framing — never the square centre-cropped thumbnail.
  const src = value ? mediaFrameSrc(value) : ''
  const selected = own.find((doc) => doc.id === value)
  const selectedIsVideo =
    Boolean(value) &&
    (boundVideo ||
      mediaLibraryPreviewKind(selected?.mimeType, selected?.filename) === 'video')
  const framing = Boolean(onFrameChange) && !selectedIsVideo
  const previewSrc = selectedIsVideo
    ? selected?.sizes?.thumbnail || (value ? mediaVideoPosterSrc(value) : '')
    : src
  const currentFrame = normalizeImageFrame(frame ?? DEFAULT_IMAGE_FRAME)

  const loadOwn = useCallback(() => {
    startLoading(async () => {
      if (organizerLibrary) {
        const res = await listOrganizerMediaLibraryAction({
          ownerUserId: libraryOwnerUserId,
          categoryId: folderId,
        })
        if (res.error) {
          setError(res.error)
          return
        }
        setOwn(res.docs ?? [])
        setFolderTree(res.tree ?? [])
        return
      }
      // All of this member's uploads unless the consumer narrows the list.
      const res = loadLibrary
        ? await loadLibrary()
        : await listMemberMediaAction({ includeVideo: videoAllowed })
      if (res.error) {
        setError(res.error)
        return
      }
      setOwn(res.docs ?? [])
    })
  }, [folderId, libraryOwnerUserId, loadLibrary, organizerLibrary, videoAllowed])

  useEffect(() => {
    if (!libraryOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setLibraryOpen(false)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [libraryOpen])

  useEffect(() => {
    if (!libraryOpen || !organizerLibrary) return
    loadOwn()
  }, [folderId, libraryOpen, loadOwn, organizerLibrary])

  useEffect(() => {
    if (!videoAllowed || !value || organizerLibrary) return
    loadOwn()
  }, [loadOwn, organizerLibrary, value, videoAllowed])

  useEffect(() => {
    return subscribeFrameEditorClaim((openerId, phase) => {
      const frameAction = frameClaimAction({ id: frameId, kind: 'frame' }, openerId, phase)
      const libraryAction = frameClaimAction(
        { id: libraryId, kind: 'library' },
        openerId,
        phase,
      )
      if (frameAction === 'close') setEditorOpen(false)
      if (frameAction === 'open') setEditorOpen(true)
      if (libraryAction === 'close') setLibraryOpen(false)
    })
  }, [frameId, libraryId])

  function selectMedia(mediaId: string, mimeType?: string | null, fileName?: string | null) {
    onChange(mediaId, { mimeType, filename: fileName })
    const video = mediaLibraryPreviewKind(mimeType, fileName) === 'video'
    setBoundVideo(video)
    // Dialog-only editors commit on Apply. An early frame callback would save
    // the default crop before the Adjust popup.
    if (framing && !dialogsOnly && !video) onFrameChange?.(DEFAULT_IMAGE_FRAME)
    if (framing && mediaId && !video) {
      claimFrameEditor(frameId)
      return
    }
    setLibraryOpen(false)
    setEditorOpen(false)
  }

  function openLibrary() {
    setEditorOpen(false)
    setError(null)
    setPortal(
      (typeof document !== 'undefined' &&
        ((document.querySelector('.admin-shell') as HTMLElement | null) ||
          document.body)) ||
        null,
    )
    setLibraryOpen(true)
    loadOwn()
  }

  const dialogNonce = dialogRequest?.nonce
  const dialogKind = dialogRequest?.kind
  useEffect(() => {
    if (!dialogsOnly || dialogNonce == null || !dialogKind) return
    if (dialogKind === 'frame') {
      claimFrameEditor(frameId)
      return
    }
    // Parent nonce asks this picker to open. One open per nonce, so a later pick does not reopen the library.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- dialog open is the sync this effect exists for
    openLibrary()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- openLibrary closes over stable setters
  }, [dialogsOnly, dialogNonce, dialogKind, frameId])

  function closeLibrary(notify: boolean) {
    setLibraryOpen(false)
    if (notify && dialogsOnly) onDialogClose?.()
  }

  function closeFrame(notify: boolean) {
    setEditorOpen(false)
    if (notify && dialogsOnly) onDialogClose?.()
  }

  async function onFile(file: File | undefined) {
    if (!file) return
    const video = videoAllowed && isAdminLibraryVideoFile(file.type, file.name)
    if (!video && !MEDIA_IMAGE_MIME.has((file.type || '').toLowerCase())) {
      setError(
        videoAllowed
          ? 'Use a PNG, JPEG, GIF, or WebP image, or an MP4, WebM, or MOV video.'
          : 'Use a PNG, JPEG, GIF, or WebP image.',
      )
      return
    }
    setError(null)
    setUploading(true)
    try {
      const formData = new FormData()
      formData.set('file', file)
      formData.set('context', context)
      formData.set('alt', label)
      if (organizerLibrary && libraryOwnerUserId) {
        formData.set('libraryOwnerUserId', libraryOwnerUserId)
        if (folderId && folderId !== 'all') formData.set('category', folderId)
      }
      if (video) {
        const posted = await fetch('/api/media/video', {
          method: 'POST',
          body: formData,
          credentials: 'same-origin',
        })
        const body = (await posted.json().catch(() => null)) as
          | { ok?: boolean; error?: string; media?: ResolvedMedia }
          | null
        if (!posted.ok || !body?.ok || !body.media) {
          setError(body?.error || 'Upload failed.')
          return
        }
        selectMedia(body.media.id, body.media.mimeType, body.media.filename)
        if (libraryOpen) loadOwn()
        return
      }
      const res = organizerLibrary
        ? await uploadOrganizerMediaAction({}, formData)
        : await uploadMemberMediaAction({}, formData)
      if (res.error || !res.media) {
        setError(res.error || 'Upload failed.')
        return
      }
      selectMedia(res.media.id, res.media.mimeType, res.media.filename)
      if (libraryOpen) loadOwn()
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  function onDroppedFiles(files: FileList) {
    const file = firstAcceptedMemberFile(files, videoAllowed)
    if (!file) {
      setError(
        videoAllowed
          ? 'Use a PNG, JPEG, GIF, or WebP image, or an MP4, WebM, or MOV video.'
          : 'Use a PNG, JPEG, GIF, or WebP image.',
      )
      return
    }
    void onFile(file)
  }

  const busy = disabled || uploading
  const actionsDrop = createFileDropHandlers({
    disabled: busy,
    onDraggingChange: (dragging) => setDropTarget(dragging ? 'actions' : null),
    onFiles: onDroppedFiles,
  })
  const libraryDrop = createFileDropHandlers({
    disabled: busy,
    onDraggingChange: (dragging) => setDropTarget(dragging ? 'library' : null),
    onFiles: onDroppedFiles,
  })

  const libraryDialog =
    libraryOpen && portal
      ? createPortal(
          <div
            className="sf-member-media-library-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby={libraryTitleId}
            onClick={(event) => {
              if (event.target === event.currentTarget) closeLibrary(true)
            }}
          >
            <div
              className={[
                'sf-member-media-library-dialog',
                'sf-media-dropzone',
                dropTarget === 'library' ? 'is-dragging' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              {...libraryDrop}
            >
              <header className="sf-member-media-library-head">
                <h3 id={libraryTitleId}>Choose from library</h3>
                <div className="sf-member-media-library-head-actions">
                  <button
                    type="button"
                    className={btnClass(chrome, 'primary')}
                    disabled={busy}
                    onClick={() => fileRef.current?.click()}
                  >
                    {uploading ? 'Uploading…' : 'Upload'}
                  </button>
                  <button
                    type="button"
                    className={btnClass(chrome, 'ghost')}
                    onClick={() => closeLibrary(true)}
                  >
                    Close
                  </button>
                </div>
              </header>
              <p className="settings-hint sf-member-media-library-hint">
                {organizerLibrary
                  ? 'This organizer library. Pick a folder, then attach or upload an image.'
                  : videoAllowed
                    ? 'Your uploads from this site. Pick one to attach, or drop / upload a new image or video.'
                    : 'Your uploads from this site. Pick one to attach, or drop / upload a new image.'}
              </p>
              {organizerLibrary ? (
                <div className="sf-member-media-folders" role="list" aria-label="Library folders">
                  <button
                    type="button"
                    className={`sf-public-btn sf-public-btn-ghost${folderId === 'all' ? ' is-selected' : ''}`}
                    disabled={busy}
                    onClick={() => setFolderId('all')}
                  >
                    All media
                  </button>
                  {flattenFolderButtons(folderTree).map((folder) => (
                    <button
                      key={folder.id}
                      type="button"
                      className={`sf-public-btn sf-public-btn-ghost${folderId === folder.id ? ' is-selected' : ''}`}
                      disabled={busy}
                      onClick={() => setFolderId(folder.id)}
                    >
                      {folder.label}
                    </button>
                  ))}
                </div>
              ) : null}
              {error ? (
                <p className="admin-inline-error" role="alert">
                  {error}
                </p>
              ) : null}
              <div
                className="sf-member-media-grid sf-member-media-library-grid"
                data-pending={loading || uploading ? '1' : '0'}
              >
                {own.length === 0 && !loading ? (
                  <p className="settings-hint sf-member-media-library-empty">
                    {uploading
                      ? 'Uploading…'
                      : 'Drop an image here, or upload one from the form first.'}
                  </p>
                ) : null}
                {own.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    className={`sf-member-media-tile${doc.id === value ? ' is-selected' : ''}`}
                    disabled={busy}
                    onClick={() => selectMedia(doc.id, doc.mimeType, doc.filename)}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={doc.sizes?.thumbnail || doc.url} alt={doc.alt || ''} />
                  </button>
                ))}
              </div>
            </div>
          </div>,
          portal,
        )
      : null

  const frameEditor =
    framing && src ? (
      <ImageFrameEditor
        key={src}
        overlayId={frameId}
        open={editorOpen}
        src={src}
        value={currentFrame}
        shape={shape}
        title={`Adjust ${label.toLowerCase()}`}
        chrome={chrome}
        replaceLabel={frameReplaceLabel}
        onReplace={
          dialogsOnly
            ? () => {
                openLibrary()
              }
            : undefined
        }
        removeLabel={frameRemoveLabel}
        onRemove={
          dialogsOnly && onFrameRemove
            ? () => {
                onFrameRemove()
                closeFrame(false)
              }
            : undefined
        }
        onCancel={() => closeFrame(dialogsOnly)}
        onApply={(next) => {
          onFrameChange?.(next)
          closeFrame(false)
        }}
      />
    ) : null

  const fileInput = (
    <input
      ref={fileRef}
      type="file"
      accept={videoAllowed ? `${MEDIA_IMAGE_ACCEPT},${MEDIA_VIDEO_ACCEPT}` : MEDIA_IMAGE_ACCEPT}
      className="sf-member-media-file"
      disabled={busy}
      onChange={(e) => void onFile(e.target.files?.[0])}
    />
  )

  if (dialogsOnly) {
    return (
      <>
        {fileInput}
        {libraryDialog}
        {frameEditor}
      </>
    )
  }

  return (
    <div className={`sf-member-media sf-member-media--${shape}`}>
      <span className="sf-member-media-label">{label}</span>
      {showPreview ? (
        <div className="sf-member-media-preview">
          {previewSrc ? (
            framing ? (
              <FramedImage src={src} frame={currentFrame} shape={shape} alt="" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewSrc} alt="" />
            )
          ) : (
            <span className="sf-member-media-empty">{videoAllowed ? 'No file' : 'No image'}</span>
          )}
        </div>
      ) : null}
      <div
        className={[
          'sf-member-media-actions',
          'sf-media-dropzone',
          dropTarget === 'actions' ? 'is-dragging' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        {...actionsDrop}
      >
        <input
          ref={fileRef}
          type="file"
          accept={videoAllowed ? `${MEDIA_IMAGE_ACCEPT},${MEDIA_VIDEO_ACCEPT}` : MEDIA_IMAGE_ACCEPT}
          className="sf-member-media-file"
          disabled={busy}
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
        <button
          type="button"
          className={btnClass(chrome, 'primary')}
          disabled={busy}
          onClick={() => fileRef.current?.click()}
        >
          {uploading ? 'Uploading…' : value ? 'Replace' : 'Upload'}
        </button>
        {framing && value ? (
          <button
            type="button"
            className={btnClass(chrome, 'ghost')}
            disabled={busy}
            onClick={() => claimFrameEditor(frameId)}
          >
            Adjust
          </button>
        ) : null}
        <button
          type="button"
          className={btnClass(chrome, 'ghost')}
          disabled={busy}
          aria-haspopup="dialog"
          aria-expanded={libraryOpen}
          onClick={openLibrary}
        >
          Choose from library
        </button>
        {value ? (
          <button
            type="button"
            className={btnClass(chrome, 'ghost')}
            disabled={busy}
            onClick={() => {
              onChange('')
              setBoundVideo(false)
              onFrameChange?.(DEFAULT_IMAGE_FRAME)
            }}
          >
            Remove
          </button>
        ) : null}
      </div>
      <small className="field-hint">
        {hint ??
          (videoAllowed
            ? `Drop a PNG, JPEG, GIF, WebP, or a short MP4, WebM, or MOV, or choose from your library.${framing ? ' Use Adjust to set the visible area.' : ''}`
            : `Drop a PNG, JPEG, GIF or WebP (up to ${maxMb} MB), or choose from your library.${framing ? ' Use Adjust to set the visible area.' : ''}`)}
      </small>
      {error ? (
        <p className="admin-inline-error" role="alert">
          {error}
        </p>
      ) : null}
      {libraryDialog}
      {frameEditor}
    </div>
  )
}
