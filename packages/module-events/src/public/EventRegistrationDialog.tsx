'use client'

import React, { useEffect, useId, useState } from 'react'

type Props = {
  openInitially?: boolean
  children: React.ReactNode
}

/** Public registration form overlay. Opens for extra-field forms. */
export function EventRegistrationDialog({ openInitially = false, children }: Props) {
  const titleId = useId()
  const [open, setOpen] = useState(openInitially)

  useEffect(() => {
    if (!open) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  if (!open) return null

  return (
    <div className="sf-event-registration-dialog-root">
      <button
        type="button"
        className="sf-event-registration-dialog-backdrop"
        aria-label="Close registration"
        onClick={() => setOpen(false)}
      />
      <div
        className="sf-event-registration-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="sf-event-registration-dialog-head">
          <h2 id={titleId} className="sf-event-registration-heading">
            Register
          </h2>
          <button
            type="button"
            className="sf-public-btn sf-public-btn-ghost"
            onClick={() => setOpen(false)}
          >
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
