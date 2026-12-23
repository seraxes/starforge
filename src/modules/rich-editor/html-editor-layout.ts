/** HTML source pane sizing for RichEditor (pages fill, resize, popup). */

export const HTML_EDITOR_MIN_HEIGHT = 160
export const HTML_EDITOR_DEFAULT_HEIGHT = 220
export const HTML_EDITOR_VIEW_PAD = 16
export const HTML_EDITOR_FILL_MIN = 280

export function clampHtmlEditorHeight(
  height: number,
  minHeight: number = HTML_EDITOR_MIN_HEIGHT,
  maxHeight: number = Number.POSITIVE_INFINITY,
): number {
  const min = Number.isFinite(minHeight) ? minHeight : HTML_EDITOR_MIN_HEIGHT
  const max = Number.isFinite(maxHeight) ? Math.max(min, maxHeight) : Number.POSITIVE_INFINITY
  if (!Number.isFinite(height)) return min
  return Math.min(max, Math.max(min, Math.round(height)))
}

export function htmlEditorMaxHeight(
  viewportHeight: number,
  pad: number = HTML_EDITOR_VIEW_PAD,
): number {
  if (!Number.isFinite(viewportHeight) || viewportHeight <= 0) {
    return HTML_EDITOR_DEFAULT_HEIGHT
  }
  return Math.max(HTML_EDITOR_MIN_HEIGHT, Math.round(viewportHeight - pad * 2))
}

/**
 * Pages HTML source fills the window. Height follows the viewport, not the
 * pane’s offset down the form, so save/reflow cannot collapse it to one line.
 */
export function htmlEditorFillHeight(options: {
  viewportHeight: number
  editorTop?: number
  bottomPad?: number
  minHeight?: number
}): number {
  const pad = options.bottomPad ?? HTML_EDITOR_VIEW_PAD
  const min = options.minHeight ?? HTML_EDITOR_FILL_MIN
  const max = htmlEditorMaxHeight(options.viewportHeight, pad)
  if (!Number.isFinite(options.viewportHeight) || options.viewportHeight <= 0) {
    return clampHtmlEditorHeight(HTML_EDITOR_DEFAULT_HEIGHT, min, max)
  }
  return clampHtmlEditorHeight(options.viewportHeight - pad * 2, min, max)
}

export function htmlEditorPopupSize(viewportWidth: number, viewportHeight: number): {
  width: number
  height: number
} {
  const width = Number.isFinite(viewportWidth) ? viewportWidth : 960
  const height = Number.isFinite(viewportHeight) ? viewportHeight : 720
  return {
    width: Math.max(360, Math.min(960, Math.round(width - HTML_EDITOR_VIEW_PAD * 2))),
    height: Math.max(280, Math.min(Math.round(height * 0.86), Math.round(height - HTML_EDITOR_VIEW_PAD * 2))),
  }
}
