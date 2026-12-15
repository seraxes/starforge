/**
 * Whether a click outside a layout cog popup should close it.
 * Clicks inside the popup, its trigger, or a stacked media/confirm overlay stay open.
 */
export function cogOutsideClickDismisses(input: {
  insidePopup: boolean
  insideTrigger: boolean
  insideNestedOverlay: boolean
}): boolean {
  if (input.insideNestedOverlay) return false
  if (input.insidePopup || input.insideTrigger) return false
  return true
}
