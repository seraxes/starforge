'use client'

import React, { useActionState, useCallback, useEffect, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

import { AccessTagsField } from '@/components/admin/AccessTagsField'
import { GantryBarRemoveButton } from '@/components/admin/GantryBarRemoveButton'
import { SETTINGS_NESTED_OVERLAY_SELECTOR } from '@/components/admin/useFloatingSettingsPanel'
import { resolveAccessTags } from '@/core/acl/nav-access'
import type { UserGroupOption } from '@/core/acl/types'
import {
  addLayoutRowAction,
  addLayoutSectionAction,
  ensureLayoutRowContainersAction,
  copySectionFromParentAction,
  copySlotFromParentAction,
  dropParticleIntoRowAction,
  moveSlotToRowAction,
  removeLayoutRowAction,
  removeLayoutSectionAction,
  stackSlotAsRowAction,
  removeSlotAction,
  renameLayoutSlotAction,
  reorderLayoutRowsAction,
  reorderLayoutSectionsAction,
  reorderRowSlotsAction,
  resetLayoutToDefaultAction,
  resizeAdjacentSlotsAction,
  setSectionInheritModeAction,
  setSlotAccessTagsAction,
  setSlotInheritModeAction,
  toggleSlotAction,
  updateLayoutSectionMetaAction,
  type LayoutActionState,
} from '@/core/modules/actions'
import { LayoutIdField, useLayoutOutlineId } from './layout-outline-context'
import { ContentLocalesProvider } from './content-locales-context'
import {
  clampGridWidth,
  LAYOUT_WIDTH_FULL,
  LAYOUT_WIDTH_MIN,
  pairMosaicSectionWidths,
  widthToPercentLabel,
} from '@/core/modules/grid'
import { useCanvasDragAutoScroll } from '../canvas/canvas-drag-auto-scroll'
import {
  CanvasRows,
  CanvasSectionFrame,
  useCanvasSectionListDrag,
  type CanvasRowModel,
  type SectionDragBind,
} from '../canvas/section-row-canvas'
import {
  DND_LAYOUT_PARTICLE,
  moveIdInOrder,
  type CanvasItemDrag,
} from '../canvas/section-row-drag'
import {
  packSectionsIntoLines,
  rowContainerForSections,
  syncRowContainers,
} from '@/core/modules/row-container'
import { sortLayoutSectionsByOrder } from '@/core/modules/section-order'
import { cssColorToColorInputValue } from '@/core/modules/styles'
import type {
  LayoutDocument,
  LayoutRow,
  LayoutRowContainer,
  LayoutSection,
  LayoutSlot,
} from '@/core/modules/types'

import { useAdminToast } from '../admin-toast'
import { InheritSourceControls, type InheritOutlineOption } from './layout-inherit-controls'
import { ParticleAttributesEditor } from './particle-attributes-editor'
import { ParticleEditorHost } from './particle-editor-host'
import { ParticleSettingsPopover } from './particle-settings-popover'
import { cogOutsideClickDismisses } from './settings-dismiss'
import { RowContainerFrame } from './row-container-frame'
import { SectionBoxSpacingFields } from './section-box-spacing-fields'
import type { FormDefinitionOption, NavMenuOption } from './typed-particle-editors'
import type { ContentLocaleOption } from '@/core/i18n/locale-text'

/** Structure inherit for a section id against the raw (editable) child doc. */
function rawSectionStructureInherited(
  raw: LayoutDocument | undefined,
  canInherit: boolean,
  sectionId: string,
): boolean {
  if (!canInherit || !raw) return false
  // Live inherit only when this outline has a parent link (usually Base).
  const parent = typeof raw.inheritFrom === 'string' ? raw.inheritFrom.trim() : ''
  if (!parent) return false
  const child = raw.sections.find((s) => s.id === sectionId)
  if (!child) return true
  return child.inheritMode === 'inherit'
}

function rawSlotInherited(
  raw: LayoutDocument | undefined,
  sectionId: string,
  rowId: string,
  slotId: string,
): boolean {
  const section = raw?.sections.find((s) => s.id === sectionId)
  const row = section?.rows.find((r) => r.id === rowId)
  const slot = row?.slots.find((s) => s.id === slotId)
  return slot?.inheritMode === 'inherit'
}

type ModuleOption = {
  id: string
  name: string
  description: string
  builtin: boolean
  defaultWidth: number
}

type Props = {
  /** Resolved (merged) document for canvas display. */
  document: LayoutDocument
  /** Raw child document — inherit mode source of truth for edits. */
  rawDocument?: LayoutDocument
  /** Resolved parent outline when inheritFrom is set. */
  parentDocument?: LayoutDocument | null
  parentLayoutId?: string | null
  /** Other layouts in this skin. Section and particle cogs inherit from one of these. */
  inheritOutlines?: InheritOutlineOption[]
  source: 'database' | 'default-json'
  modules: ModuleOption[]
  /** Users → Groups options for slot accessTags multi-select. */
  groups: UserGroupOption[]
  /** Nav manager menu sets for Menu particle picker. */
  navMenus?: NavMenuOption[]
  /** Form definitions for Form particle picker (when Forms module is on). */
  formDefinitions?: FormDefinitionOption[]
  /** Site Settings → Modules → Forms product toggle. */
  formsModuleEnabled?: boolean
  primaryNavMenuId?: string
  contentLocales?: ContentLocaleOption[]
  layoutId: string
  layoutLabel: string
  /**
   * Outline-gated Inherit/Copy: false on skin Base, true on any other outline.
   * Not skin-gated — Base vs other outline only.
   */
  canInheritOutline?: boolean
  /** Developer-admin may edit particle JS on Block attributes. */
  isDeveloperAdmin?: boolean
}

const initialState: LayoutActionState = {}

function withOutlineId(fd: FormData, layoutId: string): FormData {
  fd.set('layoutId', layoutId)
  return fd
}


function ActionFeedback({ state }: { state: LayoutActionState }) {
  if (state.error) {
    return (
      <p className="admin-inline-error" role="alert">
        {state.error}
      </p>
    )
  }
  if (state.ok && state.message) {
    return (
      <p className="admin-inline-ok" role="status">
        {state.message}
      </p>
    )
  }
  return null
}

function ParticleConfigTab({
  sectionId,
  rowId,
  slot,
  navMenus,
  formDefinitions,
  formsModuleEnabled,
  primaryNavMenuId,
  isDeveloperAdmin,
  onSlotPatched,
}: {
  sectionId: string
  rowId: string
  slot: LayoutSlot
  navMenus: NavMenuOption[]
  formDefinitions: FormDefinitionOption[]
  formsModuleEnabled: boolean
  primaryNavMenuId: string
  isDeveloperAdmin?: boolean
  onSlotPatched?: (patch: Partial<LayoutSlot>) => void
}) {
  const attrs = (
    <ParticleAttributesEditor
      sectionId={sectionId}
      rowId={rowId}
      slot={slot}
      isDeveloperAdmin={isDeveloperAdmin}
      showCodeEditors={slot.moduleId !== 'custom'}
      onAttrsSaved={(next) =>
        onSlotPatched?.({
          htmlId: next.htmlId,
          cssClass: next.cssClass,
          particleCss: next.particleCss,
          particleJs: next.particleJs,
        } as Partial<LayoutSlot>)
      }
    />
  )

  return (
    <div className="gantry-particle-config-stack">
      {attrs}
      <ParticleEditorHost
        sectionId={sectionId}
        rowId={rowId}
        slot={slot}
        navMenus={navMenus}
        formDefinitions={formDefinitions}
        formsModuleEnabled={formsModuleEnabled}
        primaryNavMenuId={primaryNavMenuId}
        embedded
        onConfigSaved={(config) => onSlotPatched?.({ config })}
      />
    </div>
  )
}

function sortSections(sections: LayoutSection[]) {
  // User DnD order only — do not apply public footer-partition / semantic bands.
  return sortLayoutSectionsByOrder(sections)
}

function sortRows(rows: LayoutRow[]) {
  return [...rows].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id))
}

