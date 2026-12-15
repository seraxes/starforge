import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  applyRowContainerPatch,
  lineContainerMode,
  packSectionsIntoLines,
  rowContainerForSections,
} from './row-container'
import { parseLayoutDocumentJson, serializeLayoutDocument } from './document'
import { mergeLayoutDocuments } from './inherit-merge'
import type { LayoutDocument, LayoutSection } from './types'

function section(
  id: string,
  width: number,
  order: number,
  containerMode?: 'full' | 'boxed',
): LayoutSection {
  return {
    id,
    label: id,
    width,
    order,
    ...(containerMode ? { containerMode } : {}),
    rows: [
      {
        id: `${id}-row`,
        order: 0,
        slots: [
          {
            id: `${id}-slot`,
            moduleId: 'custom',
            width: 100,
            enabled: true,
            order: 0,
          },
        ],
      },
    ],
  }
}

describe('row container full width persist', () => {
  it('keeps containerMode full through serialize and parse', () => {
    const sections = [
      section('header', 100, 0, 'boxed'),
      section('navigation', 100, 1, 'full'),
      section('left', 20, 2, 'boxed'),
      section('main', 60, 3, 'boxed'),
      section('right', 20, 4, 'boxed'),
      section('footer', 100, 5),
    ]
    assert.deepEqual(
      packSectionsIntoLines(sections).map((line) => line.sections.map((s) => s.id)),
      [['header'], ['navigation'], ['left', 'main', 'right'], ['footer']],
    )

    const applied = applyRowContainerPatch(
      sections,
      undefined,
      { sectionIds: ['left', 'main', 'right'], patch: { containerMode: 'full' } },
      () => 'rowc-test01',
    )
    assert.equal(applied.ok, true)
    if (!applied.ok) return
    assert.equal(applied.containers[0]?.containerMode, 'full')

    const doc: LayoutDocument = {
      version: 3,
      inheritFrom: 'starforge-pastel-default',
      sections,
      rowContainers: applied.containers,
    }
    const roundTrip = parseLayoutDocumentJson(serializeLayoutDocument(doc))
    assert.ok(roundTrip)
    assert.equal(roundTrip?.rowContainers?.length, 1)
    assert.equal(roundTrip?.rowContainers?.[0]?.containerMode, 'full')
    assert.deepEqual(roundTrip?.rowContainers?.[0]?.sectionIds, ['left', 'main', 'right'])
  })

  it('keeps child row container through inherit merge', () => {
    const parent: LayoutDocument = {
      version: 3,
      sections: [
        section('header', 100, 0, 'boxed'),
        section('navigation', 100, 1, 'full'),
        section('footer', 100, 2),
      ],
    }
    const childSections = [
      section('left', 20, 2, 'boxed'),
      section('main', 60, 3, 'boxed'),
      section('right', 20, 4, 'boxed'),
    ]
    const applied = applyRowContainerPatch(
      childSections,
      undefined,
      { sectionIds: ['left', 'main', 'right'], patch: { containerMode: 'full' } },
      () => 'rowc-social',
    )
    assert.equal(applied.ok, true)
    if (!applied.ok) return

    const child: LayoutDocument = {
      version: 3,
      inheritFrom: 'starforge-pastel-default',
      sections: childSections,
      rowContainers: applied.containers,
    }

    const merged = mergeLayoutDocuments(parent, child)
    assert.equal(merged.rowContainers?.length, 1)
    assert.equal(merged.rowContainers?.[0]?.containerMode, 'full')
    assert.equal(
      lineContainerMode(
        rowContainerForSections(merged.rowContainers, ['left', 'main', 'right']),
        [
          section('left', 20, 2, 'boxed'),
          section('main', 60, 3, 'boxed'),
          section('right', 20, 4, 'boxed'),
        ],
      ),
      'full',
    )
  })

  it('does not let a child container id replace the parent container for a different row', () => {
    const parent: LayoutDocument = {
      version: 3,
      sections: [
        section('left', 20, 0),
        section('main', 60, 1),
        section('right', 20, 2),
        section('a', 50, 3),
        section('b', 50, 4),
      ],
      rowContainers: [
        {
          id: 'rowc-member',
          label: 'Container',
          sectionIds: ['left', 'main', 'right'],
          styles: { padding: '0rem 1rem 0rem 1rem' },
        },
      ],
    }
    const child: LayoutDocument = {
      version: 3,
      inheritFrom: 'starforge-pastel-default',
      sections: [section('a', 50, 3), section('b', 50, 4)],
      rowContainers: [
        {
          id: 'rowc-member',
          label: 'Container',
          sectionIds: ['a', 'b'],
          styles: { padding: '0rem 1rem 0rem 1rem' },
        },
      ],
    }
    const merged = mergeLayoutDocuments(parent, child)
    assert.equal(
      rowContainerForSections(merged.rowContainers, ['left', 'main', 'right'])?.id,
      'rowc-member',
    )
    assert.equal(
      rowContainerForSections(merged.rowContainers, ['left', 'main', 'right'])?.styles?.padding,
      '0rem 1rem 0rem 1rem',
    )
    assert.equal(rowContainerForSections(merged.rowContainers, ['a', 'b']), undefined)
  })

  it('page-default wins when the row has no stored container yet', () => {
    assert.equal(
      lineContainerMode(undefined, [
        { containerMode: 'boxed' },
        { containerMode: 'boxed' },
        { containerMode: 'boxed' },
      ]),
      undefined,
    )
  })
})
