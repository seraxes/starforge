import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import type {
  CreateSignatureEnvelopeInput,
  SignatureProvider,
  SignatureProviderInfo,
} from '@/core/signatures/types'

import { createCompanyContractMemory } from './company-contract'

function stubProvider(opts: {
  id: string
  qesCapable: boolean
  status?: 'sent' | 'signed'
  onCreate?: (input: CreateSignatureEnvelopeInput) => void
}): SignatureProvider {
  return {
    async createEnvelope(input) {
      opts.onCreate?.(input)
      return {
        ok: true,
        provider: opts.id,
        envelopeId: `${opts.id}_env`,
        status: 'sent',
      }
    },
    async getStatus(envelopeId: string) {
      return {
        ok: true,
        provider: opts.id,
        envelopeId,
        status: opts.status ?? 'signed',
      }
    },
    async downloadSignedPdf(envelopeId: string) {
      return {
        ok: true,
        provider: opts.id,
        envelopeId,
        bytes: Buffer.from(`%PDF-1.4 signed ${envelopeId}\n`, 'utf8'),
        filename: `${envelopeId}-signed.pdf`,
      }
    },
    info(): SignatureProviderInfo {
      return {
        provider: opts.id,
        label: opts.id,
        enabled: true,
        ready: true,
        qesCapable: opts.qesCapable,
      }
    },
  }
}

const sendInput = {
  subjectKind: 'onboarding',
  subjectId: 'person-1',
  templateId: 'company-contract-v1',
  mediaId: 'media-pinned-qes',
  title: 'Company contract',
  submissionId: 'sub-qes-1',
  address: 'Depot Road 1',
  evId: 'ev-99',
  createdBy: 'staff_1',
  signerEmail: 'driver@example.com',
  companySignerEmail: 'company@example.com',
}

async function sendAndCourierReview(
  mem: ReturnType<typeof createCompanyContractMemory>,
) {
  const sent = await mem.sendThroughDoor(true, true, sendInput)
  assert.equal(sent.ok, true)
  if (!sent.ok) return null
  assert.equal(sent.value.ok, true)
  if (!sent.value.ok) return null

  const courier = await mem.webhookThroughDoor(true, true, {
    providerId: 'qes_ready',
    providerEventId: 'evt-courier-1',
    envelopeId: 'qes_ready_env',
    status: 'signed',
  })
  assert.equal(courier.ok, true)
  if (!courier.ok) return null
  assert.equal(courier.value.ok, true)
  if (!courier.value.ok) return null
  assert.equal(courier.value.link.status, 'review')

  const current = mem.findByTemplate(
    'onboarding',
    'person-1',
    'company-contract-v1',
  )
  assert.ok(current)
  mem.seedLink({ ...current, signerUserId: 'driver_1' })
  return mem.findByTemplate('onboarding', 'person-1', 'company-contract-v1')
}

