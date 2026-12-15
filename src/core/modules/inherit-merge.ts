/**
 * Pure outline inheritance merge (no DB) — used by resolve + unit tests.
 *
 * Section / particle / styles inherit modes relative to parent outline:
 * - Absent child section → keep parent (inherit-by-absence)
 * - Child `inheritMode: 'inherit'` → parent structure; child meta overlays
 * - Child `inheritMode: 'local'` / omitted mode → child owns rows
 * - `stylesInheritMode: 'inherit'` / omitted when structure inherited → parent styles
 * - Slot `inheritMode: 'inherit'` → parent slot by id (or inheritFromSlotId).
 *   This outline’s `enabled` flag stays (off keeps the particle in place).
 */
import { separateContainerIdentities, syncRowContainers } from './row-container'
import type { LayoutDocument, LayoutRow, LayoutRowContainer, LayoutSection, LayoutSlot } from './types'

function sortSections(sections: LayoutSection[]): LayoutSection[] {
  return [...sections].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id),
  )
}

/** Sort sections without dropping row containers, styles, or inherit fields. */
export function withSortedSections(doc: LayoutDocument): LayoutDocument {
  return {
    ...doc,
    sections: sortSections(doc.sections),
  }
}

function cloneSection(section: LayoutSection): LayoutSection {
  return structuredClone(section)
}

function cloneSlot(slot: LayoutSlot): LayoutSlot {
  return structuredClone(slot)
}

function indexParentSlots(section: LayoutSection | undefined): Map<string, LayoutSlot> {
  const map = new Map<string, LayoutSlot>()
  if (!section) return map
  for (const row of section.rows) {
    for (const slot of row.slots) {
      map.set(slot.id, slot)
    }
  }
  return map
}

function resolveSlotAgainstParent(
  slot: LayoutSlot,
  parentSlots: Map<string, LayoutSlot>,
): LayoutSlot {
  if (slot.inheritMode !== 'inherit') {
    const out = cloneSlot(slot)
    delete out.inheritMode
    delete out.inheritFromSlotId
    return out
  }
  const parentId = slot.inheritFromSlotId?.trim() || slot.id
  const parentSlot = parentSlots.get(parentId)
  if (!parentSlot) {
    const out = cloneSlot(slot)
    delete out.inheritMode
    delete out.inheritFromSlotId
    return out
  }
  const merged = cloneSlot(parentSlot)
  delete merged.inheritMode
  delete merged.inheritFromSlotId
  // Child may keep a different instance id when pointing at inheritFromSlotId.
  merged.id = slot.id
  // On/off is this outline’s switch. Settings still come from the source particle.
  if (typeof slot.enabled === 'boolean') merged.enabled = slot.enabled
  return merged
}

function resolveRowsAgainstParent(
  rows: LayoutRow[],
  parentSection: LayoutSection | undefined,
): LayoutRow[] {
  const parentSlots = indexParentSlots(parentSection)
  return rows.map((row) => ({
    ...row,
    slots: row.slots.map((slot) => resolveSlotAgainstParent(slot, parentSlots)),
  }))
}

function resolveStyles(
  parent: LayoutSection | undefined,
  child: LayoutSection | undefined,
  structureInherited: boolean,
): LayoutSection['styles'] | undefined {
  if (!child) return parent?.styles
  const mode = child.stylesInheritMode
  if (mode === 'local') return child.styles
  if (mode === 'inherit') return parent?.styles
  // Default: structure-inherited sections take parent styles; local sections keep child styles.
  if (structureInherited) return parent?.styles ?? child.styles
  return child.styles ?? parent?.styles
}

/**
 * Merge one child section onto a parent section (same id).
 * Returns the resolved section for public paint (no inheritMode flags).
 */
