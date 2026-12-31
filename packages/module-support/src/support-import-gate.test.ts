import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  damageReconcilePassed,
  damageSystemOfRecord,
  importDamageRows,
  reconcileDamage,
  writeDamageRows,
  type DamageRowKey,
} from './damage-reconcile'
import {
  delayReportReconcilePassed,
  delayReportSystemOfRecord,
  importDelayReportRows,
  reconcileDelayReport,
  writeDelayReportRows,
  type DelayReportRowKey,
} from './delay-report-reconcile'
import {
  importItemRequestRows,
  itemRequestReconcilePassed,
  itemRequestSystemOfRecord,
  reconcileItemRequest,
  writeItemRequestRows,
  type ItemRequestRowKey,
} from './item-request-reconcile'
import type { ImportedServiceIssueTicket } from './service-issue-import'
import {
  importServiceIssueRows,
  reconcileServiceIssue,
  serviceIssueReconcilePassed,
  serviceIssueSystemOfRecord,
  writeServiceIssueRows,
  type ServiceIssueRowKey,
} from './service-issue-reconcile'
import {
  importWorkReportRows,
  reconcileWorkReport,
  workReportReconcilePassed,
  workReportSystemOfRecord,
  writeWorkReportRows,
  type WorkReportRowKey,
} from './work-report-reconcile'
import {
  importSupportRows,
  supportReconcilePassed,
  supportSystemOfRecord,
  writeSupportRows,
} from './support-import-gate'

function snapshot(rows: readonly unknown[]): string {
  return JSON.stringify(rows)
}

function issue(
  overrides: Partial<ServiceIssueRowKey> & Pick<ServiceIssueRowKey, 'sourceKey'>,
): ServiceIssueRowKey {
  return {
    vehicleKey: 'vehicle_1',
    type: 'missing_phone',
    note: 'Phone missing from cabin',
    status: 'new',
    ...overrides,
  }
}

function importedIssue(row: ServiceIssueRowKey): ImportedServiceIssueTicket {
  return {
    sourceKey: row.sourceKey,
    kindKey: 'vehicle_fault',
    status: 'done',
    vehicleKey: row.vehicleKey,
    type: row.type,
    note: row.note,
    comparerStatus: row.status,
    requesterUserId: 'user_1',
    openedByUserId: 'user_1',
    subjectKind: 'vehicle',
    subjectId: row.vehicleKey,
    subjectLabel: row.vehicleKey,
    title: 'Vehicle fault',
    formDefinitionId: 'support-vehicle-fault',
    formAnswers: {
      vehicle: row.vehicleKey,
      type: row.type,
      note: row.note,
      photo_1: '',
      photo_2: '',
      photo_3: '',
      photo_4: '',
      photo_5: '',
      photo_6: '',
      photo_7: '',
      photo_8: '',
    },
    photoMediaIds: [],
  }
}

function damage(
  overrides: Partial<DamageRowKey> & Pick<DamageRowKey, 'sourceKey'>,
): DamageRowKey {
  return {
    userKey: 'user_1',
    vehicleKey: 'vehicle_1',
    shiftKey: 'shift_1',
    date: '2026-01-15',
    amount: '120.50',
    ...overrides,
  }
}

function workReport(
  overrides: Partial<WorkReportRowKey> & Pick<WorkReportRowKey, 'sourceKey'>,
): WorkReportRowKey {
  return {
    userKey: 'user_1',
    note: 'Depot gate stuck open',
    status: 'new',
    ...overrides,
  }
}

function itemRequest(
  overrides: Partial<ItemRequestRowKey> & Pick<ItemRequestRowKey, 'sourceKey'>,
): ItemRequestRowKey {
  return {
    userKey: 'user_1',
    category: 'clothing',
    item: 'polo',
    size: 'L',
    quantity: 1,
    status: 'new',
    ...overrides,
  }
}

