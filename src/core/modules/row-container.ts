import { clampGridWidth, LAYOUT_WIDTH_FULL } from './grid'
import type { LayoutContainerMode, LayoutSectionStyles } from './styles'
import type { LayoutRowContainer } from './types'

/** Section fields the row packer reads. */
export type RowPackSection = {
  id: string
  width?: number
  containerMode?: LayoutContainerMode
}

export type PackedSectionLine<T extends RowPackSection = RowPackSection> = {
  sections: T[]
}

/**
 * Pack sections into visual lines.
 * A full-width section is its own line. Partial widths share a line until the
 * next one would pass 100%.
 */
export function packSectionsIntoLines<T extends RowPackSection>(sections: T[]): PackedSectionLine<T>[] {
  const lines: PackedSectionLine<T>[] = []
  let buf: T[] = []
  let sum = 0
  const flush = () => {
    if (buf.length === 0) return
    lines.push({ sections: buf })
    buf = []
    sum = 0
  }
  for (const section of sections) {
    const width = clampGridWidth(section.width ?? LAYOUT_WIDTH_FULL, LAYOUT_WIDTH_FULL)
    if (width >= LAYOUT_WIDTH_FULL) {
      flush()
      lines.push({ sections: [section] })
      continue
    }
    if (buf.length > 0 && sum + width > LAYOUT_WIDTH_FULL) flush()
    buf.push(section)
    sum += width
  }
  flush()
  return lines
}

/** Explicit container mode shared by every section, or undefined when mixed / omitted. */
export function sharedContainerMode(
  sections: Array<{ containerMode?: LayoutContainerMode }>,
): LayoutContainerMode | undefined {
  if (sections.length === 0) return undefined
  const first = sections[0]?.containerMode
  if (first !== 'full' && first !== 'boxed') return undefined
  return sections.every((section) => section.containerMode === first) ? first : undefined
}

function sameIdSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false
  const want = new Set(b)
  return a.every((id) => want.has(id))
}

function styleFingerprint(styles: LayoutSectionStyles | undefined): string {
  if (!styles) return ''
  return Object.keys(styles)
    .sort()
    .map((key) => `${key}=${String(styles[key as keyof LayoutSectionStyles] ?? '')}`)
    .join('|')
}

/** True when two containers carry the same settings. Section membership is separate. */
export function containerSettingsEqual(a: LayoutRowContainer, b: LayoutRowContainer): boolean {
  return (
    a.label === b.label &&
    (a.htmlId ?? '') === (b.htmlId ?? '') &&
    (a.cssClass ?? '') === (b.cssClass ?? '') &&
    (a.containerMode ?? '') === (b.containerMode ?? '') &&
    styleFingerprint(a.styles) === styleFingerprint(b.styles)
  )
}

