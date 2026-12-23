'use client'

import { html } from '@codemirror/lang-html'
import { EditorView } from '@codemirror/view'
import CodeMirror from '@uiw/react-codemirror'
import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { starforgeAdminCmTheme } from '@/components/admin/starforge-admin-cm-theme'
import {
  getAdminOverlayPortalTarget,
  useFloatingSettingsPanel,
} from '@/components/admin/useFloatingSettingsPanel'

import {
  HTML_EDITOR_DEFAULT_HEIGHT,
  HTML_EDITOR_MIN_HEIGHT,
  clampHtmlEditorHeight,
  htmlEditorFillHeight,
  htmlEditorMaxHeight,
} from './html-editor-layout'

type Props = {
  value: string
  onChange: (next: string) => void
  disabled?: boolean
  hint: string
  /** Pages editor: start at the remaining window and restore that size after save. */
  fillWindow?: boolean
}

function HtmlCodeMirror({
  value,
  onChange,
  disabled,
  labelledBy,
}: {
  value: string
  onChange: (next: string) => void
  disabled?: boolean
  labelledBy: string
}) {
  const extensions = useMemo(
    () => [html(), EditorView.lineWrapping, ...starforgeAdminCmTheme],
    [],
  )
  return (
    <CodeMirror
      value={value}
      height="100%"
      theme="none"
      extensions={extensions}
      editable={!disabled}
      onChange={onChange}
      basicSetup={{
        lineNumbers: true,
        foldGutter: true,
        highlightActiveLine: true,
        bracketMatching: true,
      }}
      aria-labelledby={labelledBy}
      className="sf-code-mirror"
    />
  )
}

/**
 * HTML source for RichEditor. Explicit pixel height so CodeMirror cannot collapse
 * to one line after save. SE grip resizes; Open in window detaches a layouts-style popup.
 */
export function RichEditorHtmlSource({
  value,
  onChange,
  disabled,
  hint,
  fillWindow = false,
}: Props) {
  const labelId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const userSizedRef = useRef(false)
  const [height, setHeight] = useState(HTML_EDITOR_DEFAULT_HEIGHT)
  const [popupOpen, setPopupOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null)
  const {
    panelRef: popupRef,
    panelStyle,
    panelClassName,
    onDragHandlePointerDown,
    onResizeHandlePointerDown,
  } = useFloatingSettingsPanel({
    open: popupOpen,
    preferredWidth: 880,
    preferredHeight: 640,
  })

  useEffect(() => {
    // Portal needs admin-shell / body — mark mounted after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- client portal gate
    setMounted(true)
    setPortalTarget(getAdminOverlayPortalTarget())
  }, [])

  useLayoutEffect(() => {
    const applyFill = () => {
      if (!fillWindow || userSizedRef.current || popupOpen) return
      const panel = panelRef.current
      if (!panel) return
      const next = htmlEditorFillHeight({
        viewportHeight: window.innerHeight,
      })
      setHeight(next)
    }
    applyFill()
    const frame = window.requestAnimationFrame(applyFill)
    window.addEventListener('resize', applyFill)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('resize', applyFill)
    }
  }, [fillWindow, popupOpen, disabled])

  useEffect(() => {
    if (!popupOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPopupOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [popupOpen])

  const resizeBy = (delta: number) => {
    userSizedRef.current = true
    setHeight((prev) =>
      clampHtmlEditorHeight(
        prev + delta,
        HTML_EDITOR_MIN_HEIGHT,
        Math.max(htmlEditorMaxHeight(window.innerHeight), window.innerHeight * 2),
      ),
    )
  }

  const editor = (
    <HtmlCodeMirror
      value={value}
      onChange={onChange}
      disabled={disabled}
      labelledBy={labelId}
    />
  )

  return (
    <div className="sf-rich-editor-html">
      <div className="sf-rich-editor-html-bar">
        <p className="sf-rich-editor-html-hint layout-muted" id={labelId}>
          {hint}
        </p>
        <button
          type="button"
          className="gantry-toolbar-btn gantry-toolbar-btn-muted"
          disabled={disabled}
          onClick={() => setPopupOpen(true)}
        >
          Open in window
        </button>
      </div>
      {popupOpen ? (
        <p className="sf-rich-editor-html-detached layout-muted">
          HTML editor is open in a window.{' '}
          <button
            type="button"
            className="gantry-toolbar-btn gantry-toolbar-btn-muted"
            onClick={() => setPopupOpen(false)}
          >
            Close window
          </button>
        </p>
      ) : (
        <div
          ref={panelRef}
          className="sf-code-field-panel sf-code-field-panel-dark sf-rich-editor-cm"
          style={{ height, width: '100%', maxWidth: '100%' }}
        >
          {editor}
          <button
            type="button"
            className="gantry-settings-resize-handle sf-code-field-resize"
            aria-label="Resize HTML editor"
            title="Drag to resize"
            disabled={disabled}
            onPointerDown={(event) => {
              event.preventDefault()
              event.stopPropagation()
              const startY = event.clientY
              const startHeight = height
              const target = event.currentTarget
              target.setPointerCapture(event.pointerId)
              const maxHeight = Math.max(
                htmlEditorMaxHeight(window.innerHeight),
                window.innerHeight * 2,
              )
              const onMove = (moveEvent: PointerEvent) => {
                userSizedRef.current = true
                setHeight(
                  clampHtmlEditorHeight(
                    startHeight + (moveEvent.clientY - startY),
                    HTML_EDITOR_MIN_HEIGHT,
                    maxHeight,
                  ),
                )
              }
              const onUp = (upEvent: PointerEvent) => {
                target.releasePointerCapture(upEvent.pointerId)
                window.removeEventListener('pointermove', onMove)
                window.removeEventListener('pointerup', onUp)
              }
              window.addEventListener('pointermove', onMove)
              window.addEventListener('pointerup', onUp)
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                event.preventDefault()
                resizeBy(event.key === 'ArrowDown' ? 16 : -16)
              }
            }}
          />
        </div>
      )}
      {mounted && popupOpen && portalTarget
        ? createPortal(
            <div
              className="gantry-settings-layer gantry-settings-theme-dark sf-rich-editor-html-layer"
              data-sf-settings-overlay=""
            >
              <div
                className="gantry-settings-backdrop"
                aria-hidden="true"
                onClick={() => setPopupOpen(false)}
              />
              <div
                ref={popupRef}
                className={`${panelClassName} sf-rich-editor-html-window`}
                role="dialog"
                aria-modal="true"
                aria-labelledby={`${labelId}-window`}
                style={panelStyle}
              >
                <header
                  className="gantry-settings-panel-head gantry-settings-drag-handle"
                  onPointerDown={onDragHandlePointerDown}
                >
                  <h3 id={`${labelId}-window`}>HTML</h3>
                  <button
                    type="button"
                    className="gantry-settings-cancel"
                    data-sf-settings-close=""
                    aria-label="Close"
                    onClick={() => setPopupOpen(false)}
                  >
                    Close
                  </button>
                </header>
                <div className="gantry-settings-panel-body sf-rich-editor-html-window-body">
                  <div className="sf-code-field-panel sf-code-field-panel-dark sf-rich-editor-cm sf-rich-editor-cm-fill">
                    {editor}
                  </div>
                </div>
                <button
                  type="button"
                  className="gantry-settings-resize-handle"
                  aria-label="Resize HTML window"
                  title="Resize"
                  onPointerDown={onResizeHandlePointerDown}
                />
              </div>
            </div>,
            portalTarget,
          )
        : null}
    </div>
  )
}
