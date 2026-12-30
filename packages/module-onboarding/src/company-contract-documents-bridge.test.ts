import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  ONBOARDING_COMPANY_CONTRACT_SUBJECT_KIND,
  buildPersonCardCompanyContractSendDoorInput,
  resolvePersonCardCompanyContractSend,
  type CompanyContractSendDoorInput,
  type PersonCardCompanyContractSendInput,
  type PersonCardContractSlotSnapshot,
} from './company-contract-documents-bridge'

const here = dirname(fileURLToPath(import.meta.url))

const slot: PersonCardContractSlotSnapshot = {
  mediaId: 'media-slot-1',
  validUntil: '2027-06-01',
}

const sendInput: PersonCardCompanyContractSendInput = {
  userId: 'user-1',
  templateId: 'company-contract-v1',
  mediaId: 'media-pdf-1',
  title: 'Company contract',
  submissionId: 'sub-1',
  address: 'Main street 1',
  evId: 'EV-99',
  createdBy: 'staff_1',
  signerEmail: 'courier@example.com',
  signerName: 'Courier Name',
  companySignerEmail: 'company@example.com',
  companySignerName: 'Company Signer',
  authorized: true,
}

describe('onboarding person-card company-contract send', () => {
  it('staff send calls sendCompanyContract through the Documents door and passes submissionId, address, ev_id, mediaId, and signer fields (success path)', async () => {
    let documentsCalls = 0
    const captured: { args: CompanyContractSendDoorInput | null } = { args: null }

    const result = await resolvePersonCardCompanyContractSend(
      { documentsEnabled: true },
      sendInput,
      slot,
      {
        sendViaDocuments: async (args) => {
          documentsCalls += 1
          captured.args = args
          return {
            ok: true,
            value: { ok: true, link: { envelopeId: 'env-1', status: 'sent' } },
          }
        },
      },
    )

    assert.equal(result.action, 'sent')
    if (result.action === 'sent') {
      assert.equal(result.envelopeId, 'env-1')
      assert.equal(result.status, 'sent')
      assert.deepEqual(result.slot, slot)
    }
    assert.equal(documentsCalls, 1)
    assert.ok(captured.args)
    assert.equal(captured.args.subjectKind, ONBOARDING_COMPANY_CONTRACT_SUBJECT_KIND)
    assert.equal(captured.args.subjectId, 'user-1')
    assert.equal(captured.args.submissionId, 'sub-1')
    assert.equal(captured.args.address, 'Main street 1')
    assert.equal(captured.args.evId, 'EV-99')
    assert.equal(captured.args.mediaId, 'media-pdf-1')
    assert.equal(captured.args.signerEmail, 'courier@example.com')
    assert.equal(captured.args.signerName, 'Courier Name')
    assert.equal(captured.args.companySignerEmail, 'company@example.com')
    assert.equal(captured.args.companySignerName, 'Company Signer')
    assert.equal(captured.args.authorized, true)
    assert.deepEqual(
      captured.args,
      buildPersonCardCompanyContractSendDoorInput(sendInput),
    )
  })

  it('Documents off or disabled leaves the contract slot unchanged; Onboarding does not read Documents tables (failure path)', async () => {
    let documentsOffCalls = 0
    const off = await resolvePersonCardCompanyContractSend(
      { documentsEnabled: false },
      sendInput,
      slot,
      {
        sendViaDocuments: async () => {
          documentsOffCalls += 1
          throw new Error('Documents door must not run when pack is off')
        },
      },
    )
    assert.equal(off.action, 'leave_unchanged')
    if (off.action === 'leave_unchanged') {
      assert.deepEqual(off.slot, slot)
    }
    assert.equal(documentsOffCalls, 0)

    let documentsDisabledCalls = 0
    const disabled = await resolvePersonCardCompanyContractSend(
      { documentsEnabled: true },
      { ...sendInput, authorized: false },
      slot,
      {
        sendViaDocuments: async (args) => {
          documentsDisabledCalls += 1
          assert.equal(args.authorized, false)
          return { ok: false, reason: 'disabled' }
        },
      },
    )
    assert.equal(disabled.action, 'leave_unchanged')
    if (disabled.action === 'leave_unchanged') {
      assert.deepEqual(disabled.slot, slot)
    }
    assert.equal(documentsDisabledCalls, 1)

    const storeSource = readFileSync(
      join(here, 'company-contract-send-store.ts'),
      'utf8',
    )
    const bridgeSource = readFileSync(
      join(here, 'company-contract-documents-bridge.ts'),
      'utf8',
    )
    const actionsSource = readFileSync(join(here, 'actions.ts'), 'utf8')
    assert.match(storeSource, /loadModuleDoor\('documents-api-server'\)/)
    assert.match(storeSource, /sendCompanyContract/)
    for (const source of [storeSource, bridgeSource, actionsSource]) {
      assert.equal(source.includes('sf_documents'), false)
      assert.equal(source.includes('@/modules/documents/schema'), false)
      assert.equal(source.includes('sfDocuments'), false)
    }
  })
})
