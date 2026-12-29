import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  companyContractReconcilePassed,
  companyContractSystemOfRecord,
  importCompanyContractRows,
  reconcileCompanyContract,
  writeCompanyContractRows,
  type CompanyContractRowKey,
} from './company-contract-reconcile'

function contract(
  overrides: Partial<CompanyContractRowKey> &
    Pick<CompanyContractRowKey, 'subjectId' | 'submissionId'>,
): CompanyContractRowKey {
  return {
    subjectKind: 'onboarding',
    templateId: 'company-contract-v1',
    generation: 1,
    mediaId: 'media_1',
    status: 'sent',
    address: 'Depot Road 1',
    evId: 'ev-99',
    providerId: 'qes_test',
    envelopeId: 'qes_env_1',
    ...overrides,
  }
}

function snapshot(rows: readonly CompanyContractRowKey[]): string {
  return JSON.stringify(rows)
}

describe('reconcileCompanyContract', () => {
  it('counts one matching company-contract row as matched and writes nothing (success path)', () => {
    const exportRows = [
      contract({
        subjectId: '  person_1  ',
        submissionId: '  sub_1  ',
        subjectKind: '  onboarding  ',
        templateId: '  company-contract-v1  ',
        mediaId: '  media_1  ',
        status: '  sent  ',
        address: '  Depot Road 1  ',
        evId: '  ev-99  ',
        providerId: '  qes_test  ',
        envelopeId: '  qes_env_1  ',
      }),
    ]
    const links = [contract({ subjectId: 'person_1', submissionId: 'sub_1' })]
    const exportBefore = snapshot(exportRows)
    const linksBefore = snapshot(links)

    const result = reconcileCompanyContract({ exportRows, links })

    assert.equal(result.ok, true)
    assert.equal(result.matched, 1)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.duplicateRows, 0)
    assert.deepEqual(result.mismatches, [])
    assert.equal(companyContractReconcilePassed(result), true)
    assert.equal(companyContractSystemOfRecord(result), 'starforge')
    assert.equal(snapshot(exportRows), exportBefore)
    assert.equal(snapshot(links), linksBefore)
    assert.equal('writePlan' in result, false)
  })

  it('reports a status or media mismatch and writes nothing (success path)', () => {
    const exportRows = [
      contract({ subjectId: 'person_1', submissionId: 'sub_1', status: 'sent' }),
    ]
    const links = [
      contract({
        subjectId: 'person_1',
        submissionId: 'sub_1',
        status: 'review',
        mediaId: 'media_signed',
      }),
    ]
    const exportBefore = snapshot(exportRows)
    const linksBefore = snapshot(links)

    const result = reconcileCompanyContract({ exportRows, links })

    assert.equal(result.ok, true)
    assert.equal(result.matched, 0)
    assert.equal(result.missingInStarforge, 1)
    assert.equal(result.missingInExport, 1)
    assert.equal(companyContractReconcilePassed(result), false)
    assert.equal(companyContractSystemOfRecord(result), 'joomla')
    assert.equal(
      result.mismatches.filter((entry) => entry.side === 'export' && entry.reason === 'missing')
        .length,
      1,
    )
    assert.equal(
      result.mismatches.filter(
        (entry) => entry.side === 'starforge' && entry.reason === 'missing',
      ).length,
      1,
    )
    assert.equal(snapshot(exportRows), exportBefore)
    assert.equal(snapshot(links), linksBefore)
    assert.equal('writePlan' in result, false)
  })

  it('refuses an empty export and reports nothing matched (failure path)', () => {
    const links = [contract({ subjectId: 'person_1', submissionId: 'sub_1' })]
    const result = reconcileCompanyContract({ exportRows: [], links })
    assert.equal(result.ok, false)
    assert.equal(result.matched, 0)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.duplicateRows, 0)
    assert.deepEqual(result.mismatches, [])
    assert.equal(companyContractReconcilePassed(result), false)
    assert.equal(companyContractSystemOfRecord(result), 'joomla')
  })

  it('reports a Starforge-only row and an export-only row as misses (failure path)', () => {
    const result = reconcileCompanyContract({
      exportRows: [contract({ subjectId: 'person_export', submissionId: 'sub_export' })],
      links: [contract({ subjectId: 'person_sf', submissionId: 'sub_sf' })],
    })
    assert.equal(result.matched, 0)
    assert.equal(result.missingInStarforge, 1)
    assert.equal(result.missingInExport, 1)
  })

  it('treats a second row with the same subject, template, and generation as a duplicate (failure path)', () => {
    const first = contract({ subjectId: 'person_1', submissionId: 'sub_1' })
    const result = reconcileCompanyContract({
      exportRows: [
        first,
        contract({
          subjectId: '  person_1  ',
          submissionId: 'sub_2',
          mediaId: 'media_2',
          status: 'signed',
        }),
      ],
      links: [first],
    })
    assert.equal(result.matched, 1)
    assert.equal(result.duplicateRows, 1)
    assert.equal(result.missingInExport, 0)
    assert.equal(
      result.mismatches.some(
        (entry) =>
          entry.reason === 'duplicate' &&
          entry.subjectId === 'person_1' &&
          entry.submissionId === 'sub_2',
      ),
      true,
    )
    assert.equal(companyContractReconcilePassed(result), false)
  })

  it('treats an empty submission, unknown subject, generation 0, and status draft as misses (failure path)', () => {
    const emptySubmission = reconcileCompanyContract({
      exportRows: [contract({ subjectId: 'person_1', submissionId: '' })],
      links: [contract({ subjectId: 'person_1', submissionId: 'sub_1' })],
    })
    assert.equal(emptySubmission.matched, 0)
    assert.equal(emptySubmission.missingInStarforge, 1)
    assert.equal(emptySubmission.missingInExport, 1)

    const unknownKind = reconcileCompanyContract({
      exportRows: [
        contract({
          subjectId: 'person_1',
          submissionId: 'sub_1',
          subjectKind: 'page',
        }),
      ],
      links: [contract({ subjectId: 'person_1', submissionId: 'sub_1' })],
    })
    assert.equal(unknownKind.matched, 0)
    assert.equal(unknownKind.missingInStarforge, 1)

    const zeroGen = reconcileCompanyContract({
      exportRows: [
        contract({ subjectId: 'person_1', submissionId: 'sub_1', generation: 0 }),
      ],
      links: [contract({ subjectId: 'person_1', submissionId: 'sub_1' })],
    })
    assert.equal(zeroGen.matched, 0)
    assert.equal(zeroGen.missingInStarforge, 1)

    const draft = reconcileCompanyContract({
      exportRows: [
        contract({ subjectId: 'person_1', submissionId: 'sub_1', status: 'draft' }),
      ],
      links: [contract({ subjectId: 'person_1', submissionId: 'sub_1' })],
    })
    assert.equal(draft.matched, 0)
    assert.equal(draft.missingInStarforge, 1)
    assert.equal(draft.missingInExport, 1)
  })

  it('does not compare other document links — only company-contract fields and no write plan (success path)', () => {
    const links = [
      contract({ subjectId: 'person_1', submissionId: 'sub_1' }),
      contract({
        subjectId: 'person_2',
        submissionId: 'sub_2',
        mediaId: 'media_2',
        status: 'signed',
        envelopeId: 'qes_env_2',
      }),
    ]
    const result = reconcileCompanyContract({
      exportRows: links,
      links,
    })
    assert.equal(result.ok, true)
    assert.equal(result.matched, 2)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    for (const entry of result.mismatches) {
      assert.ok('subjectKind' in entry)
      assert.ok('subjectId' in entry)
      assert.ok('templateId' in entry)
      assert.ok('generation' in entry)
      assert.ok('mediaId' in entry)
      assert.ok('status' in entry)
      assert.ok('submissionId' in entry)
      assert.ok('address' in entry)
      assert.ok('evId' in entry)
      assert.ok('envelopeId' in entry)
      assert.equal('writePlan' in entry, false)
      assert.equal('joomlaId' in entry, false)
    }
  })
})