export function mergeSectionAgainstParent(
  parent: LayoutSection | undefined,
  child: LayoutSection,
): LayoutSection {
  const mode = child.inheritMode === 'inherit' ? 'inherit' : 'local'
  const structureInherited = mode === 'inherit'

  if (structureInherited) {
    if (!parent) {
      // No parent match — treat as local empty shell with child meta.
      const out: LayoutSection = {
        id: child.id,
        label: child.label || child.id,
        order: child.order,
        rows: [],
        ...(child.htmlId ? { htmlId: child.htmlId } : {}),
        ...(child.cssClass ? { cssClass: child.cssClass } : {}),
        ...(child.containerMode ? { containerMode: child.containerMode } : {}),
        ...(child.width != null ? { width: child.width } : {}),
      }
      const styles = resolveStyles(undefined, child, false)
      if (styles) out.styles = styles
      return out
    }
    const out = cloneSection(parent)
    delete out.inheritMode
    delete out.stylesInheritMode
    if (child.label?.trim()) out.label = child.label.trim()
    if (child.order != null && Number.isFinite(child.order)) out.order = child.order
    if (child.htmlId !== undefined) {
      if (child.htmlId) out.htmlId = child.htmlId
      else delete out.htmlId
    }
    if (child.cssClass !== undefined) {
      if (child.cssClass) out.cssClass = child.cssClass
      else delete out.cssClass
    }
    if (child.containerMode !== undefined) {
      if (child.containerMode) out.containerMode = child.containerMode
      else delete out.containerMode
    }
    if (child.width !== undefined) {
      if (child.width != null) out.width = child.width
      else delete out.width
    }
    const styles = resolveStyles(parent, child, true)
    if (styles) out.styles = styles
    else delete out.styles
    // Structure from parent; particle inherit only applies inside local row trees.
    return out
  }

  // Local (or legacy present-without-mode): child owns rows; resolve slot inherits.
  const out: LayoutSection = {
    id: child.id,
    label: child.label || parent?.label || child.id,
    order: child.order ?? parent?.order,
    rows: resolveRowsAgainstParent(child.rows ?? [], parent),
  }
  if (child.htmlId) out.htmlId = child.htmlId
  else if (parent?.htmlId) out.htmlId = parent.htmlId
  if (child.cssClass) out.cssClass = child.cssClass
  else if (parent?.cssClass) out.cssClass = parent.cssClass
  if (child.containerMode) out.containerMode = child.containerMode
  else if (parent?.containerMode) out.containerMode = parent.containerMode
  if (child.width != null) out.width = child.width
  else if (parent?.width != null) out.width = parent.width
  const styles = resolveStyles(parent, child, false)
  if (styles) out.styles = styles
  return out
}

/**
 * Merge parent + child: start from parent sections, drop `omitSectionIds`,
 * then apply child section inherit/local modes by id.
 */
export function mergeLayoutDocuments(
  parent: LayoutDocument,
  child: LayoutDocument,
): LayoutDocument {
  const omit = new Set(
    (child.omitSectionIds ?? [])
      .map((id) => (typeof id === 'string' ? id.trim() : ''))
      .filter(Boolean),
  )
  const parentById = new Map<string, LayoutSection>()
  for (const section of parent.sections) {
    if (omit.has(section.id)) continue
    parentById.set(section.id, section)
  }

  const childById = new Map<string, LayoutSection>()
  for (const section of child.sections) {
    childById.set(section.id, section)
  }

  const byId = new Map<string, LayoutSection>()

  // Inherited-by-absence: parent sections not overridden / omitted.
  for (const [id, parentSection] of parentById) {
    if (childById.has(id)) continue
    byId.set(id, cloneSection(parentSection))
  }

  // Child sections: inherit stub or local override.
  for (const [id, childSection] of childById) {
    if (omit.has(id)) continue
    const parentSection = parentById.get(id)
    byId.set(id, mergeSectionAgainstParent(parentSection, childSection))
  }

  const sections = sortSections([...byId.values()])
  const rowContainers = mergeRowContainers(parent.rowContainers, child.rowContainers, sections)
  const breakpoints = child.styles?.breakpoints ?? parent.styles?.breakpoints
  const body = child.styles?.body ?? parent.styles?.body
  const typography = child.styles?.typography ?? parent.styles?.typography
  const out: LayoutDocument = { version: 3, sections, ...(rowContainers ? { rowContainers } : {}) }
  if (breakpoints || body || typography) {
    out.styles = {
      ...(breakpoints ? { breakpoints } : {}),
      ...(body ? { body } : {}),
      ...(typography ? { typography } : {}),
    }
  }
  return out
}

