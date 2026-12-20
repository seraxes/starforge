import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  DOCUMENTS_ACCOUNT_REGISTRY,
  DOCUMENTS_ACCOUNT_TABLE_NAMES,
  createAccountMemory,
  listRegisteredDocumentsAccountTables,
  listSfDocumentsTablesFromSchemaSource,
} from './account'
import type {
  AccountLinkRow,
  AccountReceiptRow,
  AccountTemplateRow,
} from './account'
import { normalizeDocumentLinkRecord } from './links'

const schemaPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../src/modules/documents/schema.ts',
)

function sampleLink(overrides: Partial<AccountLinkRow> = {}): AccountLinkRow {
  const now = new Date('2026-12-19T12:00:00.000Z')
  return normalizeDocumentLinkRecord({
    id: 'dlink-alice',
    subjectKind: 'user',
    subjectId: 'alice',
    templateId: 'tpl-1',
    mediaId: 'media-alice',
    title: 'Alice contract',
    status: 'signed',
    providerId: '',
    envelopeId: '',
    generation: 1,
    createdAt: now,
    createdBy: 'staff-1',
    ...overrides,
  })
}

function sampleTemplate(
  overrides: Partial<AccountTemplateRow> = {},
): AccountTemplateRow {
  const now = new Date('2026-12-19T12:00:00.000Z')
  return {
    id: 'tpl-1',
    title: 'Company contract',
    subjectKind: 'user',
    renderSource: 'values-pdf',
    enabled: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function sampleReceipt(
  overrides: Partial<AccountReceiptRow> = {},
): AccountReceiptRow {
  const now = new Date('2026-12-19T12:00:00.000Z')
  return {
    id: 'dsig-alice',
    providerId: 'docusign',
    providerEventId: 'evt-alice',
    envelopeId: 'env-alice',
    linkId: 'dlink-alice',
    status: 'signed',
    mediaId: 'media-alice',
    createdAt: now,
    ...overrides,
  }
}

describe('documents account doors', () => {
  it('export returns this user’s rows; hide keeps rows; purge removes them', () => {
    const now = () => new Date('2026-12-19T12:00:00.000Z')
    const mem = createAccountMemory({ now })
    mem.seedTemplate(sampleTemplate())
    mem.seedLink(sampleLink())
    mem.seedLink(
      sampleLink({
        id: 'dlink-bob',
        subjectId: 'bob',
        mediaId: 'media-bob',
        title: 'Bob contract',
      }),
    )
    mem.seedReceipt(sampleReceipt())
    mem.seedReceipt(
      sampleReceipt({
        id: 'dsig-bob',
        providerEventId: 'evt-bob',
        envelopeId: 'env-bob',
        linkId: 'dlink-bob',
        mediaId: 'media-bob',
      }),
    )

    const exported = mem.exportOwn('alice')
    assert.ok(exported)
    assert.equal(exported!.tables.sf_documents_links.length, 1)
    assert.equal(
      (exported!.tables.sf_documents_links[0] as AccountLinkRow).subjectId,
      'alice',
    )
    assert.equal(exported!.tables.sf_documents_signature_receipts.length, 1)
    assert.equal(exported!.tables.sf_documents_templates.length, 0)

    const beforeLinks = mem.countOwnedLinks('alice')
    const hide = mem.hideOwned({ userId: 'alice' })
    assert.equal(hide.ok, true)
    if (!hide.ok) return
    assert.equal(hide.purged, false)
    assert.equal(mem.countOwnedLinks('alice'), beforeLinks)
    assert.equal(mem.bag.links.size, 2)
    assert.equal(mem.bag.receipts.size, 2)
    assert.equal(mem.bag.templates.size, 1)

    const purged = mem.purgeOwn({ userId: 'alice' })
    assert.equal(purged.ok, true)
    assert.equal(mem.countOwnedLinks('alice'), 0)
    assert.equal(mem.bag.receipts.has('dsig-alice'), false)
    assert.equal(mem.bag.templates.size, 1)
    assert.equal(mem.countOwnedLinks('bob'), 1)
    assert.equal(mem.bag.links.has('dlink-bob'), true)
    assert.equal(mem.bag.receipts.has('dsig-bob'), true)
  })

  it('staff hide stays refused and the member path never purges', () => {
    const now = () => new Date('2026-12-19T13:00:00.000Z')
    let purgeCalls = 0
    let hideCalls = 0
    const mem = createAccountMemory({
      now,
      onPurge: () => {
        purgeCalls += 1
      },
      onHide: () => {
        hideCalls += 1
      },
    })
    mem.seedLink(sampleLink())
    mem.seedReceipt(sampleReceipt())

    const hide = mem.hideOwned({ userId: 'alice' })
    assert.equal(hide.ok, true)
    assert.equal(hideCalls, 1)
    assert.equal(purgeCalls, 0)
    assert.equal(mem.countOwnedLinks('alice'), 1)
    assert.equal(mem.bag.receipts.size, 1)

    const staff = mem.hideOwned({ userId: 'staff-1', isStaff: true })
    assert.deepEqual(staff, { ok: false, reason: 'staff_account' })
    assert.equal(purgeCalls, 0)
    assert.equal(mem.countOwnedLinks('alice'), 1)

    const invalid = mem.hideOwned({ userId: '   ' })
    assert.deepEqual(invalid, { ok: false, reason: 'invalid' })
    assert.equal(mem.exportOwn(''), null)
  })

  it('purge leaves a Social table untouched', () => {
    const now = () => new Date('2026-12-19T14:00:00.000Z')
    const socialPosts = new Map([
      [
        'post-1',
        {
          id: 'post-1',
          authorUserId: 'alice',
          body: 'hello',
        },
      ],
    ])
    const mem = createAccountMemory({ now })
    mem.seedLink(sampleLink())
    mem.seedReceipt(sampleReceipt())

    const purged = mem.purgeOwn({ userId: 'alice' })
    assert.equal(purged.ok, true)
    assert.equal(mem.countOwnedLinks('alice'), 0)
    assert.equal(socialPosts.size, 1)
    assert.equal(socialPosts.get('post-1')?.authorUserId, 'alice')
  })

  it('every Documents-owned table in schema.ts is in the registry', () => {
    const source = readFileSync(schemaPath, 'utf8')
    const fromSchema = listSfDocumentsTablesFromSchemaSource(source)
    const registered = listRegisteredDocumentsAccountTables().slice().sort()
    assert.deepEqual(fromSchema, registered)
    assert.deepEqual([...DOCUMENTS_ACCOUNT_TABLE_NAMES].sort(), registered)
    for (const table of fromSchema) {
      const handlers = DOCUMENTS_ACCOUNT_REGISTRY.find(
        (row) => row.table === table,
      )
      assert.ok(handlers, `missing registry entry for ${table}`)
      assert.equal(typeof handlers!.exportRows, 'function')
      assert.equal(typeof handlers!.hide, 'function')
      assert.equal(typeof handlers!.purge, 'function')
    }
  })
})
