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

import { getAdminOverlayPortalTarget } from '@/components/admin/useFloatingSettingsPanel'
import {
  getMediaEncodePolicyAction,
  listMediaAction,
  listMediaCategoryTreeAction,
  listMediaTagOptionsAction,
  uploadMediaAction,
  type MediaActionState,
  type ResolvedMedia,
} from '@/core/media/actions'
import type { MediaEncodePolicy } from '@/core/media/pipeline'
import {
  flattenCategoryOptions,
  type MediaCategoryNode,
} from '@/core/media/categories'
import { MEDIA_PURPOSES } from '@/core/media/pipeline'
import {
  mediaPickerShowsDoc,
  mediaVideoPlaybackSrc,
  mediaVideoPosterSrc,
  type MediaPickerKind,
} from '@/core/media/library-files'
import type { MediaTagOption } from '@/core/media/resolve'

import { MediaFileField } from './MediaFileField'
import {
  MEDIA_PDF_ACCEPT,
  createFileDropHandlers,
  firstAcceptedImageFile,
  firstAcceptedPdfFile,
} from './media-drop'

const MEDIA_DIALOG_MIN_W = 420
const MEDIA_DIALOG_MIN_H = 320
const MEDIA_DIALOG_DEFAULT_W = 896
const MEDIA_DIALOG_DEFAULT_H = 720

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n))
}

export type MediaPickerValue = {
  mediaId: string
  url?: string
  alt?: string
}

type Props = {
  label?: string
  value: MediaPickerValue
  onChange: (next: MediaPickerValue) => void
  /** Default legacy folder slug for new uploads (mapped to category when possible). */
  defaultFolder?: string
  /** Default purpose for new uploads. */
  defaultPurpose?: string
  /** Prefer WebP card/large in preview when available. */
  disabled?: boolean
  /** Show advanced raw URL field (fallback). */
  allowUrlFallback?: boolean
  hint?: string
  /** Hidden input names (Logo uses mediaId/mediaUrl; Styles uses background*). */
  mediaIdName?: string
  mediaUrlName?: string
  /** When false, parent owns FormData keys (Styles autosave). */
  includeHiddenInputs?: boolean
  /** When false, omit the inline thumbnail (parent shows a framed preview). */
  showPreview?: boolean
  /** Image pickers stay image-only. `video` lists library videos. `pdf` lists and uploads PDFs. */
  kind?: MediaPickerKind
}

const emptyUploadState: MediaActionState = {}

/**
 * Interim Starforge media picker (SF-66) — binds Payload Media ids.
 * Opens a modal over the Core library; raw URL is optional advanced fallback.
 */