function sortSlots(slots: LayoutSlot[]) {
  return [...slots].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id))
}

/** Section / row / slot id topology — used to soft-merge server refreshes without remounting open cogs. */
function layoutStructureKey(sections: LayoutSection[]): string {
  return sortSections(sections)
    .map((section) => {
      const rows = sortRows(section.rows)
        .map((row) => `${row.id}:${sortSlots(row.slots).map((s) => s.id).join(',')}`)
        .join('+')
      return `${section.id}{${rows}}`
    })
    .join('|')
}

/**
 * When autosave revalidates the layout document, keep the same section/row/slot topology
 * and merge fields onto the existing tree. A wholesale replace remounts particle cogs mid-type.
 */
function mergeSectionsFromServer(prev: LayoutSection[], next: LayoutSection[]): LayoutSection[] {
  const sortedNext = sortSections(next)
  if (layoutStructureKey(prev) !== layoutStructureKey(sortedNext)) {
    return sortedNext
  }
  return sortSections(prev).map((prevSection) => {
    const serverSection = sortedNext.find((s) => s.id === prevSection.id)!
    return {
      ...prevSection,
      ...serverSection,
      rows: sortRows(prevSection.rows).map((prevRow) => {
        const serverRow = sortRows(serverSection.rows).find((r) => r.id === prevRow.id)!
        return {
          ...prevRow,
          ...serverRow,
          slots: sortSlots(prevRow.slots).map((prevSlot) => {
            const serverSlot = sortSlots(serverRow.slots).find((s) => s.id === prevSlot.id)!
            return { ...prevSlot, ...serverSlot }
          }),
        }
      }),
    }
  })
}

function ParticleBlock({
  sectionId,
  rowId,
  slot,
  modules,
  groups,
  navMenus,
  formDefinitions,
  formsModuleEnabled,
  primaryNavMenuId,
  isDeveloperAdmin,
  onSlotPatched,
  canInherit,
  particleInherited,
  sectionStructureInherited,
  inheritOutlines = [],
  parentLayoutId = '',
  sourceOutlineId = '',
}: {
  sectionId: string
  rowId: string
  slot: LayoutSlot
  modules: ModuleOption[]
  groups: UserGroupOption[]
  navMenus: NavMenuOption[]
  formDefinitions: FormDefinitionOption[]
  formsModuleEnabled: boolean
  primaryNavMenuId: string
  isDeveloperAdmin?: boolean
  onSlotPatched?: (patch: Partial<LayoutSlot>) => void
  canInherit: boolean
  particleInherited: boolean
  sectionStructureInherited: boolean
  inheritOutlines?: InheritOutlineOption[]
  parentLayoutId?: string
  /** Saved particle source layout. Empty uses the parent layout. */
  sourceOutlineId?: string
}) {
  const router = useRouter()
  const layoutId = useLayoutOutlineId()
  const { notifySaved, notifyError } = useAdminToast()
  const [pending, startTransition] = useTransition()
  const [flash, setFlash] = useState<LayoutActionState>({})
  const meta = modules.find((m) => m.id === slot.moduleId)
  const catalogName = meta?.name ?? slot.moduleId
  const displayName = slot.name?.trim() || catalogName
  const enabled = slot.enabled !== false
  const pctLabel = widthToPercentLabel(slot.width)
  const accessTags = resolveAccessTags({
    accessTags: slot.accessTags,
    accessLevel: slot.accessLevel,
  })
  const accessSummary =
    accessTags.length === 1 && accessTags[0] === 'public'
      ? null
      : accessTags.map((t) => (t.startsWith('group:') ? t.slice('group:'.length) : t)).join(', ')

  const persistAccessTags = useCallback(
    (next: string[]) => {
      const fd = withOutlineId(new FormData(), layoutId)
      fd.set('sectionId', sectionId)
      fd.set('rowId', rowId)
      fd.set('slotId', slot.id)
      fd.set('accessTags', JSON.stringify(next.length ? next : ['public']))
      startTransition(async () => {
        const result = await setSlotAccessTagsAction({}, fd)
        setFlash(result)
        router.refresh()
      })
    },
    [layoutId, rowId, router, sectionId, slot.id],
  )

  const persistName = useCallback(
    (nextRaw: string) => {
      const next = nextRaw.trim()
      const prev = (slot.name ?? '').trim()
      if (next === prev) return
      const fd = withOutlineId(new FormData(), layoutId)
      fd.set('sectionId', sectionId)
      fd.set('rowId', rowId)
      fd.set('slotId', slot.id)
      fd.set('name', next)
      startTransition(async () => {
        const result = await renameLayoutSlotAction({}, fd)
        setFlash(result)
        router.refresh()
      })
    },
    [layoutId, rowId, router, sectionId, slot.id, slot.name],
  )

  const toggleEnabled = useCallback(() => {
    if (sectionStructureInherited || pending) return
    const nextEnabled = !enabled
    onSlotPatched?.({ enabled: nextEnabled })
    const fd = withOutlineId(new FormData(), layoutId)
    fd.set('sectionId', sectionId)
    fd.set('rowId', rowId)
    fd.set('slotId', slot.id)
    startTransition(async () => {
      const result = await toggleSlotAction({}, fd)
      setFlash(result)
      if (result.ok) notifySaved(nextEnabled ? 'Particle on' : 'Particle off')
      else {
        onSlotPatched?.({ enabled })
        if (result.error) notifyError(result.error)
      }
      router.refresh()
    })
  }, [
    enabled,
    layoutId,
    notifyError,
    notifySaved,
    onSlotPatched,
    pending,
    rowId,
    router,
    sectionId,
    sectionStructureInherited,
    slot.id,
  ])

  return (
    <header className="gantry-slot-head">
        <div className="gantry-slot-title">
          <span
            className="gantry-slot-handle"
            aria-hidden="true"
            title="Drag this bar to move it"
          >
            ▣
          </span>
          <div className="gantry-slot-labels">
            <label className="gantry-inline-label gantry-slot-name-label">
              <span className="sr-only">Particle display name</span>
              <input
                key={`slot-name-${slot.id}-${slot.name ?? ''}`}
                type="text"
                className="gantry-inline-input gantry-slot-name-input"
                defaultValue={slot.name ?? ''}
                placeholder={catalogName}
                disabled={pending}
                draggable={false}
                title="Display name. Drag the whole bar to move it."
                aria-label={`Display name for ${catalogName}`}
                onBlur={(event) => persistName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    ;(event.target as HTMLInputElement).blur()
                  }
                }}
              />
            </label>
            <span className="gantry-slot-sub">
              {slot.moduleId}
              {!enabled ? ' · off' : ''}
              {accessSummary ? ` · ${accessSummary}` : ''}
              {' · drag bar to move'}
            </span>
          </div>
        </div>
        <div
          className="gantry-slot-end"
          onMouseDown={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <span className="gantry-slot-pct" title={`Width ${pctLabel} (min ${LAYOUT_WIDTH_MIN}%)`}>
            {pctLabel}
          </span>
          <div className="gantry-slot-actions">
            <button
              type="button"
              className={`gantry-slot-power${enabled ? '' : ' is-off'}`}
              aria-pressed={enabled}
              aria-label={enabled ? `Turn off ${displayName}` : `Turn on ${displayName}`}
              title={
                sectionStructureInherited
                  ? 'Section inherits structure. Copy the section before switching this particle.'
                  : enabled
                    ? 'Turn off. The particle stays here with its settings.'
                    : 'Turn on. Settings stay as they are.'
              }
              disabled={pending || sectionStructureInherited}
              onClick={toggleEnabled}
            >
              <svg
                className="gantry-slot-power-icon"
                viewBox="0 0 16 16"
                width="1em"
                height="1em"
                aria-hidden="true"
                focusable="false"
              >
                <path
                  d="M8 2.15v5.1"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
                <path
                  d="M5.05 3.55a5.15 5.15 0 1 0 5.9 0"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
            </button>
            <ParticleSettingsPopover
              title={`${displayName} settings`}
              dismissOnOutsideClick
              tabs={[
                {
                  id: 'config',
                  label: 'Config',
                  content: (
                    <ParticleConfigTab
                      sectionId={sectionId}
                      rowId={rowId}
                      slot={slot}
                      navMenus={navMenus}
                      formDefinitions={formDefinitions}
                      formsModuleEnabled={formsModuleEnabled}
                      primaryNavMenuId={primaryNavMenuId}
                      isDeveloperAdmin={isDeveloperAdmin}
                      onSlotPatched={onSlotPatched}
                    />
                  ),
                },
                {
                  id: 'access',
                  label: 'Access',
                  content: (
                    <AccessTagsField
                      className="gantry-slot-access-tags"
                      value={accessTags}
                      groups={groups}
                      disabled={pending || sectionStructureInherited || particleInherited}
                      onChange={persistAccessTags}
                    />
                  ),
                },
                ...(canInherit
                  ? [
                      {
                        id: 'inheritance',
                        label: 'Inheritance',
                        content: (
                          <div className="gantry-slot-inherit-panel">
                            {sectionStructureInherited ? (
                              <p className="settings-hint">
                                Section inherits structure from its layout. Copy or turn off
                                section inherit first to manage particle inherit.
                              </p>
                            ) : (
                              <InheritSourceControls
                                key={`${slot.id}:${sourceOutlineId || parentLayoutId}`}
                                outlines={inheritOutlines}
                                initialSourceId={sourceOutlineId || parentLayoutId}
                                disabled={pending}
                                inherited={particleInherited}
                                hint="Inherit keeps a live link to that layout’s particle. Copy snapshots it locally."
                                onSourceChange={(next) => {
                                  const fd = withOutlineId(new FormData(), layoutId)
                                  fd.set('sectionId', sectionId)
                                  fd.set('rowId', rowId)
                                  fd.set('slotId', slot.id)
                                  fd.set('sourceOutlineId', next)
                                  fd.set('sourceOnly', '1')
                                  startTransition(async () => {
                                    const result = await setSlotInheritModeAction({}, fd)
                                    setFlash(result)
                                    if (result.ok) notifySaved('Saved')
                                    else if (result.error) notifyError(result.error)
                                    router.refresh()
                                  })
                                }}
                                onInheritChange={(next, chosen) => {
                                  const fd = withOutlineId(new FormData(), layoutId)
                                  fd.set('sectionId', sectionId)
                                  fd.set('rowId', rowId)
                                  fd.set('slotId', slot.id)
                                  fd.set('sourceOutlineId', chosen)
                                  fd.set('inheritMode', next ? 'inherit' : 'local')
                                  startTransition(async () => {
                                    const result = await setSlotInheritModeAction({}, fd)
                                    setFlash(result)
                                    if (result.ok) notifySaved('Saved')
                                    else if (result.error) notifyError(result.error)
                                    router.refresh()
                                  })
                                }}
                                onCopy={(chosen) => {
                                  const fd = withOutlineId(new FormData(), layoutId)
                                  fd.set('sectionId', sectionId)
                                  fd.set('rowId', rowId)
                                  fd.set('slotId', slot.id)
                                  fd.set('sourceOutlineId', chosen)
                                  startTransition(async () => {
                                    const result = await copySlotFromParentAction({}, fd)
                                    setFlash(result)
                                    if (result.ok) notifySaved('Copied')
                                    else if (result.error) notifyError(result.error)
                                    router.refresh()
                                  })
                                }}
                              />
                            )}
                            <ActionFeedback state={flash} />
                          </div>
                        ),
                      },
                    ]
                  : []),
              ]}
            />
            <GantryBarRemoveButton
              label={`Remove ${displayName}`}
              confirmMessage={`Remove “${displayName}” from this layout?`}
              disabled={pending}
              onConfirm={() => {
                const fd = withOutlineId(new FormData(), layoutId)
                fd.set('sectionId', sectionId)
                fd.set('rowId', rowId)
                fd.set('slotId', slot.id)
                startTransition(async () => {
                  const result = await removeSlotAction({}, fd)
                  setFlash(result)
                  router.refresh()
                })
              }}
            />
          </div>
        </div>
      </header>
  )
}

