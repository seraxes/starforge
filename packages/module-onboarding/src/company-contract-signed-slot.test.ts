import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  pickSignedCompanyContractMediaId,
  resolvePersonCardSignedContractSlot,
  type PersonCardContractSlotSnapshot,
  type SignedContractDocumentLink,
} from './company-contract-signed-slot'

const here = dirname(fileURLToPath(import.meta.url))

const slot: PersonCardContractSlotSnapshot = {
  mediaId: 'media-slot-1',
  validUntil: '2027-06-01',
}

const sentLink: SignedContractDocumentLink = {
  subjectKind: 'onboarding',
  subjectId: 'user-1',
  mediaId: 'media-sent-1',
  title: 'Company contract',
  status: 'sent',
  submissionId: 'sub-1',
  generation: 1,
  createdAt: '2026-12-29T10:00:00.000Z',
}

const reviewLink: SignedContractDocumentLink = {
  ...sentLink,
  mediaId: 'media-review-1',
  status: 'review',
}

const signedLink: SignedContractDocumentLink = {
  ...sentLink,
  mediaId: 'media-signed-1',
  status: 'signed',
}

describe('onboarding person-card signed contract slot', () => {
  it('after signed, the contract slot mediaId is the returned signed mediaId and validUntil stays on that slot (success path)', async () => {
    let documentsCalls = 0
    const result = await resolvePersonCardSignedContractSlot(
      { documentsEnabled: true },
      slot,
      {
        listViaDocuments: async () => {
          documentsCalls += 1
          return { ok: true, value: [signedLink] }
        },
      },
    )

    assert.equal(documentsCalls, 1)
    assert.equal(result.action, 'store')
    if (result.action === 'store') {
      assert.equal(result.signedMediaId, 'media-signed-1')
      assert.equal(result.slot.mediaId, 'media-signed-1')
      assert.equal(result.slot.validUntil, '2027-06-01')
      assert.equal(result.slot.validUntil, slot.validUntil)
    }
    assert.equal(pickSignedCompanyContractMediaId([signedLink]), 'media-signed-1')

    const pageSource = readFileSync(
      join(here, 'admin/OnboardingPersonPage.tsx'),
      'utf8',
    )
    const managerSource = readFileSync(join(here, 'admin/person-manager.tsx'), 'utf8')
    assert.match(pageSource, /syncPersonCardSignedContractSlot/)
    assert.match(managerSource, /contractValidUntil/)
    assert.match(managerSource, /contractMediaId/)
  })

  it('Documents off or disabled, or a contract that is not signed, leaves the slot mediaId unchanged; validUntil stays on that slot (failure path)', async () => {
    let documentsOffCalls = 0
    const off = await resolvePersonCardSignedContractSlot(
      { documentsEnabled: false },
      slot,
      {
        listViaDocuments: async () => {
          documentsOffCalls += 1
          throw new Error('Documents door must not run when pack is off')
        },
      },
    )
    assert.equal(off.action, 'leave_unchanged')
    if (off.action === 'leave_unchanged') {
      assert.deepEqual(off.slot, slot)
      assert.equal(off.slot.validUntil, '2027-06-01')
    }
    assert.equal(documentsOffCalls, 0)

    let documentsDisabledCalls = 0
    const disabled = await resolvePersonCardSignedContractSlot(
      { documentsEnabled: true },
      slot,
      {
        listViaDocuments: async () => {
          documentsDisabledCalls += 1
          return { ok: false, reason: 'disabled' }
        },
      },
    )
    assert.equal(disabled.action, 'leave_unchanged')
    if (disabled.action === 'leave_unchanged') {
      assert.deepEqual(disabled.slot, slot)
      assert.equal(disabled.slot.validUntil, '2027-06-01')
    }
    assert.equal(documentsDisabledCalls, 1)

    const sent = await resolvePersonCardSignedContractSlot(
      { documentsEnabled: true },
      slot,
      {
        listViaDocuments: async () => ({ ok: true, value: [sentLink] }),
      },
    )
    assert.equal(sent.action, 'leave_unchanged')
    if (sent.action === 'leave_unchanged') {
      assert.deepEqual(sent.slot, slot)
    }
    assert.equal(pickSignedCompanyContractMediaId([sentLink]), '')

    const review = await resolvePersonCardSignedContractSlot(
      { documentsEnabled: true },
      slot,
      {
        listViaDocuments: async () => ({ ok: true, value: [reviewLink] }),
      },
    )
    assert.equal(review.action, 'leave_unchanged')
    if (review.action === 'leave_unchanged') {
      assert.deepEqual(review.slot, slot)
      assert.equal(review.slot.mediaId, 'media-slot-1')
      assert.equal(review.slot.validUntil, '2027-06-01')
    }
    assert.equal(pickSignedCompanyContractMediaId([reviewLink]), '')

    const storeSource = readFileSync(
      join(here, 'company-contract-signed-slot-store.ts'),
      'utf8',
    )
    const rulesSource = readFileSync(
      join(here, 'company-contract-signed-slot.ts'),
      'utf8',
    )
    const pageSource = readFileSync(
      join(here, 'admin/OnboardingPersonPage.tsx'),
      'utf8',
    )
    const procedureSource = readFileSync(join(here, 'procedure-store.ts'), 'utf8')
    const actionsSource = readFileSync(join(here, 'actions.ts'), 'utf8')
    assert.match(storeSource, /loadModuleDoor\('documents-api-server'\)/)
    assert.match(storeSource, /listDocumentLinks/)
    for (const source of [
      storeSource,
      rulesSource,
      pageSource,
      procedureSource,
      actionsSource,
    ]) {
      assert.equal(source.includes('sf_documents'), false)
      assert.equal(source.includes('@/modules/documents/schema'), false)
      assert.equal(source.includes('sfDocuments'), false)
    }
  })
})