export function MediaPicker({
  label = 'Media',
  value,
  onChange,
  defaultFolder = 'general',
  defaultPurpose = 'photo',
  disabled,
  allowUrlFallback = true,
  hint,
  mediaIdName = 'mediaId',
  mediaUrlName = 'mediaUrl',
  includeHiddenInputs = true,
  showPreview = true,
  kind = 'image',
}: Props) {
  const titleId = useId()
  const [open, setOpen] = useState(false)
  const [category, setCategory] = useState('all')
  const [purpose, setPurpose] = useState('all')
  const [tag, setTag] = useState('all')
  const [q, setQ] = useState('')
  const [docs, setDocs] = useState<ResolvedMedia[]>([])
  const [tagOptions, setTagOptions] = useState<MediaTagOption[]>([])
  const [categoryTree, setCategoryTree] = useState<MediaCategoryNode[]>([])
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const [uploadState, setUploadState] = useState<MediaActionState>(emptyUploadState)
  const [uploading, setUploading] = useState(false)
  const [encodePolicy, setEncodePolicy] = useState<MediaEncodePolicy>({
    canChooseDecode: false,
    canChooseResize: false,
  })
  const [showUrl, setShowUrl] = useState(Boolean(value.url && !value.mediaId))
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null)
  const [dialogSize, setDialogSize] = useState({
    width: MEDIA_DIALOG_DEFAULT_W,
    height: MEDIA_DIALOG_DEFAULT_H,
  })
  const [resizing, setResizing] = useState(false)
  const [fieldDragging, setFieldDragging] = useState(false)
  const [libraryDragging, setLibraryDragging] = useState(false)
  const uploadRootRef = useRef<HTMLDivElement>(null)
  const resizeOriginRef = useRef<{
    x: number
    y: number
    width: number
    height: number
  } | null>(null)

  function openLibrary() {
    setPortalTarget(getAdminOverlayPortalTarget())
    setDialogSize({ width: MEDIA_DIALOG_DEFAULT_W, height: MEDIA_DIALOG_DEFAULT_H })
    setResizing(false)
    resizeOriginRef.current = null
    setLibraryDragging(false)
    setOpen(true)
  }

  function closeLibrary() {
    setOpen(false)
    setLibraryDragging(false)
    setResizing(false)
    resizeOriginRef.current = null
    setDialogSize({ width: MEDIA_DIALOG_DEFAULT_W, height: MEDIA_DIALOG_DEFAULT_H })
  }

  useEffect(() => {
    if (!resizing) return
    const onMove = (event: PointerEvent) => {
      const origin = resizeOriginRef.current
      if (!origin) return
      const maxW = Math.max(MEDIA_DIALOG_MIN_W, window.innerWidth - 24)
      const maxH = Math.max(MEDIA_DIALOG_MIN_H, window.innerHeight - 24)
      setDialogSize({
        width: clamp(origin.width + (event.clientX - origin.x), MEDIA_DIALOG_MIN_W, maxW),
        height: clamp(origin.height + (event.clientY - origin.y), MEDIA_DIALOG_MIN_H, maxH),
      })
    }
    const onUp = () => {
      resizeOriginRef.current = null
      setResizing(false)
    }
    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
    document.addEventListener('pointercancel', onUp)
    return () => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)
      document.removeEventListener('pointercancel', onUp)
    }
  }, [resizing])

  const categoryOptions = flattenCategoryOptions(categoryTree)
  const defaultCategoryId =
    categoryOptions.find((c) => c.slug === defaultFolder)?.id ||
    categoryOptions[0]?.id ||
    ''

  const refresh = useCallback(() => {
    startTransition(async () => {
      setError(null)
      const [res, tagsRes, catsRes, policyRes] = await Promise.all([
        listMediaAction({
          category: category === 'all' ? undefined : category,
          purpose: purpose === 'all' ? undefined : purpose,
          tag: tag === 'all' ? undefined : tag,
          q: q.trim() || undefined,
          limit: 48,
        }),
        listMediaTagOptionsAction(),
        listMediaCategoryTreeAction(),
        getMediaEncodePolicyAction(),
      ])
      if (tagsRes.tags) setTagOptions(tagsRes.tags)
      if (catsRes.tree) setCategoryTree(catsRes.tree)
      if (!('error' in policyRes)) {
        setEncodePolicy(policyRes)
      }
      if (res.error) {
        setError(res.error)
        setDocs([])
        return
      }
      setDocs(
        (res.result?.docs ?? []).filter((doc) =>
          mediaPickerShowsDoc(kind, doc.mimeType, doc.filename),
        ),
      )
    })
  }, [category, purpose, tag, q, kind])

  useEffect(() => {
    if (open) refresh()
  }, [open, refresh])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeLibrary()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  function selectDoc(doc: ResolvedMedia) {
    if (!mediaPickerShowsDoc(kind, doc.mimeType, doc.filename)) return
    onChange({
      mediaId: doc.id,
      url: kind === 'video' ? mediaVideoPlaybackSrc(doc.id) : doc.url,
      alt: doc.alt || value.alt || '',
    })
    closeLibrary()
  }

  function clear() {
    onChange({ mediaId: '', url: '', alt: value.alt })
  }

  async function onUpload(formData: FormData) {
    setUploadState(emptyUploadState)
    const file = formData.get('file')
    if (!(file instanceof File) || file.size <= 0) {
      setUploadState({
        error:
          kind === 'pdf'
            ? 'Choose a PDF first (drop zone or Choose PDF…).'
            : 'Choose an image first (drop zone or Choose image…).',
      })
      return
    }
    if (kind === 'pdf') {
      formData.set('libraryDocuments', '1')
      if (!formData.get('purpose')) formData.set('purpose', defaultPurpose || 'other')
    }
    if (!formData.get('category') && defaultCategoryId) {
      formData.set('category', defaultCategoryId)
    }
    if (!formData.get('folder')) {
      formData.set('folder', defaultFolder)
    }
    setUploading(true)
    try {
      const next = await uploadMediaAction(emptyUploadState, formData)
      setUploadState(next)
      if (next.ok && next.media) {
        selectDoc(next.media)
        refresh()
      }
    } finally {
      setUploading(false)
    }
  }

  function collectUploadFormData(file?: File): FormData {
    const formData = new FormData()
    const root = uploadRootRef.current
    if (root) {
      root.querySelectorAll<HTMLInputElement>('input[name]').forEach((input) => {
        if (input.type === 'file') {
          const chosen = file || input.files?.[0]
          if (chosen) formData.set(input.name, chosen)
          return
        }
        if (input.type === 'checkbox') {
          if (input.checked) formData.set(input.name, input.value || 'on')
          return
        }
        formData.set(input.name, input.value)
      })
    } else {
      formData.set('folder', defaultFolder)
      formData.set('purpose', defaultPurpose)
      formData.set('decodeToWebp', 'on')
      formData.set('resize', 'on')
    }
    if (file) formData.set('file', file)
    return formData
  }

  function submitUpload(file?: File) {
    void onUpload(collectUploadFormData(file))
  }

  function onDroppedFiles(files: FileList) {
    if (kind === 'video') return
    const file = kind === 'pdf' ? firstAcceptedPdfFile(files) : firstAcceptedImageFile(files)
    if (!file) {
      setUploadState({
        error:
          kind === 'pdf'
            ? 'Choose a PDF first (drop zone or Choose PDF…).'
            : 'Choose an image first (drop zone or Choose image…).',
      })
      return
    }
    submitUpload(file)
  }

  const previewSrc =
    kind === 'video' && value.mediaId
      ? mediaVideoPosterSrc(value.mediaId)
      : kind === 'pdf'
        ? ''
        : value.url || (value.mediaId ? `/api/media/${value.mediaId}` : '')
  const uploadCategory =
    category !== 'all' ? category : defaultCategoryId
  const dropBusy = Boolean(disabled || uploading || pending)
  /* eslint-disable react-hooks/refs -- handlers only read uploadRootRef when a drop/upload runs */
  const fieldDrop = createFileDropHandlers({
    disabled: dropBusy,
    onDraggingChange: setFieldDragging,
    onFiles: onDroppedFiles,
  })
  const libraryDrop = createFileDropHandlers({
    disabled: dropBusy,
    onDraggingChange: setLibraryDragging,
    onFiles: onDroppedFiles,
  })
  /* eslint-enable react-hooks/refs */

  return (
    <div
      className={[
        'sf-media-picker',
        'sf-media-dropzone',
        fieldDragging ? 'is-dragging' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      {...fieldDrop}
    >
      <div className="sf-media-picker-head">
        <span className="sf-media-picker-label">{label}</span>
        <div className="sf-media-picker-actions">
          <button
            type="button"
            className="gantry-toolbar-btn gantry-toolbar-btn-muted"
            disabled={disabled}
            onClick={openLibrary}
          >
            {value.mediaId ? 'Change' : 'Choose from library'}
          </button>
          {value.mediaId || value.url ? (
            <button
              type="button"
              className="gantry-toolbar-btn gantry-toolbar-btn-muted"
              disabled={disabled}
              onClick={clear}
            >
              Clear
            </button>
          ) : null}
        </div>
      </div>

      {showPreview ? (
        kind === 'pdf' && value.mediaId ? (
          <div className="sf-media-picker-preview">
            <div className="sf-media-picker-meta">
              <code title="Payload Media id">{value.mediaId}</code>
              {value.alt ? <span>{value.alt}</span> : <span>PDF</span>}
            </div>
          </div>
        ) : previewSrc ? (
          <div className="sf-media-picker-preview">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={previewSrc} alt={value.alt || 'Selected media'} />
            <div className="sf-media-picker-meta">
              {value.mediaId ? (
                <code title="Payload Media id">{value.mediaId}</code>
              ) : (
                <span className="layout-muted">URL fallback</span>
              )}
              {value.alt ? <span>{value.alt}</span> : null}
            </div>
          </div>
        ) : (
          <p className="layout-muted sf-media-picker-empty">No media selected</p>
        )
      ) : null}

      {includeHiddenInputs ? (
        <input type="hidden" name={mediaIdName} value={value.mediaId ?? ''} />
      ) : null}
      {hint ? <small className="field-hint">{hint}</small> : null}

      {allowUrlFallback ? (
        <details
          className="sf-media-picker-advanced"
          open={showUrl}
          onToggle={(e) => setShowUrl((e.target as HTMLDetailsElement).open)}
        >
          <summary>Advanced: raw URL</summary>
          <label className="settings-field">
            <span>Image URL</span>
            <input
              type="url"
              name={includeHiddenInputs ? mediaUrlName : undefined}
              className="gantry-inline-input"
              value={value.url ?? ''}
              disabled={disabled}
              placeholder="https://… or /media/… (fallback only)"
              onChange={(e) =>
                onChange({
                  mediaId: value.mediaId,
                  url: e.target.value,
                  alt: value.alt,
                })
              }
            />
          </label>
        </details>
      ) : includeHiddenInputs ? (
        <input type="hidden" name={mediaUrlName} value={value.url ?? ''} />
      ) : null}

      {open && portalTarget
        ? createPortal(
            <div
              className="sf-media-picker-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
            >
              <div
                className={[
                  'sf-media-picker-dialog',
                  'sf-media-dropzone',
                  resizing ? 'is-resizing' : '',
                  libraryDragging ? 'is-dragging' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={{
                  width: dialogSize.width,
                  height: dialogSize.height,
                  maxHeight: 'none',
                }}
                {...libraryDrop}
              >
                <header className="sf-media-picker-dialog-head">
                  <h3 id={titleId}>Media library</h3>
                  <button
                    type="button"
                    className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                    onClick={closeLibrary}
                  >
                    Close
                  </button>
                </header>

                <div className="sf-media-picker-toolbar">
                  <label>
                    <span className="sr-only">Folder</span>
                    <select value={category} onChange={(e) => setCategory(e.target.value)}>
                      <option value="all">All folders</option>
                      {categoryOptions.map((c) => (
                        <option key={c.id} value={c.id}>
                          {'\u00A0'.repeat(c.depth * 2)}
                          {c.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span className="sr-only">Purpose</span>
                    <select value={purpose} onChange={(e) => setPurpose(e.target.value)}>
                      <option value="all">All purposes</option>
                      {MEDIA_PURPOSES.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span className="sr-only">Tag</span>
                    <select
                      value={tag}
                      onChange={(e) => setTag(e.target.value)}
                      disabled={tagOptions.length === 0}
                    >
                      <option value="all">All tags</option>
                      {tagOptions.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="sf-media-picker-search">
                    <span className="sr-only">Search</span>
                    <input
                      type="search"
                      value={q}
                      placeholder="Search alt / filename"
                      onChange={(e) => setQ(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          refresh()
                        }
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                    onClick={refresh}
                    disabled={pending}
                  >
                    Refresh
                  </button>
                </div>

                {/* Div (not form) so picker can sit inside admin create forms without nesting. */}
                {kind === 'video' ? (
                  <p className="layout-muted">
                    Choose a library video. Upload clips on Media first.
                  </p>
                ) : (
                <div className="sf-media-picker-upload" ref={uploadRootRef}>
                  <input type="hidden" name="category" value={uploadCategory} />
                  <input type="hidden" name="folder" value={defaultFolder} />
                  <input type="hidden" name="purpose" value={kind === 'pdf' ? defaultPurpose || 'other' : defaultPurpose} />
                  {kind === 'pdf' ? <input type="hidden" name="libraryDocuments" value="1" /> : null}
                  {tag !== 'all' ? <input type="hidden" name="tag" value={tag} /> : null}
                  <MediaFileField
                    disabled={disabled || uploading || pending}
                    accept={kind === 'pdf' ? MEDIA_PDF_ACCEPT : undefined}
                    titleIdle={kind === 'pdf' ? 'Drop a PDF here, or choose a file' : undefined}
                    titleHint={kind === 'pdf' ? 'PDF files only.' : undefined}
                    chooseLabel={kind === 'pdf' ? 'Choose PDF…' : undefined}
                    pickFile={kind === 'pdf' ? (files) => firstAcceptedPdfFile(files) : undefined}
                    canChooseDecode={kind === 'pdf' ? false : encodePolicy.canChooseDecode}
                    canChooseResize={kind === 'pdf' ? false : encodePolicy.canChooseResize}
                    onDroppedFile={(file) => submitUpload(file)}
                  />
                  <label className="settings-field">
                    <span>Alt</span>
                    <input
                      type="text"
                      name="alt"
                      placeholder="Describe the image"
                      disabled={disabled || uploading}
                      autoComplete="off"
                    />
                  </label>
                  <button
                    type="button"
                    className="gantry-toolbar-btn gantry-toolbar-btn-save"
                    disabled={disabled || uploading || pending}
                    onClick={() => submitUpload()}
                  >
                    {uploading ? 'Uploading…' : 'Upload'}
                  </button>
                  {uploadState.error ? (
                    <p className="form-error" role="alert">
                      {uploadState.error}
                    </p>
                  ) : null}
                </div>
                )}

                {error ? (
                  <p className="form-error" role="alert">
                    {error}
                  </p>
                ) : null}

                <div
                  className="sf-media-picker-grid"
                  data-pending={pending || uploading ? '1' : '0'}
                >
                  {docs.length === 0 && !pending ? (
                    <p className="layout-muted">
                      {uploading
                        ? 'Uploading…'
                        : kind === 'video'
                          ? 'No library videos yet — upload a clip on Media first.'
                          : kind === 'pdf'
                            ? 'No PDFs yet — drop a PDF here, upload above, or open Media.'
                            : 'No media yet — drop an image here, upload above, or open Media.'}
                    </p>
                  ) : null}
                  {docs.map((doc) => {
                    const selected = String(value.mediaId) === doc.id
                    const thumb =
                      kind === 'video'
                        ? mediaVideoPosterSrc(doc.id)
                        : kind === 'pdf'
                          ? ''
                          : doc.sizes?.thumbnail || doc.url
                    return (
                      <button
                        key={doc.id}
                        type="button"
                        className={`sf-media-picker-tile${selected ? ' is-selected' : ''}`}
                        onClick={() => selectDoc(doc)}
                      >
                        <span className="sf-media-picker-tile-thumb">
                          {thumb ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={thumb} alt={doc.alt || doc.filename || 'Media'} />
                          ) : (
                            <span className="sf-media-picker-tile-fallback">
                              {doc.filename || doc.id}
                            </span>
                          )}
                        </span>
                        <span className="sf-media-picker-tile-cap">
                          {doc.alt || doc.filename || doc.id}
                        </span>
                      </button>
                    )
                  })}
                </div>
                <button
                  type="button"
                  className="gantry-settings-resize-handle"
                  aria-label="Resize media library"
                  title="Resize"
                  onPointerDown={(event) => {
                    if (event.button !== 0) return
                    resizeOriginRef.current = {
                      x: event.clientX,
                      y: event.clientY,
                      width: dialogSize.width,
                      height: dialogSize.height,
                    }
                    setResizing(true)
                    event.preventDefault()
                    event.stopPropagation()
                  }}
                />
              </div>
            </div>,
            portalTarget,
          )
        : null}
    </div>
  )
}
