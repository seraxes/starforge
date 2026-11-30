import React from 'react'

import type { StoryTextLayer } from '../stories'

export function storyLayerClassName(layer: StoryTextLayer): string {
  return [
    'sf-social-story-layer',
    `sf-social-story-layer--color-${layer.color}`,
    `sf-social-story-layer--variant-${layer.variant}`,
    `sf-social-story-layer--face-${layer.face}`,
    `sf-social-story-layer--size-${layer.size}`,
  ].join(' ')
}

/**
 * Paint text overlays at frame fractions. Shared by the create stage and
 * StoryScreen so positions match.
 */
export function StoryLayersPaint({
  layers,
  selectedId,
  onSelect,
  onPointerDown,
}: {
  layers: readonly StoryTextLayer[]
  selectedId?: string | null
  onSelect?: (id: string) => void
  onPointerDown?: (event: React.PointerEvent<HTMLSpanElement>, id: string) => void
}) {
  if (!layers.length) return null
  return (
    <div className="sf-social-story-layers" aria-hidden={onSelect ? undefined : true}>
      {layers.map((layer) => {
        const selected = selectedId === layer.id
        const className = selected
          ? `${storyLayerClassName(layer)} is-selected`
          : storyLayerClassName(layer)
        if (onSelect || onPointerDown) {
          return (
            <span
              key={layer.id}
              role="button"
              tabIndex={0}
              className={className}
              style={{ left: `${layer.x * 100}%`, top: `${layer.y * 100}%` }}
              onClick={(event) => {
                event.stopPropagation()
                onSelect?.(layer.id)
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return
                event.preventDefault()
                onSelect?.(layer.id)
              }}
              onPointerDown={(event) => onPointerDown?.(event, layer.id)}
            >
              {layer.text}
            </span>
          )
        }
        return (
          <span
            key={layer.id}
            className={className}
            style={{ left: `${layer.x * 100}%`, top: `${layer.y * 100}%` }}
          >
            {layer.text}
          </span>
        )
      })}
    </div>
  )
}