describe('company contract QES countersign', () => {
  it('company QES countersign by a different manager stores the signed mediaId (success path)', async () => {
    const mem = createCompanyContractMemory({
      now: () => new Date('2026-12-29T14:00:00.000Z'),
      newId: () => 'dlink-qes-countersign-1',
      newMediaId: (() => {
        let n = 0
        return () => `media-qes-signed-${++n}`
      })(),
      newReceiptId: (() => {
        let n = 0
        return () => `receipt-qes-cs-${++n}`
      })(),
      provider: stubProvider({ id: 'qes_ready', qesCapable: true }),
    })
    mem.seedMedia('media-pinned-qes')

    const review = await sendAndCourierReview(mem)
    assert.ok(review)
    assert.equal(review.status, 'review')
    assert.equal(review.mediaId, 'media-qes-signed-1')
    assert.equal(review.signerUserId, 'driver_1')
    assert.equal(mem.mediaCount(), 2)

    const countersigned = await mem.countersignThroughDoor(true, true, {
      subjectKind: 'onboarding',
      subjectId: 'person-1',
      templateId: 'company-contract-v1',
      countersignerUserId: 'manager_2',
      hasDocumentsGrant: true,
    })
    assert.equal(countersigned.ok, true)
    if (!countersigned.ok) return
    assert.equal(countersigned.value.ok, true)
    if (!countersigned.value.ok) return

    assert.equal(countersigned.value.link.status, 'signed')
    assert.equal(countersigned.value.link.mediaId, 'media-qes-signed-2')
    assert.notEqual(countersigned.value.link.mediaId, 'media-qes-signed-1')
    assert.equal(countersigned.value.link.countersignerUserId, 'manager_2')
    assert.equal(countersigned.value.link.countersignerSignatureMediaId, '')
    assert.equal(countersigned.value.link.envelopeId, 'qes_ready_env')
    assert.equal(mem.linkCount(), 1)
    assert.equal(mem.mediaCount(), 3)

    const voided = await mem.voidThroughDoor(true, true, {
      subjectKind: 'onboarding',
      subjectId: 'person-1',
      templateId: 'company-contract-v1',
    })
    assert.equal(voided.ok, true)
    if (!voided.ok) return
    assert.equal(voided.value.ok, true)
    if (!voided.value.ok) return
    assert.equal(voided.value.link.status, 'void')
    assert.equal(voided.value.link.mediaId, 'media-qes-signed-2')
    assert.equal(mem.linkCount(), 1)
  })

  it('signing user and drawn-image countersign on a QES row write nothing (failure path)', async () => {
    const mem = createCompanyContractMemory({
      now: () => new Date('2026-12-29T14:00:00.000Z'),
      newId: () => 'dlink-qes-countersign-fail',
      newMediaId: (() => {
        let n = 0
        return () => `media-qes-fail-${++n}`
      })(),
      provider: stubProvider({ id: 'qes_ready', qesCapable: true }),
    })
    mem.seedMedia('media-pinned-qes')

    const review = await sendAndCourierReview(mem)
    assert.ok(review)
    const mediaAfterCourier = review.mediaId
    assert.equal(mem.linkCount(), 1)
    assert.equal(mem.mediaCount(), 2)

    const selfCountersign = await mem.countersignThroughDoor(true, true, {
      subjectKind: 'onboarding',
      subjectId: 'person-1',
      templateId: 'company-contract-v1',
      countersignerUserId: 'driver_1',
      hasDocumentsGrant: true,
    })
    assert.equal(selfCountersign.ok, true)
    if (!selfCountersign.ok) return
    assert.equal(selfCountersign.value.ok, false)
    if (selfCountersign.value.ok) return
    assert.match(selfCountersign.value.error, /cannot countersign/i)

    const afterSelf = mem.findByTemplate(
      'onboarding',
      'person-1',
      'company-contract-v1',
    )
    assert.ok(afterSelf)
    assert.equal(afterSelf.status, 'review')
    assert.equal(afterSelf.mediaId, mediaAfterCourier)
    assert.equal(afterSelf.countersignerUserId, '')
    assert.equal(mem.linkCount(), 1)
    assert.equal(mem.mediaCount(), 2)

    const drawn = await mem.countersignThroughDoor(true, true, {
      subjectKind: 'onboarding',
      subjectId: 'person-1',
      templateId: 'company-contract-v1',
      countersignerUserId: 'manager_2',
      signatureMediaId: 'sig-manager-qes',
      hasDocumentsGrant: true,
    })
    assert.equal(drawn.ok, true)
    if (!drawn.ok) return
    assert.equal(drawn.value.ok, false)
    if (drawn.value.ok) return
    assert.match(drawn.value.error, /QES|drawn/i)

    const afterDrawn = mem.findByTemplate(
      'onboarding',
      'person-1',
      'company-contract-v1',
    )
    assert.ok(afterDrawn)
    assert.equal(afterDrawn.status, 'review')
    assert.equal(afterDrawn.mediaId, mediaAfterCourier)
    assert.equal(afterDrawn.countersignerUserId, '')
    assert.equal(afterDrawn.countersignerSignatureMediaId, '')
    assert.equal(mem.linkCount(), 1)
    assert.equal(mem.mediaCount(), 2)

    const packOff = await mem.countersignThroughDoor(false, true, {
      subjectKind: 'onboarding',
      subjectId: 'person-1',
      templateId: 'company-contract-v1',
      countersignerUserId: 'manager_2',
      hasDocumentsGrant: true,
    })
    assert.deepEqual(packOff, { ok: false, reason: 'disabled' })
    assert.equal(
      mem.findByTemplate('onboarding', 'person-1', 'company-contract-v1')
        ?.status,
      'review',
    )
    assert.equal(mem.mediaCount(), 2)
  })
})
