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
  recordStoryViewAction,
  searchStoryMentionAction,
  type SocialStoryActionState,
  type StoryMentionSearchHit,
  type StoryStickerCatalogItem,
} from '../actions'
import {
  STORY_EFFECTS,
  STORY_LAYER_COLORS,
  STORY_LAYER_FACES,
  STORY_LAYER_MAX,
  STORY_LAYER_SIZES,
  STORY_LAYER_VARIANTS,
  STORY_STICKER_MAX,
  STORY_STICKER_SIZES,
  STORY_TAG_MAX,
  storyEffectMediaClass,
  type StoryEffect,
  type StoryLayerColor,
  type StoryLayerFace,
  type StoryLayerSize,
  type StoryLayerVariant,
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
 * Tools drawn on the story editor. Text (E1), effects (E2), mention (E3), and
 * the AI label (E4), and Lottie stickers are live when media is chosen.
 * Music stays disabled. Stickers are public Media files (purpose sticker).
 */
const STORY_EDITOR_TOOLS = ['music', 'stickers', 'text', 'effects', 'mention', 'ai'] as const

type StoryTagDraft = StoryTagChip & {
  displayName: string
}

type StoryEditorTool = (typeof STORY_EDITOR_TOOLS)[number]

function newTextLayer(text: string): StoryTextLayer {
  return {
    id: crypto.randomUUID(),
    kind: 'text',
    text,
    color: 'paper',
    variant: 'plain',
    face: 'sans',
    size: 'md',
    x: 0.5,
    y: 0.5,
  }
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
  const dragRef = useRef<{
    kind: 'layer' | 'tag' | 'sticker'
    id: string
    pointerId: number
  } | null>(null)
  const mentionSearchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [state, action, pending] = useActionState(createStoryAction, initial)
  const [mediaId, setMediaId] = useState('')
  const [mediaMime, setMediaMime] = useState<string | null>(null)
  const [layers, setLayers] = useState<StoryTextLayer[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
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
  const posted = useRef(false)
  const selected = layers.find((layer) => layer.id === selectedId) ?? null
  const selectedSticker = stickers.find((sticker) => sticker.id === selectedStickerId) ?? null
  const effectClass = storyEffectMediaClass(effect || null)
  const tagPayload = tags.map(({ userId, x, y }) => ({ userId, x, y }))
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

  function updateTag(userId: string, patch: Partial<StoryTagDraft>) {
    setTags((prev) =>
      prev.map((tag) => (tag.userId === userId ? { ...tag, ...patch } : tag)),
    )
  }

  function addTextLayer() {
    if (!mediaId || layers.length >= STORY_LAYER_MAX) return
    setEffectsOpen(false)
    setMentionOpen(false)
    setStickersOpen(false)
    setSelectedTagUserId(null)
    setSelectedStickerId(null)
    const layer = newTextLayer(t('storyTextDefault'))
    setLayers((prev) => [...prev, layer])
    setSelectedId(layer.id)
  }

  function openEffects() {
    if (!mediaId) return
    setSelectedId(null)
    setSelectedTagUserId(null)
    setSelectedStickerId(null)
    setMentionOpen(false)
    setStickersOpen(false)
    setEffectsOpen((open) => !open)
  }

  function openMention() {
    if (!mediaId || !allowMentions) return
    setSelectedId(null)
    setSelectedStickerId(null)
    setEffectsOpen(false)
    setStickersOpen(false)
    setMentionOpen((open) => !open)
  }

  function openStickers() {
    if (!mediaId) return
    setSelectedId(null)
    setSelectedTagUserId(null)
    setEffectsOpen(false)
    setMentionOpen(false)
    setStickersOpen((open) => !open)
    if (stickerCatalog.length > 0 || stickersLoading) return
    setStickersLoading(true)
    void listStoryStickersAction().then((items) => {
      setStickerCatalog(items)
      setStickersLoading(false)
    })
  }

  function placeSticker(item: StoryStickerCatalogItem) {
    if (!mediaId || stickers.length >= STORY_STICKER_MAX) return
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
    if (!mediaId) return
    setEffectsOpen(false)
    setMentionOpen(false)
    setStickersOpen(false)
    setSelectedId(null)
    setSelectedTagUserId(null)
    setSelectedStickerId(null)
    setAiLabeled((on) => !on)
  }

  function placeTag(hit: StoryMentionSearchHit) {
    if (!mediaId || tags.length >= STORY_TAG_MAX) return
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

  function onLayerPointerDown(event: React.PointerEvent<HTMLSpanElement>, id: string) {
    if (!mediaId) return
    event.preventDefault()
    event.stopPropagation()
    setSelectedId(id)
    setSelectedTagUserId(null)
    dragRef.current = { kind: 'layer', id, pointerId: event.pointerId }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function onTagPointerDown(event: React.PointerEvent<HTMLSpanElement>, userId: string) {
    if (!mediaId) return
    event.preventDefault()
    event.stopPropagation()
    setSelectedTagUserId(userId)
    setSelectedId(null)
    dragRef.current = { kind: 'tag', id: userId, pointerId: event.pointerId }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function onStickerPointerDown(event: React.PointerEvent<HTMLButtonElement>, id: string) {
    if (!mediaId) return
    event.preventDefault()
    event.stopPropagation()
    setSelectedStickerId(id)
    setSelectedId(null)
    setSelectedTagUserId(null)
    dragRef.current = { kind: 'sticker', id, pointerId: event.pointerId }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function onLayerPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
    const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height))
    if (drag.kind === 'layer') updateLayer(drag.id, { x, y })
    else if (drag.kind === 'sticker') updateSticker(drag.id, { x, y })
    else updateTag(drag.id, { x, y })
  }

  function onLayerPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
  }

  useEffect(() => {
    return () => {
      if (mentionSearchTimer.current) clearTimeout(mentionSearchTimer.current)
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
        mediaId ? 'sf-social-story-editor is-ready' : 'sf-social-story-editor'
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

        <div className="sf-social-story-editor-stage">
          {mediaId ? (
            <div
              ref={canvasRef}
              className="sf-social-story-editor-canvas"
              onPointerMove={onLayerPointerMove}
              onPointerUp={onLayerPointerUp}
              onPointerCancel={onLayerPointerUp}
            >
              {mediaMime?.startsWith('video/') ? (
                <video
                  src={`/api/media/${encodeURIComponent(mediaId)}`}
                  className={
                    effectClass
                      ? `sf-social-story-editor-media ${effectClass}`
                      : 'sf-social-story-editor-media'
                  }
                  muted
                  playsInline
                  preload="metadata"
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
                  draggable={false}
                />
              )}
              <StoryStickersPaint
                stickers={stickers}
                selectedId={selectedStickerId}
                onSelect={(id) => {
                  setEffectsOpen(false)
                  setMentionOpen(false)
                  setSelectedId(null)
                  setSelectedTagUserId(null)
                  setSelectedStickerId(id)
                }}
                onPointerDown={onStickerPointerDown}
              />
              <StoryLayersPaint
                layers={layers}
                selectedId={selectedId}
                onSelect={(id) => {
                  setEffectsOpen(false)
                  setMentionOpen(false)
                  setStickersOpen(false)
                  setSelectedTagUserId(null)
                  setSelectedStickerId(null)
                  setSelectedId(id)
                }}
                onPointerDown={onLayerPointerDown}
              />
              <StoryTagsPaint
                tags={tags}
                selectedUserId={selectedTagUserId}
                onSelect={(userId) => {
                  setEffectsOpen(false)
                  setMentionOpen(false)
                  setSelectedId(null)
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
            <input type="hidden" name="layers" value={JSON.stringify(layers)} />
            <input type="hidden" name="effect" value={effect} />
            <input type="hidden" name="aiLabeled" value={aiLabeled ? '1' : '0'} />
            <input type="hidden" name="tags" value={JSON.stringify(tagPayload)} />
            <input type="hidden" name="stickers" value={JSON.stringify(stickers)} />
            <MemberMediaPicker
              key={mediaId || 'empty-story-media'}
              label={t('storyCreateHint')}
              value={mediaId}
              onChange={(id, picked?: MemberMediaPick) => {
                setMediaId(id)
                setMediaMime(id ? (picked?.mimeType ?? null) : null)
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
              <label className="sf-social-story-editor-textfield">
                <span className="sr-only">{t('storyToolText')}</span>
                <input
                  type="text"
                  value={selected.text}
                  maxLength={200}
                  disabled={pending}
                  onChange={(event) => updateLayer(selected.id, { text: event.target.value })}
                  aria-label={t('storyToolText')}
                />
              </label>
              <div className="sf-social-story-editor-textopts">
                <label>
                  <span className="sr-only">{t('storyTextColor')}</span>
                  <select
                    value={selected.color}
                    disabled={pending}
                    aria-label={t('storyTextColor')}
                    onChange={(event) =>
                      updateLayer(selected.id, {
                        color: event.target.value as StoryLayerColor,
                      })
                    }
                  >
                    {STORY_LAYER_COLORS.map((color) => (
                      <option key={color} value={color}>
                        {t(`storyTextColor_${color}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className="sr-only">{t('storyTextVariant')}</span>
                  <select
                    value={selected.variant}
                    disabled={pending}
                    aria-label={t('storyTextVariant')}
                    onChange={(event) =>
                      updateLayer(selected.id, {
                        variant: event.target.value as StoryLayerVariant,
                      })
                    }
                  >
                    {STORY_LAYER_VARIANTS.map((variant) => (
                      <option key={variant} value={variant}>
                        {t(`storyTextVariant_${variant}`)}
                      </option>
                    ))}
                  </select>
                </label>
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
          <div className="sf-social-story-editor-tools" role="toolbar" aria-label={t('storyEditorTools')}>
            {STORY_EDITOR_TOOLS.map((kind) => {
              const enabled =
                ((kind === 'text' || kind === 'effects' || kind === 'ai' || kind === 'stickers') &&
                  Boolean(mediaId)) ||
                (kind === 'mention' && Boolean(mediaId) && allowMentions)
              const active =
                (kind === 'text' && Boolean(selected)) ||
                (kind === 'effects' && (effectsOpen || Boolean(effect))) ||
                (kind === 'stickers' && (stickersOpen || stickers.length > 0)) ||
                (kind === 'mention' && (mentionOpen || tags.length > 0)) ||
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
                  aria-pressed={kind === 'ai' ? aiLabeled : undefined}
                  onClick={
                    kind === 'text'
                      ? addTextLayer
                      : kind === 'effects'
                        ? openEffects
                        : kind === 'stickers'
                          ? openStickers
                          : kind === 'mention'
                            ? openMention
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
              disabled={pending || !mediaId}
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
