import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  reconcileRentalCompany,
  type RentalCompanyRowKey,
} from './rental-company-reconcile'

function company(name: string, published: boolean): RentalCompanyRowKey {
  return { name, published }
}

describe('reconcileRentalCompany', () => {
  it('refuses an empty export and reports nothing matched (failure path)', () => {
    const result = reconcileRentalCompany({
      exportRows: [],
      companies: [company('Acme', true)],
    })
    assert.equal(result.ok, false)
    assert.equal(result.matched, 0)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.duplicateRows, 0)
    assert.deepEqual(result.mismatches, [])
  })

  it('counts one company with the same trimmed name and published flag as matched (success path)', () => {
    const result = reconcileRentalCompany({
      exportRows: [company('  Acme  ', true)],
      companies: [company('Acme', true)],
    })
    assert.equal(result.ok, true)
    assert.equal(result.matched, 1)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.duplicateRows, 0)
  })

  it('treats a published flag that differs as a miss on both sides (failure path)', () => {
    const result = reconcileRentalCompany({
      exportRows: [company('Acme', true)],
      companies: [company('Acme', false)],
    })
    assert.equal(result.matched, 0)
    assert.equal(result.missingInStarforge, 1)
    assert.equal(result.missingInExport, 1)
    assert.equal(
      result.mismatches.filter((entry) => entry.side === 'export' && entry.reason === 'missing')
        .length,
      1,
    )
    assert.equal(
      result.mismatches.filter((entry) => entry.side === 'starforge' && entry.reason === 'missing')
        .length,
      1,
    )
  })

  it('reports a Starforge-only company and an export-only company as misses (failure path)', () => {
    const result = reconcileRentalCompany({
      exportRows: [company('Export Co', true)],
      companies: [company('Starforge Co', true)],
    })
    assert.equal(result.matched, 0)
    assert.equal(result.missingInStarforge, 1)
    assert.equal(result.missingInExport, 1)
    assert.equal(
      result.mismatches.filter((entry) => entry.side === 'export' && entry.reason === 'missing')
        .length,
      1,
    )
    assert.equal(
      result.mismatches.filter((entry) => entry.side === 'starforge' && entry.reason === 'missing')
        .length,
      1,
    )
  })

  it('treats a second row with the same trimmed name as a duplicate, not a second match (failure path)', () => {
    const first = company('Acme', true)
    const result = reconcileRentalCompany({
      exportRows: [first, company('  Acme  ', false)],
      companies: [first],
    })
    assert.equal(result.matched, 1)
    assert.equal(result.duplicateRows, 1)
    assert.equal(result.missingInExport, 0)
    assert.equal(
      result.mismatches.some((entry) => entry.reason === 'duplicate' && entry.name === 'Acme'),
      true,
    )
  })

  it('treats an empty name as a miss and does not match another empty name (failure path)', () => {
    const result = reconcileRentalCompany({
      exportRows: [company('', true), company('   ', false)],
      companies: [company('', true)],
    })
    assert.equal(result.matched, 0)
    assert.equal(result.missingInStarforge, 1)
    assert.equal(result.duplicateRows, 1)
    assert.equal(result.missingInExport, 1)
  })

  it('does not compare rental cells — only name and published (success path)', () => {
    const companies = [company('Acme', true), company('Beta', false)]
    const result = reconcileRentalCompany({
      exportRows: companies,
      companies,
    })
    assert.equal(result.ok, true)
    assert.equal(result.matched, 2)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    for (const entry of result.mismatches) {
      assert.ok('name' in entry)
      assert.ok('published' in entry)
      assert.equal('vehicleId' in entry, false)
      assert.equal('date' in entry, false)
      assert.equal('companyId' in entry, false)
    }
  })
})