function SectionCanvas({
  section,
  modules,
  groups,
  navMenus,
  formDefinitions,
  formsModuleEnabled,
  primaryNavMenuId,
  isDeveloperAdmin,
  canRemoveSection,
  hideContainer = false,
  drag,
  onSectionRemoved,
  canInherit,
  rawDocument,
  inheritOutlines = [],
  parentLayoutId = '',
}: {
  section: LayoutSection
  modules: ModuleOption[]
  groups: UserGroupOption[]
  navMenus: NavMenuOption[]
  formDefinitions: FormDefinitionOption[]
  formsModuleEnabled: boolean
  primaryNavMenuId: string
  isDeveloperAdmin?: boolean
  canRemoveSection: boolean
  /** Side-by-side row: container mode lives on the row container, not this section. */
  hideContainer?: boolean
  drag: SectionDragBind
  onSectionRemoved: (sectionId: string) => void
  canInherit: boolean
  rawDocument?: LayoutDocument
  inheritOutlines?: InheritOutlineOption[]
  parentLayoutId?: string
}) {
  const router = useRouter()
  const layoutId = useLayoutOutlineId()
  const [metaPending, startMetaSave] = useTransition()
  const [metaFlash, setMetaFlash] = useState<LayoutActionState>({})
  const { notifySaved, notifyError } = useAdminToast()
  const structureInherited = rawSectionStructureInherited(
    rawDocument,
    canInherit,
    section.id,
  )
  const rawSection = rawDocument?.sections.find((item) => item.id === section.id)
  const sectionSourceId =
    rawSection?.inheritFromOutlineId?.trim() || parentLayoutId || inheritOutlines[0]?.id || ''
  const [localRows, setLocalRows] = useState<LayoutRow[]>(() => sortRows(section.rows))
  const [rowOrderSource, setRowOrderSource] = useState(section)
  const [slotMap, setSlotMap] = useState<Record<string, LayoutSlot[]>>(() => {
    const map: Record<string, LayoutSlot[]> = {}
    for (const row of section.rows) map[row.id] = sortSlots(row.slots)
    return map
  })
  const [slotMapSource, setSlotMapSource] = useState(section)
  const [rowNotices, setRowNotices] = useState<Record<string, LayoutActionState>>({})

  const rows = localRows
  const [rowPending, startRowTransition] = useTransition()

  const persistAddEmptyRow = useCallback(() => {
    const fd = withOutlineId(new FormData(), layoutId)
    fd.set('sectionId', section.id)
    startRowTransition(async () => {
      await addLayoutRowAction({}, fd)
      router.refresh()
    })
  }, [layoutId, router, section.id])

  const rowRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const scheduleRowRefresh = useCallback(() => {
    if (rowRefreshTimerRef.current) clearTimeout(rowRefreshTimerRef.current)
    rowRefreshTimerRef.current = setTimeout(() => {
      rowRefreshTimerRef.current = null
      router.refresh()
    }, 500)
  }, [router])

  const persistRowOrder = useCallback(
    (ordered: LayoutRow[]) => {
      const fd = withOutlineId(new FormData(), layoutId)
      fd.set('sectionId', section.id)
      fd.set('orderJson', JSON.stringify(ordered.map((r) => r.id)))
      startRowTransition(async () => {
        const result = await reorderLayoutRowsAction({}, fd)
        if (result.error) notifyError(result.error)
        scheduleRowRefresh()
      })
    },
    [layoutId, notifyError, scheduleRowRefresh, section.id],
  )

  const persistRemoveEmptyRow = useCallback(
    (rowId: string) => {
      const fd = withOutlineId(new FormData(), layoutId)
      fd.set('sectionId', section.id)
      fd.set('rowId', rowId)
      startRowTransition(async () => {
        const result = await removeLayoutRowAction({}, fd)
        setRowNotices((prev) => ({ ...prev, [rowId]: result }))
        router.refresh()
      })
    },
    [layoutId, router, section.id],
  )

  const persistDrop = useCallback(
    (rowId: string, moduleId: string) => {
      const fd = withOutlineId(new FormData(), layoutId)
      fd.set('sectionId', section.id)
      fd.set('rowId', rowId)
      fd.set('moduleId', moduleId)
      startRowTransition(async () => {
        const result = await dropParticleIntoRowAction({}, fd)
        setRowNotices((prev) => ({ ...prev, [rowId]: result }))
        router.refresh()
      })
    },
    [layoutId, router, section.id],
  )

  const persistSlotOrder = useCallback(
    (rowId: string, ordered: LayoutSlot[]) => {
      const fd = withOutlineId(new FormData(), layoutId)
      fd.set('sectionId', section.id)
      fd.set('rowId', rowId)
      fd.set('orderJson', JSON.stringify(ordered.map((s) => s.id)))
      startRowTransition(async () => {
        await reorderRowSlotsAction({}, fd)
        scheduleRowRefresh()
      })
    },
    [layoutId, scheduleRowRefresh, section.id],
  )

  const persistMoveSlot = useCallback(
    (rowId: string, payload: CanvasItemDrag, index?: number) => {
      const fd = withOutlineId(new FormData(), layoutId)
      fd.set('sourceSectionId', payload.sectionId)
      fd.set('sourceRowId', payload.rowId)
      fd.set('slotId', payload.itemId)
      fd.set('targetSectionId', section.id)
      fd.set('targetRowId', rowId)
      if (index != null) fd.set('index', String(index))
      startRowTransition(async () => {
        const result = await moveSlotToRowAction({}, fd)
        if (result.error) setRowNotices((prev) => ({ ...prev, [rowId]: result }))
        scheduleRowRefresh()
      })
    },
    [layoutId, scheduleRowRefresh, section.id],
  )

  const persistResize = useCallback(
    (rowId: string, leftId: string, rightId: string, leftWidth: number, rightWidth: number) => {
      const fd = withOutlineId(new FormData(), layoutId)
      fd.set('sectionId', section.id)
      fd.set('rowId', rowId)
      fd.set('leftSlotId', leftId)
      fd.set('rightSlotId', rightId)
      fd.set('leftWidth', String(leftWidth))
      startRowTransition(async () => {
        const result = await resizeAdjacentSlotsAction({}, fd)
        setRowNotices((prev) => ({ ...prev, [rowId]: result }))
        setSlotMap((prev) => ({
          ...prev,
          [rowId]: (prev[rowId] ?? []).map((slot) => {
            if (slot.id === leftId) return { ...slot, width: leftWidth }
            if (slot.id === rightId) return { ...slot, width: rightWidth }
            return slot
          }),
        }))
        router.refresh()
      })
    },
    [layoutId, router, section.id],
  )

  /**
   * Particle stack (horizontal blue line): prefer instant local row reorder when
   * the dragged particle is alone in its row; otherwise persist via server action.
   */
  const handleParticleStack = useCallback(
    (payload: CanvasItemDrag, targetRowId: string, position: 'before' | 'after') => {
      const sameSection = payload.sectionId === section.id
      const sourceSlots = sameSection
        ? slotMap[payload.rowId] ??
          localRows.find((r) => r.id === payload.rowId)?.slots ??
          []
        : []
      const soloInSection = sameSection && sortSlots(sourceSlots).length === 1

      if (soloInSection) {
        const sorted = sortRows(localRows)
        const targetIndex = sorted.findIndex((r) => r.id === targetRowId)
        const fromIndex = sorted.findIndex((r) => r.id === payload.rowId)
        if (targetIndex < 0 || fromIndex < 0) return
        const destIndex = position === 'before' ? targetIndex : targetIndex + 1
        if (destIndex === fromIndex || destIndex === fromIndex + 1) return
        const moved = moveIdInOrder(sorted, payload.rowId, destIndex, (row) => row.id)
        const next = moved.map((row, index) => ({ ...row, order: index }))
        setLocalRows(next)
        persistRowOrder(next)
        return
      }

      const fd = withOutlineId(new FormData(), layoutId)
      fd.set('sourceSectionId', payload.sectionId)
      fd.set('sourceRowId', payload.rowId)
      fd.set('slotId', payload.itemId)
      fd.set('targetSectionId', section.id)
      fd.set('targetRowId', targetRowId)
      fd.set('position', position)
      startRowTransition(async () => {
        const result = await stackSlotAsRowAction({}, fd)
        if (result.error) notifyError(result.error)
        scheduleRowRefresh()
      })
    },
    [layoutId, localRows, notifyError, persistRowOrder, scheduleRowRefresh, section.id, slotMap],
  )

  // Soft-merge slot rows when the server section refreshes (autosave) — keep topology stable.
  if (section !== slotMapSource) {
    setSlotMapSource(section)
    setSlotMap((prev) => {
      const map: Record<string, LayoutSlot[]> = {}
      for (const row of section.rows) {
        const serverSlots = sortSlots(row.slots)
        const local = prev[row.id]
        if (
          local &&
          local.length === serverSlots.length &&
          local.every((slot, index) => slot.id === serverSlots[index]!.id)
        ) {
          map[row.id] = local.map((slot, index) => ({ ...slot, ...serverSlots[index]! }))
        } else {
          map[row.id] = serverSlots
        }
      }
      return map
    })
  }

  // Soft-merge row order: keep local order when id set matches; otherwise take server order.
  if (section !== rowOrderSource) {
    setRowOrderSource(section)
    setLocalRows((prev) => {
      const server = sortRows(section.rows)
      if (
        prev.length === server.length &&
        prev.every((row, index) => row.id === server[index]!.id)
      ) {
        return prev.map((row, index) => ({ ...row, ...server[index]! }))
      }
      const prevById = new Map(prev.map((row) => [row.id, row]))
      if (
        prev.length === server.length &&
        server.every((row) => prevById.has(row.id))
      ) {
        // Same rows, possibly reordered on server — prefer local order until refresh settles.
        return prev.map((row) => {
          const next = server.find((s) => s.id === row.id)!
          return { ...row, ...next }
        })
      }
      return server
    })
  }


  const persistSectionMeta = useCallback(
    (fields: {
      label?: string
      htmlId?: string
      cssClass?: string
      containerMode?: 'full' | 'boxed'
      width?: number
      backgroundColor?: string
      textColor?: string
      padding?: string
      margin?: string
    }) => {
      const fd = withOutlineId(new FormData(), layoutId)
      fd.set('sectionId', section.id)
      let changed = false
      if (fields.label !== undefined) {
        const next = fields.label.trim()
        if (!next) {
          // Revert empty label in the uncontrolled input via remount key on refresh/no-op.
          return
        }
        if (next !== section.label) {
          fd.set('label', next)
          changed = true
        }
      }
      if (fields.htmlId !== undefined) {
        const next = fields.htmlId.trim()
        const prev = (section.htmlId ?? '').trim()
        if (next !== prev) {
          fd.set('htmlId', next)
          changed = true
        }
      }
      if (fields.cssClass !== undefined) {
        const next = fields.cssClass.trim()
        const prev = (section.cssClass ?? '').trim()
        if (next !== prev) {
          fd.set('cssClass', next)
          changed = true
        }
      }
      if (fields.containerMode !== undefined) {
        const prev = section.containerMode ?? 'full'
        if (fields.containerMode !== prev) {
          fd.set('containerMode', fields.containerMode)
          changed = true
        }
      }
      if (fields.width !== undefined) {
        const next = clampGridWidth(fields.width, LAYOUT_WIDTH_FULL)
        const prev = clampGridWidth(section.width ?? LAYOUT_WIDTH_FULL, LAYOUT_WIDTH_FULL)
        if (next !== prev) {
          fd.set('width', String(next))
          changed = true
        }
      }
      if (fields.backgroundColor !== undefined) {
        const next = fields.backgroundColor.trim()
        const prev = (section.styles?.backgroundColor ?? '').trim()
        if (next !== prev) {
          fd.set('backgroundColor', next)
          changed = true
        }
      }
      if (fields.textColor !== undefined) {
        const next = fields.textColor.trim()
        const prev = (section.styles?.textColor ?? '').trim()
        if (next !== prev) {
          fd.set('textColor', next)
          changed = true
        }
      }
      if (fields.padding !== undefined) {
        const next = fields.padding.trim()
        const prev = (section.styles?.padding ?? '').trim()
        if (next !== prev) {
          fd.set('padding', next)
          changed = true
        }
      }
      if (fields.margin !== undefined) {
        const next = fields.margin.trim()
        const prev = (section.styles?.margin ?? '').trim()
        if (next !== prev) {
          fd.set('margin', next)
          changed = true
        }
      }
      if (!changed) return
      startMetaSave(async () => {
        const result = await updateLayoutSectionMetaAction({}, fd)
        setMetaFlash(result)
        if (result.ok) notifySaved('Saved')
        else if (result.error) notifyError(result.error)
        router.refresh()
      })
    },
    [
      layoutId,
      notifyError,
      notifySaved,
      router,
      section.containerMode,
      section.cssClass,
      section.htmlId,
      section.id,
      section.label,
      section.width,
      section.styles?.backgroundColor,
      section.styles?.textColor,
      section.styles?.padding,
      section.styles?.margin,
    ],
  )

  const sectionWidth = clampGridWidth(section.width ?? LAYOUT_WIDTH_FULL, LAYOUT_WIDTH_FULL)
  const settingsLocked = metaPending || structureInherited
  const canvasRows: CanvasRowModel[] = rows.map((row) => ({
    id: row.id,
    items: sortSlots(slotMap[row.id] ?? row.slots).map((slot) => ({
      id: slot.id,
      width: slot.width,
    })),
  }))

  return (
    <CanvasSectionFrame
      sectionId={section.id}
      label={section.label}
      width={sectionWidth}
      className={structureInherited ? 'sf-inherited-muted' : ''}
      drag={drag}
      labelDisabled={metaPending || structureInherited}
      labelRequired
      onLabelBlur={(next) => persistSectionMeta({ label: next })}
      onWidthBlur={(next) => persistSectionMeta({ width: next })}
      identityStart={
        structureInherited ? (
          <span className="gantry-inherit-badge" title="Structure inherited from parent outline">
            Inherited
          </span>
        ) : null
      }
      headEnd={
        <>
          <details className="gantry-section-settings">
            <summary
              className="gantry-section-icon-btn"
              title="Section settings"
              aria-label="Section settings"
            >
              ⚙
            </summary>
            <div className="gantry-section-toolbar">
              {canInherit ? (
                <div className="gantry-section-inherit-block">
                  <InheritSourceControls
                    key={`${section.id}:${sectionSourceId}`}
                    inline
                    outlines={inheritOutlines}
                    initialSourceId={sectionSourceId}
                    inherited={structureInherited}
                    disabled={metaPending}
                    copyLabel="Copy section from the chosen layout"
                    copyConfirmTitle={
                      structureInherited
                        ? 'Copy this section from the chosen layout?'
                        : 'Replace this section from the chosen layout?'
                    }
                    copyConfirmMessage="Container, colors, spacing, HTML id, CSS classes, and the particles inside this section are included."
                    hint="Inherit keeps this section live with the chosen layout. Copy snapshots its settings and particles here."
                    onSourceChange={(next) => {
                      const fd = withOutlineId(new FormData(), layoutId)
                      fd.set('sectionId', section.id)
                      fd.set('sourceOutlineId', next)
                      fd.set('sourceOnly', '1')
                      startMetaSave(async () => {
                        const result = await setSectionInheritModeAction({}, fd)
                        setMetaFlash(result)
                        if (result.ok) notifySaved('Saved')
                        else if (result.error) notifyError(result.error)
                        router.refresh()
                      })
                    }}
                    onInheritChange={(next, chosen) => {
                      const fd = withOutlineId(new FormData(), layoutId)
                      fd.set('sectionId', section.id)
                      fd.set('sourceOutlineId', chosen)
                      fd.set('inheritMode', next ? 'inherit' : 'local')
                      startMetaSave(async () => {
                        const result = await setSectionInheritModeAction({}, fd)
                        setMetaFlash(result)
                        if (result.ok) notifySaved('Saved')
                        else if (result.error) notifyError(result.error)
                        router.refresh()
                      })
                    }}
                    onCopy={(chosen) => {
                      const fd = withOutlineId(new FormData(), layoutId)
                      fd.set('sectionId', section.id)
                      fd.set('sourceOutlineId', chosen)
                      startMetaSave(async () => {
                        const result = await copySectionFromParentAction({}, fd)
                        setMetaFlash(result)
                        if (result.ok) notifySaved('Copied')
                        else if (result.error) notifyError(result.error)
                        router.refresh()
                      })
                    }}
                  />
                </div>
              ) : null}
              {hideContainer ? null : (
              <label className="gantry-inline-label gantry-section-container-label">
                <span className="gantry-field-hint">Container</span>
                <select
                  key={`section-container-${section.id}-${section.containerMode ?? 'unset'}`}
                  className="gantry-inline-input gantry-section-container-select"
                  defaultValue={section.containerMode ?? ''}
                  disabled={settingsLocked}
                  title={
                    structureInherited
                      ? 'Inherited from the parent outline. Copy the section to edit.'
                      : 'Section owns container width (boxed uses outline --sf-container-max).'
                  }
                  aria-label="Section container width"
                  onChange={(event) => {
                    const raw = event.target.value
                    const next = raw === 'boxed' ? 'boxed' : raw === 'full' ? 'full' : undefined
                    if (!next) return
                    persistSectionMeta({ containerMode: next })
                  }}
                >
                  <option value="" disabled>
                    {section.containerMode ? '—' : 'Page default'}
                  </option>
                  <option value="full">Full width</option>
                  <option value="boxed">Boxed width</option>
                </select>
              </label>
              )}
              <div className="gantry-section-styles" role="group" aria-label="Section styles">
                <label className="gantry-inline-label gantry-section-color-label">
                  <span className="gantry-field-hint">Background</span>
                  <span className="gantry-color-field">
                    <input
                      key={`section-bg-swatch-${section.id}-${section.styles?.backgroundColor ?? ''}`}
                      type="color"
                      className="gantry-color-swatch"
                      value={cssColorToColorInputValue(section.styles?.backgroundColor)}
                      disabled={settingsLocked}
                      title="Section background color"
                      aria-label="Section background color picker"
                      onChange={(event) =>
                        persistSectionMeta({ backgroundColor: event.target.value })
                      }
                    />
                    <input
                      key={`section-bg-hex-${section.id}-${section.styles?.backgroundColor ?? ''}`}
                      type="text"
                      className="gantry-inline-input gantry-section-color-input"
                      defaultValue={section.styles?.backgroundColor ?? ''}
                      disabled={settingsLocked}
                      placeholder="#18191c"
                      spellCheck={false}
                      autoComplete="off"
                      title="Hex background (empty = inherit). Image/overlay on Styles."
                      aria-label="Section background hex"
                      onBlur={(event) =>
                        persistSectionMeta({ backgroundColor: event.target.value })
                      }
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          ;(event.target as HTMLInputElement).blur()
                        }
                      }}
                    />
                  </span>
                </label>
                <label className="gantry-inline-label gantry-section-color-label">
                  <span className="gantry-field-hint">Text</span>
                  <span className="gantry-color-field">
                    <input
                      key={`section-text-swatch-${section.id}-${section.styles?.textColor ?? ''}`}
                      type="color"
                      className="gantry-color-swatch"
                      value={cssColorToColorInputValue(section.styles?.textColor)}
                      disabled={settingsLocked}
                      title="Section text color"
                      aria-label="Section text color picker"
                      onChange={(event) => persistSectionMeta({ textColor: event.target.value })}
                    />
                    <input
                      key={`section-text-hex-${section.id}-${section.styles?.textColor ?? ''}`}
                      type="text"
                      className="gantry-inline-input gantry-section-color-input"
                      defaultValue={section.styles?.textColor ?? ''}
                      disabled={settingsLocked}
                      placeholder="#ffffff"
                      spellCheck={false}
                      autoComplete="off"
                      title="Hex text color (empty = inherit)"
                      aria-label="Section text hex"
                      onBlur={(event) => persistSectionMeta({ textColor: event.target.value })}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          ;(event.target as HTMLInputElement).blur()
                        }
                      }}
                    />
                  </span>
                </label>
              </div>
              <div className="gantry-section-box-spacing-group" role="group" aria-label="Section spacing">
                <SectionBoxSpacingFields
                  key={`section-padding-${section.id}-${section.styles?.padding ?? ''}`}
                  fieldKey="padding"
                  label="Padding"
                  value={section.styles?.padding}
                  disabled={settingsLocked}
                  onCommit={(css) => persistSectionMeta({ padding: css })}
                />
                <SectionBoxSpacingFields
                  key={`section-margin-${section.id}-${section.styles?.margin ?? ''}`}
                  fieldKey="margin"
                  label="Margin"
                  value={section.styles?.margin}
                  allowNegative
                  disabled={settingsLocked}
                  onCommit={(css) => persistSectionMeta({ margin: css })}
                />
              </div>
              <label className="gantry-inline-label gantry-section-id-label">
                <span className="gantry-field-hint">HTML id</span>
                <input
                  key={`section-htmlid-${section.id}-${section.htmlId ?? ''}`}
                  type="text"
                  className="gantry-inline-input gantry-section-id-input"
                  defaultValue={section.htmlId ?? ''}
                  disabled={settingsLocked}
                  placeholder="e.g. g-navigation"
                  spellCheck={false}
                  autoComplete="off"
                  title="Public HTML id on the section wrapper (bare name, no # — Sticky / Headroom Target type: HTML id)"
                  aria-label="Section HTML id"
                  onBlur={(event) => persistSectionMeta({ htmlId: event.target.value })}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      ;(event.target as HTMLInputElement).blur()
                    }
                  }}
                />
              </label>
              <label className="gantry-inline-label gantry-section-class-label">
                <span className="gantry-field-hint">CSS classes</span>
                <input
                  key={`section-class-${section.id}-${section.cssClass ?? ''}`}
                  type="text"
                  className="gantry-inline-input gantry-section-class-input"
                  defaultValue={section.cssClass ?? ''}
                  disabled={settingsLocked}
                  placeholder="e.g. dark-header"
                  title="Space-separated CSS classes on the public section wrapper"
                  aria-label="Section CSS classes"
                  onBlur={(event) => persistSectionMeta({ cssClass: event.target.value })}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      ;(event.target as HTMLInputElement).blur()
                    }
                  }}
                />
              </label>
              <code className="layout-id" title="Stable layout section id (data-sf-section)">
                {section.id}
              </code>
            </div>
          </details>
          {canRemoveSection ? (
            <GantryBarRemoveButton
              label={`Remove section ${section.label}`}
              confirmTitle={`Remove section “${section.label}”?`}
              confirmMessage="WARNING: Everything inside this section (all rows and particles) will be permanently lost."
              disabled={metaPending}
              onConfirm={() => {
                const fd = withOutlineId(new FormData(), layoutId)
                fd.set('sectionId', section.id)
                startMetaSave(async () => {
                  const result = await removeLayoutSectionAction({}, fd)
                  setMetaFlash(result)
                  if (result.error) {
                    notifyError(result.error)
                    return
                  }
                  onSectionRemoved(section.id)
                  router.refresh()
                })
              }}
            />
          ) : null}
        </>
      }
      afterHead={<ActionFeedback state={metaFlash} />}
    >
      <CanvasRows
        sectionId={section.id}
        rows={canvasRows}
        paletteMimes={[DND_LAYOUT_PARTICLE]}
        rowsLocked={structureInherited}
        addRowDisabled={rowPending}
        emptyMetaLabel="Empty row · drop particles here · drag empty zone to reorder"
        emptyZoneLabel="Drop particles here… · drag to reorder row"
        resizeLabel="Resize particles"
        emptyMessage={
          <p className="layout-muted">Open + row to drop particles, or drag onto a new empty row.</p>
        }
        rowsLockedNotice={
          <p className="settings-hint gantry-section-inherit-hint">
            Structure inherited from the parent outline — settings and particles are read-only here.
            Open the section cog to turn Inherit off or Copy them into this outline.
          </p>
        }
        renderAfterRow={(rowId) => <ActionFeedback state={rowNotices[rowId] ?? {}} />}
        renderItem={(item, ctx) => {
          const slot = sortSlots(slotMap[ctx.rowId] ?? []).find((s) => s.id === item.id)
          if (!slot) return null
          return (
            <ParticleBlock
              sectionId={section.id}
              rowId={ctx.rowId}
              slot={slot}
              modules={modules}
              groups={groups}
              navMenus={navMenus}
              formDefinitions={formDefinitions}
              formsModuleEnabled={formsModuleEnabled}
              primaryNavMenuId={primaryNavMenuId}
              isDeveloperAdmin={isDeveloperAdmin}
              onSlotPatched={(patch) => {
                setSlotMap((prev) => ({
                  ...prev,
                  [ctx.rowId]: (prev[ctx.rowId] ?? []).map((s) => {
                    if (s.id !== slot.id) return s
                    const next = { ...s, ...patch }
                    if ('htmlId' in patch && !patch.htmlId) delete next.htmlId
                    if ('cssClass' in patch && !patch.cssClass) delete next.cssClass
                    if ('particleCss' in patch && !patch.particleCss) delete next.particleCss
                    if ('particleJs' in patch && !patch.particleJs) delete next.particleJs
                    return next
                  }),
                }))
              }}
              canInherit={canInherit}
              particleInherited={rawSlotInherited(rawDocument, section.id, ctx.rowId, slot.id)}
              sectionStructureInherited={structureInherited}
              inheritOutlines={inheritOutlines}
              parentLayoutId={parentLayoutId}
              sourceOutlineId={
                rawDocument?.sections
                  .find((item) => item.id === section.id)
                  ?.rows.find((row) => row.id === ctx.rowId)
                  ?.slots.find((item) => item.id === slot.id)?.inheritFromOutlineId || ''
              }
            />
          )
        }}
        itemClassName={(_item, ctx) =>
          rawSlotInherited(rawDocument, section.id, ctx.rowId, _item.id) || structureInherited
            ? 'sf-inherited-muted'
            : ''
        }
        itemDataAttrs={(item, ctx) => {
          const slot = (slotMap[ctx.rowId] ?? []).find((s) => s.id === item.id)
          return { 'data-enabled': slot?.enabled !== false ? 'true' : 'false' }
        }}
        itemTitle={(item, ctx) => {
          const slot = (slotMap[ctx.rowId] ?? []).find((s) => s.id === item.id)
          const catalog =
            modules.find((m) => m.id === slot?.moduleId)?.name ?? slot?.moduleId ?? 'particle'
          const name = slot?.name?.trim() || catalog
          return `Drag ${name} to move — blue line shows where it will land`
        }}
        onPaletteDrop={(_mime, value, rowId) => persistDrop(rowId, value)}
        onReorderItems={(rowId, orderedIds) => {
          const current = sortSlots(slotMap[rowId] ?? [])
          const byId = new Map(current.map((slot) => [slot.id, slot]))
          const next = orderedIds.flatMap((id, index) => {
            const slot = byId.get(id)
            return slot ? [{ ...slot, order: index }] : []
          })
          setSlotMap((prev) => ({ ...prev, [rowId]: next }))
          persistSlotOrder(rowId, next)
        }}
        onMoveItem={(source, rowId, index) => persistMoveSlot(rowId, source, index)}
        onStackItem={(source, rowId, position) => handleParticleStack(source, rowId, position)}
        onReorderRows={(orderedIds) => {
          const byId = new Map(rows.map((row) => [row.id, row]))
          const next = orderedIds.flatMap((id, index) => {
            const row = byId.get(id)
            return row ? [{ ...row, order: index }] : []
          })
          setLocalRows(next)
          persistRowOrder(next)
        }}
        onResize={(rowId, leftId, rightId, leftWidth, rightWidth, commit) => {
          setSlotMap((prev) => ({
            ...prev,
            [rowId]: (prev[rowId] ?? []).map((slot) => {
              if (slot.id === leftId) return { ...slot, width: leftWidth }
              if (slot.id === rightId) return { ...slot, width: rightWidth }
              return slot
            }),
          }))
          if (commit) persistResize(rowId, leftId, rightId, leftWidth, rightWidth)
        }}
        onAddEmptyRow={persistAddEmptyRow}
        onRemoveEmptyRow={persistRemoveEmptyRow}
      />
    </CanvasSectionFrame>
  )
}

