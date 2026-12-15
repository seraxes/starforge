'use client'

import React, { useEffect, useId, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'

function useIsBrowser(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  )
}

/**
 * Full-screen creator layer. Same presentation as the story creator:
 * a fixed viewport sheet portaled to `document.body`, over the site chrome.
 */
export function CreatorScreen({
  open,
  title,
  closeLabel,
  onClose,
  children,
}: {
  open: boolean
  title: string
  closeLabel: string
  onClose: () => void
  children: React.ReactNode
}) {
  const titleId = useId()
  const isBrowser = useIsBrowser()

  useEffect(() => {
    if (!open) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (document.querySelector('.sf-member-media-library-modal')) return
      if (document.querySelector('.sf-social-wizard-preview-overlay')) return
      event.preventDefault()
      onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open || !isBrowser) return null

  return createPortal(
    <div
      className="sf-social-creator"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <header className="sf-social-creator-bar">
        <h2 id={titleId} className="sf-social-creator-title">
          {title}
        </h2>
        <button
          type="button"
          className="sf-social-creator-close"
          aria-label={closeLabel}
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
      <div className="sf-social-creator-body">{children}</div>
    </div>,
    document.body,
  )
}
