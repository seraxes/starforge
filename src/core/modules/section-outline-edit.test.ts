import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { mergeLayoutDocuments } from './inherit-merge'
import { applyRowContainerPatch, rowContainerForSections } from './row-container'
import {
  appendSectionOrder,
  applyVisibleSectionOrder,
  ensureVisibleRowContainers,
  layoutForStructureEdit,
  materializeInheritStub,
  orderForMaterializedSection,
  removeVisibleSection,
} from './section-outline-edit'
import type { LayoutDocument, LayoutSection } from './types'

function section(
  id: string,
  order: number,
  extra: Partial<LayoutSection> = {},
): LayoutSection {
  return {
    id,
    label: id,
    order,
    rows: [
      {
        id: `${id}-row`,
        order: 0,
        slots: [{ id: `${id}-slot`, moduleId: `${id}-particle`, width: 100, order: 0 }],
      },
    ],
    ...extra,
  }
}

/**
 * Pastel Social Member shape: parent row is left|main|right, the child only
 * stores feature / left / main and widens left+main so right sits on the next line.
 */
function memberPair(): { parent: LayoutDocument; child: LayoutDocument } {
  const parent: LayoutDocument = {
    version: 3,
    sections: [
      section('header', 0),
      section('navigation', 1),
      section('feature', 2, { width: 100 }),
      section('left', 3, { width: 20 }),
      section('main', 4, { width: 60 }),
      section('right', 5, { width: 20 }),
      section('footer', 6),
    ],
    rowContainers: [
      {
        id: 'rowc-member',
        label: 'Container',
        sectionIds: ['left', 'main', 'right'],
        containerMode: 'boxed',
        cssClass: 'center',
        styles: { padding: '0rem 1rem 0rem 1rem', margin: '0rem 1rem 0rem 1rem' },
      },
    ],
  }
  const child: LayoutDocument = {
    version: 3,
    inheritFrom: 'pastel-social',
    sections: [
      section('feature', 2, { width: 100, inheritMode: 'local', stylesInheritMode: 'local' }),
      section('left', 3, { width: 33, inheritMode: 'local', stylesInheritMode: 'local' }),
      section('main', 4, { width: 67, inheritMode: 'local', stylesInheritMode: 'local' }),
    ],
  }
  return { parent, child }
}

