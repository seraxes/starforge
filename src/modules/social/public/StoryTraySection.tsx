'use client'

import { useRouter } from 'next/navigation'
import React, { useCallback, useEffect, useState } from 'react'

import type { ReactionIconColors, ReactionIcons } from '../reactions'
import { storyFeedReturnPath } from '../story-tray'
import type { StoryCreateCard, StoryTrayStyle } from '../pack-settings'
import { CreateStoryForm } from './StoryActions'
import { StoryScreen } from './StoryScreen'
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
  yourStoryLabel = 'Your story',
  allStoriesLabel = 'All stories',
  createHint = 'Share a photo or video',
  deleteStoryLabel = 'Delete story',
  deleteStoryMessage = 'Delete this story? It leaves your story row.',
  replyPlaceholder = 'Send message…',
  reactionsLabel = 'Reactions',
  reactionIcons,
  reactionIconColors,
}: {
  items: StoryTrayBubble[]
  emptyMessage?: string
  ariaLabel?: string
  style?: StoryTrayStyle
  create?: StoryTraySectionCreate | null
  closeLabel?: string
  newStoryHeading?: string
  yourStoryLabel?: string
  allStoriesLabel?: string
  createHint?: string
  deleteStoryLabel?: string
  deleteStoryMessage?: string
  replyPlaceholder?: string
  reactionsLabel?: string
  reactionIcons?: ReactionIcons | null
  reactionIconColors?: ReactionIconColors | null
}) {
  const router = useRouter()
  const [panel, setPanel] = useState<Panel>({ kind: 'tray' })

  useEffect(() => {
    setPanel(panelFromHash(window.location.hash, items))
  }, [items])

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
    router.refresh()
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
        <StoryScreen
          items={items}
          storyId={panel.storyId}
          ariaLabel={ariaLabel}
          closeLabel={closeLabel}
          yourStoryLabel={yourStoryLabel}
          allStoriesLabel={allStoriesLabel}
          createHint={createHint}
          create={createProps}
          onClose={closePanel}
          onOpenStory={openStory}
          onCreate={create ? openCreate : undefined}
          deleteStoryLabel={deleteStoryLabel}
          deleteStoryMessage={deleteStoryMessage}
          onDeleted={afterDelete}
          replyPlaceholder={replyPlaceholder}
          reactionsLabel={reactionsLabel}
          reactionIcons={reactionIcons}
          reactionIconColors={reactionIconColors}
        />
      ) : null}
    </section>
  )
}
