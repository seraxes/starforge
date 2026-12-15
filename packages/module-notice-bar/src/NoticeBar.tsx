'use client'

import React, { useState, useSyncExternalStore } from 'react'

import {
  noticeDismissToken,
  readNoticeDismissed,
  subscribeNoticeDismiss,
  writeNoticeDismissed,
} from './dismiss'

type Props = {
  message: string
  /** Shown next to the message (optional). */
  title?: string
}

/**
 * Dismissible site notice. Closed state is stored in localStorage for this
 * title and message, so a later visit in the same browser stays closed.
 * A different title or message shows the bar again.
 */
export function NoticeBar({ message, title = 'Notice' }: Props) {
  const token = noticeDismissToken(title, message)
  // Server and hydration stay hidden. After hydration the client snapshot
  // shows the bar unless this exact notice was dismissed.
  const storedClosed = useSyncExternalStore(
    subscribeNoticeDismiss,
    () => readNoticeDismissed(window.localStorage, token),
    () => true,
  )
  const [closed, setClosed] = useState(false)

  if (storedClosed || closed) return null

  function dismiss() {
    writeNoticeDismissed(window.localStorage, token)
    setClosed(true)
  }

  return (
    <div className="sf-notice-bar" role="region" aria-label={title}>
      <div className="sf-notice-bar-inner">
        <p className="sf-notice-bar-text">
          <strong>{title}.</strong> {message}
        </p>
        <button type="button" className="sf-notice-bar-dismiss" onClick={dismiss}>
          Dismiss
        </button>
      </div>
    </div>
  )
}
