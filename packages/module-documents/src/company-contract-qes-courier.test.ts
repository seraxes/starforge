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
  ready?: boolean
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
      return { ok: true, provider: opts.id, envelopeId, status: 'sent' }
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
        ready: opts.ready !== false,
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

describe('company contract QES courier sign', () => {
  it('qes send stores envelope id; courier webhook sets review and stores signed mediaId once (success path)', async () => {
    let created: CreateSignatureEnvelopeInput | null = null
    const mem = createCompanyContractMemory({
      now: () => new Date('2026-12-29T13:00:00.000Z'),
      newId: () => 'dlink-qes-courier-1',
      newMediaId: (() => {
        let n = 0
        return () => `media-qes-signed-${++n}`
      })(),
      newReceiptId: (() => {
        let n = 0
        return () => `receipt-qes-${++n}`
      })(),
      provider: stubProvider({
        id: 'qes_ready',
        qesCapable: true,
        onCreate: (input) => {
          created = input
        },
      }),
    })
    mem.seedMedia('media-pinned-qes')

    const sent = await mem.sendThroughDoor(true, true, sendInput)
    assert.equal(sent.ok, true)
    if (!sent.ok) return
    assert.equal(sent.value.ok, true)
    if (!sent.value.ok) return

    assert.equal(sent.value.link.status, 'sent')
    assert.equal(sent.value.link.mediaId, 'media-pinned-qes')
    assert.equal(sent.value.link.providerId, 'qes_ready')
    assert.equal(sent.value.link.envelopeId, 'qes_ready_env')
    assert.equal(created?.level, 'qes')
    assert.equal(created?.signers?.length, 2)
    assert.equal(created?.signers?.[0]?.role, 'courier')
    assert.equal(created?.signers?.[1]?.role, 'company')
    assert.equal(mem.linkCount(), 1)
    assert.equal(mem.mediaCount(), 1)

    const first = await mem.webhookThroughDoor(true, true, {
      providerId: 'qes_ready',
      providerEventId: 'evt-courier-1',
      envelopeId: 'qes_ready_env',
      status: 'signed',
    })
    assert.equal(first.ok, true)
    if (!first.ok) return
    assert.equal(first.value.ok, true)
    if (!first.value.ok) return

    assert.equal(first.value.replay, false)
    assert.equal(first.value.link.status, 'review')
    assert.equal(first.value.link.mediaId, 'media-qes-signed-1')
    assert.notEqual(first.value.link.mediaId, 'media-pinned-qes')
    assert.equal(first.value.receipt.providerEventId, 'evt-courier-1')
    assert.equal(first.value.receipt.mediaId, 'media-qes-signed-1')
    assert.equal(mem.linkCount(), 1)
    assert.equal(mem.receiptCount(), 1)
    assert.equal(mem.mediaCount(), 2)

    const replay = await mem.webhookThroughDoor(true, true, {
      providerId: 'qes_ready',
      providerEventId: 'evt-courier-1',
      envelopeId: 'qes_ready_env',
      status: 'signed',
    })
    assert.equal(replay.ok, true)
    if (!replay.ok) return
    assert.equal(replay.value.ok, true)
    if (!replay.value.ok) return

    assert.equal(replay.value.replay, true)
    assert.equal(replay.value.link.status, 'review')
    assert.equal(replay.value.link.mediaId, 'media-qes-signed-1')
    assert.equal(mem.linkCount(), 1)
    assert.equal(mem.receiptCount(), 1)
    assert.equal(mem.mediaCount(), 2)
  })

  it('drawn-image sign on a QES row writes nothing; pack off or authz failure returns disabled (failure path)', async () => {
    const mem = createCompanyContractMemory({
      now: () => new Date('2026-12-29T13:00:00.000Z'),
      newId: () => 'dlink-qes-courier-fail',
      newMediaId: () => 'media-qes-should-not-write',
      provider: stubProvider({ id: 'qes_ready', qesCapable: true }),
    })
    mem.seedMedia('media-pinned-qes')

    const sent = await mem.sendThroughDoor(true, true, sendInput)
    assert.equal(sent.ok, true)
    if (!sent.ok) return
    assert.equal(sent.value.ok, true)
    if (!sent.value.ok) return
    assert.equal(sent.value.link.envelopeId, 'qes_ready_env')
    assert.equal(mem.linkCount(), 1)
    assert.equal(mem.mediaCount(), 1)

    const drawn = await mem.signThroughDoor(true, true, {
      subjectKind: 'onboarding',
      subjectId: 'person-1',
      templateId: 'company-contract-v1',
      signatureMediaId: 'sig-driver-qes',
      accept: true,
      signerUserId: 'driver_1',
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
    assert.equal(afterDrawn.status, 'sent')
    assert.equal(afterDrawn.mediaId, 'media-pinned-qes')
    assert.equal(afterDrawn.signerSignatureMediaId, '')
    assert.equal(mem.linkCount(), 1)
    assert.equal(mem.mediaCount(), 1)
    assert.equal(mem.receiptCount(), 0)

    const packOff = await mem.webhookThroughDoor(false, true, {
      providerId: 'qes_ready',
      providerEventId: 'evt-off',
      envelopeId: 'qes_ready_env',
      status: 'signed',
    })
    assert.deepEqual(packOff, { ok: false, reason: 'disabled' })
    assert.equal(mem.receiptCount(), 0)
    assert.equal(
      mem.findByTemplate('onboarding', 'person-1', 'company-contract-v1')?.status,
      'sent',
    )
    assert.equal(
      mem.findByTemplate('onboarding', 'person-1', 'company-contract-v1')
        ?.mediaId,
      'media-pinned-qes',
    )

    const authz = await mem.webhookThroughDoor(true, false, {
      providerId: 'qes_ready',
      providerEventId: 'evt-authz',
      envelopeId: 'qes_ready_env',
      status: 'signed',
    })
    assert.deepEqual(authz, { ok: false, reason: 'disabled' })
    assert.equal(mem.receiptCount(), 0)
    assert.equal(mem.mediaCount(), 1)

    const nonQes = createCompanyContractMemory({
      provider: stubProvider({ id: 'esign_only', qesCapable: false }),
    })
    nonQes.seedMedia('media-pinned-qes')
    const refused = await nonQes.sendThroughDoor(true, true, sendInput)
    assert.equal(refused.ok, true)
    if (!refused.ok) return
    assert.equal(refused.value.ok, false)
    if (refused.value.ok) return
    assert.match(refused.value.error, /QES-capable/i)
    assert.equal(nonQes.linkCount(), 0)
  })
})