describe('company-contract import gate', () => {
  it('refuses import and write while reconcile has not passed, and writes nothing (failure path)', () => {
    const exportRows = [
      contract({ subjectId: 'person_1', submissionId: 'sub_1', status: 'sent' }),
    ]
    const links = [
      contract({
        subjectId: 'person_1',
        submissionId: 'sub_1',
        status: 'signed',
      }),
    ]
    const reconcile = reconcileCompanyContract({ exportRows, links })
    assert.equal(companyContractReconcilePassed(reconcile), false)

    const bag = links.map((row) => ({ ...row }))
    const before = snapshot(bag)

    const imported = importCompanyContractRows({
      reconcile,
      exportRows,
      links: bag,
    })
    assert.equal(imported.ok, false)
    assert.equal(imported.wrote, false)
    assert.equal(imported.systemOfRecord, 'joomla')
    assert.match(imported.error, /reconcile has not passed/i)
    assert.equal(snapshot(bag), before)
    assert.equal(bag.length, 1)

    const written = writeCompanyContractRows({
      reconcile,
      exportRows,
      links: bag,
    })
    assert.equal(written.ok, false)
    assert.equal(written.wrote, false)
    assert.equal(written.systemOfRecord, 'joomla')
    assert.match(written.error, /reconcile has not passed/i)
    assert.equal(snapshot(bag), before)
    assert.equal(companyContractSystemOfRecord(reconcile), 'joomla')
  })

  it('refuses import when the export is empty, and Joomla remains the system of record (failure path)', () => {
    const links = [contract({ subjectId: 'person_1', submissionId: 'sub_1' })]
    const reconcile = reconcileCompanyContract({ exportRows: [], links })
    const bag = links.map((row) => ({ ...row }))
    const imported = importCompanyContractRows({
      reconcile,
      exportRows: [],
      links: bag,
    })
    assert.equal(imported.ok, false)
    assert.equal(imported.wrote, false)
    assert.equal(imported.systemOfRecord, 'joomla')
    assert.equal(bag.length, 1)
    assert.equal(companyContractSystemOfRecord(null), 'joomla')
  })

  it('does not import Joomla rows after a pass, and still writes nothing (success path)', () => {
    const row = contract({ subjectId: 'person_1', submissionId: 'sub_1' })
    const reconcile = reconcileCompanyContract({
      exportRows: [row],
      links: [row],
    })
    assert.equal(companyContractReconcilePassed(reconcile), true)

    const bag = [{ ...row }]
    const before = snapshot(bag)
    const imported = importCompanyContractRows({
      reconcile,
      exportRows: [row],
      links: bag,
    })
    assert.equal(imported.ok, false)
    assert.equal(imported.wrote, false)
    assert.match(imported.error, /import is not started/i)
    assert.equal(snapshot(bag), before)
    assert.equal(bag.length, 1)
  })
})