/**
 * Gantry Layout Manager–style canvas:
 * 1) Create section → 2) + row opens an empty drop zone → drag particles in →
 * 3) Drop another beside it and resize by % → drag particle to reorder in-row or move →
 * 4) Drag the blue row bar to reorder vertically (stacked particle order) →
 * sections reorder via drag handle. Empty rows are opt-in (+ row / − row), not always-on.
 */
export function LayoutEditor({
  document,
  rawDocument,
  parentDocument: _parentDocument = null,
  parentLayoutId = null,
  inheritOutlines = [],
  source,
  modules,
  groups,
  navMenus = [],
  formDefinitions = [],
  formsModuleEnabled = true,
  primaryNavMenuId = 'main',
  contentLocales = [],
  layoutId,
  layoutLabel,
  canInheritOutline,
  isDeveloperAdmin = false,
}: Props) {
  const router = useRouter()
  const outlineId = layoutId
  // Prefer explicit Base vs other outline gate from the server; fall back to inheritFrom.
  const canInherit =
    typeof canInheritOutline === 'boolean'
      ? canInheritOutline
      : Boolean(
          rawDocument?.inheritFrom &&
            String(rawDocument.inheritFrom).trim() &&
            String(rawDocument.inheritFrom).trim() !== layoutId,
        )
  const [sectionPendingSave, startSectionSave] = useTransition()
  // Deferred revalidatePath does not repaint this canvas, so refresh after a successful save.
  const [sectionState, sectionAction, sectionPending] = useActionState(
    async (prev: LayoutActionState, formData: FormData) => {
      const result = await addLayoutSectionAction(prev, formData)
      if (result.ok) router.refresh()
      return result
    },
    initialState,
  )
  const [resetState, resetAction, resetPending] = useActionState(
    async (prev: LayoutActionState, formData: FormData) => {
      const result = await resetLayoutToDefaultAction(prev, formData)
      if (result.ok) router.refresh()
      return result
    },
    initialState,
  )
  const [reorderFlash, setReorderFlash] = useState<LayoutActionState>({})
  const [draggingParticleId, setDraggingParticleId] = useState<string | null>(null)
  useCanvasDragAutoScroll(draggingParticleId != null)

  const [sectionList, setSectionList] = useState(() => sortSections(document.sections))
  const [sectionListSource, setSectionListSource] = useState(document.sections)
  const [rowContainers, setRowContainers] = useState<LayoutRowContainer[]>(
    () => document.rowContainers ?? [],
  )
  const [rowContainerSource, setRowContainerSource] = useState(document.rowContainers)

  // Soft-merge when the server layout document refreshes (particle autosave revalidate).
  if (document.sections !== sectionListSource) {
    setSectionListSource(document.sections)
    setSectionList((prev) => mergeSectionsFromServer(prev, document.sections))
  }
  if (document.rowContainers !== rowContainerSource) {
    setRowContainerSource(document.rowContainers)
    setRowContainers(document.rowContainers ?? [])
  }

  const persistSectionOrder = useCallback(
    (ordered: LayoutSection[], widthOverrides?: Record<string, number>) => {
      const fd = withOutlineId(new FormData(), outlineId)
      fd.set('orderJson', JSON.stringify(ordered.map((s) => s.id)))
      if (widthOverrides && Object.keys(widthOverrides).length > 0) {
        fd.set('widthsJson', JSON.stringify(widthOverrides))
      }
      startSectionSave(async () => {
        const result = await reorderLayoutSectionsAction({}, fd)
        setReorderFlash(result)
        router.refresh()
      })
    },
    [outlineId, router],
  )

  const handleSectionDrop = useCallback(
    (
      movingId: string,
      targetSectionId: string,
      position: 'before' | 'after',
      placeBeside: boolean,
    ) => {
      if (!movingId || movingId === targetSectionId) return
      const without = sectionList.filter((s) => s.id !== movingId)
      const moving = sectionList.find((s) => s.id === movingId)
      if (!moving) return
      const targetIndex = without.findIndex((s) => s.id === targetSectionId)
      if (targetIndex < 0) return
      const insertAt = position === 'before' ? targetIndex : targetIndex + 1
      let next = [...without.slice(0, insertAt), moving, ...without.slice(insertAt)].map(
        (section, index) => ({ ...section, order: index }),
      )
      let widthOverrides: Record<string, number> | undefined
      if (placeBeside) {
        const target = next.find((s) => s.id === targetSectionId)
        const mover = next.find((s) => s.id === movingId)
        const paired = pairMosaicSectionWidths(mover?.width, target?.width)
        if (paired) {
          const [moverW, targetW] = paired
          widthOverrides = { [movingId]: moverW, [targetSectionId]: targetW }
          next = next.map((section) => {
            if (section.id === movingId) return { ...section, width: moverW }
            if (section.id === targetSectionId) return { ...section, width: targetW }
            return section
          })
        }
      }
      setSectionList(next)
      setRowContainers(
        (prev) => syncRowContainers(next, prev, { createMissing: true, layoutKey: outlineId }) ?? [],
      )
      persistSectionOrder(next, widthOverrides)
    },
    [outlineId, persistSectionOrder, sectionList],
  )

  const sectionDrag = useCanvasSectionListDrag(handleSectionDrop)
  const sectionLines = packSectionsIntoLines(sectionList)
  const ensureKey = sectionLines
    .filter((line) => line.sections.length > 1)
    .map((line) => line.sections.map((section) => section.id).join(','))
    .join('|')
  const missingRowContainer = sectionLines.some((line) => {
    if (line.sections.length < 2) return false
    return !rowContainerForSections(
      rowContainers,
      line.sections.map((section) => section.id),
    )
  })
  const ensuredKeyRef = useRef('')
  const [, startEnsure] = useTransition()
  useEffect(() => {
    if (!missingRowContainer || sectionPendingSave) return
    if (ensuredKeyRef.current === ensureKey) return
    ensuredKeyRef.current = ensureKey
    const fd = withOutlineId(new FormData(), outlineId)
    startEnsure(async () => {
      const result = await ensureLayoutRowContainersAction({}, fd)
      if (result.ok) router.refresh()
    })
  }, [ensureKey, missingRowContainer, outlineId, router, sectionPendingSave])

  useEffect(() => {
    const page = window.document
    const onClick = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Node)) return
      const insideNestedOverlay =
        target instanceof Element && Boolean(target.closest(SETTINGS_NESTED_OVERLAY_SELECTOR))
      const open = page.querySelectorAll<HTMLDetailsElement>(
        'details.gantry-section-settings[open]',
      )
      for (const details of open) {
        if (
          cogOutsideClickDismisses({
            insidePopup: details.contains(target),
            insideTrigger: false,
            insideNestedOverlay,
          })
        ) {
          details.open = false
        }
      }
    }
    page.addEventListener('click', onClick)
    return () => page.removeEventListener('click', onClick)
  }, [])

  return (
    <ContentLocalesProvider locales={contentLocales}>
    <div className="gantry-editor">
      <p className="layout-source">
        Source:{' '}
        <strong>{source === 'database' ? 'Database (sf_layouts)' : 'Default JSON fallback'}</strong>
        {' · outline '}
        <strong>{layoutLabel}</strong> (<code>{layoutId}</code>)
        {source === 'default-json' ? ' — first drop/save writes to Postgres.' : null}{' '}
        UX matches{' '}
        <a
          href="https://docs.gantry.org/gantry5/configure/layout-manager"
          target="_blank"
          rel="noreferrer"
        >
          Gantry Layout Manager
        </a>
        : drag <strong>⋮⋮</strong> above/below to reorder, left/right to place beside — two or more
        sections on one line get their own numbered container ·
        section → row → drag particles · resize by % (1% steps, min 5%).
      </p>

      <div className="gantry-workspace">
        <aside className="gantry-palette" aria-label="Available particles">
          <h3>Particles</h3>
          <ul className="gantry-palette-list">
            {modules.map((mod) => (
              <li key={mod.id}>
                <div
                  className={
                    draggingParticleId === mod.id
                      ? 'gantry-palette-item is-dragging'
                      : 'gantry-palette-item'
                  }
                  draggable
                  title={mod.description || mod.id}
                  onDragStart={(event) => {
                    event.dataTransfer.setData(DND_LAYOUT_PARTICLE, mod.id)
                    event.dataTransfer.setData('text/plain', mod.id)
                    event.dataTransfer.effectAllowed = 'copy'
                    setDraggingParticleId(mod.id)
                  }}
                  onDragEnd={() => setDraggingParticleId(null)}
                >
                  <span className="gantry-palette-icon" aria-hidden="true">
                    ▣
                  </span>
                  <span className="gantry-palette-labels">
                    <strong>{mod.name}</strong>
                    <span className="gantry-palette-key">{mod.id}</span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </aside>

        <div className="gantry-canvas" aria-label="Layout canvas">
          <div className="gantry-canvas-toolbar">
            <form action={sectionAction} className="layout-inline-form gantry-toolbar-create">
              <LayoutIdField />
              <input type="text" name="label" placeholder="New section name" required />
              <div className="gantry-section-create" role="group" aria-label="Add section">
                <button
                  type="submit"
                  className="gantry-section-create-submit"
                  disabled={sectionPending}
                >
                  {sectionPending ? (
                    'Adding…'
                  ) : (
                    <>
                      <span className="gantry-section-create-plus" aria-hidden="true">
                        +
                      </span>
                      <span>Section</span>
                    </>
                  )}
                </button>
                <label className="gantry-section-create-width">
                  <span className="sr-only">Width %</span>
                  <input
                    type="number"
                    name="width"
                    defaultValue={LAYOUT_WIDTH_FULL}
                    min={LAYOUT_WIDTH_MIN}
                    max={LAYOUT_WIDTH_FULL}
                    step={5}
                    aria-label="New section width percent"
                    title="Percent width for the new section (5–100)"
                    disabled={sectionPending}
                  />
                  <span aria-hidden="true">%</span>
                </label>
              </div>
            </form>
            <div className="gantry-canvas-toolbar-end">
              <div className="gantry-canvas-toolbar-primary">
                <Link
                  href={
                    outlineId && outlineId !== 'default'
                      ? `/admin/assigned-menu?outline=${encodeURIComponent(outlineId)}`
                      : '/admin/assigned-menu'
                  }
                  className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                  title="Assigned Menu — toggle which menu items use this outline"
                >
                  <span aria-hidden="true">⧉</span> Assigned Menu
                </Link>
                <Link
                  href="/admin/outlines"
                  className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                  title="Load / manage outlines"
                >
                  <span aria-hidden="true">⎇</span> Load
                </Link>
                <form action={resetAction} className="gantry-toolbar-clear-form">
                  <LayoutIdField />
                  <button
                    type="submit"
                    className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                    disabled={resetPending}
                    title="Reset outline to default layout"
                  >
                    <span aria-hidden="true">🗑</span>
                    {resetPending ? 'Clearing…' : 'Clear'}
                    <span aria-hidden="true" className="gantry-toolbar-caret">
                      ▾
                    </span>
                  </button>
                </form>
                <button
                  type="button"
                  className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                  title="Layout already saves on change — refresh the canvas"
                  onClick={() => router.refresh()}
                >
                  <span aria-hidden="true">↻</span> Refresh
                </button>
              </div>
              <div className="gantry-canvas-toolbar-history" role="group" aria-label="History">
                <button
                  type="button"
                  className="gantry-toolbar-btn gantry-toolbar-btn-quiet"
                  disabled
                  title="Undo (coming soon)"
                >
                  <span aria-hidden="true">↶</span> Undo
                </button>
                <button
                  type="button"
                  className="gantry-toolbar-btn gantry-toolbar-btn-quiet"
                  disabled
                  title="Redo (coming soon)"
                >
                  Redo <span aria-hidden="true">↷</span>
                </button>
              </div>
            </div>
          </div>
          <ActionFeedback state={sectionState} />
          <ActionFeedback state={resetState} />
          <ActionFeedback state={reorderFlash} />
          {sectionPendingSave ? <p className="layout-muted">Saving section order…</p> : null}

          {sectionList.length === 0 ? (
            <p className="admin-empty">No sections yet — create one to start.</p>
          ) : (
            <ol className="gantry-sections">
              {sectionLines.map((line) => {
                const paint = (section: LayoutSection, hideContainer: boolean) => (
                  <SectionCanvas
                    key={section.id}
                    section={section}
                    modules={modules}
                    groups={groups}
                    navMenus={navMenus}
                    formDefinitions={formDefinitions}
                    formsModuleEnabled={formsModuleEnabled}
                    primaryNavMenuId={primaryNavMenuId}
                    isDeveloperAdmin={isDeveloperAdmin}
                    canRemoveSection={sectionList.length > 1}
                    hideContainer={hideContainer}
                    drag={sectionDrag.bind(section.id)}
                    onSectionRemoved={(sectionId) => {
                      const next = sectionList
                        .filter((item) => item.id !== sectionId)
                        .map((item, index) => ({ ...item, order: index }))
                      setSectionList(next)
                      setRowContainers(
                        (prev) =>
                          syncRowContainers(next, prev, { createMissing: true, layoutKey: outlineId }) ??
                          [],
                      )
                    }}
                    canInherit={canInherit}
                    rawDocument={rawDocument}
                    inheritOutlines={inheritOutlines}
                    parentLayoutId={parentLayoutId ?? ''}
                  />
                )
                if (line.sections.length < 2) return paint(line.sections[0]!, false)
                const ids = line.sections.map((section) => section.id)
                const container = rowContainerForSections(rowContainers, ids)
                return (
                  <li
                    key={container?.id ?? `row-${ids.join('-')}`}
                    className="gantry-row-container"
                    data-sf-width="100"
                  >
                    <RowContainerFrame
                      sectionIds={ids}
                      container={container}
                      sections={line.sections}
                    />
                    <ol className="gantry-sections">
                      {line.sections.map((section) => paint(section, true))}
                    </ol>
                  </li>
                )
              })}
            </ol>
          )}
        </div>
      </div>

      <details className="layout-json-preview">
        <summary>Layout document (JSON storage)</summary>
        <pre>
          {JSON.stringify(
            { ...document, sections: sectionList, rowContainers },
            null,
            2,
          )}
        </pre>
        <p className="layout-muted">
          Section <code>label</code> / <code>width</code> / <code>containerMode</code> / Section Styles (
          <code>backgroundColor</code> · <code>textColor</code>) / <code>cssClass</code> and slot{' '}
          <code>name</code> save on blur/change. Section <code>order</code> (and paired{' '}
          <code>width</code> when placing beside) persists on drag. Widths are integer percents
          inside the section container. Full Section Styles (image / overlay / gradients) and
          breakpoints live under Styles (<code>/admin/breakpoints</code>). See{' '}
          <code>src/core/modules/README.md</code>.
        </p>
      </details>
    </div>
    </ContentLocalesProvider>
  )
}
