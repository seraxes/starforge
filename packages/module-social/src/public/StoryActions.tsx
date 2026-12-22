'use client'

import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import React, {
  startTransition,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'

import { MemberMediaPicker, type MemberMediaPick } from '@/modules/media/api'

import {
  createStoryAction,
  deleteStoryAction,
  listStoryStickersAction,
  previewStoryMusicAction,
  recordStoryViewAction,
  searchStoryMentionAction,
  searchStoryMusicAction,
  type SocialStoryActionState,
  type StoryMentionSearchHit,
  type StoryMusicSearchHit,
  type StoryStickerCatalogItem,
} from '../actions'
import {
  STORY_EFFECTS,
  STORY_LAYER_FACES,
  STORY_LAYER_MAX,
  STORY_LAYER_PALETTE,
  STORY_LAYER_PALETTE_HEX,
  STORY_LAYER_SIZES,
  STORY_LAYER_STYLES,
  STORY_MEDIA_FRAME_DEFAULT,
  STORY_STICKER_MAX,
  STORY_STICKER_SIZES,
  STORY_TAG_MAX,
  commitStoryLayerText,
  panStoryMediaFrame,
  storyEffectMediaClass,
  storyLayerOutlineId,
  storyMediaFrameStyle,
  storyMusicAudibleSrc,
  zoomStoryMediaFrame,
  type StoryEffect,
  type StoryLayerFace,
  type StoryLayerSize,
  type StoryLayerStyle,
  type StoryMediaFrame,
  type StorySticker,
  type StoryStickerSize,
  type StoryTagChip,
  type StoryTextLayer,
} from '../stories'
import { SocialConfirmDialog } from './SocialConfirmDialog'
import { StoryLayersPaint } from './StoryLayers'
import { StoryStickersPaint } from './StoryStickers'
import { StoryTagsPaint } from './StoryTags'

const initial: SocialStoryActionState = {}

/**
 * Tools drawn on the story editor. Text, effects, mention, the AI label,
 * Lottie stickers, and music are live when a photo or video is on the stage.
 * Music search and preview stay on the server. The preview URL is not stored.
 * Stickers are public Media files (purpose sticker).
 */
const STORY_EDITOR_TOOLS = ['music', 'stickers', 'text', 'effects', 'mention', 'ai'] as const

type StoryTagDraft = StoryTagChip & {
  displayName: string
}

type StoryMusicDraft = {
  provider: string
  trackId: string
  title: string
  artist: string
}

type StoryEditorTool = (typeof STORY_EDITOR_TOOLS)[number]

function newTextLayer(text: string): StoryTextLayer {
  return {
    id: crypto.randomUUID(),
    kind: 'text',
    text,
    color: 'white',
    fill: null,
    style: 'plain',
    face: 'sans',
    size: 'md',
    x: 0.5,
    y: 0.5,
  }
}

function nextStoryLayerStyle(style: StoryLayerStyle): StoryLayerStyle {
  const index = STORY_LAYER_STYLES.indexOf(style)
  return STORY_LAYER_STYLES[(index + 1) % STORY_LAYER_STYLES.length] ?? 'background'
}

function StoryToolIcon({ kind }: { kind: StoryEditorTool }) {
  if (kind === 'text') {
    return (
      <span className="sf-social-story-editor-aa" aria-hidden="true">
        Aa
      </span>
    )
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {kind === 'music' ? (
        <>
          <path
            d="M9 18.2a2.4 2.4 0 1 1-1.6-2.26V6.4L19 4.2v9.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="16.6" cy="16" r="2.4" fill="none" stroke="currentColor" strokeWidth="1.75" />
        </>
      ) : null}
      {kind === 'stickers' ? (
        <>
          <rect x="4" y="4" width="16" height="16" rx="4.5" fill="none" stroke="currentColor" strokeWidth="1.75" />
          <circle cx="9.4" cy="10.4" r="1.05" fill="currentColor" />
          <circle cx="14.6" cy="10.4" r="1.05" fill="currentColor" />
          <path
            d="M9 14.3c.75.9 1.75 1.35 3 1.35s2.25-.45 3-1.35"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </>
      ) : null}
      {kind === 'effects' ? (
        <path
          d="M16.5 5.2c2.4 1.1 3.8 3 3.3 5.2-.5 2.2-2.4 3.3-4.4 2.8-1.5-.4-2.4-1.5-2.2-2.8.2-1.1 1.2-1.8 2.3-1.6M7.2 10.4C5 11.2 3.6 13 3.8 15.2c.3 2.6 2.6 4.4 5.6 4.2 3.4-.2 5.8-2.4 5.6-5.4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
      ) : null}
      {kind === 'mention' ? (
        <>
          <circle cx="12" cy="12" r="3.15" fill="none" stroke="currentColor" strokeWidth="1.75" />
          <path
            d="M15.1 12.2v1.2a2.15 2.15 0 0 0 4.3 0V12a7.4 7.4 0 1 0-2.8 5.8"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </>
      ) : null}
      {kind === 'ai' ? (
        <>
          <rect x="3.5" y="6.5" width="11" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="1.75" />
          <path
            d="M12.5 12H20M16.8 8.8 20 12l-3.2 3.2"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : null}
    </svg>
  )
}

function StoryPersonIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="9" r="3.1" fill="currentColor" />
      <path
        d="M6.2 18.6c.9-2.7 3-4.1 5.8-4.1s4.9 1.4 5.8 4.1"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  )
}

