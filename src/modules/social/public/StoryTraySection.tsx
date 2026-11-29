'use client'

import { useRouter } from 'next/navigation'
import React, { useCallback, useEffect, useState } from 'react'

import { storyFeedReturnPath } from '../story-tray'
import type { StoryCreateCard, StoryTrayStyle } from '../pack-settings'
import { CreateStoryForm, DeleteStoryButton, MarkStorySeenButton } from './StoryActions'
import {
  StoryTray,
  type StoryTrayBubble,
  type StoryTrayCreate,
} from './StoryTray'

export type StoryTraySectionCreate = {
  label: string
  mode: StoryCreateCard
  /** Profile image. The plus never shows a posted story. */
  avatarSrc?: string | null
}

type Panel =
  | { kind: 'tray' }
  | { kind: 'create' }
  | {
      kind: 'view'
      storyId: string
      mediaId: string
      label: string
      seen: boolean
      deletable: boolean
      mimeType: string | null
    }

function panelFromHash(hashRaw: string, items: StoryTrayBubble[]): Panel {
  const hash = hashRaw.replace(/^#/, '')
  if (hash === 'new-story') return { kind: 'create' }
  if (!hash.startsWith('story-')) return { kind: 'tray' }
  const storyId = decodeURIComponent(hash.slice('story-'.length))
  const item = items.find((row) => row.storyId === storyId)
  if (!item) return { kind: 'tray' }
  return {
    kind: 'view',
    storyId: item.storyId,
    mediaId: item.mediaId,
    label: item.label,
    seen: item.seen,
    deletable: Boolean(item.deletable),
    mimeType: item.mimeType ?? null,
  }
}

/**
 * Story tray that expands in place: plus → create form, story card → full-width
 * viewer inside the same section. Posting closes the form and returns to the feed.
 */
export function StoryTraySection({
  items,
  emptyMessage,
  ariaLabel = 'Stories',
  style = 'panels',
  create,
  closeLabel = 'Close',
  newStoryHeading = 'New story',
  deleteStoryLabel = 'Delete story',
  deleteStoryMessage = 'Delete this story? It leaves your story row.',
}: {
  items: StoryTrayBubble[]
  emptyMessage?: string
  ariaLabel?: string
  style?: StoryTrayStyle
  create?: StoryTraySectionCreate | null
  closeLabel?: string
  newStoryHeading?: string
  deleteStoryLabel?: string
  deleteStoryMessage?: string
}) {
  const router = useRouter()
  const [panel, setPanel] = useState<Panel>(() =>
    typeof window === 'undefined'
      ? { kind: 'tray' }
      : panelFromHash(window.location.hash, items),
  )

  useEffect(() => {
    function onHashChange() {
      setPanel(panelFromHash(window.location.hash, items))
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [items])

  function openCreate() {
    setPanel({ kind: 'create' })
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', '#new-story')
    }
  }

  function openStory(item: StoryTrayBubble) {
    setPanel({
      kind: 'view',
      storyId: item.storyId,
      mediaId: item.mediaId,
      label: item.label,
      seen: item.seen,
      deletable: Boolean(item.deletable),
      mimeType: item.mimeType ?? null,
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

  const returnToFeed = useCallback(() => {
    setPanel({ kind: 'tray' })
    if (typeof window === 'undefined') return
    const feed = storyFeedReturnPath(window.location.pathname)
    if (feed) {
      router.push(feed)
      return
    }
    const url = window.location.pathname + window.location.search
    window.history.replaceState(null, '', url)
    router.refresh()
  }, [router])

  const afterDelete = useCallback(() => {
    setPanel({ kind: 'tray' })
    if (typeof window !== 'undefined') {
      const url = window.location.pathname + window.location.search
      window.history.replaceState(null, '', url)
    }
    router.refresh()
  }, [router])

  const createProps: StoryTrayCreate | null = create
    ? {
        label: create.label,
        mode: create.mode,
        avatarSrc: create.avatarSrc,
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
          <CreateStoryForm onPosted={returnToFeed} />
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
          {panel.mimeType?.startsWith('video/') ? (
            <video
              src={`/api/media/${encodeURIComponent(panel.mediaId)}`}
              className="sf-social-story-tray-panel-media"
              controls
              playsInline
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- Media library redirect
            <img
              src={`/api/media/${encodeURIComponent(panel.mediaId)}`}
              alt=""
              className="sf-social-story-tray-panel-media"
            />
          )}
          {!panel.seen || panel.deletable ? (
            <div className="sf-social-story-tray-panel-actions">
              {!panel.seen ? <MarkStorySeenButton storyId={panel.storyId} /> : null}
              {panel.deletable ? (
                <DeleteStoryButton
                  storyId={panel.storyId}
                  label={deleteStoryLabel}
                  confirmMessage={deleteStoryMessage}
                  onDeleted={afterDelete}
                />
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
