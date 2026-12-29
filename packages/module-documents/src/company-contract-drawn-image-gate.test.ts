import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import type { SignatureProvider, SignatureProviderInfo } from '@/core/signatures/types'

import { createCompanyContractMemory } from './company-contract'
import {
  companyContractLinkIsQes,
  companyContractLinkUsesDrawnImage,
} from './company-contract-rules'

function stubProvider(opts: {
  id: string
  qesCapable: boolean
  ready?: boolean
  envelopeId?: string
  onCreate?: () => void
}): SignatureProvider {
  return {
    async createEnvelope() {
      opts.onCreate?.()
      return {
        ok: true,
        provider: opts.id,
        envelopeId: opts.envelopeId ?? `${opts.id}_env`,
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
  subjectId: 'person-drawn-d5',
  templateId: 'company-contract-v1',
  mediaId: 'media-pinned-d5',
  title: 'Company contract',
  submissionId: 'sub-d5-1',
  address: 'Depot Road 1',
  evId: 'ev-99',
  createdBy: 'staff_1',
  signerEmail: 'driver@example.com',
}

describe('company contract drawn-image gate', () => {
  it('a row already on the drawn-image path still signs and countersigns with a signature Media id (success path)', async () => {
    const mem = createCompanyContractMemory({
      now: () => new Date('2026-12-29T15:00:00.000Z'),
      newId: () => 'dlink-drawn-d5-ok',
      provider: stubProvider({ id: 'qes_ready', qesCapable: true }),
    })
    mem.seedMedia('media-pinned-d5')
    mem.seedLink({
      id: 'dlink-drawn-d5-ok',
      subjectKind: 'onboarding',
      subjectId: 'person-drawn-d5',
      templateId: 'company-contract-v1',
      mediaId: 'media-pinned-d5',
      title: 'Company contract',
      status: 'sent',
      providerId: '',
      envelopeId: '',
      generation: 1,
      createdAt: new Date('2026-12-04T12:00:00.000Z'),
      createdBy: 'staff_1',
      submissionId: 'sub-d5-1',
      address: 'Depot Road 1',
      evId: 'ev-99',
    })

    const seeded = mem.findByTemplate(
      'onboarding',
      'person-drawn-d5',
      'company-contract-v1',
    )
    assert.ok(seeded)
    assert.equal(companyContractLinkUsesDrawnImage(seeded), true)
    assert.equal(companyContractLinkIsQes(seeded), false)

    const signed = await mem.signThroughDoor(true, true, {
      subjectKind: 'onboarding',
      subjectId: 'person-drawn-d5',
      templateId: 'company-contract-v1',
      signatureMediaId: 'sig-driver-d5',
      accept: true,
      signerUserId: 'driver_1',
    })
    assert.equal(signed.ok, true)
    if (!signed.ok) return
    assert.equal(signed.value.ok, true)
    if (!signed.value.ok) return
    assert.equal(signed.value.link.status, 'review')
    assert.equal(signed.value.link.mediaId, 'media-pinned-d5')
    assert.equal(signed.value.link.envelopeId, '')
    assert.equal(signed.value.link.signerSignatureMediaId, 'sig-driver-d5')

    const countersigned = await mem.countersignThroughDoor(true, true, {
      subjectKind: 'onboarding',
      subjectId: 'person-drawn-d5',
      templateId: 'company-contract-v1',
      countersignerUserId: 'manager_2',
      signatureMediaId: 'sig-manager-d5',
      hasDocumentsGrant: true,
    })
    assert.equal(countersigned.ok, true)
    if (!countersigned.ok) return
    assert.equal(countersigned.value.ok, true)
    if (!countersigned.value.ok) return
    assert.equal(countersigned.value.link.status, 'signed')
    assert.equal(countersigned.value.link.mediaId, 'media-pinned-d5')
    assert.equal(countersigned.value.link.envelopeId, '')
    assert.equal(
      countersigned.value.link.countersignerSignatureMediaId,
      'sig-manager-d5',
    )
    assert.equal(mem.linkCount(), 1)
  })

  it('a new send cannot start the drawn-image path; a QES row refuses drawn-image sign (failure path)', async () => {
    let creates = 0
    const mem = createCompanyContractMemory({
      now: () => new Date('2026-12-29T15:00:00.000Z'),
      newId: () => 'dlink-qes-d5-fail',
      provider: stubProvider({
        id: 'qes_ready',
        qesCapable: true,
        onCreate: () => {
          creates += 1
        },
      }),
    })
    mem.seedMedia('media-pinned-qes-d5')

    const sent = await mem.sendThroughDoor(true, true, {
      ...sendInput,
      subjectId: 'person-qes-d5',
      mediaId: 'media-pinned-qes-d5',
      submissionId: 'sub-qes-d5',
    })
    assert.equal(sent.ok, true)
    if (!sent.ok) return
    assert.equal(sent.value.ok, true)
    if (!sent.value.ok) return
    assert.equal(sent.value.link.status, 'sent')
    assert.equal(sent.value.link.envelopeId, 'qes_ready_env')
    assert.equal(companyContractLinkIsQes(sent.value.link), true)
    assert.equal(companyContractLinkUsesDrawnImage(sent.value.link), false)
    assert.equal(creates, 1)
    assert.equal(mem.linkCount(), 1)

    const drawn = await mem.signThroughDoor(true, true, {
      subjectKind: 'onboarding',
      subjectId: 'person-qes-d5',
      templateId: 'company-contract-v1',
      signatureMediaId: 'sig-driver-qes-d5',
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
      'person-qes-d5',
      'company-contract-v1',
    )
    assert.ok(afterDrawn)
    assert.equal(afterDrawn.status, 'sent')
    assert.equal(afterDrawn.envelopeId, 'qes_ready_env')
    assert.equal(afterDrawn.signerSignatureMediaId, '')
    assert.equal(mem.linkCount(), 1)

    const noEnvelope = createCompanyContractMemory({
      now: () => new Date('2026-12-29T15:00:00.000Z'),
      newId: () => 'dlink-no-env-d5',
      provider: stubProvider({
        id: 'qes_ready',
        qesCapable: true,
        envelopeId: '',
        onCreate: () => {
          creates += 1
        },
      }),
    })
    noEnvelope.seedMedia('media-pinned-qes-d5')
    const refusedEmpty = await noEnvelope.sendThroughDoor(true, true, {
      ...sendInput,
      subjectId: 'person-empty-env-d5',
      mediaId: 'media-pinned-qes-d5',
      submissionId: 'sub-empty-env-d5',
    })
    assert.equal(refusedEmpty.ok, true)
    if (!refusedEmpty.ok) return
    assert.equal(refusedEmpty.value.ok, false)
    if (refusedEmpty.value.ok) return
    assert.match(refusedEmpty.value.error, /envelope|drawn-image/i)
    assert.equal(noEnvelope.linkCount(), 0)

    const nonQes = createCompanyContractMemory({
      provider: stubProvider({
        id: 'esign_only',
        qesCapable: false,
        onCreate: () => {
          creates += 1
        },
      }),
    })
    nonQes.seedMedia('media-pinned-qes-d5')
    const refused = await nonQes.sendThroughDoor(true, true, {
      ...sendInput,
      subjectId: 'person-non-qes-d5',
      mediaId: 'media-pinned-qes-d5',
      submissionId: 'sub-non-qes-d5',
    })
    assert.equal(refused.ok, true)
    if (!refused.ok) return
    assert.equal(refused.value.ok, false)
    if (refused.value.ok) return
    assert.match(refused.value.error, /QES-capable/i)
    assert.equal(nonQes.linkCount(), 0)
    assert.equal(creates, 2)
  })
})