function delayReport(
  overrides: Partial<DelayReportRowKey> & Pick<DelayReportRowKey, 'sourceKey'>,
): DelayReportRowKey {
  return {
    userKey: 'user_1',
    depot: 'BUD',
    cargoKey: 'cargo_1',
    customer: 'Acme',
    minutes: 30,
    reason: 'traffic',
    status: 'new',
    ...overrides,
  }
}

describe('Support S7 import gate', () => {
  it('refuses service-issue import and write while reconcile has not passed, and writes nothing (failure path)', () => {
    const exportRows = [issue({ sourceKey: 'fault_1', status: 'new' })]
    const tickets = [issue({ sourceKey: 'fault_1', status: 'done' })]
    const reconcile = reconcileServiceIssue({ exportRows, tickets })
    assert.equal(serviceIssueReconcilePassed(reconcile), false)

    const bag = tickets.map((row) => importedIssue(row))
    const before = snapshot(bag)

    const imported = importServiceIssueRows({
      reconcile,
      exportRows,
      tickets: bag,
    })
    assert.equal(imported.ok, false)
    assert.equal(imported.wrote, false)
    assert.equal(imported.systemOfRecord, 'joomla')
    assert.match(imported.error, /reconcile has not passed/i)
    assert.equal(snapshot(bag), before)
    assert.equal(bag.length, 1)

    const written = writeServiceIssueRows({
      reconcile,
      exportRows,
      tickets: bag,
    })
    assert.equal(written.ok, false)
    assert.equal(written.wrote, false)
    assert.equal(written.systemOfRecord, 'joomla')
    assert.match(written.error, /reconcile has not passed/i)
    assert.equal(snapshot(bag), before)
    assert.equal(serviceIssueSystemOfRecord(reconcile), 'joomla')
  })

  it('refuses damage import and write while reconcile has not passed, and writes nothing (failure path)', () => {
    const exportRows = [damage({ sourceKey: 'damage_1', amount: '120.50' })]
    const tickets = [damage({ sourceKey: 'damage_1', amount: '90.00' })]
    const reconcile = reconcileDamage({ exportRows, tickets })
    assert.equal(damageReconcilePassed(reconcile), false)

    const bag = tickets.map((row) => ({ ...row }))
    const before = snapshot(bag)

    const imported = importDamageRows({
      reconcile,
      exportRows,
      tickets: bag,
    })
    assert.equal(imported.ok, false)
    assert.equal(imported.wrote, false)
    assert.equal(imported.systemOfRecord, 'joomla')
    assert.match(imported.error, /reconcile has not passed/i)
    assert.equal(snapshot(bag), before)

    const written = writeDamageRows({
      reconcile,
      exportRows,
      tickets: bag,
    })
    assert.equal(written.ok, false)
    assert.equal(written.wrote, false)
    assert.equal(written.systemOfRecord, 'joomla')
    assert.match(written.error, /reconcile has not passed/i)
    assert.equal(snapshot(bag), before)
    assert.equal(damageSystemOfRecord(reconcile), 'joomla')
  })

  it('refuses work-report import and write while reconcile has not passed, and writes nothing (failure path)', () => {
    const exportRows = [workReport({ sourceKey: 'work_1', status: 'new' })]
    const tickets = [workReport({ sourceKey: 'work_1', status: 'done' })]
    const reconcile = reconcileWorkReport({ exportRows, tickets })
    assert.equal(workReportReconcilePassed(reconcile), false)

    const bag = tickets.map((row) => ({ ...row }))
    const before = snapshot(bag)

    const imported = importWorkReportRows({
      reconcile,
      exportRows,
      tickets: bag,
    })
    assert.equal(imported.ok, false)
    assert.equal(imported.wrote, false)
    assert.equal(imported.systemOfRecord, 'joomla')
    assert.match(imported.error, /reconcile has not passed/i)
    assert.equal(snapshot(bag), before)

    const written = writeWorkReportRows({
      reconcile,
      exportRows,
      tickets: bag,
    })
    assert.equal(written.ok, false)
    assert.equal(written.wrote, false)
    assert.equal(written.systemOfRecord, 'joomla')
    assert.match(written.error, /reconcile has not passed/i)
    assert.equal(snapshot(bag), before)
    assert.equal(workReportSystemOfRecord(reconcile), 'joomla')
  })

  it('refuses item-request import and write while reconcile has not passed, and writes nothing (failure path)', () => {
    const exportRows = [itemRequest({ sourceKey: 'wear_1', status: 'new' })]
    const tickets = [itemRequest({ sourceKey: 'wear_1', status: 'done' })]
    const reconcile = reconcileItemRequest({ exportRows, tickets })
    assert.equal(itemRequestReconcilePassed(reconcile), false)

    const bag = tickets.map((row) => ({ ...row }))
    const before = snapshot(bag)

    const imported = importItemRequestRows({
      reconcile,
      exportRows,
      tickets: bag,
    })
    assert.equal(imported.ok, false)
    assert.equal(imported.wrote, false)
    assert.equal(imported.systemOfRecord, 'joomla')
    assert.match(imported.error, /reconcile has not passed/i)
    assert.equal(snapshot(bag), before)

    const written = writeItemRequestRows({
      reconcile,
      exportRows,
      tickets: bag,
    })
    assert.equal(written.ok, false)
    assert.equal(written.wrote, false)
    assert.equal(written.systemOfRecord, 'joomla')
    assert.match(written.error, /reconcile has not passed/i)
    assert.equal(snapshot(bag), before)
    assert.equal(itemRequestSystemOfRecord(reconcile), 'joomla')
  })

  it('refuses delay-report import and write while reconcile has not passed, and writes nothing (failure path)', () => {
    const exportRows = [delayReport({ sourceKey: 'delay_1', status: 'new' })]
    const tickets = [delayReport({ sourceKey: 'delay_1', status: 'done' })]
    const reconcile = reconcileDelayReport({ exportRows, tickets })
    assert.equal(delayReportReconcilePassed(reconcile), false)

    const bag = tickets.map((row) => ({ ...row }))
    const before = snapshot(bag)

    const imported = importDelayReportRows({
      reconcile,
      exportRows,
      tickets: bag,
    })
    assert.equal(imported.ok, false)
    assert.equal(imported.wrote, false)
    assert.equal(imported.systemOfRecord, 'joomla')
    assert.match(imported.error, /reconcile has not passed/i)
    assert.equal(snapshot(bag), before)

    const written = writeDelayReportRows({
      reconcile,
      exportRows,
      tickets: bag,
    })
    assert.equal(written.ok, false)
    assert.equal(written.wrote, false)
    assert.equal(written.systemOfRecord, 'joomla')
    assert.match(written.error, /reconcile has not passed/i)
    assert.equal(snapshot(bag), before)
    assert.equal(delayReportSystemOfRecord(reconcile), 'joomla')
  })

  it('refuses import when a type’s export is empty, and Joomla remains the system of record (failure path)', () => {
    const serviceTickets = [issue({ sourceKey: 'fault_1' })]
    const serviceReconcile = reconcileServiceIssue({
      exportRows: [],
      tickets: serviceTickets,
    })
    const serviceBag = serviceTickets.map((row) => importedIssue(row))
    const serviceImported = importServiceIssueRows({
      reconcile: serviceReconcile,
      exportRows: [],
      tickets: serviceBag,
    })
    assert.equal(serviceImported.ok, false)
    assert.equal(serviceImported.wrote, false)
    assert.equal(serviceImported.systemOfRecord, 'joomla')
    assert.equal(serviceBag.length, 1)
    assert.equal(serviceIssueSystemOfRecord(null), 'joomla')

    const damageTickets = [damage({ sourceKey: 'damage_1' })]
    const damageReconcile = reconcileDamage({
      exportRows: [],
      tickets: damageTickets,
    })
    const damageBag = damageTickets.map((row) => ({ ...row }))
    const damageWritten = writeDamageRows({
      reconcile: damageReconcile,
      exportRows: [],
      tickets: damageBag,
    })
    assert.equal(damageWritten.ok, false)
    assert.equal(damageWritten.wrote, false)
    assert.equal(damageWritten.systemOfRecord, 'joomla')
    assert.equal(damageBag.length, 1)
    assert.equal(damageSystemOfRecord(null), 'joomla')

    const workTickets = [workReport({ sourceKey: 'work_1' })]
    const workReconcile = reconcileWorkReport({
      exportRows: [],
      tickets: workTickets,
    })
    const workBag = workTickets.map((row) => ({ ...row }))
    const workImported = importWorkReportRows({
      reconcile: workReconcile,
      exportRows: [],
      tickets: workBag,
    })
    assert.equal(workImported.ok, false)
    assert.equal(workImported.wrote, false)
    assert.equal(workImported.systemOfRecord, 'joomla')
    assert.equal(workBag.length, 1)
    assert.equal(workReportSystemOfRecord(null), 'joomla')

    const itemTickets = [itemRequest({ sourceKey: 'wear_1' })]
    const itemReconcile = reconcileItemRequest({
      exportRows: [],
      tickets: itemTickets,
    })
    const itemBag = itemTickets.map((row) => ({ ...row }))
    const itemImported = importItemRequestRows({
      reconcile: itemReconcile,
      exportRows: [],
      tickets: itemBag,
    })
    assert.equal(itemImported.ok, false)
    assert.equal(itemImported.wrote, false)
    assert.equal(itemImported.systemOfRecord, 'joomla')
    assert.equal(itemBag.length, 1)
    assert.equal(itemRequestSystemOfRecord(null), 'joomla')

    const delayTickets = [delayReport({ sourceKey: 'delay_1' })]
    const delayReconcile = reconcileDelayReport({
      exportRows: [],
      tickets: delayTickets,
    })
    const delayBag = delayTickets.map((row) => ({ ...row }))
    const delayWritten = writeDelayReportRows({
      reconcile: delayReconcile,
      exportRows: [],
      tickets: delayBag,
    })
    assert.equal(delayWritten.ok, false)
    assert.equal(delayWritten.wrote, false)
    assert.equal(delayWritten.systemOfRecord, 'joomla')
    assert.equal(delayBag.length, 1)
    assert.equal(delayReportSystemOfRecord(null), 'joomla')
    assert.equal(supportSystemOfRecord(null), 'joomla')
  })

  it('imports service issues after a matching reconcile, and still writes nothing for the other types (success path)', () => {
    const serviceRow = issue({ sourceKey: 'fault_1' })
    const serviceReconcile = reconcileServiceIssue({
      exportRows: [serviceRow],
      tickets: [serviceRow],
    })
    assert.equal(serviceIssueReconcilePassed(serviceReconcile), true)
    const serviceBag: ImportedServiceIssueTicket[] = []
    const serviceImported = importServiceIssueRows({
      reconcile: serviceReconcile,
      exportRows: [serviceRow],
      tickets: serviceBag,
    })
    assert.equal(serviceImported.ok, true)
    assert.equal(serviceImported.wrote, true)
    assert.equal(serviceImported.inserted, 1)
    assert.equal(serviceBag.length, 1)
    assert.equal(serviceBag[0]?.kindKey, 'vehicle_fault')
    assert.equal(serviceBag[0]?.status, 'done')
    const serviceReplay = writeServiceIssueRows({
      reconcile: serviceReconcile,
      exportRows: [serviceRow],
      tickets: serviceBag,
    })
    assert.equal(serviceReplay.ok, true)
    assert.equal(serviceReplay.inserted, 0)
    assert.equal(serviceReplay.skipped, 1)
    assert.equal(serviceBag.length, 1)

    const damageRow = damage({ sourceKey: 'damage_1' })
    const damageReconcile = reconcileDamage({
      exportRows: [damageRow],
      tickets: [damageRow],
    })
    assert.equal(damageReconcilePassed(damageReconcile), true)
    const damageBag = [{ ...damageRow }]
    const damageBefore = snapshot(damageBag)
    const damageImported = importDamageRows({
      reconcile: damageReconcile,
      exportRows: [damageRow],
      tickets: damageBag,
    })
    assert.equal(damageImported.ok, false)
    assert.equal(damageImported.wrote, false)
    assert.match(damageImported.error, /import is not started/i)
    assert.equal(snapshot(damageBag), damageBefore)
    const damageWritten = writeDamageRows({
      reconcile: damageReconcile,
      exportRows: [damageRow],
      tickets: damageBag,
    })
    assert.equal(damageWritten.wrote, false)
    assert.equal(snapshot(damageBag), damageBefore)

    const workRow = workReport({ sourceKey: 'work_1' })
    const workReconcile = reconcileWorkReport({
      exportRows: [workRow],
      tickets: [workRow],
    })
    assert.equal(workReportReconcilePassed(workReconcile), true)
    const workBag = [{ ...workRow }]
    const workBefore = snapshot(workBag)
    const workImported = importWorkReportRows({
      reconcile: workReconcile,
      exportRows: [workRow],
      tickets: workBag,
    })
    assert.equal(workImported.ok, false)
    assert.equal(workImported.wrote, false)
    assert.match(workImported.error, /import is not started/i)
    assert.equal(snapshot(workBag), workBefore)
    const workWritten = writeWorkReportRows({
      reconcile: workReconcile,
      exportRows: [workRow],
      tickets: workBag,
    })
    assert.equal(workWritten.wrote, false)
    assert.equal(snapshot(workBag), workBefore)

    const itemRow = itemRequest({ sourceKey: 'wear_1' })
    const itemReconcile = reconcileItemRequest({
      exportRows: [itemRow],
      tickets: [itemRow],
    })
    assert.equal(itemRequestReconcilePassed(itemReconcile), true)
    const itemBag = [{ ...itemRow }]
    const itemBefore = snapshot(itemBag)
    const itemImported = importItemRequestRows({
      reconcile: itemReconcile,
      exportRows: [itemRow],
      tickets: itemBag,
    })
    assert.equal(itemImported.ok, false)
    assert.equal(itemImported.wrote, false)
    assert.match(itemImported.error, /import is not started/i)
    assert.equal(snapshot(itemBag), itemBefore)
    const itemWritten = writeItemRequestRows({
      reconcile: itemReconcile,
      exportRows: [itemRow],
      tickets: itemBag,
    })
    assert.equal(itemWritten.wrote, false)
    assert.equal(snapshot(itemBag), itemBefore)

    const delayRow = delayReport({ sourceKey: 'delay_1' })
    const delayReconcile = reconcileDelayReport({
      exportRows: [delayRow],
      tickets: [delayRow],
    })
    assert.equal(delayReportReconcilePassed(delayReconcile), true)
    const delayBag = [{ ...delayRow }]
    const delayBefore = snapshot(delayBag)
    const delayImported = importDelayReportRows({
      reconcile: delayReconcile,
      exportRows: [delayRow],
      tickets: delayBag,
    })
    assert.equal(delayImported.ok, false)
    assert.equal(delayImported.wrote, false)
    assert.match(delayImported.error, /import is not started/i)
    assert.equal(snapshot(delayBag), delayBefore)
    const delayWritten = writeDelayReportRows({
      reconcile: delayReconcile,
      exportRows: [delayRow],
      tickets: delayBag,
    })
    assert.equal(delayWritten.wrote, false)
    assert.equal(snapshot(delayBag), delayBefore)

    const sharedImported = importSupportRows({
      recordType: 'damage',
      reconcile: damageReconcile,
      exportRows: [damageRow],
      tickets: damageBag,
    })
    assert.equal(sharedImported.wrote, false)
    assert.equal(supportReconcilePassed(serviceReconcile), true)
    const sharedWritten = writeSupportRows({
      recordType: 'delay_report',
      reconcile: delayReconcile,
      exportRows: [delayRow],
      tickets: delayBag,
    })
    assert.equal(sharedWritten.wrote, false)
    assert.equal(serviceBag.length, 1)
    assert.equal(snapshot(delayBag), delayBefore)
  })
})