/** Outline id fragment safe to embed in a container id. */
export function sanitizeLayoutKey(layoutKey: string | undefined): string {
  return (layoutKey ?? '')
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

const ROW_CONTAINER_ID = /^[A-Za-z_][A-Za-z0-9_-]{0,79}$/

function numberFromLabel(label: string): number | undefined {
  const match = /^Container (\d+)$/.exec(label.trim())
  if (!match) return undefined
  const n = Number(match[1])
  return Number.isInteger(n) && n > 0 ? n : undefined
}

function numberFromGeneratedId(id: string, layoutKey?: string): number | undefined {
  const key = sanitizeLayoutKey(layoutKey)
  const patterns = key
    ? [new RegExp(`^rowc-${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(\\d+)$`), /^rowc-(\d+)$/]
    : [/^rowc-(\d+)$/]
  for (const pattern of patterns) {
    const match = pattern.exec(id)
    if (!match) continue
    const n = Number(match[1])
    if (Number.isInteger(n) && n > 0) return n
  }
  return undefined
}

function collectUsedNumbers(containers: LayoutRowContainer[], layoutKey?: string): Set<number> {
  const used = new Set<number>()
  for (const container of containers) {
    const fromLabel = numberFromLabel(container.label)
    if (fromLabel) used.add(fromLabel)
    const fromId = numberFromGeneratedId(container.id, layoutKey)
    if (fromId) used.add(fromId)
  }
  return used
}

function allocateRowContainerId(used: Set<string>, layoutKey: string | undefined, n: number): string {
  const key = sanitizeLayoutKey(layoutKey)
  let i = Math.max(1, n)
  for (let guard = 0; guard < 1000; guard += 1) {
    const id = (key ? `rowc-${key}-${i}` : `rowc-${i}`).slice(0, 80)
    if (!used.has(id) && ROW_CONTAINER_ID.test(id)) return id
    i += 1
  }
  return `rowc-${i}`
}

function takeNextNumber(used: Set<number>): number {
  let n = 1
  while (used.has(n)) n += 1
  used.add(n)
  return n
}

function cloneContainer(container: LayoutRowContainer): LayoutRowContainer {
  return {
    ...container,
    sectionIds: [...container.sectionIds],
    ...(container.styles ? { styles: { ...container.styles } } : {}),
  }
}

/**
 * A child outline must not keep a parent container id for a different section set.
 * An untouched copy is dropped. An edited copy gets a new id and keeps its settings.
 */
export function separateContainerIdentities(
  own: LayoutRowContainer[] | undefined,
  parent: LayoutRowContainer[] | undefined,
  layoutKey?: string,
): LayoutRowContainer[] {
  const parentById = new Map((parent ?? []).map((container) => [container.id, container]))
  const used = new Set((parent ?? []).map((container) => container.id))
  const kept: LayoutRowContainer[] = []
  for (const container of own ?? []) {
    const parentHit = parentById.get(container.id)
    if (parentHit && !sameIdSet(parentHit.sectionIds, container.sectionIds)) {
      if (containerSettingsEqual(parentHit, container)) continue
      const numbers = collectUsedNumbers([...kept, ...(parent ?? [])], layoutKey)
      const n = takeNextNumber(numbers)
      const id = allocateRowContainerId(used, layoutKey, n)
      used.add(id)
      kept.push({ ...cloneContainer(container), id })
      continue
    }
    used.add(container.id)
    kept.push(cloneContainer(container))
  }
  return kept
}

/** Stored row container whose section ids match this line exactly. */
export function rowContainerForSections(
  containers: LayoutRowContainer[] | undefined,
  sectionIds: string[],
): LayoutRowContainer | undefined {
  return containers?.find((container) => sameIdSet(container.sectionIds, sectionIds))
}

/**
 * Container mode painted on a side-by-side row.
 * A saved container wins (including “unset” → page default). Member
 * `containerMode` is ignored while sections share a row — do not stand in with
 * a shared member mode (stale boxed on every column kept the row boxed forever).
 */
export function lineContainerMode(
  stored: LayoutRowContainer | undefined,
  _sections?: Array<{ containerMode?: LayoutContainerMode }>,
): LayoutContainerMode | undefined {
  if (stored) return stored.containerMode
  return undefined
}

function takeExact(
  pool: LayoutRowContainer[],
  sectionIds: string[],
): LayoutRowContainer | undefined {
  const index = pool.findIndex((container) => sameIdSet(container.sectionIds, sectionIds))
  if (index < 0) return undefined
  return pool.splice(index, 1)[0]
}

/**
 * Keep a saved container only when this line is still exactly those sections.
 * A different set is a different container. `createMissing` inserts the next
 * numbered container for this layout (`Container 1`, `rowc-<layout>-1`).
 */
export function syncRowContainers(
  sections: RowPackSection[],
  containers: LayoutRowContainer[] | undefined,
  opts?: { createMissing?: boolean; createId?: () => string; layoutKey?: string },
): LayoutRowContainer[] | undefined {
  const lines = packSectionsIntoLines(sections).filter((line) => line.sections.length > 1)
  const pool = (containers ?? []).map((container) => cloneContainer(container))
  const usedIds = new Set<string>()
  const drafts: Array<{ container: LayoutRowContainer; fresh: boolean }> = []
  for (const line of lines) {
    const sectionIds = line.sections.map((section) => section.id)
    const matched = takeExact(pool, sectionIds)
    if (matched) {
      usedIds.add(matched.id)
      drafts.push({ container: { ...matched, sectionIds }, fresh: false })
      continue
    }
    if (!opts?.createMissing) continue
    drafts.push({
      container: {
        id: opts.createId ? opts.createId() : '',
        label: '',
        sectionIds,
      },
      fresh: true,
    })
  }
  const usedNumbers = collectUsedNumbers(
    drafts.filter((draft) => !draft.fresh).map((draft) => draft.container),
    opts?.layoutKey,
  )
  const next: LayoutRowContainer[] = []
  for (const draft of drafts) {
    if (!draft.fresh) {
      next.push(draft.container)
      continue
    }
    const n = takeNextNumber(usedNumbers)
    const id = draft.container.id || allocateRowContainerId(usedIds, opts?.layoutKey, n)
    usedIds.add(id)
    next.push({ ...draft.container, id, label: `Container ${n}` })
  }
  return next.length > 0 ? next : undefined
}

export type RowContainerPatch = {
  label?: string
  htmlId?: string | null
  cssClass?: string | null
  containerMode?: LayoutContainerMode
  backgroundColor?: string | null
  textColor?: string | null
  padding?: string | null
  margin?: string | null
}

function applyStylePatch(
  current: LayoutSectionStyles | undefined,
  patch: RowContainerPatch,
): LayoutSectionStyles | undefined {
  const next: LayoutSectionStyles = { ...(current ?? {}) }
  if (patch.backgroundColor === null) delete next.backgroundColor
  else if (patch.backgroundColor !== undefined) next.backgroundColor = patch.backgroundColor
  if (patch.textColor === null) delete next.textColor
  else if (patch.textColor !== undefined) next.textColor = patch.textColor
  if (patch.padding === null) delete next.padding
  else if (patch.padding !== undefined) next.padding = patch.padding
  if (patch.margin === null) delete next.margin
  else if (patch.margin !== undefined) next.margin = patch.margin
  return Object.keys(next).length > 0 ? next : undefined
}

/**
 * Write basic section settings onto the row container for one side-by-side line.
 * Fails when those ids are not together on one line, or the name is empty.
 */
export function applyRowContainerPatch(
  sections: RowPackSection[],
  containers: LayoutRowContainer[] | undefined,
  input: { sectionIds: string[]; containerId?: string; layoutKey?: string; patch: RowContainerPatch },
  createId?: () => string,
): { ok: true; containers: LayoutRowContainer[]; sectionIds: string[] } | { ok: false; error: string } {
  const wanted = [...new Set(input.sectionIds.map((id) => id.trim()).filter(Boolean))]
  const line = packSectionsIntoLines(sections).find(
    (entry) => entry.sections.length > 1 && sameIdSet(entry.sections.map((section) => section.id), wanted),
  )
  if (!line) {
    return { ok: false, error: 'These sections are not side by side on one row.' }
  }
  if (input.patch.label !== undefined && !input.patch.label.trim()) {
    return { ok: false, error: 'Container name is required.' }
  }
  const sectionIds = line.sections.map((section) => section.id)
  const synced = syncRowContainers(sections, containers, {
    createMissing: false,
    layoutKey: input.layoutKey,
  }) ?? []
  const containerId = input.containerId?.trim()
  const byId = containerId ? synced.find((container) => container.id === containerId) : undefined
  const existing =
    byId && sameIdSet(byId.sectionIds, sectionIds)
      ? byId
      : rowContainerForSections(synced, sectionIds)
  const usedIds = new Set(synced.map((container) => container.id))
  const createdNumber = existing
    ? undefined
    : takeNextNumber(collectUsedNumbers(synced, input.layoutKey))
  const base: LayoutRowContainer = existing
    ? { ...existing, sectionIds, ...(existing.styles ? { styles: { ...existing.styles } } : {}) }
    : {
        id: createId?.() || allocateRowContainerId(usedIds, input.layoutKey, createdNumber ?? 1),
        label: `Container ${createdNumber ?? 1}`,
        sectionIds,
      }
  if (input.patch.label !== undefined) base.label = input.patch.label.trim()
  if (input.patch.htmlId === null) delete base.htmlId
  else if (input.patch.htmlId) base.htmlId = input.patch.htmlId
  if (input.patch.cssClass === null) delete base.cssClass
  else if (input.patch.cssClass) base.cssClass = input.patch.cssClass
  if (input.patch.containerMode) base.containerMode = input.patch.containerMode
  const styles = applyStylePatch(base.styles, input.patch)
  if (styles) base.styles = styles
  else delete base.styles
  const without = synced.filter((container) => container.id !== base.id)
  return { ok: true, containers: [...without, base], sectionIds }
}
