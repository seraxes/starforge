'use client'

import React, { useEffect, useState } from 'react'

import { CreateStoryForm, MarkStorySeenButton } from './StoryActions'
import {
  StoryTray,
  type StoryTrayBubble,
  type StoryTrayCreate,
} from './StoryTray'
import type { StoryCreateCard, StoryTrayStyle } from '../pack-settings'

export type StoryTraySectionCreate = {
  label: string
  mode: StoryCreateCard
  avatarSrc?: string | null
  /** When set, the photo block opens this story; plus still opens create. */
  ownStory?: { storyId: string; mediaId: string } | null
}

type Panel =
  | { kind: 'tray' }
  | { kind: 'create' }
  | { kind: 'view'; storyId: string; mediaId: string; label: string; seen: boolean }

function panelFromHash(
  hashRaw: string,
  items: StoryTrayBubble[],
  create: StoryTraySectionCreate | null | undefined,
): Panel {
  const hash = hashRaw.replace(/^#/, '')
  if (hash === 'new-story') return { kind: 'create' }
  if (!hash.startsWith('story-')) return { kind: 'tray' }
  const storyId = decodeURIComponent(hash.slice('story-'.length))
  const item = items.find((row) => row.storyId === storyId)
  if (item) {
    return {
      kind: 'view',
      storyId: item.storyId,
      mediaId: item.mediaId,
      label: item.label,
      seen: item.seen,
    }
  }
  const own = create?.ownStory
  if (own && own.storyId === storyId) {
    return {
      kind: 'view',
      storyId: own.storyId,
      mediaId: own.mediaId,
      label: create?.label ?? 'Story',
      seen: true,
    }
  }
  return { kind: 'tray' }
}

/**
 * Story tray that expands in place: plus → create form, story card → full-width
 * viewer inside the same section.
 */
export function StoryTraySection({
  items,
  emptyMessage,
  ariaLabel = 'Stories',
  style = 'panels',
  create,
  closeLabel = 'Close',
  newStoryHeading = 'New story',
}: {
  items: StoryTrayBubble[]
  emptyMessage?: string
  ariaLabel?: string
  style?: StoryTrayStyle
  create?: StoryTraySectionCreate | null
  closeLabel?: string
  newStoryHeading?: string
}) {
  const [panel, setPanel] = useState<Panel>(() =>
    typeof window === 'undefined'
      ? { kind: 'tray' }
      : panelFromHash(window.location.hash, items, create),
  )

  useEffect(() => {
    function onHashChange() {
      setPanel(panelFromHash(window.location.hash, items, create))
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [items, create])

  function openCreate() {
    setPanel({ kind: 'create' })
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', '#new-story')
    }
  }

  function openStory(item: {
    storyId: string
    mediaId: string
    label: string
    seen: boolean
  }) {
    setPanel({
      kind: 'view',
      storyId: item.storyId,
      mediaId: item.mediaId,
      label: item.label,
      seen: item.seen,
    })
    if (typeof window !== 'undefined') {
      window.history.replaceState(
        null,
        '',
        `#story-${encodeURIComponent(item.storyId)}`,
      )
    }
  }

  function closePanel() {
    setPanel({ kind: 'tray' })
    if (typeof window !== 'undefined') {
      const url = window.location.pathname + window.location.search
      window.history.replaceState(null, '', url)
    }
  }

  const createProps: StoryTrayCreate | null = create
    ? {
        label: create.label,
        mode: create.mode,
        avatarSrc:
          create.ownStory != null
            ? `/api/media/${encodeURIComponent(create.ownStory.mediaId)}`
            : create.avatarSrc,
        ownStoryId: create.ownStory?.storyId ?? null,
      }
    : null

  return (
    <section className="sf-social-story-tray-section" aria-label={ariaLabel}>
      {panel.kind === 'tray' ? (
        <StoryTray
          items={items}
          emptyMessage={emptyMessage}
          ariaLabel={ariaLabel}
          style={style}
          create={createProps}
          onCreate={create ? openCreate : undefined}
          onOpenStory={openStory}
          onOpenOwnStory={
            create?.ownStory
              ? () =>
                  openStory({
                    storyId: create.ownStory!.storyId,
                    mediaId: create.ownStory!.mediaId,
                    label: create.label,
                    seen: true,
                  })
              : undefined
          }
        />
      ) : null}

      {panel.kind === 'create' ? (
        <div className="sf-social-story-tray-panel is-create" id="new-story">
          <div className="sf-social-story-tray-panel-bar">
            <h2 className="sf-social-story-tray-panel-title">{newStoryHeading}</h2>
            <button
              type="button"
              className="sf-social-btn"
              onClick={closePanel}
            >
              {closeLabel}
            </button>
          </div>
          <CreateStoryForm />
        </div>
      ) : null}

      {panel.kind === 'view' ? (
        <div
          className="sf-social-story-tray-panel is-view"
          id={`story-${panel.storyId}`}
        >
          <div className="sf-social-story-tray-panel-bar">
            <h2 className="sf-social-story-tray-panel-title">{panel.label}</h2>
            <button
              type="button"
              className="sf-social-btn"
              onClick={closePanel}
            >
              {closeLabel}
            </button>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- Media library redirect */}
          <img
            src={`/api/media/${encodeURIComponent(panel.mediaId)}`}
            alt=""
            className="sf-social-story-tray-panel-media"
          />
          {!panel.seen ? (
            <div className="sf-social-story-tray-panel-actions">
              <MarkStorySeenButton storyId={panel.storyId} />
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
