import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import type { SignatureProvider, SignatureProviderInfo } from '@/core/signatures/types'

import { createCompanyContractMemory } from './company-contract'

function stubProvider(opts: {
  id: string
  qesCapable: boolean
  ready?: boolean
  onCreate?: () => void
}): SignatureProvider {
  return {
    async createEnvelope() {
      opts.onCreate?.()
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
        bytes: Buffer.from('%PDF'),
        filename: `${envelopeId}.pdf`,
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
}

describe('company contract QES send', () => {
  it('new send with a QES-capable provider stores envelope id and status sent (success path)', async () => {
    let creates = 0
    const mem = createCompanyContractMemory({
      now: () => new Date('2026-12-29T12:00:00.000Z'),
      newId: () => 'dlink-qes-1',
      provider: stubProvider({
        id: 'qes_ready',
        qesCapable: true,
        onCreate: () => {
          creates += 1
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
    assert.equal(sent.value.link.submissionId, 'sub-qes-1')
    assert.equal(sent.value.link.address, 'Depot Road 1')
    assert.equal(sent.value.link.evId, 'ev-99')
    assert.equal(creates, 1)
    assert.equal(mem.linkCount(), 1)
  })

  it('missing or non-QES provider writes nothing; pack off returns disabled (failure path)', async () => {
    let creates = 0
    const nonQes = createCompanyContractMemory({
      now: () => new Date('2026-12-29T12:00:00.000Z'),
      newId: () => 'dlink-qes-fail',
      provider: stubProvider({
        id: 'esign_only',
        qesCapable: false,
        onCreate: () => {
          creates += 1
        },
      }),
    })
    nonQes.seedMedia('media-pinned-qes')

    const refused = await nonQes.sendThroughDoor(true, true, sendInput)
    assert.equal(refused.ok, true)
    if (!refused.ok) return
    assert.equal(refused.value.ok, false)
    if (refused.value.ok) return
    assert.match(refused.value.error, /QES-capable/i)
    assert.equal(creates, 0)
    assert.equal(nonQes.linkCount(), 0)

    const notReady = createCompanyContractMemory({
      provider: stubProvider({
        id: 'qes_unready',
        qesCapable: true,
        ready: false,
        onCreate: () => {
          creates += 1
        },
      }),
    })
    notReady.seedMedia('media-pinned-qes')
    const unready = await notReady.sendThroughDoor(true, true, sendInput)
    assert.equal(unready.ok, true)
    if (!unready.ok) return
    assert.equal(unready.value.ok, false)
    assert.equal(creates, 0)
    assert.equal(notReady.linkCount(), 0)

    const packOffMem = createCompanyContractMemory({
      provider: stubProvider({ id: 'qes_ready', qesCapable: true }),
    })
    packOffMem.seedMedia('media-pinned-qes')
    const packOff = await packOffMem.sendThroughDoor(false, true, sendInput)
    assert.deepEqual(packOff, { ok: false, reason: 'disabled' })
    assert.equal(packOffMem.linkCount(), 0)

    const authzMem = createCompanyContractMemory({
      provider: stubProvider({ id: 'qes_ready', qesCapable: true }),
    })
    authzMem.seedMedia('media-pinned-qes')
    const authz = await authzMem.sendThroughDoor(true, false, sendInput)
    assert.deepEqual(authz, { ok: false, reason: 'disabled' })
    assert.equal(authzMem.linkCount(), 0)
  })
})
