'use client'

/**
 * Viewport edge auto-scroll while HTML5-dragging on the shared section/row canvas.
 * Window scrolls (admin body is not an overflow scroller). Refcounted so palette +
 * canvas + section consumers can all opt in without stacking scroll speed.
 */

import { useEffect } from 'react'

/** Distance from top/bottom where scroll begins. */
export const CANVAS_DRAG_SCROLL_EDGE_PX = 56

/** Max pixels per animation frame at the extreme edge (slow crawl). */
export const CANVAS_DRAG_SCROLL_MAX_PX = 12

/**
 * Vertical scroll delta for the current pointer Y in the viewport.
 * Negative = scroll up, positive = scroll down, 0 = outside the edge bands.
 */
export function canvasDragScrollDelta(
  clientY: number,
  viewportHeight: number,
  edgePx: number = CANVAS_DRAG_SCROLL_EDGE_PX,
  maxPx: number = CANVAS_DRAG_SCROLL_MAX_PX,
): number {
  if (!Number.isFinite(clientY) || !Number.isFinite(viewportHeight) || viewportHeight <= 0) {
    return 0
  }
  const edge = Math.min(Math.max(edgePx, 1), viewportHeight / 3)
  if (clientY < edge) {
    const t = Math.min(1, Math.max(0, (edge - clientY) / edge))
    return -Math.max(1, Math.ceil(maxPx * t))
  }
  const bottom = viewportHeight - edge
  if (clientY > bottom) {
    const t = Math.min(1, Math.max(0, (clientY - bottom) / edge))
    return Math.max(1, Math.ceil(maxPx * t))
  }
  return 0
}

type ScrollWindow = Pick<Window, 'innerHeight' | 'scrollBy' | 'requestAnimationFrame' | 'cancelAnimationFrame' | 'addEventListener' | 'removeEventListener'>

let activeCount = 0
let clientY: number | null = null
let rafId: number | null = null
let boundWindow: ScrollWindow | null = null

function onDragOver(event: DragEvent) {
  clientY = event.clientY
}

function tick() {
  const win = boundWindow
  if (!win || activeCount <= 0) {
    rafId = null
    return
  }
  if (clientY != null) {
    const dy = canvasDragScrollDelta(clientY, win.innerHeight)
    if (dy !== 0) win.scrollBy(0, dy)
  }
  rafId = win.requestAnimationFrame(tick)
}

function startLoop(win: ScrollWindow) {
  if (boundWindow) return
  boundWindow = win
  win.addEventListener('dragover', onDragOver, true)
  rafId = win.requestAnimationFrame(tick)
}

function stopLoop() {
  const win = boundWindow
  if (!win) return
  win.removeEventListener('dragover', onDragOver, true)
  if (rafId != null) win.cancelAnimationFrame(rafId)
  rafId = null
  clientY = null
  boundWindow = null
}

/** Test / teardown helper — not for product UI. */
export function resetCanvasDragAutoScrollForTests() {
  activeCount = 0
  stopLoop()
}

function acquireCanvasDragAutoScroll(win: ScrollWindow = window) {
  activeCount += 1
  startLoop(win)
  return () => {
    activeCount = Math.max(0, activeCount - 1)
    if (activeCount === 0) stopLoop()
  }
}

/** Keep window scrolling while `active` and the pointer sits near the top/bottom edge. */
export function useCanvasDragAutoScroll(active: boolean) {
  useEffect(() => {
    if (!active || typeof window === 'undefined') return
    return acquireCanvasDragAutoScroll(window)
  }, [active])
}
