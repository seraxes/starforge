'use client'

import React from 'react'

import { MemberMediaPicker, type ImageFrame } from '@/modules/media/api'

export type ImageDialogRequest = { kind: 'library' | 'frame'; nonce: number }

/**
 * Library popup, then the Adjust popup. Used by page avatar and page/group cover.
 * Apply is the commit. Cancel leaves the saved image alone.
 */
export function SocialImageDialog({
  label,
  mediaId,
  frame,
  context,
  shape,
  request,
  disabled,
  replaceLabel,
  removeLabel,
  onMediaId,
  onApplyFrame,
  onRemove,
  onClose,
}: {
  label: string
  mediaId: string
  frame: ImageFrame
  context: string
  shape: 'circle' | 'wide'
  request: ImageDialogRequest | null
  disabled?: boolean
  replaceLabel: string
  removeLabel: string
  onMediaId: (id: string) => void
  onApplyFrame: (frame: ImageFrame) => void
  onRemove: () => void
  onClose: () => void
}) {
  return (
    <MemberMediaPicker
      label={label}
      value={mediaId}
      onChange={onMediaId}
      frame={frame}
      onFrameChange={onApplyFrame}
      context={context}
      chrome="public"
      shape={shape}
      disabled={disabled}
      showPreview={false}
      dialogsOnly
      dialogRequest={request}
      onDialogClose={onClose}
      frameReplaceLabel={replaceLabel}
      frameRemoveLabel={removeLabel}
      onFrameRemove={onRemove}
    />
  )
}