describe('inheriting outline section edits', () => {
  it('omits a section inside the container instead of letting the parent copy return', () => {
    const { parent, child } = memberPair()
    const removed = removeVisibleSection(child, 'left', parent)
    assert.equal('removedLabel' in removed ? removed.removedLabel : '', 'left')
    assert.equal(
      child.sections.some((item) => item.id === 'left'),
      false,
    )
    assert.deepEqual(child.omitSectionIds, ['left'])
    assert.equal(child.sections.find((item) => item.id === 'feature')?.order, 2)
    assert.equal(child.sections.find((item) => item.id === 'main')?.order, 4)
    const merged = mergeLayoutDocuments(parent, child)
    assert.deepEqual(
      merged.sections.map((item) => item.id),
      ['header', 'navigation', 'feature', 'main', 'right', 'footer'],
    )
    assert.equal(rowContainerForSections(merged.rowContainers, ['main', 'right']), undefined)
    assert.deepEqual(parent.rowContainers?.[0]?.sectionIds, ['left', 'main', 'right'])
  })

  it('omits a parent-only section that is not stored on the child', () => {
    const { parent, child } = memberPair()
    const removed = removeVisibleSection(child, 'right', parent)
    assert.equal('error' in removed, false)
    assert.deepEqual(child.omitSectionIds, ['right'])
    assert.equal(child.sections.find((item) => item.id === 'left')?.order, 3)
    const merged = mergeLayoutDocuments(parent, child)
    assert.equal(
      merged.sections.some((item) => item.id === 'right'),
      false,
    )
    assert.deepEqual(
      merged.sections.map((item) => item.id),
      ['header', 'navigation', 'feature', 'left', 'main', 'footer'],
    )
  })

  it('refuses an unknown section and the last visible section', () => {
    const { parent, child } = memberPair()
    const missing = removeVisibleSection(child, 'nope', parent)
    assert.equal('error' in missing ? missing.error : '', 'Section “nope” not found.')
    assert.equal(child.sections.length, 3)

    const only: LayoutDocument = {
      version: 3,
      sections: [section('main', 0)],
    }
    const last = removeVisibleSection(only, 'main', null)
    assert.equal(
      'error' in last ? last.error : '',
      'Cannot remove the last section — add another first.',
    )
    assert.equal(only.sections.length, 1)
    assert.equal(only.sections[0]?.order, 0)
  })

  it('reindexes a standalone outline and leaves an inheriting sibling order alone', () => {
    const standalone: LayoutDocument = {
      version: 3,
      sections: [section('a', 5), section('b', 9), section('c', 4)],
    }
    const removed = removeVisibleSection(standalone, 'b', null)
    assert.equal('error' in removed, false)
    assert.deepEqual(
      standalone.sections.map((item) => item.order),
      [0, 1],
    )
  })

  it('keeps a parent section in place when an edit materializes it', () => {
    const { parent, child } = memberPair()
    const header = parent.sections.find((item) => item.id === 'header')
    assert.equal(orderForMaterializedSection(header, child.sections.length), 0)
    assert.equal(orderForMaterializedSection(undefined, child.sections.length), 3)
    const stub = materializeInheritStub(header!, orderForMaterializedSection(header, 3))
    child.sections.push(stub)
    const merged = mergeLayoutDocuments(parent, child)
    assert.equal(merged.sections[0]?.id, 'header')
    assert.equal(merged.sections[0]?.rows[0]?.slots[0]?.moduleId, 'header-particle')
    assert.equal(stub.inheritMode, 'inherit')
    assert.equal(stub.rows.length, 0)
  })

  it('appends a new section after the merged outline, not into the row', () => {
    const { parent, child } = memberPair()
    assert.equal(appendSectionOrder(child, parent), 7)
  })

  it('drags the full canvas, including sections that live only on the parent', () => {
    const { parent, child } = memberPair()
    const visible = [
      'header',
      'navigation',
      'feature',
      'main',
      'left',
      'right',
      'footer',
    ]
    const failed = applyVisibleSectionOrder(child, visible, parent, null)
    assert.equal(failed, null)
    const left = child.sections.find((item) => item.id === 'left')
    assert.equal(left?.inheritMode, 'local')
    assert.equal(left?.width, 33)
    assert.equal(left?.rows[0]?.slots[0]?.moduleId, 'left-particle')
    const header = child.sections.find((item) => item.id === 'header')
    assert.equal(header?.inheritMode, 'inherit')
    assert.equal(header?.rows.length, 0)
    assert.equal(header?.width, undefined)
    const merged = mergeLayoutDocuments(parent, child)
    assert.deepEqual(
      merged.sections.map((item) => item.id),
      visible,
    )
    assert.equal(merged.sections.find((item) => item.id === 'header')?.rows[0]?.slots[0]?.moduleId, 'header-particle')
    assert.equal(merged.sections.find((item) => item.id === 'right')?.width, 20)
    assert.equal(rowContainerForSections(merged.rowContainers, ['main', 'left']), undefined)
    assert.deepEqual(parent.rowContainers?.[0]?.sectionIds, ['left', 'main', 'right'])
  })

  it('rejects a drag that does not list the visible sections', () => {
    const { parent, child } = memberPair()
    const before = child.sections.map((item) => item.id)
    const mismatch = applyVisibleSectionOrder(child, ['feature', 'left', 'main'], parent, null)
    assert.equal(mismatch?.error, 'Section order length does not match the layout.')
    const duplicate = applyVisibleSectionOrder(
      child,
      ['header', 'header', 'navigation', 'feature', 'left', 'main', 'right'],
      parent,
      null,
    )
    assert.equal(duplicate?.error, 'Duplicate section “header” in section order.')
    const empty = applyVisibleSectionOrder(child, [], parent, null)
    assert.equal(empty?.error, 'Section order is empty.')
    assert.deepEqual(
      child.sections.map((item) => item.id),
      before,
    )
  })

  it('starts a new numbered container when the visible line is a different section set', () => {
    const { parent, child } = memberPair()
    const source = layoutForStructureEdit(child, parent)
    const applied = applyRowContainerPatch(source.sections, source.rowContainers, {
      sectionIds: ['left', 'main'],
      containerId: 'rowc-member',
      layoutKey: 'pastel-social-member',
      patch: { label: 'Member row' },
    })
    assert.equal(applied.ok, true)
    if (!applied.ok) return
    assert.equal(applied.containers.length, 1)
    assert.equal(applied.containers[0]?.id, 'rowc-pastel-social-member-1')
    assert.notEqual(applied.containers[0]?.id, 'rowc-member')
    assert.equal(applied.containers[0]?.label, 'Member row')
    assert.equal(applied.containers[0]?.styles, undefined)
    assert.deepEqual(applied.containers[0]?.sectionIds, ['left', 'main'])
    assert.deepEqual(parent.rowContainers?.[0]?.sectionIds, ['left', 'main', 'right'])
  })

  it('keeps a child override when the line is still the parent section set', () => {
    const parent: LayoutDocument = {
      version: 3,
      sections: [section('left', 3, { width: 50 }), section('main', 4, { width: 50 })],
      rowContainers: [
        {
          id: 'rowc-member',
          label: 'Container',
          sectionIds: ['left', 'main'],
          styles: { padding: '1rem 1rem 1rem 1rem' },
        },
      ],
    }
    const child: LayoutDocument = {
      version: 3,
      inheritFrom: 'pastel',
      sections: [],
      rowContainers: [
        {
          id: 'rowc-member',
          label: 'Mine',
          sectionIds: ['left', 'main'],
          styles: { padding: '2rem 2rem 2rem 2rem' },
        },
      ],
    }
    ensureVisibleRowContainers(child, parent, 'pastel-child')
    assert.equal(child.rowContainers?.length, 1)
    assert.equal(child.rowContainers?.[0]?.id, 'rowc-member')
    assert.equal(child.rowContainers?.[0]?.label, 'Mine')
    assert.equal(child.rowContainers?.[0]?.styles?.padding, '2rem 2rem 2rem 2rem')
    assert.equal(parent.rowContainers?.[0]?.label, 'Container')
  })

  it('leaves the parent container on the parent when the child line is the same set', () => {
    const parent: LayoutDocument = {
      version: 3,
      sections: [section('left', 3, { width: 50 }), section('main', 4, { width: 50 })],
      rowContainers: [
        {
          id: 'rowc-member',
          label: 'Container',
          sectionIds: ['left', 'main'],
          styles: { padding: '1rem 1rem 1rem 1rem' },
        },
      ],
    }
    const child: LayoutDocument = {
      version: 3,
      inheritFrom: 'pastel',
      sections: [],
    }
    ensureVisibleRowContainers(child, parent, 'pastel-child')
    assert.equal(child.rowContainers, undefined)
    assert.equal(parent.rowContainers?.[0]?.styles?.padding, '1rem 1rem 1rem 1rem')
  })

  it('ensures a numbered container for the child line and leaves the parent container alone', () => {
    const { parent, child } = memberPair()
    ensureVisibleRowContainers(child, parent, 'pastel-social-member')
    assert.equal(child.rowContainers?.[0]?.id, 'rowc-pastel-social-member-1')
    assert.equal(child.rowContainers?.[0]?.label, 'Container 1')
    assert.equal(child.rowContainers?.[0]?.styles, undefined)
    assert.deepEqual(child.rowContainers?.[0]?.sectionIds, ['left', 'main'])
    assert.equal(parent.rowContainers?.[0]?.id, 'rowc-member')
    assert.equal(parent.rowContainers?.[0]?.styles?.padding, '0rem 1rem 0rem 1rem')
    assert.deepEqual(parent.rowContainers?.[0]?.sectionIds, ['left', 'main', 'right'])
    assert.equal(child.sections.find((item) => item.id === 'left')?.order, 3)
  })
})