function storyFrameIgnored(target: EventTarget | null, kind: 'pointer' | 'wheel'): boolean {
  if (!(target instanceof Element)) return true
  if (
    target.closest(
      '.sf-social-story-editor-pick, .sf-social-story-editor-scale, input, select, textarea',
    )
  ) {
    return true
  }
  if (kind === 'wheel') return false
  return Boolean(
    target.closest('.sf-social-story-layer, .sf-social-story-tag, .sf-social-story-sticker, button, a'),
  )
}

function StoryStarIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="m12 3.6 2.2 5.3 5.7.5-4.3 3.7 1.3 5.5L12 15.8 7.1 18.6 8.4 13.1 4.1 9.4l5.7-.5Z"
        fill="currentColor"
      />
    </svg>
  )
}

/**
 * One story editor for every width. The stage is the photo; text overlays
 * sit on top. Share still requires a photo or video.
 */
export function CreateStoryForm({
  onPosted,
  onClose,
  heading = 'New story',
  allowMentions = true,
}: {
  onPosted?: () => void
  onClose?: () => void
  heading?: string
  allowMentions?: boolean
}) {
  const t = useTranslations('product:social')
  const titleId = useId()
  const backRef = useRef<HTMLButtonElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const selectedLayerIdRef = useRef<string | null>(null)
  const dragStopRef = useRef<(() => void) | null>(null)
  const mentionSearchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const musicSearchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const musicAudioRef = useRef<HTMLAudioElement>(null)
  const [state, action, pending] = useActionState(createStoryAction, initial)
  const [mediaId, setMediaId] = useState('')
  const [mediaMime, setMediaMime] = useState<string | null>(null)
  const [mediaFrame, setMediaFrame] = useState<StoryMediaFrame>(STORY_MEDIA_FRAME_DEFAULT)
  const [mediaBox, setMediaBox] = useState<{ width: number; height: number } | null>(null)
  const frameRef = useRef(mediaFrame)
  const frameStopRef = useRef<(() => void) | null>(null)
  const framePointersRef = useRef(new Map<number, { x: number; y: number }>())
  const frameGestureRef = useRef<{
    mode: 'pan' | 'pinch'
    origin: StoryMediaFrame
    startX: number
    startY: number
    startDist: number
  } | null>(null)
  const mediaBoxRef = useRef(mediaBox)
  mediaBoxRef.current = mediaBox
  const [layers, setLayers] = useState<StoryTextLayer[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [paintTarget, setPaintTarget] = useState<'text' | 'fill'>('text')
  const [editingLayerId, setEditingLayerId] = useState<string | null>(null)
  const [layerDraft, setLayerDraft] = useState('')
  const [effect, setEffect] = useState<StoryEffect | ''>('')
  const [effectsOpen, setEffectsOpen] = useState(false)
  const [tags, setTags] = useState<StoryTagDraft[]>([])
  const [selectedTagUserId, setSelectedTagUserId] = useState<string | null>(null)
  const [mentionOpen, setMentionOpen] = useState(false)
  const [mentionQuery, setMentionQuery] = useState('')
  const [mentionHits, setMentionHits] = useState<StoryMentionSearchHit[]>([])
  const [mentionSearching, setMentionSearching] = useState(false)
  const [aiLabeled, setAiLabeled] = useState(false)
  const [stickers, setStickers] = useState<StorySticker[]>([])
  const [selectedStickerId, setSelectedStickerId] = useState<string | null>(null)
  const [stickersOpen, setStickersOpen] = useState(false)
  const [stickerCatalog, setStickerCatalog] = useState<StoryStickerCatalogItem[]>([])
  const [stickersLoading, setStickersLoading] = useState(false)
  const [musicOpen, setMusicOpen] = useState(false)
  const [musicQuery, setMusicQuery] = useState('')
  const [musicHits, setMusicHits] = useState<StoryMusicSearchHit[]>([])
  const [musicSearching, setMusicSearching] = useState(false)
  const [musicPreviewMissing, setMusicPreviewMissing] = useState(false)
  const [previewingKey, setPreviewingKey] = useState<string | null>(null)
  const [attachedMusic, setAttachedMusic] = useState<StoryMusicDraft | null>(null)
  const posted = useRef(false)
  const selected = layers.find((layer) => layer.id === selectedId) ?? null
  selectedLayerIdRef.current = selectedId
  const selectedSticker = stickers.find((sticker) => sticker.id === selectedStickerId) ?? null
  const effectClass = storyEffectMediaClass(effect || null)
  const mediaPaint = storyMediaFrameStyle(mediaFrame)
  const stageReady = Boolean(mediaId)
  const fillEnabled = selected?.style === 'background'
  const activePaint = fillEnabled && paintTarget === 'fill' ? 'fill' : 'text'
  const tagPayload = tags.map(({ userId, x, y }) => ({ userId, x, y }))
  const layersPayload = layers.flatMap((layer) => {
    if (layer.id !== editingLayerId) return [layer]
    const committed = commitStoryLayerText(layerDraft)
    if (!committed.ok) return [layer]
    if (committed.text == null) return []
    return [{ ...layer, text: committed.text }]
  })
  const toolLabel: Record<StoryEditorTool, string> = {
    music: t('storyToolMusic'),
    stickers: t('storyToolStickers'),
    text: t('storyToolText'),
    effects: t('storyToolEffects'),
    mention: t('storyToolMention'),
    ai: t('storyToolAiLabel'),
  }

  function updateLayer(id: string, patch: Partial<StoryTextLayer>) {
    setLayers((prev) =>
      prev.map((layer) => (layer.id === id ? { ...layer, ...patch } : layer)),
    )
  }

  function startLayerEdit(id: string) {
    const layer = layers.find((row) => row.id === id)
    if (!layer) return
    setSelectedId(id)
    setSelectedTagUserId(null)
    setSelectedStickerId(null)
    setEffectsOpen(false)
    setMentionOpen(false)
    setStickersOpen(false)
    dismissMusicDock()
    setEditingLayerId(id)
    setLayerDraft(layer.text)
  }

  function saveLayerEdit() {
    const id = editingLayerId ?? selectedId
    if (!id) return
    const raw = editingLayerId === id ? layerDraft : (layers.find((row) => row.id === id)?.text ?? '')
    const committed = commitStoryLayerText(raw)
    if (!committed.ok) return
    if (committed.text == null) {
      removeLayer(id)
      return
    }
    updateLayer(id, { text: committed.text })
    setEditingLayerId(null)
    setLayerDraft('')
  }

  function removeLayer(id: string) {
    setLayers((prev) => prev.filter((layer) => layer.id !== id))
    setSelectedId((current) => (current === id ? null : current))
    setEditingLayerId((current) => (current === id ? null : current))
    setLayerDraft('')
  }

  function updateTag(userId: string, patch: Partial<StoryTagDraft>) {
    setTags((prev) =>
      prev.map((tag) => (tag.userId === userId ? { ...tag, ...patch } : tag)),
    )
  }

  function addTextLayer() {
    if (!stageReady || layers.length >= STORY_LAYER_MAX) return
    setEffectsOpen(false)
    setMentionOpen(false)
    setStickersOpen(false)
    dismissMusicDock()
    setSelectedTagUserId(null)
    setSelectedStickerId(null)
    const layer = newTextLayer(t('storyTextDefault'))
    setLayers((prev) => [...prev, layer])
    setSelectedId(layer.id)
    setEditingLayerId(null)
    setLayerDraft('')
  }

  function openEffects() {
    if (!mediaId) return
    setSelectedId(null)
    setEditingLayerId(null)
    setLayerDraft('')
    setSelectedTagUserId(null)
    setSelectedStickerId(null)
    setMentionOpen(false)
    setStickersOpen(false)
    dismissMusicDock()
    setEffectsOpen((open) => !open)
  }

  function openMention() {
    if (!stageReady || !allowMentions) return
    setSelectedId(null)
    setEditingLayerId(null)
    setLayerDraft('')
    setSelectedStickerId(null)
    setEffectsOpen(false)
    setStickersOpen(false)
    dismissMusicDock()
    setMentionOpen((open) => !open)
  }

  function openStickers() {
    if (!stageReady) return
    setSelectedId(null)
    setEditingLayerId(null)
    setLayerDraft('')
    setSelectedTagUserId(null)
    setEffectsOpen(false)
    setMentionOpen(false)
    dismissMusicDock()
    setStickersOpen((open) => !open)
    if (stickerCatalog.length > 0 || stickersLoading) return
    setStickersLoading(true)
    void listStoryStickersAction().then((items) => {
      setStickerCatalog(items)
      setStickersLoading(false)
    })
  }

  function placeSticker(item: StoryStickerCatalogItem) {
    if (!stageReady || stickers.length >= STORY_STICKER_MAX) return
    const sticker: StorySticker = {
      id: crypto.randomUUID(),
      mediaId: item.id,
      x: 0.5,
      y: 0.5,
      size: 'md',
    }
    setStickers((prev) => [...prev, sticker])
    setSelectedStickerId(sticker.id)
  }

  function updateSticker(id: string, patch: Partial<StorySticker>) {
    setStickers((prev) =>
      prev.map((sticker) => (sticker.id === id ? { ...sticker, ...patch } : sticker)),
    )
  }

  function toggleAiLabel() {
    if (!stageReady) return
    setEffectsOpen(false)
    setMentionOpen(false)
    setStickersOpen(false)
    dismissMusicDock()
    setSelectedId(null)
    setEditingLayerId(null)
    setLayerDraft('')
    setSelectedTagUserId(null)
    setSelectedStickerId(null)
    setAiLabeled((on) => !on)
  }

  function stopEditorMusic() {
    const audio = musicAudioRef.current
    if (audio) {
      audio.pause()
      audio.removeAttribute('src')
    }
    setPreviewingKey(null)
  }

  function dismissMusicDock() {
    stopEditorMusic()
    setMusicOpen(false)
  }

  function openMusic() {
    if (!stageReady) return
    setSelectedId(null)
    setEditingLayerId(null)
    setLayerDraft('')
    setSelectedTagUserId(null)
    setSelectedStickerId(null)
    setEffectsOpen(false)
    setMentionOpen(false)
    setStickersOpen(false)
    if (musicOpen) {
      dismissMusicDock()
      return
    }
    setMusicOpen(true)
  }

  function attachMusic(hit: StoryMusicSearchHit) {
    if (!stageReady) return
    setAttachedMusic({
      provider: hit.provider,
      trackId: hit.trackId,
      title: hit.title,
      artist: hit.artist,
    })
  }

  function clearMusic() {
    setAttachedMusic(null)
    stopEditorMusic()
    setMusicPreviewMissing(false)
  }

  function runMusicSearch(q: string) {
    if (musicSearchTimer.current) clearTimeout(musicSearchTimer.current)
    const query = q.trim()
    if (query.length < 2) {
      setMusicHits([])
      setMusicSearching(false)
      return
    }
    setMusicSearching(true)
    setMusicPreviewMissing(false)
    musicSearchTimer.current = setTimeout(() => {
      void searchStoryMusicAction(query).then((hits) => {
        setMusicHits(hits)
        setMusicSearching(false)
      })
    }, 220)
  }

  async function previewMusicHit(hit: StoryMusicSearchHit) {
    const key = `${hit.provider}:${hit.trackId}`
    const audio = musicAudioRef.current
    if (!audio) return
    if (previewingKey === key) {
      audio.pause()
      setPreviewingKey(null)
      return
    }
    setMusicPreviewMissing(false)
    if (hit.provider === 'console') {
      const loop = storyMusicAudibleSrc({ url: '', kind: 'none', provider: 'console' })
      if (loop) {
        audio.src = loop
        setPreviewingKey(key)
        void audio.play().catch(() => setPreviewingKey(null))
      }
    }
    const result = await previewStoryMusicAction(hit.provider, hit.trackId)
    const src = result.ok ? storyMusicAudibleSrc(result) : ''
    if (!src) {
      audio.pause()
      audio.removeAttribute('src')
      setPreviewingKey(null)
      setMusicPreviewMissing(true)
      return
    }
    const playingConsoleLoop = hit.provider === 'console' && result.ok && !result.url
    if (!playingConsoleLoop) {
      audio.src = src
      setPreviewingKey(key)
      try {
        await audio.play()
      } catch {
        setPreviewingKey(null)
      }
    }
  }

  function placeTag(hit: StoryMentionSearchHit) {
    if (!stageReady || tags.length >= STORY_TAG_MAX) return
    setTags((prev) => {
      const without = prev.filter((row) => row.userId !== hit.userId)
      return [
        ...without,
        {
          userId: hit.userId,
          handle: hit.handle,
          displayName: hit.displayName,
          x: 0.5,
          y: 0.5,
        },
      ].slice(0, STORY_TAG_MAX)
    })
    setSelectedTagUserId(hit.userId)
    setMentionQuery('')
    setMentionHits([])
    setMentionOpen(false)
  }

  function runMentionSearch(q: string) {
    if (mentionSearchTimer.current) clearTimeout(mentionSearchTimer.current)
    const query = q.trim()
    if (query.length < 2) {
      setMentionHits([])
      setMentionSearching(false)
      return
    }
    setMentionSearching(true)
    mentionSearchTimer.current = setTimeout(() => {
      void searchStoryMentionAction(query).then((hits) => {
        setMentionHits(hits.filter((hit) => !tags.some((tag) => tag.userId === hit.userId)))
        setMentionSearching(false)
      })
    }, 220)
  }

  function trackPointer(
    event: React.PointerEvent<HTMLElement>,
    kind: 'layer' | 'tag' | 'sticker',
    id: string,
  ) {
    if (!stageReady) return
    event.preventDefault()
    event.stopPropagation()
    dragStopRef.current?.()
    const pointerId = event.pointerId
    const startX = event.clientX
    const startY = event.clientY
    let moved = false
    const layerWasSelected = kind === 'layer' && selectedLayerIdRef.current === id
    if (kind === 'layer') {
      setSelectedId(id)
      setSelectedTagUserId(null)
      setSelectedStickerId(null)
    } else if (kind === 'tag') {
      setSelectedTagUserId(id)
      setSelectedId(null)
      setEditingLayerId(null)
      setLayerDraft('')
    } else {
      setSelectedStickerId(id)
      setSelectedId(null)
      setSelectedTagUserId(null)
      setEditingLayerId(null)
      setLayerDraft('')
    }

    function place(clientX: number, clientY: number) {
      const canvas = canvasRef.current
      if (!canvas) return
      const rect = canvas.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      const x = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
      const y = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height))
      if (kind === 'layer') updateLayer(id, { x, y })
      else if (kind === 'sticker') updateSticker(id, { x, y })
      else updateTag(id, { x, y })
    }

    function onMove(ev: PointerEvent) {
      if (ev.pointerId !== pointerId) return
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return
      moved = true
      place(ev.clientX, ev.clientY)
    }

    function stop() {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      if (dragStopRef.current === stop) dragStopRef.current = null
    }

    function onUp(ev: PointerEvent) {
      if (ev.pointerId !== pointerId) return
      stop()
      if (kind === 'layer' && !moved && layerWasSelected) startLayerEdit(id)
    }

    dragStopRef.current = stop
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  function onLayerPointerDown(event: React.PointerEvent<HTMLElement>, id: string) {
    trackPointer(event, 'layer', id)
  }

  function onTagPointerDown(event: React.PointerEvent<HTMLSpanElement>, userId: string) {
    trackPointer(event, 'tag', userId)
  }

  function onStickerPointerDown(event: React.PointerEvent<HTMLButtonElement>, id: string) {
    trackPointer(event, 'sticker', id)
  }

  function setFrame(next: StoryMediaFrame) {
    const clamped = zoomStoryMediaFrame(next, next.scale)
    frameRef.current = clamped
    setMediaFrame(clamped)
  }

  function rememberMediaBox(event: React.SyntheticEvent<HTMLImageElement | HTMLVideoElement>) {
    const el = event.currentTarget
    const width = el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth
    const height = el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight
    if (width > 0 && height > 0) setMediaBox({ width, height })
  }

  function onStageWheel(event: React.WheelEvent<HTMLDivElement>) {
    if (!stageReady || storyFrameIgnored(event.target, 'wheel')) return
    event.preventDefault()
    const next = frameRef.current.scale * Math.exp(-event.deltaY * 0.0015)
    setFrame(zoomStoryMediaFrame(frameRef.current, next))
  }

  function onStagePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!stageReady || storyFrameIgnored(event.target, 'pointer')) return
    event.preventDefault()
    if (dragStopRef.current && dragStopRef.current !== frameStopRef.current) {
      dragStopRef.current()
    }
    framePointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY })

    function beginPan() {
      const only = [...framePointersRef.current.values()][0]
      if (!only) return
      frameGestureFrom(only.x, only.y, 'pan')
    }

    function frameGestureFrom(startX: number, startY: number, mode: 'pan' | 'pinch') {
      const pts = [...framePointersRef.current.values()]
      const dist =
        pts.length >= 2 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1 : 1
      frameGestureRef.current = {
        mode,
        origin: frameRef.current,
        startX,
        startY,
        startDist: dist,
      }
    }

    if (framePointersRef.current.size >= 2) {
      frameGestureFrom(0, 0, 'pinch')
    } else {
      beginPan()
    }
    if (frameStopRef.current) return

    function onMove(ev: PointerEvent) {
      if (!framePointersRef.current.has(ev.pointerId)) return
      framePointersRef.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY })
      const gesture = frameGestureRef.current
      const box = canvasRef.current?.getBoundingClientRect()
      if (!gesture || !box) return
      if (gesture.mode === 'pinch' && framePointersRef.current.size >= 2) {
        const pts = [...framePointersRef.current.values()]
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
        setFrame(zoomStoryMediaFrame(gesture.origin, gesture.origin.scale * (dist / gesture.startDist)))
        return
      }
      if (gesture.mode === 'pan' && framePointersRef.current.size === 1) {
        setFrame(
          panStoryMediaFrame(
            gesture.origin,
            ev.clientX - gesture.startX,
            ev.clientY - gesture.startY,
            box.width,
            box.height,
            mediaBoxRef.current,
          ),
        )
      }
    }

    function stopPointer(ev: PointerEvent) {
      if (!framePointersRef.current.has(ev.pointerId)) return
      framePointersRef.current.delete(ev.pointerId)
      if (framePointersRef.current.size >= 2) frameGestureFrom(0, 0, 'pinch')
      else if (framePointersRef.current.size === 1) beginPan()
      else stop()
    }

    function stop() {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', stopPointer)
      window.removeEventListener('pointercancel', stopPointer)
      framePointersRef.current.clear()
      frameGestureRef.current = null
      if (dragStopRef.current === stop) dragStopRef.current = null
      frameStopRef.current = null
    }

    frameStopRef.current = stop
    dragStopRef.current = stop
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', stopPointer)
    window.addEventListener('pointercancel', stopPointer)
  }

  useEffect(() => {
    const audio = musicAudioRef.current
    return () => {
      dragStopRef.current?.()
      frameStopRef.current?.()
      if (mentionSearchTimer.current) clearTimeout(mentionSearchTimer.current)
      if (musicSearchTimer.current) clearTimeout(musicSearchTimer.current)
      audio?.pause()
    }
  }, [])

  useEffect(() => {
    if (!state.ok || posted.current) return
    posted.current = true
    onPosted?.()
  }, [state.ok, onPosted])

  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    backRef.current?.focus()
    return () => {
      document.body.style.overflow = prevOverflow
    }
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !onClose) return
      if (document.querySelector('.sf-member-media-library-modal')) return
      event.preventDefault()
      onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  if (typeof document === 'undefined') return null

  const editor = (
    <form
      action={action}
      className={
        stageReady ? 'sf-social-story-editor is-ready' : 'sf-social-story-editor'
      }
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className="sf-social-story-editor-sheet">
        <h2 id={titleId} className="sf-social-story-editor-title">
          {heading}
        </h2>
        <header className="sf-social-story-editor-top">
          <button
            ref={backRef}
            type="button"
            className="sf-social-story-editor-iconbtn"
            aria-label={t('storyBack')}
            onClick={onClose}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path
                d="M15 5 8 12l7 7"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          {stageReady ? (
            <label className="sf-social-story-editor-scale">
              <span className="sr-only">{t('storyMediaScale')}</span>
              <input
                type="range"
                min={1}
                max={3}
                step={0.01}
                value={mediaFrame.scale}
                aria-label={t('storyMediaScale')}
                disabled={pending}
                onChange={(event) => {
                  setFrame(zoomStoryMediaFrame(frameRef.current, Number(event.target.value)))
                }}
              />
            </label>
          ) : (
            <span className="sf-social-story-editor-scale" />
          )}
          <button
            type="button"
            className="sf-social-story-editor-iconbtn"
            aria-label={t('closeStoryPanel')}
            onClick={onClose}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path
                d="M7 7l10 10M17 7 7 17"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </header>

        <div
          className="sf-social-story-editor-stage"
          onPointerDown={onStagePointerDown}
          onWheel={onStageWheel}
        >
          {stageReady ? (
            <div ref={canvasRef} className="sf-social-story-editor-canvas">
                {mediaMime?.startsWith('video/') ? (
                  <video
                    src={`/api/media/${encodeURIComponent(mediaId)}`}
                    className={
                      effectClass
                        ? `sf-social-story-editor-media ${effectClass}`
                        : 'sf-social-story-editor-media'
                    }
                    style={mediaPaint}
                    muted
                    playsInline
                    preload="metadata"
                    onLoadedMetadata={rememberMediaBox}
                  />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element -- Media library redirect
                  <img
                    src={`/api/media/${encodeURIComponent(mediaId)}`}
                    alt=""
                    className={
                      effectClass
                        ? `sf-social-story-editor-media ${effectClass}`
                        : 'sf-social-story-editor-media'
                    }
                    style={mediaPaint}
                    draggable={false}
                    onLoad={rememberMediaBox}
                  />
                )}
              <StoryStickersPaint
                stickers={stickers}
                selectedId={selectedStickerId}
                onSelect={(id) => {
                  setEffectsOpen(false)
                  setMentionOpen(false)
                  dismissMusicDock()
                  setSelectedId(null)
                  setEditingLayerId(null)
                  setLayerDraft('')
                  setSelectedTagUserId(null)
                  setSelectedStickerId(id)
                }}
                onPointerDown={onStickerPointerDown}
              />
              <StoryLayersPaint
                layers={layers}
                selectedId={selectedId}
                editingId={editingLayerId}
                editValue={layerDraft}
                deleteLabel={t('storyTextDelete')}
                editLabel={t('storyTextEdit')}
                onSelect={(id) => {
                  setEffectsOpen(false)
                  setMentionOpen(false)
                  setStickersOpen(false)
                  dismissMusicDock()
                  setSelectedTagUserId(null)
                  setSelectedStickerId(null)
                  setSelectedId(id)
                }}
                onStartEdit={startLayerEdit}
                onEditChange={(id, text) => {
                  setLayerDraft(text)
                  updateLayer(id, { text })
                }}
                onCommitEdit={saveLayerEdit}
                onDelete={removeLayer}
                onPointerDown={onLayerPointerDown}
              />
              <StoryTagsPaint
                tags={tags}
                selectedUserId={selectedTagUserId}
                onSelect={(userId) => {
                  setEffectsOpen(false)
                  setMentionOpen(false)
                  dismissMusicDock()
                  setSelectedId(null)
                  setEditingLayerId(null)
                  setLayerDraft('')
                  setSelectedTagUserId(userId)
                }}
                onPointerDown={onTagPointerDown}
              />
              {aiLabeled ? (
                <span className="sf-social-story-ai-chip" aria-label={t('storyAiChip')}>
                  {t('storyAiChip')}
                </span>
              ) : null}
            </div>
          ) : null}
          <div className="sf-social-story-editor-pick">
            <input type="hidden" name="mediaId" value={mediaId} />
            <input type="hidden" name="mediaScale" value={String(mediaFrame.scale)} />
            <input type="hidden" name="mediaX" value={String(mediaFrame.x)} />
            <input type="hidden" name="mediaY" value={String(mediaFrame.y)} />
            <input type="hidden" name="background" value="" />
            <input type="hidden" name="layers" value={JSON.stringify(layersPayload)} />
            <input type="hidden" name="effect" value={effect} />
            <input type="hidden" name="aiLabeled" value={aiLabeled ? '1' : '0'} />
            <input type="hidden" name="tags" value={JSON.stringify(tagPayload)} />
            <input type="hidden" name="stickers" value={JSON.stringify(stickers)} />
            <input type="hidden" name="musicProvider" value={attachedMusic?.provider ?? ''} />
            <input type="hidden" name="musicTrackId" value={attachedMusic?.trackId ?? ''} />
            <MemberMediaPicker
              key={mediaId || 'empty-story-media'}
              label={t('storyCreateHint')}
              value={mediaId}
              onChange={(id, picked?: MemberMediaPick) => {
                setMediaId(id)
                setMediaMime(id ? (picked?.mimeType ?? null) : null)
                setMediaBox(null)
                setFrame(STORY_MEDIA_FRAME_DEFAULT)
                if (!id) {
                  setAttachedMusic(null)
                  dismissMusicDock()
                  setMusicHits([])
                  setMusicQuery('')
                }
              }}
              context="social-story"
              chrome="public"
              shape="wide"
              showPreview={false}
              disabled={pending}
              acceptVideo
              hint={t('storyMediaHint')}
            />
          </div>
        </div>

        <footer className="sf-social-story-editor-dock">
          {selected ? (
            <div className="sf-social-story-editor-textbar" role="group" aria-label={t('storyTextControls')}>
              <div className="sf-social-story-editor-palette">
                <button
                  type="button"
                  className={
                    activePaint === 'text'
                      ? 'sf-social-story-editor-palette-target is-selected'
                      : 'sf-social-story-editor-palette-target'
                  }
                  aria-pressed={activePaint === 'text'}
                  disabled={pending}
                  onClick={() => setPaintTarget('text')}
                >
                  {t('storyTextColor')}
                </button>
                <button
                  type="button"
                  className={
                    activePaint === 'fill'
                      ? 'sf-social-story-editor-palette-target is-selected'
                      : 'sf-social-story-editor-palette-target'
                  }
                  aria-pressed={activePaint === 'fill'}
                  disabled={pending || !fillEnabled}
                  onClick={() => setPaintTarget('fill')}
                >
                  {t('storyTextFill')}
                </button>
                {STORY_LAYER_PALETTE.map((id) => {
                  const current = activePaint === 'fill' ? selected.fill : selected.color
                  return (
                    <button
                      key={id}
                      type="button"
                      className={
                        current === id
                          ? 'sf-social-story-editor-dot is-selected'
                          : 'sf-social-story-editor-dot'
                      }
                      style={{ backgroundColor: STORY_LAYER_PALETTE_HEX[id] }}
                      aria-label={t(`storyPalette_${id}`)}
                      aria-pressed={current === id}
                      disabled={pending}
                      onClick={() => {
                        if (activePaint === 'fill') {
                          updateLayer(selected.id, { fill: id })
                          return
                        }
                        updateLayer(selected.id, { color: id })
                      }}
                    />
                  )
                })}
              </div>
              <div className="sf-social-story-editor-textopts">
                <button
                  type="button"
                  className="sf-social-story-editor-style"
                  disabled={pending}
                  aria-label={t('storyTextStyle')}
                  onClick={() => {
                    const next = nextStoryLayerStyle(selected.style)
                    if (next !== 'background') setPaintTarget('text')
                    updateLayer(selected.id, {
                      style: next,
                      fill:
                        next === 'background'
                          ? (selected.fill ?? storyLayerOutlineId(selected.color))
                          : null,
                    })
                  }}
                >
                  {t(`storyTextStyle_${selected.style}`)}
                </button>
                <label>
                  <span className="sr-only">{t('storyTextFace')}</span>
                  <select
                    value={selected.face}
                    disabled={pending}
                    aria-label={t('storyTextFace')}
                    onChange={(event) =>
                      updateLayer(selected.id, {
                        face: event.target.value as StoryLayerFace,
                      })
                    }
                  >
                    {STORY_LAYER_FACES.map((face) => (
                      <option key={face} value={face}>
                        {t(`storyTextFace_${face}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className="sr-only">{t('storyTextSize')}</span>
                  <select
                    value={selected.size}
                    disabled={pending}
                    aria-label={t('storyTextSize')}
                    onChange={(event) =>
                      updateLayer(selected.id, {
                        size: event.target.value as StoryLayerSize,
                      })
                    }
                  >
                    {STORY_LAYER_SIZES.map((size) => (
                      <option key={size} value={size}>
                        {t(`storyTextSize_${size}`)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="sf-social-story-editor-textsave">
                <button
                  type="button"
                  className="sf-social-story-editor-textsave-btn is-quiet"
                  disabled={pending}
                  onClick={() => startLayerEdit(selected.id)}
                >
                  {t('storyTextEdit')}
                </button>
                <button
                  type="button"
                  className="sf-social-story-editor-textsave-btn"
                  disabled={pending}
                  onClick={saveLayerEdit}
                >
                  {t('storyTextSave')}
                </button>
              </div>
            </div>
          ) : null}
          {effectsOpen && !selected && !mentionOpen ? (
            <div className="sf-social-story-editor-textbar" role="group" aria-label={t('storyEffectControls')}>
              <label>
                <span className="sr-only">{t('storyToolEffects')}</span>
                <select
                  value={effect}
                  disabled={pending}
                  aria-label={t('storyToolEffects')}
                  onChange={(event) =>
                    setEffect(event.target.value as StoryEffect | '')
                  }
                >
                  <option value="">{t('storyEffect_none')}</option>
                  {STORY_EFFECTS.map((id) => (
                    <option key={id} value={id}>
                      {t(`storyEffect_${id}`)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : null}
          {stickersOpen && !selected ? (
            <div className="sf-social-story-editor-textbar" role="group" aria-label={t('storyToolStickers')}>
              {stickersLoading ? (
                <p className="sf-social-story-editor-mention-status">{t('storyStickersLoading')}</p>
              ) : stickerCatalog.length === 0 ? (
                <p className="sf-social-story-editor-mention-status">{t('storyStickersEmpty')}</p>
              ) : (
                <div className="sf-social-story-editor-stickers">
                  {stickerCatalog.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="sf-social-story-editor-sticker-pick"
                      disabled={pending || stickers.length >= STORY_STICKER_MAX}
                      onClick={() => placeSticker(item)}
                    >
                      {item.alt || t('storyToolStickers')}
                    </button>
                  ))}
                </div>
              )}
              {selectedSticker ? (
                <label>
                  <span className="sr-only">{t('storyStickerSize')}</span>
                  <select
                    value={selectedSticker.size}
                    disabled={pending}
                    aria-label={t('storyStickerSize')}
                    onChange={(event) =>
                      updateSticker(selectedSticker.id, {
                        size: event.target.value as StoryStickerSize,
                      })
                    }
                  >
                    {STORY_STICKER_SIZES.map((size) => (
                      <option key={size} value={size}>
                        {t(`storyStickerSize_${size}`)}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>
          ) : null}
          {mentionOpen && !selected ? (
            <div className="sf-social-story-editor-textbar" role="group" aria-label={t('storyMentionSearch')}>
              <label className="sf-social-story-editor-textfield">
                <span className="sr-only">{t('storyMentionSearch')}</span>
                <input
                  type="search"
                  value={mentionQuery}
                  disabled={pending || tags.length >= STORY_TAG_MAX}
                  placeholder={t('storyMentionSearchHint')}
                  aria-label={t('storyMentionSearch')}
                  onChange={(event) => {
                    const value = event.target.value
                    setMentionQuery(value)
                    runMentionSearch(value)
                  }}
                />
              </label>
              {mentionSearching ? (
                <p className="sf-social-story-editor-mention-status">{t('storyMentionSearching')}</p>
              ) : null}
              {mentionHits.length > 0 ? (
                <ul className="sf-social-story-editor-mention-hits">
                  {mentionHits.map((hit) => (
                    <li key={hit.userId}>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => placeTag(hit)}
                      >
                        <span>@{hit.handle}</span>
                        {hit.displayName.trim() ? (
                          <span className="sf-social-story-editor-mention-name">
                            {hit.displayName}
                          </span>
                        ) : null}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
          <audio ref={musicAudioRef} className="sr-only" preload="none" loop />
          {musicOpen && stageReady && !selected ? (
            <div className="sf-social-story-editor-textbar" role="group" aria-label={t('storyMusicSearch')}>
              <label className="sf-social-story-editor-textfield">
                <span className="sr-only">{t('storyMusicSearch')}</span>
                <input
                  type="search"
                  value={musicQuery}
                  disabled={pending}
                  placeholder={t('storyMusicSearchHint')}
                  aria-label={t('storyMusicSearch')}
                  onChange={(event) => {
                    const value = event.target.value
                    setMusicQuery(value)
                    runMusicSearch(value)
                  }}
                />
              </label>
              {attachedMusic ? (
                <div className="sf-social-story-editor-music-hit">
                  <span>{attachedMusic.title}</span>
                  {attachedMusic.artist ? (
                    <span className="sf-social-story-editor-mention-name">{attachedMusic.artist}</span>
                  ) : null}
                  <button type="button" disabled={pending} onClick={clearMusic}>
                    {t('storyMusicClear')}
                  </button>
                </div>
              ) : null}
              {musicSearching ? (
                <p className="sf-social-story-editor-mention-status">{t('storyMusicSearching')}</p>
              ) : null}
              {musicPreviewMissing ? (
                <p className="sf-social-story-editor-mention-status">{t('storyMusicNoPreview')}</p>
              ) : null}
              {musicHits.length > 0 ? (
                <ul className="sf-social-story-editor-music-hits">
                  {musicHits.map((hit) => {
                    const key = `${hit.provider}:${hit.trackId}`
                    const playing = previewingKey === key
                    return (
                      <li key={key} className="sf-social-story-editor-music-hit">
                        <span>{hit.title}</span>
                        {hit.artist ? (
                          <span className="sf-social-story-editor-mention-name">{hit.artist}</span>
                        ) : null}
                        <button
                          type="button"
                          disabled={pending}
                          aria-pressed={playing}
                          onClick={() => {
                            void previewMusicHit(hit)
                          }}
                        >
                          {playing ? t('storyMusicPreviewStop') : t('storyMusicPreview')}
                        </button>
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => attachMusic(hit)}
                        >
                          {t('storyMusicAttach')}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              ) : musicQuery.trim().length >= 2 && !musicSearching ? (
                <p className="sf-social-story-editor-mention-status">{t('storyMusicEmpty')}</p>
              ) : null}
            </div>
          ) : null}
          <div className="sf-social-story-editor-tools" role="toolbar" aria-label={t('storyEditorTools')}>
            {STORY_EDITOR_TOOLS.map((kind) => {
              const enabled =
                ((kind === 'text' || kind === 'ai' || kind === 'stickers' || kind === 'music') &&
                  stageReady) ||
                (kind === 'effects' && Boolean(mediaId)) ||
                (kind === 'mention' && stageReady && allowMentions)
              const active =
                (kind === 'text' && Boolean(selected)) ||
                (kind === 'effects' && (effectsOpen || Boolean(effect))) ||
                (kind === 'stickers' && (stickersOpen || stickers.length > 0)) ||
                (kind === 'mention' && (mentionOpen || tags.length > 0)) ||
                (kind === 'music' && (musicOpen || Boolean(attachedMusic))) ||
                (kind === 'ai' && aiLabeled)
              return (
                <button
                  key={kind}
                  type="button"
                  className={
                    active
                      ? 'sf-social-story-editor-tool is-active'
                      : 'sf-social-story-editor-tool'
                  }
                  disabled={!enabled || pending}
                  aria-label={toolLabel[kind]}
                  title={toolLabel[kind]}
                  aria-pressed={kind === 'ai' ? aiLabeled : kind === 'music' ? Boolean(attachedMusic) : undefined}
                  onClick={
                    kind === 'text'
                      ? addTextLayer
                      : kind === 'effects'
                        ? openEffects
                        : kind === 'stickers'
                          ? openStickers
                          : kind === 'mention'
                            ? openMention
                            : kind === 'music'
                              ? openMusic
                              : kind === 'ai'
                                ? toggleAiLabel
                                : undefined
                  }
                >
                  <StoryToolIcon kind={kind} />
                </button>
              )
            })}
          </div>
          <div className="sf-social-story-editor-sharebar">
            <button
              type="button"
              className="sf-social-story-editor-chip is-friends"
              disabled
              aria-label={t('audienceFriends')}
            >
              <StoryPersonIcon />
              <span>{t('audienceFriends')}</span>
            </button>
            <button
              type="button"
              className="sf-social-story-editor-chip is-nearby"
              disabled
              aria-label={t('storyNearby')}
            >
              <StoryStarIcon />
              <span>{t('storyNearby')}</span>
            </button>
            <button
              type="submit"
              className="sf-social-story-editor-share"
              disabled={pending || !stageReady}
            >
              {pending ? t('storySharing') : t('storyShare')}
            </button>
          </div>
          {state.error ? (
            <p className="sf-social-story-editor-error" role="alert">
              {state.error}
            </p>
          ) : null}
        </footer>
      </div>
    </form>
  )

  return createPortal(editor, document.body)
}

export function DeleteStoryButton({
  storyId,
  label = 'Delete story',
  confirmMessage = 'Delete this story? It leaves your story row.',
  className,
  onDeleted,
}: {
  storyId: string
  label?: string
  confirmMessage?: string
  className?: string
  onDeleted?: () => void
}) {
  const router = useRouter()
  const [state, action, pending] = useActionState(deleteStoryAction, initial)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const deleted = useRef(false)

  useEffect(() => {
    if (!state.ok || deleted.current) return
    deleted.current = true
    onDeleted?.()
    router.refresh()
  }, [state.ok, onDeleted, router])

  return (
    <>
      <button
        type="button"
        className={className ?? 'sf-social-btn'}
        disabled={pending}
        onClick={() => setConfirmOpen(true)}
      >
        {pending ? 'Deleting…' : label}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
      <SocialConfirmDialog
        open={confirmOpen}
        title={label}
        message={confirmMessage}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        danger
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false)
          const fd = new FormData()
          fd.set('storyId', storyId)
          startTransition(() => {
            void action(fd)
          })
        }}
      />
    </>
  )
}

export function MarkStorySeenButton({ storyId }: { storyId: string }) {
  const [state, action, pending] = useActionState(recordStoryViewAction, initial)
  return (
    <form action={action} className="sf-social-story-seen-form">
      <input type="hidden" name="storyId" value={storyId} />
      <button type="submit" className="sf-social-btn" disabled={pending}>
        {pending ? 'Marking…' : 'Mark seen'}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}
