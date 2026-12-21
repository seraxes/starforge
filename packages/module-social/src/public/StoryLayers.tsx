'use client'

import React, { useEffect, useRef } from 'react'

import {
  STORY_LAYER_PALETTE_HEX,
  STORY_LAYER_TEXT_MAX,
  storyLayerOutlineId,
  type StoryTextLayer,
} from '../stories'

export function storyLayerClassName(layer: StoryTextLayer): string {
  return [
    'sf-social-story-layer',
    `sf-social-story-layer--style-${layer.style}`,
    `sf-social-story-layer--face-${layer.face}`,
    `sf-social-story-layer--size-${layer.size}`,
  ].join(' ')
}

/** Glyph color and stroke. Hex comes from the palette id, not a skin token. */
export function storyLayerLetterStyle(layer: StoryTextLayer): React.CSSProperties {
  const letter: React.CSSProperties = {
    color: STORY_LAYER_PALETTE_HEX[layer.color],
  }
  if (layer.style === 'stroke') {
    letter.WebkitTextStroke = `0.075em ${STORY_LAYER_PALETTE_HEX[storyLayerOutlineId(layer.color)]}`
    letter.paintOrder = 'stroke fill'
  }
  return letter
}

/** Frame position and the background-style fill. */
export function storyLayerPaintStyle(layer: StoryTextLayer): React.CSSProperties {
  const paint: React.CSSProperties = {
    left: `${layer.x * 100}%`,
    top: `${layer.y * 100}%`,
    ...storyLayerLetterStyle(layer),
  }
  if (layer.style === 'background' && layer.fill) {
    paint.backgroundColor = STORY_LAYER_PALETTE_HEX[layer.fill]
  }
  return paint
}

/**
 * Paint text overlays at frame fractions. Shared by the create stage and
 * StoryScreen so positions match. The editor passes edit / delete handlers;
 * the viewer stays paint-only.
 */
export function StoryLayersPaint({
  layers,
  selectedId,
  editingId,
  editValue,
  onSelect,
  onPointerDown,
  onStartEdit,
  onEditChange,
  onCommitEdit,
  onDelete,
  deleteLabel,
  editLabel,
}: {
  layers: readonly StoryTextLayer[]
  selectedId?: string | null
  editingId?: string | null
  editValue?: string
  onSelect?: (id: string) => void
  onPointerDown?: (event: React.PointerEvent<HTMLElement>, id: string) => void
  onStartEdit?: (id: string) => void
  onEditChange?: (id: string, text: string) => void
  onCommitEdit?: () => void
  onDelete?: (id: string) => void
  deleteLabel?: string
  editLabel?: string
}) {
  const editRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!editingId) return
    const input = editRef.current
    if (!input) return
    input.focus()
    input.select()
  }, [editingId])

  if (!layers.length) return null
  const interactive = Boolean(onSelect || onPointerDown || onStartEdit || onDelete)
  return (
    <div className="sf-social-story-layers" aria-hidden={interactive ? undefined : true}>
      {layers.map((layer) => {
        const selected = selectedId === layer.id
        const editing = editingId === layer.id
        const className = [
          storyLayerClassName(layer),
          selected ? 'is-selected' : '',
          editing ? 'is-editing' : '',
        ]
          .filter(Boolean)
          .join(' ')
        const style = storyLayerPaintStyle(layer)
        if (interactive) {
          return (
            <div
              key={layer.id}
              tabIndex={editing ? undefined : 0}
              className={className}
              style={style}
              aria-label={editing ? undefined : editLabel}
              onClick={(event) => {
                event.stopPropagation()
                if (editing) return
                onSelect?.(layer.id)
              }}
              onKeyDown={(event) => {
                if (editing) return
                if (event.key !== 'Enter' && event.key !== ' ') return
                event.preventDefault()
                if (selected) onStartEdit?.(layer.id)
                else onSelect?.(layer.id)
              }}
              onPointerDown={(event) => {
                if (editing) {
                  event.stopPropagation()
                  return
                }
                onPointerDown?.(event, layer.id)
              }}
            >
              {editing ? (
                <input
                  ref={editRef}
                  className="sf-social-story-layer-input"
                  style={storyLayerLetterStyle(layer)}
                  type="text"
                  value={editValue ?? layer.text}
                  maxLength={STORY_LAYER_TEXT_MAX}
                  aria-label={editLabel}
                  onChange={(event) => onEditChange?.(layer.id, event.target.value)}
                  onClick={(event) => event.stopPropagation()}
                  onPointerDown={(event) => event.stopPropagation()}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter') return
                    event.preventDefault()
                    onCommitEdit?.()
                  }}
                />
              ) : (
                <span className="sf-social-story-layer-text" style={storyLayerLetterStyle(layer)}>
                  {layer.text}
                </span>
              )}
              {onDelete ? (
                <button
                  type="button"
                  className="sf-social-story-layer-delete"
                  aria-label={deleteLabel}
                  onPointerDown={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                  }}
                  onClick={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    onDelete(layer.id)
                  }}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    <path
                      d="M7 7l10 10M17 7 7 17"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              ) : null}
            </div>
          )
        }
        return (
          <span key={layer.id} className={className} style={storyLayerPaintStyle(layer)}>
            {layer.text}
          </span>
        )
      })}
    </div>
  )
}
