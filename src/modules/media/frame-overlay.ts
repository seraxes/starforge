/**
 * One Adjust dialog at a time.
 *
 * Close other frame editors and every library modal first, then open the
 * claimed frame editor. Dialog ids are not rewritten, so Apply and Cancel
 * stay on the picker that owns the dialog.
 */

export type FrameOverlayKind = 'frame' | 'library'

export type FrameOverlayDialog = {
  id: string
  kind: FrameOverlayKind
  open: boolean
}

export type FrameClaimPhase = 'close' | 'open'

export type FrameClaimAction = 'close' | 'open' | 'leave'

type FrameClaimListener = (openerId: string, phase: FrameClaimPhase) => void

const listeners = new Set<FrameClaimListener>()

function isClaimedFrame(
  dialog: { id: string; kind: FrameOverlayKind },
  openerId: string,
): boolean {
  const opener = openerId.trim()
  return opener !== '' && dialog.kind === 'frame' && dialog.id === opener
}

/** What one dialog should do in this phase of a frame-editor claim. */
export function frameClaimAction(
  dialog: { id: string; kind: FrameOverlayKind },
  openerId: string,
  phase: FrameClaimPhase,
): FrameClaimAction {
  const claimed = isClaimedFrame(dialog, openerId)
  if (phase === 'close') return claimed ? 'leave' : 'close'
  return claimed ? 'open' : 'leave'
}

/**
 * `beforeOpen` is the close step (other frame editors and every library modal
 * shut; the claimed editor is unchanged). `afterOpen` then opens that editor.
 */
export function planFrameEditorClaim(
  dialogs: readonly FrameOverlayDialog[],
  openerId: string,
): { beforeOpen: FrameOverlayDialog[]; afterOpen: FrameOverlayDialog[] } {
  const beforeOpen = dialogs.map((dialog) => {
    if (frameClaimAction(dialog, openerId, 'close') !== 'close') return dialog
    return dialog.open ? { ...dialog, open: false } : dialog
  })
  const afterOpen = beforeOpen.map((dialog) => {
    if (frameClaimAction(dialog, openerId, 'open') !== 'open') return dialog
    return dialog.open ? dialog : { ...dialog, open: true }
  })
  return { beforeOpen, afterOpen }
}

export function subscribeFrameEditorClaim(listener: FrameClaimListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Close every other frame editor and every library modal, then open `openerId`. */
export function claimFrameEditor(openerId: string): void {
  const id = openerId.trim()
  if (!id) return
  for (const listener of [...listeners]) listener(id, 'close')
  for (const listener of [...listeners]) listener(id, 'open')
}
