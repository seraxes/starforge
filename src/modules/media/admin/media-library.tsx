'use client'

import React, { useActionState, useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

import { useAdminToast } from '@/app/(frontend)/admin/admin-toast'
import { AdminConfirmDialog } from '@/components/admin/AdminConfirmDialog'
import {
  analyzeMediaAction,
  applyMediaAnalysisSuggestionsAction,
  bulkDeleteMediaAction,
  bulkUpdateMediaAction,
  createMediaCategoryAction,
  createMediaTagAction,
  deleteMediaAction,
  deleteMediaCategoryAction,
  renameMediaCategoryAction,
  renameMediaTagAction,
  replaceMediaFileAction,
  updateMediaDetailsAction,
  uploadMediaAction,
  type MediaActionState,
  type ResolvedMedia,
} from '@/core/media/actions'
import {
  findCategoryInTree,
  flattenCategoryOptions,
  type MediaCategoryNode,
} from '@/core/media/categories'
import {
  ADMIN_LIBRARY_UPLOAD_ACCEPT,
  MEDIA_LIBRARY_PAGE_SIZE,
  MEDIA_LIBRARY_PAGE_SIZES,
  firstAcceptedAdminLibraryFile,
  isAdminLibraryUploadAllowed,
  isAdminLibraryVideoFile,
  mediaAdminFileHref,
  mediaLibraryPreviewKind,
  type MediaLibraryPageSize,
} from '@/core/media/library-files'
import {
  parseMediaTagFilter,
  serializeMediaTagFilter,
  type MediaSuggestionPatch,
  type MediaTagMatchMode,
} from '@/core/media/library-query'
import { isPrivateFormMedia } from '@/core/media/privacy'
import { MEDIA_PURPOSES } from '@/core/media/pipeline'
import type { MediaTagOption } from '@/core/media/resolve'
import type { MediaStorageInfo } from '@/core/media/storage'
import type { MediaStorageLocationKind } from '@/core/media/storage-location-label'

import { MediaCategoryTree } from './MediaCategoryTree'
import { MediaFileField } from './MediaFileField'
import { MediaLightbox, type MediaDetailsPatch } from './MediaLightbox'
import { MediaTagAdmin } from './MediaTagAdmin'
import {
  fillMediaChrome,
  mediaStorageLocationLabel,
  type MediaLibraryChrome,
} from './media-chrome'

const empty: MediaActionState = {}

export type MediaLibraryView = 'mosaic' | 'list'

type Props = {
  initialDocs: ResolvedMedia[]
  totalDocs: number
  page: number
  totalPages: number
  pageSize: MediaLibraryPageSize
  chrome: MediaLibraryChrome
  storage: MediaStorageInfo
  /** Per-asset blob presence: local / S3 / both / missing. */
  storageLocations?: Record<string, MediaStorageLocationKind>
  category: string
  purpose: string
  tag: string
  tagMode: MediaTagMatchMode
  q: string
  view: MediaLibraryView
  tagOptions: MediaTagOption[]
  categoryTree: MediaCategoryNode[]
  /** Registered MediaAnalysisPort adapter ids (stub usage; empty hooks = no auto-run). */
  analysisAdapters: string[]
  /** Max edge from Media → Settings (hint on upload). */
  maxEdge: number
  /** Viewer may turn off Decode to WebP / Resize on upload. */
  canChooseDecode?: boolean
  canChooseResize?: boolean
}

function libraryHref(next: {
  category?: string
  purpose?: string
  tag?: string
  tagMode?: MediaTagMatchMode
  q?: string
  view?: MediaLibraryView
  page?: number
  pageSize?: MediaLibraryPageSize
}): string {
  const params = new URLSearchParams()
  const c = next.category ?? 'all'
  const p = next.purpose ?? 'all'
  const tagFilter = parseMediaTagFilter(next.tag, next.tagMode)
  const serialized = serializeMediaTagFilter(tagFilter)
  const query = next.q ?? ''
  const view = next.view ?? 'mosaic'
  const pageSize = next.pageSize ?? MEDIA_LIBRARY_PAGE_SIZE
  if (c && c !== 'all') params.set('category', c)
  if (p && p !== 'all') params.set('purpose', p)
  if (serialized.tag) params.set('tag', serialized.tag)
  if (serialized.tagMode) params.set('tagMode', serialized.tagMode)
  if (query.trim()) params.set('q', query.trim())
  if (view && view !== 'mosaic') params.set('view', view)
  if (pageSize !== MEDIA_LIBRARY_PAGE_SIZE) params.set('perPage', String(pageSize))
  if (next.page && next.page > 1) params.set('page', String(next.page))
  const qs = params.toString()
  return qs ? `/admin/media?${qs}` : '/admin/media'
}

export function MediaLibraryClient({
  initialDocs,
  totalDocs,
  page,
  totalPages,
  pageSize,
  chrome,
  storage,
  storageLocations = {},
  category,
  purpose,
  tag,
  tagMode,
  q,
  view,
  tagOptions,
  categoryTree,
  analysisAdapters,
  maxEdge,
  canChooseDecode = false,
  canChooseResize = false,
}: Props) {
  const router = useRouter()
  const { notifySaved } = useAdminToast()
  const [uploadState, uploadAction, uploading] = useActionState(uploadMediaAction, empty)
  const [deleteState, deleteAction, deleting] = useActionState(deleteMediaAction, empty)
  const [bulkDeleteState, bulkDeleteAction, bulkDeleting] = useActionState(
    bulkDeleteMediaAction,
    empty,
  )
  const [bulkUpdateState, bulkUpdateAction, bulkUpdating] = useActionState(
    bulkUpdateMediaAction,
    empty,
  )
  const [analyzeState, analyzeAction, analyzing] = useActionState(analyzeMediaAction, empty)
  const [applySuggestState, applySuggestAction, applyingSuggest] = useActionState(
    applyMediaAnalysisSuggestionsAction,
    empty,
  )
  const [createCatState, createCatAction, creatingCat] = useActionState(
    createMediaCategoryAction,
    empty,
  )
  const [renameCatState, renameCatAction, renamingCat] = useActionState(
    renameMediaCategoryAction,
    empty,
  )
  const [deleteCatState, deleteCatAction, deletingCat] = useActionState(
    deleteMediaCategoryAction,
    empty,
  )
  const [detailsState, detailsAction, savingDetails] = useActionState(
    updateMediaDetailsAction,
    empty,
  )
  const [replaceState, replaceAction, replacingFile] = useActionState(
    replaceMediaFileAction,
    empty,
  )
  const [createTagState, createTagAction, creatingTag] = useActionState(
    createMediaTagAction,
    empty,
  )
  const [renameTagState, renameTagAction, renamingTag] = useActionState(
    renameMediaTagAction,
    empty,
  )
  const [pending, startTransition] = useTransition()
  // Separate from page `pending` so bulk Apply/Delete stay in a transition
  // (required by useActionState) without freezing folder/filter chrome.
  const [bulkPending, startBulkTransition] = useTransition()

  const [purposeDraft, setPurposeDraft] = useState(purpose)
  const [tagDraft, setTagDraft] = useState(tag === 'all' ? '' : tag)
  const [tagModeDraft, setTagModeDraft] = useState<MediaTagMatchMode>(tagMode)
  const [qDraft, setQDraft] = useState(q)
  const [uploadHint, setUploadHint] = useState<string | null>(null)
  const [videoUploading, setVideoUploading] = useState(false)
  const [videoUploadError, setVideoUploadError] = useState<string | null>(null)
  const [videoReplacing, setVideoReplacing] = useState(false)
  const [videoReplaceError, setVideoReplaceError] = useState<string | null>(null)
  const [uploadCategory, setUploadCategory] = useState(category !== 'all' ? category : '')
  const [uploadPurpose, setUploadPurpose] = useState('photo')
  const [uploadTag, setUploadTag] = useState(() => {
    const ids = parseMediaTagFilter(tag).ids
    return ids[0] ?? ''
  })
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [bulkCategory, setBulkCategory] = useState('')
  const [bulkTag, setBulkTag] = useState('')
  const [suggestions, setSuggestions] = useState<MediaSuggestionPatch | null>(null)
  const [analysisMessage, setAnalysisMessage] = useState<string | null>(null)
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false)

  // Bulk move/tag/delete must not lock folder tree / filters — only the bulk bar.
  const busy =
    uploading ||
    videoUploading ||
    deleting ||
    pending ||
    creatingCat ||
    renamingCat ||
    deletingCat ||
    creatingTag ||
    renamingTag ||
    savingDetails ||
    replacingFile ||
    videoReplacing ||
    analyzing ||
    applyingSuggest
  const bulkBusy = busy || bulkUpdating || bulkDeleting || bulkPending
  const categoryOptions = useMemo(() => flattenCategoryOptions(categoryTree), [categoryTree])
  const selectedIds = useMemo(() => [...selected], [selected])
  const handledBulkOkRef = React.useRef<MediaActionState | null>(null)
  const handledCatOkRef = React.useRef<MediaActionState | null>(null)
  const handledUploadOkRef = React.useRef<MediaActionState | null>(null)
  const handledDeleteOkRef = React.useRef<MediaActionState | null>(null)
  const handledSuggestOkRef = React.useRef<MediaActionState | null>(null)
  const handledDetailsOkRef = React.useRef<MediaActionState | null>(null)
  const handledReplaceOkRef = React.useRef<MediaActionState | null>(null)
  const handledTagOkRef = React.useRef<MediaActionState | null>(null)

  // Keep drafts in sync when URL filters change (Clear / chip / folder / back).
  React.useEffect(() => {
    setPurposeDraft(purpose)
    setTagDraft(tag === 'all' ? '' : tag)
    setTagModeDraft(tagMode)
    setQDraft(q)
    if (category !== 'all') setUploadCategory(category)
    const ids = parseMediaTagFilter(tag).ids
    if (ids[0]) setUploadTag(ids[0])
  }, [category, purpose, tag, tagMode, q])

  React.useEffect(() => {
    if (!uploadState.ok || uploadState === handledUploadOkRef.current) return
    handledUploadOkRef.current = uploadState
    setUploadHint(null)
    notifySaved(uploadState.message || 'Uploaded.')
    router.refresh()
  }, [uploadState, router, notifySaved])

  React.useEffect(() => {
    if (!deleteState.ok || deleteState === handledDeleteOkRef.current) return
    handledDeleteOkRef.current = deleteState
    notifySaved(deleteState.message || 'Deleted.')
    setLightboxIndex(null)
    router.refresh()
  }, [deleteState, router, notifySaved])

  React.useEffect(() => {
    const state = bulkDeleteState.ok
      ? bulkDeleteState
      : bulkUpdateState.ok
        ? bulkUpdateState
        : null
    if (!state?.ok || state === handledBulkOkRef.current) return
    handledBulkOkRef.current = state
    notifySaved(state.message || 'Saved.')
    setSelected(new Set())
    setBulkCategory('')
    setBulkTag('')
    // Refresh list without page-wide pending (that freezes the folder tree).
    startBulkTransition(() => {
      router.refresh()
    })
  }, [bulkDeleteState, bulkUpdateState, router, notifySaved])

  React.useEffect(() => {
    const state = createCatState.ok
      ? createCatState
      : renameCatState.ok
        ? renameCatState
        : deleteCatState.ok
          ? deleteCatState
          : null
    if (!state?.ok || state === handledCatOkRef.current) return
    handledCatOkRef.current = state
    notifySaved(state.message || 'Saved.')
    startTransition(() => router.refresh())
  }, [createCatState, renameCatState, deleteCatState, router, notifySaved])

  React.useEffect(() => {
    if (!analyzeState.ok && !analyzeState.error) return
    if (analyzeState.error) {
      setAnalysisMessage(null)
      return
    }
    setAnalysisMessage(analyzeState.message || 'Analysis complete.')
    setSuggestions(analyzeState.suggestions ?? null)
  }, [analyzeState])

  React.useEffect(() => {
    if (!detailsState.ok || detailsState === handledDetailsOkRef.current) return
    handledDetailsOkRef.current = detailsState
    notifySaved(detailsState.message || 'Saved.')
    router.refresh()
  }, [detailsState, router, notifySaved])

  React.useEffect(() => {
    if (!replaceState.ok || replaceState === handledReplaceOkRef.current) return
    handledReplaceOkRef.current = replaceState
    notifySaved(replaceState.message || 'File replaced.')
    router.refresh()
  }, [replaceState, router, notifySaved])

  React.useEffect(() => {
    const state = createTagState.ok
      ? createTagState
      : renameTagState.ok
        ? renameTagState
        : null
    if (!state?.ok || state === handledTagOkRef.current) return
    handledTagOkRef.current = state
    notifySaved(state.message || 'Saved.')
    startTransition(() => router.refresh())
  }, [createTagState, renameTagState, router, notifySaved])

  React.useEffect(() => {
    if (!applySuggestState.ok || applySuggestState === handledSuggestOkRef.current) return
    handledSuggestOkRef.current = applySuggestState
    notifySaved(applySuggestState.message || 'Suggestions applied.')
    setSuggestions(null)
    setAnalysisMessage(null)
    router.refresh()
  }, [applySuggestState, router, notifySaved])

  // Drop lightbox if the filtered set no longer contains the open index.
  React.useEffect(() => {
    if (lightboxIndex == null) return
    if (initialDocs.length === 0) {
      setLightboxIndex(null)
      return
    }
    if (lightboxIndex >= initialDocs.length) {
      setLightboxIndex(initialDocs.length - 1)
    }
  }, [initialDocs, lightboxIndex])

  // Drop selection for ids that left the current page.
  React.useEffect(() => {
    const visible = new Set(initialDocs.map((d) => d.id))
    setSelected((prev) => {
      let changed = false
      const next = new Set<string>()
      for (const id of prev) {
        if (visible.has(id)) next.add(id)
        else changed = true
      }
      return changed ? next : prev
    })
  }, [initialDocs])

  const filterHref = useMemo(
    () =>
      libraryHref({
        category,
        purpose: purposeDraft,
        tag: tagDraft || 'all',
        tagMode: tagModeDraft,
        q: qDraft,
        view,
        pageSize,
      }),
    [category, purposeDraft, tagDraft, tagModeDraft, qDraft, view, pageSize],
  )

  const activeTagIds = parseMediaTagFilter(tag === 'all' ? '' : tag, tagMode).ids
  const filtersActive =
    (purpose && purpose !== 'all') ||
    activeTagIds.length > 0 ||
    Boolean(q.trim())

  const activeCategory = category !== 'all' ? findCategoryInTree(categoryTree, category) : null
  const activeFolderLabel = activeCategory?.path || activeCategory?.title || 'All media'

  function pushFilter(next: {
    category?: string
    purpose?: string
    tag?: string
    tagMode?: MediaTagMatchMode
    q?: string
    view?: MediaLibraryView
    pageSize?: MediaLibraryPageSize
  }) {
    const href = libraryHref({
      category: next.category ?? category,
      purpose: next.purpose ?? purposeDraft,
      tag: next.tag ?? (tagDraft || 'all'),
      tagMode: next.tagMode ?? tagModeDraft,
      q: next.q ?? qDraft,
      view: next.view ?? view,
      pageSize: next.pageSize ?? pageSize,
    })
    startTransition(() => router.push(href))
  }

  function pushPage(nextPage: number) {
    startTransition(() =>
      router.push(
        libraryHref({
          category,
          purpose,
          tag,
          tagMode,
          q,
          view,
          pageSize,
          page: nextPage,
        }),
      ),
    )
  }

  function renderPager(placement: 'top' | 'bottom') {
    if (totalPages <= 1) return null
    return (
      <div
        className={`sf-media-library-pager${placement === 'top' ? ' is-top' : ''}`}
        role="navigation"
        aria-label={placement === 'top' ? 'Pages top' : 'Pages bottom'}
      >
        <button
          type="button"
          className="gantry-toolbar-btn gantry-toolbar-btn-muted"
          disabled={busy || page <= 1}
          onClick={() => pushPage(page - 1)}
        >
          {chrome.pagePrev}
        </button>
        <span className="layout-muted">
          {fillMediaChrome(chrome.pageStatus, { page, pages: totalPages })}
        </span>
        <button
          type="button"
          className="gantry-toolbar-btn gantry-toolbar-btn-muted"
          disabled={busy || page >= totalPages}
          onClick={() => pushPage(page + 1)}
        >
          {chrome.pageNext}
        </button>
      </div>
    )
  }

  function selectCategory(nextCategory: string) {
    if (nextCategory !== 'all') setUploadCategory(nextCategory)
    pushFilter({ category: nextCategory })
  }

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function selectAllVisible() {
    setSelected(new Set(initialDocs.map((d) => d.id)))
  }

  function clearSelection() {
    setSelected(new Set())
  }

  function requestDelete(id: string) {
    const fd = new FormData()
    fd.set('id', id)
    startTransition(() => {
      void deleteAction(fd)
    })
  }

  function requestAnalyze(id: string) {
    setSuggestions(null)
    setAnalysisMessage(null)
    const fd = new FormData()
    fd.set('id', id)
    startTransition(() => {
      void analyzeAction(fd)
    })
  }

  function requestSaveDetails(id: string, patch: MediaDetailsPatch) {
    const fd = new FormData()
    fd.set('id', id)
    fd.set('alt', patch.alt)
    fd.set('purpose', patch.purpose)
    if (patch.categoryId) fd.set('category', patch.categoryId)
    for (const tagId of patch.tagIds) fd.append('tagIds', tagId)
    if (patch.isPrivate) fd.set('private', '1')
    startTransition(() => {
      void detailsAction(fd)
    })
  }

  function requestReplaceFile(
    id: string,
    file: File,
    flags: { decodeToWebp: boolean; resize: boolean },
  ) {
    const current = initialDocs.find((doc) => doc.id === id)
    const currentIsVideo =
      mediaLibraryPreviewKind(current?.mimeType, current?.filename) === 'video'
    const nextIsVideo = isAdminLibraryVideoFile(file.type, file.name)
    if (currentIsVideo || nextIsVideo) {
      setVideoReplaceError(null)
      if (!currentIsVideo || !nextIsVideo) {
        setVideoReplaceError(chrome.fileTypeRejected)
        return
      }
      const fd = new FormData()
      fd.set('id', id)
      fd.set('file', file)
      setVideoReplacing(true)
      void fetch('/api/admin/media/video', {
        method: 'POST',
        body: fd,
        credentials: 'same-origin',
      })
        .then(async (res) => {
          const body = (await res.json().catch(() => null)) as
            | { ok?: boolean; error?: string; message?: string }
            | null
          if (!res.ok || !body?.ok) {
            setVideoReplaceError(body?.error || 'Could not replace file.')
            return
          }
          notifySaved(body.message || 'File replaced.')
          router.refresh()
        })
        .catch(() => {
          setVideoReplaceError('Could not replace file.')
        })
        .finally(() => {
          setVideoReplacing(false)
        })
      return
    }
    const fd = new FormData()
    fd.set('id', id)
    fd.set('file', file)
    if (flags.decodeToWebp) fd.set('decodeToWebp', 'on')
    if (flags.resize) fd.set('resize', 'on')
    startTransition(() => {
      void replaceAction(fd)
    })
  }

  function requestApplySuggestions(id: string, patch: MediaSuggestionPatch) {
    const fd = new FormData()
    fd.set('id', id)
    if (patch.alt) fd.set('alt', patch.alt)
    if (patch.purpose) fd.set('purpose', patch.purpose)
    if (patch.categoryId) fd.set('categoryId', patch.categoryId)
    if (patch.tagIds?.length) fd.set('tagIds', patch.tagIds.join(','))
    startTransition(() => {
      void applySuggestAction(fd)
    })
  }

  function requestBulkDelete() {
    if (!selectedIds.length) return
    setBulkDeleteConfirmOpen(true)
  }

  function confirmBulkDelete() {
    if (!selectedIds.length) return
    setBulkDeleteConfirmOpen(false)
    const fd = new FormData()
    fd.set('idsCsv', selectedIds.join(','))
    startBulkTransition(() => {
      void bulkDeleteAction(fd)
    })
  }

  function runBulkUpdate() {
    if (!selectedIds.length) return
    if (!bulkCategory && !bulkTag) return
    const fd = new FormData()
    fd.set('idsCsv', selectedIds.join(','))
    if (bulkCategory) fd.set('category', bulkCategory)
    if (bulkTag) fd.set('tag', bulkTag)
    startBulkTransition(() => {
      void bulkUpdateAction(fd)
    })
  }

  function runCategoryAction(
    action: (fd: FormData) => void,
    fields: Record<string, string>,
  ) {
    const fd = new FormData()
    for (const [k, v] of Object.entries(fields)) fd.set(k, v)
    startTransition(() => {
      void action(fd)
    })
  }

  function toggleTagFilter(tagId: string) {
    const current = parseMediaTagFilter(tagDraft || tag, tagModeDraft)
    const nextIds = current.ids.includes(tagId)
      ? current.ids.filter((id) => id !== tagId)
      : [...current.ids, tagId]
    const next = serializeMediaTagFilter({ ids: nextIds, mode: tagModeDraft })
    setTagDraft(next.tag ?? '')
    pushFilter({ tag: next.tag ?? 'all', tagMode: tagModeDraft })
  }

  const catError =
    createCatState.error || renameCatState.error || deleteCatState.error || null
  const tagError = createTagState.error || renameTagState.error || null
  const bulkError = bulkDeleteState.error || bulkUpdateState.error || null
  const rangeFrom = totalDocs === 0 ? 0 : (page - 1) * pageSize + 1
  const rangeTo = totalDocs === 0 ? 0 : (page - 1) * pageSize + initialDocs.length

  return (
    <div className="sf-media-library">
      <div className="sf-media-library-status">
        <p>
          Storage: <strong>{storage.label}</strong>
          {storage.ready ? ' (ready)' : ' (not ready)'}
          {storage.detail ? <span className="layout-muted"> — {storage.detail}</span> : null}
        </p>
        {!storage.ready ? (
          <p className="layout-muted" role="status">
            Configure <code>STARFORGE_MEDIA_STORAGE</code> / <code>S3_*</code> in{' '}
            <Link href="/admin/site-chrome/environment">Chrome → Environment</Link> (or{' '}
            <code>.env</code>). Incomplete <code>s3</code> never falls back to local disk.
          </p>
        ) : null}
        <p className="layout-muted">
          Analysis port: {analysisAdapters.length ? analysisAdapters.join(', ') : 'none'} (Analyze
          in lightbox runs adapters explicitly — never auto). {totalDocs} item
          {totalDocs === 1 ? '' : 's'} in <strong>{activeFolderLabel}</strong>.{' '}
          {chrome.storeNote}
        </p>
      </div>

      <div className="sf-media-library-layout">
        <div className="sf-media-library-side">
          <MediaCategoryTree
            tree={categoryTree}
            activeId={category}
            busy={busy}
            onSelect={selectCategory}
            onCreate={({ title, parentId }) =>
              runCategoryAction(createCatAction, {
                title,
                parentId: parentId || '',
              })
            }
            onRename={({ id, title }) => runCategoryAction(renameCatAction, { id, title })}
            onDelete={(id) => {
              runCategoryAction(deleteCatAction, { id })
              if (category === id) selectCategory('all')
            }}
          />
          <MediaTagAdmin
            tags={tagOptions}
            chrome={chrome}
            busy={busy}
            error={tagError}
            onCreate={(title) => runCategoryAction(createTagAction, { title })}
            onRename={({ id, title }) => runCategoryAction(renameTagAction, { id, title })}
          />
        </div>

        <div className="sf-media-library-main">
          <div className="admin-settings-mosaic">
            <form
              className="sf-media-library-filters page-settings-panel"
              onSubmit={(e) => {
                e.preventDefault()
                startTransition(() => router.push(filterHref))
              }}
            >
              <header className="page-settings-panel-head">
                <h3>Filter</h3>
                <div className="sf-media-library-head-controls admin-control-row">
                  <label className="sf-media-page-size">
                    <span>{chrome.pageSizeLabel}</span>
                    <select
                      value={String(pageSize)}
                      disabled={busy}
                      aria-label={chrome.pageSizeLabel}
                      onChange={(e) => {
                        const next = Number(e.target.value)
                        if (next !== 50 && next !== 100 && next !== 200) return
                        pushFilter({ pageSize: next })
                      }}
                    >
                      {MEDIA_LIBRARY_PAGE_SIZES.map((size) => (
                        <option key={size} value={size}>
                          {size}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div
                    className="sf-media-view-toggle"
                    role="group"
                    aria-label="Library view"
                  >
                    <button
                      type="button"
                      className={`gantry-toolbar-btn gantry-toolbar-btn-muted${view === 'mosaic' ? ' is-active' : ''}`}
                      disabled={busy || view === 'mosaic'}
                      aria-pressed={view === 'mosaic'}
                      onClick={() => pushFilter({ view: 'mosaic' })}
                    >
                      Mosaic
                    </button>
                    <button
                      type="button"
                      className={`gantry-toolbar-btn gantry-toolbar-btn-muted${view === 'list' ? ' is-active' : ''}`}
                      disabled={busy || view === 'list'}
                      aria-pressed={view === 'list'}
                      onClick={() => pushFilter({ view: 'list' })}
                    >
                      List
                    </button>
                  </div>
                </div>
              </header>
              <div className="page-settings-panel-body">
                <p className="layout-muted sf-media-library-browse">
                  Browsing <strong>{activeFolderLabel}</strong>
                  {category !== 'all' ? (
                    <>
                      {' '}
                      —{' '}
                      <button
                        type="button"
                        className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                        disabled={busy}
                        onClick={() => selectCategory('all')}
                      >
                        Show all folders
                      </button>
                    </>
                  ) : null}
                  . Purpose chips + tag AND/OR refine within the folder.
                </p>

                <div className="sf-media-purpose-chips" role="group" aria-label="Purpose">
                  <button
                    type="button"
                    className={`sf-media-chip${purposeDraft === 'all' || !purposeDraft ? ' is-active' : ''}`}
                    disabled={busy}
                    aria-pressed={purposeDraft === 'all' || !purposeDraft}
                    onClick={() => {
                      setPurposeDraft('all')
                      pushFilter({ purpose: 'all' })
                    }}
                  >
                    All purposes
                  </button>
                  {MEDIA_PURPOSES.map((p) => (
                    <button
                      key={p.value}
                      type="button"
                      className={`sf-media-chip${purposeDraft === p.value ? ' is-active' : ''}`}
                      disabled={busy}
                      aria-pressed={purposeDraft === p.value}
                      onClick={() => {
                        setPurposeDraft(p.value)
                        pushFilter({ purpose: p.value })
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <div className="sf-media-library-filters-row">
                  <label className="settings-field">
                    <span>Tags</span>
                    <select
                      value=""
                      onChange={(e) => {
                        const id = e.target.value
                        if (id) toggleTagFilter(id)
                        e.target.value = ''
                      }}
                      disabled={tagOptions.length === 0 || busy}
                    >
                      <option value="">Add tag filter…</option>
                      {tagOptions.map((t) => (
                        <option key={t.id} value={t.id} disabled={activeTagIds.includes(t.id)}>
                          {t.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="settings-field">
                    <span>Tag match</span>
                    <select
                      value={tagModeDraft}
                      disabled={busy || activeTagIds.length < 2}
                      onChange={(e) => {
                        const mode = e.target.value === 'and' ? 'and' : 'or'
                        setTagModeDraft(mode)
                        pushFilter({ tag: tagDraft || 'all', tagMode: mode })
                      }}
                    >
                      <option value="or">Any tag (OR)</option>
                      <option value="and">All tags (AND)</option>
                    </select>
                  </label>
                  <label className="settings-field sf-media-library-search">
                    <span>Search</span>
                    <input
                      type="search"
                      value={qDraft}
                      onChange={(e) => setQDraft(e.target.value)}
                      placeholder="Alt or filename"
                    />
                  </label>
                  <div className="sf-media-library-filters-actions admin-control-row">
                    <button
                      type="submit"
                      className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                      disabled={busy}
                    >
                      Filter
                    </button>
                    {filtersActive ? (
                      <button
                        type="button"
                        className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                        disabled={busy}
                        onClick={() =>
                          startTransition(() =>
                            router.push(
                              libraryHref({
                                category,
                                purpose: 'all',
                                tag: 'all',
                                tagMode: 'or',
                                q: '',
                                view,
                                pageSize,
                              }),
                            ),
                          )
                        }
                      >
                        Clear
                      </button>
                    ) : null}
                  </div>
                </div>

                {activeTagIds.length ? (
                  <div className="sf-media-tag-filter-chips" role="list" aria-label="Active tags">
                    {activeTagIds.map((id) => {
                      const label = tagOptions.find((t) => t.id === id)?.title || id
                      return (
                        <button
                          key={id}
                          type="button"
                          className="sf-media-chip is-active"
                          role="listitem"
                          disabled={busy}
                          title={`Remove ${label}`}
                          onClick={() => toggleTagFilter(id)}
                        >
                          {label} ×
                        </button>
                      )
                    })}
                  </div>
                ) : null}

                {tagOptions.length === 0 ? (
                  <p className="layout-muted settings-hint">{chrome.tagFilterEmpty}</p>
                ) : null}
              </div>
            </form>

            <form
              className="sf-media-library-upload page-settings-panel"
              action={uploadAction}
              onSubmit={(e) => {
                setUploadHint(null)
                setVideoUploadError(null)
                const fd = new FormData(e.currentTarget)
                const file = fd.get('file')
                if (!(file instanceof File) || file.size <= 0) {
                  e.preventDefault()
                  setUploadHint(chrome.uploadNeedsFile)
                  return
                }
                if (
                  !isAdminLibraryUploadAllowed(file.type, file.name, {
                    documents: true,
                    video: true,
                  })
                ) {
                  e.preventDefault()
                  setUploadHint(chrome.fileTypeRejected)
                  return
                }
                const alt = String(fd.get('alt') ?? '').trim()
                if (!alt) {
                  e.preventDefault()
                  setUploadHint(chrome.uploadNeedsLabel)
                  return
                }
                if (!isAdminLibraryVideoFile(file.type, file.name)) return
                e.preventDefault()
                setVideoUploading(true)
                void fetch('/api/admin/media/video', {
                  method: 'POST',
                  body: fd,
                  credentials: 'same-origin',
                })
                  .then(async (res) => {
                    const body = (await res.json().catch(() => null)) as
                      | { ok?: boolean; error?: string; message?: string }
                      | null
                    if (!res.ok || !body?.ok) {
                      setVideoUploadError(body?.error || 'Upload failed.')
                      return
                    }
                    notifySaved(body.message || 'Uploaded.')
                    router.refresh()
                  })
                  .catch(() => {
                    setVideoUploadError('Upload failed.')
                  })
                  .finally(() => {
                    setVideoUploading(false)
                  })
              }}
            >
              <header className="page-settings-panel-head">
                <h3>Upload</h3>
              </header>
              <div className="page-settings-panel-body">
              {!storage.ready ? (
                <p className="form-error" role="alert">
                  {storage.detail ||
                    'Media storage is not ready. Check Media → Settings (local disk or S3).'}
                </p>
              ) : (
                <p className="layout-muted settings-hint">{chrome.uploadIntro}</p>
              )}
              <input type="hidden" name="libraryDocuments" value="1" />
              <MediaFileField
                disabled={busy || !storage.ready}
                accept={ADMIN_LIBRARY_UPLOAD_ACCEPT}
                titleIdle={chrome.dropTitle}
                titleHint={chrome.dropHint}
                chooseLabel={chrome.chooseFile}
                changeLabel={chrome.changeFile}
                canChooseDecode={canChooseDecode}
                canChooseResize={canChooseResize}
                pickFile={(files) =>
                  firstAcceptedAdminLibraryFile(files, { documents: true, video: true })
                }
              />
              <div className="sf-media-library-upload-row">
                <label className="settings-field">
                  <span>Alt text</span>
                  <input
                    type="text"
                    name="alt"
                    placeholder="Describe the image"
                    disabled={busy || !storage.ready}
                    autoComplete="off"
                  />
                </label>
                <label className="settings-field">
                  <span>Folder</span>
                  <select
                    name="category"
                    value={uploadCategory}
                    onChange={(e) => setUploadCategory(e.target.value)}
                    disabled={busy || !storage.ready}
                  >
                    <option value="">Uncategorized</option>
                    {categoryOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {'\u00A0'.repeat(c.depth * 2)}
                        {c.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="settings-field">
                  <span>Purpose</span>
                  <select
                    name="purpose"
                    value={uploadPurpose}
                    onChange={(e) => setUploadPurpose(e.target.value)}
                    disabled={busy || !storage.ready}
                  >
                    {MEDIA_PURPOSES.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="settings-field">
                  <span>Tag</span>
                  <select
                    name="tag"
                    value={uploadTag}
                    onChange={(e) => setUploadTag(e.target.value)}
                    disabled={tagOptions.length === 0 || busy || !storage.ready}
                  >
                    <option value="">None</option>
                    {tagOptions.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="page-settings-actions">
                  <button
                    type="submit"
                    className="gantry-toolbar-btn gantry-toolbar-btn-save"
                    disabled={busy || !storage.ready}
                  >
                    {uploading || videoUploading ? 'Uploading…' : 'Upload'}
                  </button>
                </div>
              </div>
              {uploadHint ? (
                <p className="admin-inline-error" role="alert">
                  {uploadHint}
                </p>
              ) : null}
              {uploadState.error || videoUploadError ? (
                <p className="form-error" role="alert">
                  {videoUploadError || uploadState.error}
                </p>
              ) : null}
              </div>
            </form>
          </div>

          {initialDocs.length > 0 ? (
            <div className="sf-media-bulk-bar" role="toolbar" aria-label="Bulk actions">
              <label className="sf-media-bulk-select-all">
                <input
                  type="checkbox"
                  checked={selectedIds.length > 0 && selectedIds.length === initialDocs.length}
                  ref={(el) => {
                    if (el) {
                      el.indeterminate =
                        selectedIds.length > 0 && selectedIds.length < initialDocs.length
                    }
                  }}
                  disabled={bulkBusy}
                  onChange={(e) => {
                    if (e.target.checked) selectAllVisible()
                    else clearSelection()
                  }}
                />
                <span>
                  {selectedIds.length
                    ? `${selectedIds.length} selected`
                    : 'Select all on page'}
                </span>
              </label>
              <label>
                <span className="visually-hidden">Move to folder</span>
                <select
                  value={bulkCategory}
                  disabled={bulkBusy || !selectedIds.length}
                  onChange={(e) => setBulkCategory(e.target.value)}
                >
                  <option value="">Move to folder…</option>
                  {categoryOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {'\u00A0'.repeat(c.depth * 2)}
                      {c.title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="visually-hidden">Add tag</span>
                <select
                  value={bulkTag}
                  disabled={bulkBusy || !selectedIds.length || tagOptions.length === 0}
                  onChange={(e) => setBulkTag(e.target.value)}
                >
                  <option value="">Add tag…</option>
                  {tagOptions.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                disabled={bulkBusy || !selectedIds.length || (!bulkCategory && !bulkTag)}
                onClick={runBulkUpdate}
              >
                {bulkUpdating ? 'Updating…' : 'Apply'}
              </button>
              <button
                type="button"
                className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                disabled={bulkBusy || !selectedIds.length}
                onClick={requestBulkDelete}
              >
                {bulkDeleting ? 'Deleting…' : 'Delete'}
              </button>
              {selectedIds.length ? (
                <button
                  type="button"
                  className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                  disabled={bulkBusy}
                  onClick={clearSelection}
                >
                  Clear selection
                </button>
              ) : null}
            </div>
          ) : null}

          {totalDocs > 0 ? (
            <p className="layout-muted sf-media-library-range">
              {fillMediaChrome(chrome.showingRange, {
                from: rangeFrom,
                to: rangeTo,
                total: totalDocs,
              })}
            </p>
          ) : null}

          {renderPager('top')}

          <div
            className={`sf-media-library-grid${view === 'list' ? ' is-list' : ' is-mosaic'}`}
            role="list"
            data-view={view}
          >
            {initialDocs.length === 0 ? (
              <div className="sf-media-library-empty" role="status">
                <p>
                  {category === 'all' && !filtersActive
                    ? 'No media yet.'
                    : `No media in ${activeFolderLabel.toLowerCase()}.`}
                </p>
                <p className="layout-muted">
                  {storage.ready
                    ? chrome.emptyUpload
                    : 'Configure storage, then upload to start the library.'}
                </p>
              </div>
            ) : null}
            {initialDocs.map((doc, index) => {
              const kind = mediaLibraryPreviewKind(doc.mimeType, doc.filename)
              const thumb =
                kind === 'image'
                  ? mediaAdminFileHref(doc, { inline: true }) || doc.sizes?.thumbnail || doc.url
                  : kind === 'video'
                    ? mediaAdminFileHref(doc, { inline: true }) ||
                      doc.sizes?.thumbnail ||
                      doc.sizes?.card ||
                      ''
                    : ''
              const badge =
                kind === 'pdf'
                  ? chrome.filePdf
                  : kind === 'doc'
                    ? chrome.fileDoc
                    : kind === 'text'
                      ? chrome.fileText
                      : kind === 'video'
                        ? chrome.fileVideo
                        : kind === 'file'
                          ? chrome.fileOther
                          : null
              const cLabel = doc.categoryLabel
              const pLabel = doc.purpose
                ? MEDIA_PURPOSES.find((p) => p.value === doc.purpose)?.label || doc.purpose
                : null
              const isSelected = selected.has(doc.id)
              const storageKind = storageLocations[doc.id]
              const storageLabel = mediaStorageLocationLabel(chrome, storageKind)
              return (
                <article
                  key={doc.id}
                  className={`sf-media-library-card${view === 'list' ? ' is-list' : ''}${isSelected ? ' is-selected' : ''}`}
                  role="listitem"
                >
                  <label className="sf-media-library-select">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      disabled={busy}
                      aria-label={`Select ${doc.alt || doc.filename || doc.id}`}
                      onChange={() => toggleSelect(doc.id)}
                    />
                  </label>
                  <button
                    type="button"
                    className="sf-media-library-thumb"
                    disabled={busy}
                    aria-label={`Preview ${doc.alt || doc.filename || doc.id}`}
                    onClick={() => setLightboxIndex(index)}
                  >
                    {thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumb} alt="" />
                    ) : (
                      <span className="sf-media-file-badge">{badge || chrome.noPreview}</span>
                    )}
                  </button>
                  <div className="sf-media-library-card-body">
                    <strong className="sf-media-library-card-title">
                      {doc.alt || doc.filename || doc.id}
                    </strong>
                    <div className="sf-media-library-chips">
                      {storageLabel ? (
                        <span
                          className={`sf-media-chip is-static${storageKind === 'missing' ? ' is-active' : ''}`}
                          title={
                            storageKind === 'both'
                              ? 'Blob is on local disk and in the S3 bucket'
                              : storageKind === 's3'
                                ? 'Blob is in the S3 bucket'
                                : storageKind === 'local'
                                  ? 'Blob is on local disk'
                                  : 'Blob was not found on local disk or in the configured bucket'
                          }
                        >
                          {storageLabel}
                        </span>
                      ) : null}
                      {isPrivateFormMedia(doc) ? (
                        <span className="sf-media-chip is-active">{chrome.privateBadge}</span>
                      ) : null}
                      {cLabel && doc.categoryId ? (
                        <button
                          type="button"
                          className="sf-media-chip"
                          disabled={busy || category === doc.categoryId}
                          title={`Open folder ${cLabel}`}
                          onClick={() => selectCategory(doc.categoryId || 'all')}
                        >
                          {cLabel}
                        </button>
                      ) : null}
                      {pLabel && doc.purpose ? (
                        <button
                          type="button"
                          className={`sf-media-chip${purpose === doc.purpose ? ' is-active' : ''}`}
                          disabled={busy || purpose === doc.purpose}
                          title={`Filter purpose ${pLabel}`}
                          onClick={() => {
                            setPurposeDraft(doc.purpose || 'all')
                            pushFilter({ purpose: doc.purpose || 'all' })
                          }}
                        >
                          {pLabel}
                        </button>
                      ) : null}
                      {doc.tagIds?.map((id, i) => {
                        const label = doc.tagLabels?.[i] || id
                        const active = activeTagIds.includes(id)
                        return (
                          <button
                            key={id}
                            type="button"
                            className={`sf-media-chip${active ? ' is-active' : ''}`}
                            disabled={busy}
                            title={active ? `Remove tag filter ${label}` : `Filter by ${label}`}
                            onClick={() => toggleTagFilter(id)}
                          >
                            {label}
                          </button>
                        )
                      })}
                    </div>
                    <button
                      type="button"
                      className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                      disabled={busy}
                      onClick={() => setLightboxIndex(index)}
                    >
                      Preview
                    </button>
                  </div>
                </article>
              )
            })}
          </div>

          {renderPager('bottom')}
        </div>
      </div>

      {deleteState.error || catError || bulkError || applySuggestState.error ? (
        <p className="form-error" role="alert">
          {deleteState.error || catError || bulkError || applySuggestState.error}
        </p>
      ) : null}

      {lightboxIndex != null && initialDocs.length > 0 ? (
        <MediaLightbox
          docs={initialDocs}
          index={lightboxIndex}
          storageLocations={storageLocations}
          onClose={() => {
            setLightboxIndex(null)
            setSuggestions(null)
            setAnalysisMessage(null)
          }}
          onIndexChange={(next) => {
            setLightboxIndex(next)
            setSuggestions(null)
            setAnalysisMessage(null)
          }}
          onDelete={requestDelete}
          deleting={deleting}
          onAnalyze={analysisAdapters.length ? requestAnalyze : undefined}
          analyzing={analyzing}
          analysisMessage={analysisMessage}
          analysisError={analyzeState.error || null}
          suggestions={suggestions}
          onApplySuggestions={requestApplySuggestions}
          applyingSuggestions={applyingSuggest}
          onDismissSuggestions={() => {
            setSuggestions(null)
            setAnalysisMessage(null)
          }}
          chrome={chrome}
          categoryOptions={categoryOptions}
          tagOptions={tagOptions}
          canChooseDecode={canChooseDecode}
          canChooseResize={canChooseResize}
          onSaveDetails={requestSaveDetails}
          savingDetails={savingDetails}
          detailsError={detailsState.error || null}
          onReplaceFile={requestReplaceFile}
          replacingFile={replacingFile || videoReplacing}
          replaceError={replaceState.error || videoReplaceError}
        />
      ) : null}

      <AdminConfirmDialog
        open={bulkDeleteConfirmOpen}
        title="Delete selected media?"
        message={`Delete ${selectedIds.length} selected item${selectedIds.length === 1 ? '' : 's'}?`}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        danger
        onCancel={() => setBulkDeleteConfirmOpen(false)}
        onConfirm={confirmBulkDelete}
      />
    </div>
  )
}
