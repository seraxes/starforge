'use client'

import React, { useEffect, useId, useState } from 'react'
import { createPortal } from 'react-dom'

import { getAdminOverlayPortalTarget } from '@/components/admin/useFloatingSettingsPanel'

import { buildSupportFormDefinitionEmbedUrl } from '../form-definition-embed'

type DialogProps = {
  open: boolean
  formId: string
  onClose: () => void
}

/**
 * Support Edit → Forms builder in a dialog (`?embed=1`).
 * Empty form id does not open. Closing leaves the picker on the same id.
 */
export function FormDefinitionEditDialog({ open, formId, onClose }: DialogProps) {
  const titleId = useId()
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null)
  const built = buildSupportFormDefinitionEmbedUrl(formId)

  useEffect(() => {
    setPortalTarget(getAdminOverlayPortalTarget())
  }, [])

  useEffect(() => {
    if (!open || !built.ok) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, built.ok, onClose])

  if (!portalTarget || !open || !built.ok) return null

  return createPortal(
    <div
      className="sf-admin-confirm-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="sf-admin-confirm-dialog sf-admin-form-dialog sf-onboarding-form-embed-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="sf-admin-confirm-head sf-onboarding-form-embed-head">
          <h3 id={titleId}>Edit form</h3>
          <button
            type="button"
            className="gantry-toolbar-btn gantry-toolbar-btn-muted"
            onClick={onClose}
          >
            Close
          </button>
        </header>
        <iframe
          className="sf-onboarding-form-embed-frame"
          src={built.url}
          title="Forms builder"
        />
      </div>
    </div>,
    portalTarget,
  )
}

/** Edit control: opens the embed dialog when the stored form id is non-empty. */
export function FormDefinitionEditLink({ formId }: { formId: string }) {
  const [open, setOpen] = useState(false)
  const id = formId.trim()
  const built = buildSupportFormDefinitionEmbedUrl(id)

  if (!built.ok) return null

  return (
    <>
      <button
        type="button"
        className="gantry-toolbar-btn gantry-toolbar-btn-muted"
        onClick={() => setOpen(true)}
      >
        Edit form
      </button>
      <FormDefinitionEditDialog
        open={open}
        formId={built.formId}
        onClose={() => setOpen(false)}
      />
    </>
  )
}