function sectionSetKey(sectionIds: string[]): string {
  return [...sectionIds].sort().join('\0')
}

function mergeRowContainers(
  parent: LayoutRowContainer[] | undefined,
  child: LayoutRowContainer[] | undefined,
  sections: LayoutSection[],
): LayoutRowContainer[] | undefined {
  const parentList = parent ?? []
  const childList = separateContainerIdentities(child, parentList)
  const bySet = new Map<string, LayoutRowContainer>()
  for (const container of parentList) {
    bySet.set(sectionSetKey(container.sectionIds), {
      ...container,
      sectionIds: [...container.sectionIds],
      ...(container.styles ? { styles: { ...container.styles } } : {}),
    })
  }
  for (const container of childList) {
    bySet.set(sectionSetKey(container.sectionIds), {
      ...container,
      sectionIds: [...container.sectionIds],
      ...(container.styles ? { styles: { ...container.styles } } : {}),
    })
  }
  return syncRowContainers(sections, [...bySet.values()], { createMissing: false })
}

/**
 * Deep-clone a parent section for “Copy” → child local ownership.
 * Includes section settings (container, id, classes, width, styles) and every
 * particle in the section’s rows.
 */
export function copySectionFromParent(parent: LayoutSection): LayoutSection {
  const out = cloneSection(parent)
  out.inheritMode = 'local'
  out.stylesInheritMode = 'local'
  delete out.inheritFromOutlineId
  for (const row of out.rows) {
    for (const slot of row.slots) {
      slot.inheritMode = 'local'
      delete slot.inheritFromSlotId
      delete slot.inheritFromOutlineId
    }
  }
  return out
}

/**
 * Live paint of a source section onto an inheriting stub.
 * Settings and particles come from the source layout. Order stays on the child.
 * A renamed child label (not the section id) is kept.
 */
export function sectionPaintedFromSource(
  child: LayoutSection,
  source: LayoutSection,
): LayoutSection {
  const out = cloneSection(source)
  delete out.inheritMode
  delete out.stylesInheritMode
  delete out.inheritFromOutlineId
  out.id = child.id
  if (child.order != null && Number.isFinite(child.order)) out.order = child.order
  const label = child.label?.trim()
  if (label && label !== child.id) out.label = label
  return out
}

/** Deep-clone a parent slot for particle “Copy”. */
export function copySlotFromParent(parent: LayoutSlot, slotId?: string): LayoutSlot {
  const out = cloneSlot(parent)
  if (slotId) out.id = slotId
  out.inheritMode = 'local'
  delete out.inheritFromSlotId
  delete out.inheritFromOutlineId
  return out
}

/**
 * Live paint of a source particle onto an inheriting slot.
 * Settings come from the source. This slot keeps its id, width, order, and on/off flag.
 */
export function slotPaintedFromSource(child: LayoutSlot, source: LayoutSlot): LayoutSlot {
  const out = cloneSlot(source)
  out.id = child.id
  out.width = child.width
  if (child.order != null && Number.isFinite(child.order)) out.order = child.order
  if (typeof child.enabled === 'boolean') out.enabled = child.enabled
  delete out.inheritMode
  delete out.inheritFromSlotId
  delete out.inheritFromOutlineId
  return out
}
