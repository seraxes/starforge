import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  SERVICE_ISSUE_CLOSED_STATUS,
  SERVICE_ISSUE_FORM_ID,
  SERVICE_ISSUE_KIND_KEY,
  importServiceIssueExport,
  normalizeServiceIssueExportRow,
  normalizeServiceIssueExportRows,
  type ImportedServiceIssueTicket,
  type ServiceIssueExportFile,
  type ServiceIssueExportRow,
} from './service-issue-import'
import {
  importServiceIssueRows,
  reconcileServiceIssue,
  serviceIssueReconcilePassed,
  writeServiceIssueRows,
} from './service-issue-reconcile'

/** Fixture shaped like the live export columns, with invented non-PII values. */
function exportRow(
  overrides: Partial<ServiceIssueExportRow> & Pick<ServiceIssueExportRow, 'id'>,
): ServiceIssueExportRow {
  return {
    vehicle_id: 6,
    issue_type: 'other',
    detail: 'Brake squeal',
    note: '',
    status: 'submitted',
    recorded_at: '2026-10-16 20:20:34',
    created: '2026-10-16 20:20:34',
    created_by: 541,
    modified: '2026-10-16 20:20:34',
    modified_by: 541,
    ...overrides,
  }
}

function snapshot(rows: readonly unknown[]): string {
  return JSON.stringify(rows)
}

describe('normalizeServiceIssueExportRow', () => {
  it('maps only live export fields onto the comparer keys (success path)', () => {
    const row = normalizeServiceIssueExportRow(
      exportRow({
        id: 16,
        vehicle_id: 10,
        issue_type: 'check_engine',
        detail: '',
        note: 'Lamp stays on',
        status: 'submitted',
        created_by: 543,
      }),
    )
    assert.deepEqual(row, {
      sourceKey: '16',
      vehicleKey: '10',
      type: 'check_engine',
      note: 'Lamp stays on',
      status: 'new',
      requesterUserId: '543',
    })
  })

  it('uses detail, then issue_type, when note is empty (success path)', () => {
    const fromDetail = normalizeServiceIssueExportRow(
      exportRow({ id: 2, note: '', detail: 'Sensor fault', issue_type: 'other' }),
    )
    assert.equal(fromDetail.note, 'Sensor fault')

    const fromType = normalizeServiceIssueExportRow(
      exportRow({
        id: 3,
        note: '',
        detail: '',
        issue_type: 'check_engine',
        status: 'done',
      }),
    )
    assert.equal(fromType.note, 'check_engine')
    assert.equal(fromType.status, 'done')
  })
})

describe('importServiceIssueExport', () => {
  it('refuses when no real export exists, and writes nothing (failure path)', () => {
    const tickets: ImportedServiceIssueTicket[] = []
    const result = importServiceIssueExport({
      exportRows: [],
      tickets,
    })
    assert.equal(result.ok, false)
    assert.equal(result.wrote, false)
    assert.equal(result.systemOfRecord, 'joomla')
    assert.match(result.error, /export is missing/i)
    assert.equal(tickets.length, 0)
  })

  it('refuses import while reconcile has not passed, and writes nothing (failure path)', () => {
    const exportRows = [exportRow({ id: 1, status: 'submitted' })]
    const normalized = normalizeServiceIssueExportRows(exportRows)
    const reconcile = reconcileServiceIssue({
      exportRows: normalized,
      tickets: [{ ...normalized[0], status: 'done' }],
    })
    assert.equal(serviceIssueReconcilePassed(reconcile), false)

    const tickets: ImportedServiceIssueTicket[] = []
    const imported = importServiceIssueRows({
      reconcile,
      exportRows,
      tickets,
    })
    assert.equal(imported.ok, false)
    assert.equal(imported.wrote, false)
    assert.equal(imported.systemOfRecord, 'joomla')
    assert.match(imported.error, /reconcile has not passed/i)
    assert.equal(tickets.length, 0)

    const written = writeServiceIssueRows({
      reconcile,
      exportRows,
      tickets,
    })
    assert.equal(written.wrote, false)
    assert.equal(tickets.length, 0)
  })

  it('imports closed vehicle_fault tickets after a real export and a passing reconcile (success path)', () => {
    const exportRows = [
      exportRow({
        id: 8,
        vehicle_id: 9,
        issue_type: 'wiper',
        detail: '',
        note: 'Need two blades',
        status: 'done',
        created_by: 975,
      }),
      exportRow({
        id: 9,
        vehicle_id: 9,
        issue_type: 'other',
        detail: 'Shelf missing',
        note: 'Put the shelf back',
        status: 'in_progress',
        created_by: 975,
      }),
    ]
    const files: ServiceIssueExportFile[] = [
      {
        issue_id: 9,
        path: 'images/primeone_fleet/serviceissues/9/photo_a.jpeg',
        original_name: 'a.jpeg',
        ordering: 1,
      },
    ]
    const normalized = normalizeServiceIssueExportRows(exportRows)
    const reconcile = reconcileServiceIssue({
      exportRows: normalized,
      tickets: normalized,
    })
    assert.equal(serviceIssueReconcilePassed(reconcile), true)

    const tickets: ImportedServiceIssueTicket[] = []
    const imported = importServiceIssueRows({
      reconcile,
      exportRows,
      tickets,
      files,
      mediaIdsByPath: {
        'images/primeone_fleet/serviceissues/9/photo_a.jpeg': 'media_shelf_1',
      },
    })
    assert.equal(imported.ok, true)
    assert.equal(imported.wrote, true)
    assert.equal(imported.inserted, 2)
    assert.equal(imported.skipped, 0)
    assert.equal(imported.systemOfRecord, 'starforge')
    assert.equal(tickets.length, 2)
    assert.equal(tickets[0]?.kindKey, SERVICE_ISSUE_KIND_KEY)
    assert.equal(tickets[0]?.status, SERVICE_ISSUE_CLOSED_STATUS)
    assert.equal(tickets[0]?.sourceKey, '8')
    assert.equal(tickets[0]?.formDefinitionId, SERVICE_ISSUE_FORM_ID)
    assert.equal(tickets[0]?.formAnswers.vehicle, '9')
    assert.equal(tickets[0]?.formAnswers.type, 'wiper')
    assert.equal(tickets[0]?.formAnswers.note, 'Need two blades')
    assert.equal(tickets[1]?.status, 'done')
    assert.equal(tickets[1]?.comparerStatus, 'in_progress')
    assert.deepEqual(tickets[1]?.photoMediaIds, ['media_shelf_1'])
    assert.equal(tickets[1]?.formAnswers.photo_1, 'media_shelf_1')
  })

  it('does not insert a second ticket when the same sourceKey is replayed (success path)', () => {
    const exportRows = [
      exportRow({
        id: 11,
        vehicle_id: 9,
        issue_type: 'wiper',
        detail: '',
        note: 'Replace blades',
        status: 'done',
      }),
    ]
    const tickets: ImportedServiceIssueTicket[] = []
    const first = importServiceIssueExport({ exportRows, tickets })
    assert.equal(first.ok, true)
    assert.equal(first.inserted, 1)
    const before = snapshot(tickets)

    const replay = importServiceIssueExport({ exportRows, tickets })
    assert.equal(replay.ok, true)
    assert.equal(replay.inserted, 0)
    assert.equal(replay.skipped, 1)
    assert.equal(replay.wrote, false)
    assert.equal(tickets.length, 1)
    assert.equal(snapshot(tickets), before)
  })
})
