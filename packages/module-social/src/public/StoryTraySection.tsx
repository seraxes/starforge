'use client'

import { useRouter } from 'next/navigation'
import React, { useCallback, useEffect, useState } from 'react'

import type { ReactionIconColors, ReactionIcons, ReactionKind } from '../reactions'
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
  chatEnabled = false,
  allowStoryReactions = false,
  viewerStoryReactions,

  muteLabel = 'Mute',
  unmuteLabel = 'Unmute',
  pauseLabel = 'Pause',
  playLabel = 'Play',
  shareLabel = 'Share story',
  copiedLabel = 'Copied',
  menuLabel = 'Story actions',
  copyLinkLabel = 'Copy link to share this story',
  copyLinkHint = "Stories are visible to %name%'s audience for %hours% hours.",
  muteAuthorLabel = 'Mute %name%',
  mutingAuthorLabel = 'Muting…',
  reportLabel = 'Report story',
  reportSpamLabel = 'Spam',
  reportHarassmentLabel = 'Harassment',
  reportSentLabel = 'Reported',
  reportBackLabel = 'Back',
  problemLabel = "Something isn't working",
  problemHint = 'Tell us what went wrong',
  problemSendLabel = 'Send',
  problemPendingLabel = 'Sending…',
  aiChipLabel = 'AI',
  enabledReportReasons = ['spam', 'harassment', 'other'],
  lifetimeHours = 24,
  viewerUserId = '',
  reactionIcons,
  reactionIconColors,
  allowMentions = true,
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
  chatEnabled?: boolean
  allowStoryReactions?: boolean
  viewerStoryReactions?: Readonly<Record<string, ReactionKind>>
  muteLabel?: string
  unmuteLabel?: string
  pauseLabel?: string
  playLabel?: string
  shareLabel?: string
  copiedLabel?: string
  menuLabel?: string
  copyLinkLabel?: string
  copyLinkHint?: string
  muteAuthorLabel?: string
  mutingAuthorLabel?: string
  reportLabel?: string
  reportSpamLabel?: string
  reportHarassmentLabel?: string
  reportSentLabel?: string
  reportBackLabel?: string
  problemLabel?: string
  problemHint?: string
  problemSendLabel?: string
  problemPendingLabel?: string
  aiChipLabel?: string
  enabledReportReasons?: readonly string[]
  lifetimeHours?: number
  viewerUserId?: string
  reactionIcons?: ReactionIcons | null
  reactionIconColors?: ReactionIconColors | null
  /** Pack allowMentions — enables the story tag tool. */
  allowMentions?: boolean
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
        <CreateStoryForm
          onPosted={returnToFeed}
          onClose={closePanel}
          heading={newStoryHeading}
          allowMentions={allowMentions}
        />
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
          chatEnabled={chatEnabled}
          allowStoryReactions={allowStoryReactions}
          viewerStoryReactions={viewerStoryReactions}
          muteLabel={muteLabel}
          unmuteLabel={unmuteLabel}
          pauseLabel={pauseLabel}
          playLabel={playLabel}
          shareLabel={shareLabel}
          copiedLabel={copiedLabel}
          menuLabel={menuLabel}
          copyLinkLabel={copyLinkLabel}
          copyLinkHint={copyLinkHint}
          muteAuthorLabel={muteAuthorLabel}
          mutingAuthorLabel={mutingAuthorLabel}
          reportLabel={reportLabel}
          reportSpamLabel={reportSpamLabel}
          reportHarassmentLabel={reportHarassmentLabel}
          reportSentLabel={reportSentLabel}
          reportBackLabel={reportBackLabel}
          problemLabel={problemLabel}
          problemHint={problemHint}
          problemSendLabel={problemSendLabel}
          problemPendingLabel={problemPendingLabel}
          aiChipLabel={aiChipLabel}
          enabledReportReasons={enabledReportReasons}
          lifetimeHours={lifetimeHours}
          viewerUserId={viewerUserId}
          reactionIcons={reactionIcons}
          reactionIconColors={reactionIconColors}
        />
      ) : null}
    </section>
  )
}
