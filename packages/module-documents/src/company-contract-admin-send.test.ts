import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import type { SignatureProvider, SignatureProviderInfo } from '@/core/signatures/types'

import { applyAdminCompanyContractSend } from './company-contract-admin-send'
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
  subjectId: 'person-admin-1',
  templateId: 'company-contract-v1',
  mediaId: 'media-admin-pdf',
  title: 'Company contract',
  submissionId: 'sub-admin-1',
  address: 'Depot Road 1',
  evId: 'ev-99',
  createdBy: 'staff_1',
  signerEmail: 'driver@example.com',
}

function sendDeps(mem: ReturnType<typeof createCompanyContractMemory>) {
  return {
    provider: mem.provider,
    pdfReader: {
      async read(mediaId: string) {
        return mem.bag.media.files.get(mediaId) ?? null
      },
    },
  }
}

describe('admin company contract send', () => {
  it('staff bind a Media PDF to an onboarding subject and a QES send stores envelope id and status sent (success path)', async () => {
    let creates = 0
    const mem = createCompanyContractMemory({
      now: () => new Date('2026-12-29T12:00:00.000Z'),
      newId: () => 'dlink-admin-1',
      provider: stubProvider({
        id: 'qes_ready',
        qesCapable: true,
        onCreate: () => {
          creates += 1
        },
      }),
    })
    mem.seedMedia('media-admin-pdf')

    const sent = await applyAdminCompanyContractSend(
      true,
      { isAppAdmin: true, hasDocumentsEditGrant: false },
      mem.bag,
      sendInput,
      sendDeps(mem),
      { now: new Date('2026-12-29T12:00:00.000Z'), newId: () => 'dlink-admin-1' },
    )
    assert.equal(sent.ok, true)
    if (!sent.ok) return
    assert.equal(sent.value.ok, true)
    if (!sent.value.ok) return

    assert.equal(sent.value.link.subjectKind, 'onboarding')
    assert.equal(sent.value.link.subjectId, 'person-admin-1')
    assert.equal(sent.value.link.mediaId, 'media-admin-pdf')
    assert.equal(sent.value.link.status, 'sent')
    assert.equal(sent.value.link.envelopeId, 'qes_ready_env')
    assert.equal(sent.value.link.providerId, 'qes_ready')
    assert.equal(creates, 1)
    assert.equal(mem.linkCount(), 1)

    const grantMem = createCompanyContractMemory({
      now: () => new Date('2026-12-29T12:00:00.000Z'),
      newId: () => 'dlink-admin-grant',
      provider: stubProvider({ id: 'qes_ready', qesCapable: true }),
    })
    grantMem.seedMedia('media-admin-pdf')
    const grantSend = await applyAdminCompanyContractSend(
      true,
      { isAppAdmin: false, hasDocumentsEditGrant: true },
      grantMem.bag,
      sendInput,
      sendDeps(grantMem),
    )
    assert.equal(grantSend.ok, true)
    if (!grantSend.ok) return
    assert.equal(grantSend.value.ok, true)
    if (!grantSend.value.ok) return
    assert.equal(grantSend.value.link.status, 'sent')
    assert.equal(grantSend.value.link.envelopeId, 'qes_ready_env')
  })

  it('a viewer without the documents grant is refused; no QES-capable provider writes nothing (failure path)', async () => {
    let creates = 0
    const deniedMem = createCompanyContractMemory({
      provider: stubProvider({
        id: 'qes_ready',
        qesCapable: true,
        onCreate: () => {
          creates += 1
        },
      }),
    })
    deniedMem.seedMedia('media-admin-pdf')
    const denied = await applyAdminCompanyContractSend(
      true,
      { isAppAdmin: false, hasDocumentsEditGrant: false },
      deniedMem.bag,
      sendInput,
      sendDeps(deniedMem),
    )
    assert.deepEqual(denied, { ok: false, reason: 'disabled' })
    assert.equal(creates, 0)
    assert.equal(deniedMem.linkCount(), 0)

    const nonQes = createCompanyContractMemory({
      provider: stubProvider({
        id: 'esign_only',
        qesCapable: false,
        onCreate: () => {
          creates += 1
        },
      }),
    })
    nonQes.seedMedia('media-admin-pdf')
    const refused = await applyAdminCompanyContractSend(
      true,
      { isAppAdmin: true, hasDocumentsEditGrant: true },
      nonQes.bag,
      sendInput,
      sendDeps(nonQes),
    )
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
    notReady.seedMedia('media-admin-pdf')
    const unready = await applyAdminCompanyContractSend(
      true,
      { isAppAdmin: false, hasDocumentsEditGrant: true },
      notReady.bag,
      sendInput,
      sendDeps(notReady),
    )
    assert.equal(unready.ok, true)
    if (!unready.ok) return
    assert.equal(unready.value.ok, false)
    assert.equal(creates, 0)
    assert.equal(notReady.linkCount(), 0)

    const noSub = createCompanyContractMemory({
      provider: stubProvider({
        id: 'qes_ready',
        qesCapable: true,
        onCreate: () => {
          creates += 1
        },
      }),
    })
    noSub.seedMedia('media-admin-pdf')
    const missingSub = await applyAdminCompanyContractSend(
      true,
      { isAppAdmin: true, hasDocumentsEditGrant: false },
      noSub.bag,
      { ...sendInput, submissionId: '' },
      sendDeps(noSub),
    )
    assert.equal(missingSub.ok, true)
    if (!missingSub.ok) return
    assert.equal(missingSub.value.ok, false)
    if (missingSub.value.ok) return
    assert.match(missingSub.value.error, /Submission id/i)
    assert.equal(creates, 0)
    assert.equal(noSub.linkCount(), 0)

    const packOffMem = createCompanyContractMemory({
      provider: stubProvider({ id: 'qes_ready', qesCapable: true }),
    })
    packOffMem.seedMedia('media-admin-pdf')
    const packOff = await applyAdminCompanyContractSend(
      false,
      { isAppAdmin: true, hasDocumentsEditGrant: true },
      packOffMem.bag,
      sendInput,
      sendDeps(packOffMem),
    )
    assert.deepEqual(packOff, { ok: false, reason: 'disabled' })
    assert.equal(packOffMem.linkCount(), 0)
  })
})
