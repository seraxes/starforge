/**
 * Outline edits the layout canvas shows as one merged list.
 * An inheriting child stores only its overrides. Delete, reorder, and
 * “edit a parent section” must keep the merged order — renumbering the raw
 * child array, or stamping `order` from the raw count, shoves sections
 * into the side-by-side row and brings a deleted parent section back.
 */
import { mergeLayoutDocuments } from './inherit-merge'
import {
  containerSettingsEqual,
  rowContainerForSections,
  separateContainerIdentities,
  syncRowContainers,
} from './row-container'
import type { LayoutDocument, LayoutRowContainer, LayoutSection } from './types'

export function inheritParentId(doc: LayoutDocument): string {
  return typeof doc.inheritFrom === 'string' ? doc.inheritFrom.trim() : ''
}

/** Document the canvas is showing: merged parent + child, or the doc itself. */
export function layoutForStructureEdit(
  doc: LayoutDocument,
  parent: LayoutDocument | null,
): LayoutDocument {
  if (!inheritParentId(doc) || !parent) return doc
  return mergeLayoutDocuments(parent, doc)
}

export function visibleLayoutSections(
  doc: LayoutDocument,
  parent: LayoutDocument | null,
): LayoutSection[] {
  return layoutForStructureEdit(doc, parent).sections
}

/** Next `order` so a new section sits after every visible section, not in the row. */
export function appendSectionOrder(doc: LayoutDocument, parent: LayoutDocument | null): number {
  let max = -1
  for (const section of visibleLayoutSections(doc, parent)) {
    if (typeof section.order === 'number' && Number.isFinite(section.order)) {
      max = Math.max(max, section.order)
    }
  }
  return max + 1
}

/**
 * Order for a parent section materialized onto the child.
 * `0` is a real order. Falling back to the raw child count parks the section
 * beside whatever the child already stored at that index.
 */
export function orderForMaterializedSection(
  parentSection: Pick<LayoutSection, 'order'> | undefined,
  rawCount: number,
): number {
  if (
    parentSection &&
    typeof parentSection.order === 'number' &&
    Number.isFinite(parentSection.order)
  ) {
    return parentSection.order
  }
  return rawCount
}

/** Thin inherit stub. Rows stay on the parent so particles are not wiped. */
export function materializeInheritStub(parentSection: LayoutSection, order: number): LayoutSection {
  return {
    id: parentSection.id,
    label: parentSection.label || parentSection.id,
    inheritMode: 'inherit',
    stylesInheritMode: 'inherit',
    order,
    rows: [],
  }
}

function addOmit(doc: LayoutDocument, sectionId: string) {
  const omit = new Set(doc.omitSectionIds ?? [])
  omit.add(sectionId)
  doc.omitSectionIds = [...omit]
}

/**
 * Remove a section from the canvas.
 * A parent section is omitted, or inherit-by-absence paints it again.
 * Inheriting children keep sibling `order` values so the rest of the outline stays put.
 */
export function removeVisibleSection(
  doc: LayoutDocument,
  sectionId: string,
  parent: LayoutDocument | null,
): { error: string } | { removedLabel: string } {
  const id = sectionId.trim()
  if (!id) return { error: 'Missing section id.' }
  const visible = visibleLayoutSections(doc, parent)
  if (visible.length <= 1) {
    return { error: 'Cannot remove the last section — add another first.' }
  }
  const visibleSection = visible.find((section) => section.id === id)
  if (!visibleSection) return { error: `Section “${id}” not found.` }
  const parentHas = Boolean(parent?.sections.some((section) => section.id === id))
  const rawIndex = doc.sections.findIndex((section) => section.id === id)
  if (rawIndex >= 0) doc.sections.splice(rawIndex, 1)
  if (parentHas && inheritParentId(doc)) addOmit(doc, id)
  if (!inheritParentId(doc)) {
    doc.sections.forEach((section, index) => {
      section.order = index
    })
  }
  return { removedLabel: visibleSection.label || id }
}

/**
 * Persist the canvas order (every visible section, top to bottom).
 * Parent-only sections become inherit stubs so their position is stored
 * without copying particles. Width overrides apply only where the drag set them.
 */
export function applyVisibleSectionOrder(
  doc: LayoutDocument,
  orderedIds: string[],
  parent: LayoutDocument | null,
  widthById: Record<string, number> | null,
): { error: string } | null {
  if (orderedIds.length === 0) return { error: 'Section order is empty.' }
  const seen = new Set<string>()
  for (const id of orderedIds) {
    if (!id.trim()) return { error: 'Section order is empty.' }
    if (seen.has(id)) return { error: `Duplicate section “${id}” in section order.` }
    seen.add(id)
  }
  const visibleIds = visibleLayoutSections(doc, parent).map((section) => section.id)
  if (orderedIds.length !== visibleIds.length) {
    return { error: 'Section order length does not match the layout.' }
  }
  for (const id of orderedIds) {
    if (!visibleIds.includes(id)) return { error: `Unknown section “${id}”.` }
  }
  const parentById = new Map((parent?.sections ?? []).map((section) => [section.id, section]))
  orderedIds.forEach((id, index) => {
    let section = doc.sections.find((item) => item.id === id)
    if (!section) {
      const parentSection = parentById.get(id)
      if (!parentSection) return
      section = materializeInheritStub(parentSection, index)
      doc.sections.push(section)
    }
    section.order = index
    if (widthById && Object.prototype.hasOwnProperty.call(widthById, id)) {
      section.width = widthById[id]!
    }
  })
  return null
}

/**
 * Store containers this outline owns.
 * An inheriting outline keeps a parent container on the parent. It stores a
 * container only when the line is its own section set, or it changed settings.
 */
export function writeOwnedRowContainers(
  doc: LayoutDocument,
  parent: LayoutDocument | null,
  containers: LayoutRowContainer[] | undefined,
): void {
  const list = containers ?? []
  if (!inheritParentId(doc) || !parent) {
    if (list.length > 0) doc.rowContainers = list
    else delete doc.rowContainers
    return
  }
  const parentContainers = parent.rowContainers ?? []
  const owned = list.filter((container) => {
    const inherited = rowContainerForSections(parentContainers, container.sectionIds)
    if (!inherited) return true
    return inherited.id !== container.id || !containerSettingsEqual(inherited, container)
  })
  if (owned.length > 0) doc.rowContainers = owned
  else delete doc.rowContainers
}

/**
 * Create missing side-by-side containers from the canvas the admin sees.
 * On an inheriting outline that is the merged document, so a row that includes
 * a parent section is not packed from the raw child alone.
 * A new line gets the next numbered container for `layoutKey`. A parent
 * container stays on the parent unless this outline's line is that exact set.
 */
export function ensureVisibleRowContainers(
  doc: LayoutDocument,
  parent: LayoutDocument | null,
  layoutKey?: string,
): void {
  const source = layoutForStructureEdit(doc, parent)
  const parentContainers = parent && inheritParentId(doc) ? (parent.rowContainers ?? []) : []
  const own = separateContainerIdentities(doc.rowContainers, parentContainers, layoutKey)
  const next = syncRowContainers(source.sections, [...own, ...parentContainers], {
    createMissing: true,
    layoutKey,
  })
  writeOwnedRowContainers(doc, parent, next)
}
