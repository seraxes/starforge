import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { createCompanyContractMemory } from './company-contract'

describe('company contract send / sign / countersign', () => {
  it('second template leaves first mediaId; countersign by another manager stores signature (success path)', async () => {
    let idN = 0
    const mem = createCompanyContractMemory({
      now: () => new Date('2026-12-04T12:00:00.000Z'),
      newId: () => `dlink-cc-${++idN}`,
    })
    mem.seedMedia('media-pinned-1')
    mem.seedMedia('media-newer-should-not-stick')

    const sent = await mem.sendThroughDoor(true, true, {
      subjectKind: 'onboarding',
      subjectId: 'person-1',
      templateId: 'company-contract-v1',
      mediaId: 'media-pinned-1',
      title: 'Company contract',
      submissionId: 'sub-1',
      address: 'Depot Road 1',
      evId: 'ev-99',
      createdBy: 'staff_1',
      signerEmail: 'driver@example.com',
    })
    assert.equal(sent.ok, true)
    if (!sent.ok) return
    assert.equal(sent.value.ok, true)
    if (!sent.value.ok) return
    assert.equal(sent.value.link.status, 'sent')
    assert.equal(sent.value.link.mediaId, 'media-pinned-1')
    assert.equal(sent.value.link.submissionId, 'sub-1')
    assert.equal(sent.value.link.address, 'Depot Road 1')
    assert.equal(sent.value.link.evId, 'ev-99')
    assert.equal(mem.linkCount(), 1)

    // Newer media on a re-send must not replace the pinned PDF.
    const resend = await mem.sendThroughDoor(true, true, {
      subjectKind: 'onboarding',
      subjectId: 'person-1',
      templateId: 'company-contract-v1',
      mediaId: 'media-newer-should-not-stick',
      title: 'Company contract',
      submissionId: 'sub-1',
      address: 'Depot Road 1',
      evId: 'ev-99',
      createdBy: 'staff_1',
      signerEmail: 'driver@example.com',
    })
    assert.equal(resend.ok, true)
    if (!resend.ok) return
    assert.equal(resend.value.ok, true)
    if (!resend.value.ok) return
    assert.equal(resend.value.link.mediaId, 'media-pinned-1')
    assert.equal(mem.linkCount(), 1)

    // Slice-6 drawn-image path: a row already on that path has no envelope id.
    mem.seedLink({
      id: 'dlink-drawn-1',
      subjectKind: 'onboarding',
      subjectId: 'person-drawn',
      templateId: 'company-contract-v1',
      mediaId: 'media-pinned-1',
      title: 'Company contract',
      status: 'sent',
      providerId: '',
      envelopeId: '',
      generation: 1,
      createdAt: new Date('2026-12-04T12:00:00.000Z'),
      createdBy: 'staff_1',
      submissionId: 'sub-1',
      address: 'Depot Road 1',
      evId: 'ev-99',
    })

    const signed = await mem.signThroughDoor(true, true, {
      subjectKind: 'onboarding',
      subjectId: 'person-drawn',
      templateId: 'company-contract-v1',
      signatureMediaId: 'sig-driver-1',
      accept: true,
      signerUserId: 'driver_1',
      activeTemplateId: 'company-contract-v2',
    })
    assert.equal(signed.ok, true)
    if (!signed.ok) return
    assert.equal(signed.value.ok, true)
    if (!signed.value.ok) return

    assert.equal(signed.value.link.status, 'review')
    assert.equal(signed.value.link.mediaId, 'media-pinned-1')
    assert.equal(signed.value.link.signerUserId, 'driver_1')
    assert.equal(signed.value.link.signerSignatureMediaId, 'sig-driver-1')
    assert.ok(signed.value.waiting)
    assert.equal(signed.value.waiting?.templateId, 'company-contract-v2')
    assert.equal(signed.value.waiting?.status, 'waiting')
    assert.equal(mem.linkCount(), 3)

    const first = mem.findByTemplate(
      'onboarding',
      'person-drawn',
      'company-contract-v1',
    )
    assert.ok(first)
    assert.equal(first.mediaId, 'media-pinned-1')

    const countersigned = await mem.countersignThroughDoor(true, true, {
      subjectKind: 'onboarding',
      subjectId: 'person-drawn',
      templateId: 'company-contract-v1',
      countersignerUserId: 'manager_2',
      signatureMediaId: 'sig-manager-2',
      hasDocumentsGrant: true,
    })
    assert.equal(countersigned.ok, true)
    if (!countersigned.ok) return
    assert.equal(countersigned.value.ok, true)
    if (!countersigned.value.ok) return
    assert.equal(countersigned.value.link.status, 'signed')
    assert.equal(countersigned.value.link.countersignerUserId, 'manager_2')
    assert.equal(
      countersigned.value.link.countersignerSignatureMediaId,
      'sig-manager-2',
    )
    assert.equal(countersigned.value.link.mediaId, 'media-pinned-1')
  })

  it('signing user refused as countersigner; no submission / no signature / no accept write nothing (failure path)', async () => {
    let idN = 0
    const mem = createCompanyContractMemory({
      now: () => new Date('2026-12-04T12:00:00.000Z'),
      newId: () => `dlink-fail-${++idN}`,
    })
    mem.seedMedia('media-1')

    const noSub = await mem.sendThroughDoor(true, true, {
      subjectKind: 'onboarding',
      subjectId: 'person-1',
      templateId: 'company-contract-v1',
      mediaId: 'media-1',
      submissionId: '',
      address: 'Somewhere',
      evId: 'ev-1',
      createdBy: 'staff_1',
      signerEmail: 'driver@example.com',
    })
    assert.equal(noSub.ok, true)
    if (!noSub.ok) return
    assert.equal(noSub.value.ok, false)
    if (noSub.value.ok) return
    assert.match(noSub.value.error, /submission/i)
    assert.equal(mem.linkCount(), 0)

    const packOff = await mem.sendThroughDoor(false, true, {
      subjectKind: 'onboarding',
      subjectId: 'person-1',
      templateId: 'company-contract-v1',
      mediaId: 'media-1',
      submissionId: 'sub-1',
      address: 'Somewhere',
      evId: 'ev-1',
      createdBy: 'staff_1',
      signerEmail: 'driver@example.com',
    })
    assert.deepEqual(packOff, { ok: false, reason: 'disabled' })
    assert.equal(mem.linkCount(), 0)

    mem.seedLink({
      id: 'dlink-drawn-fail',
      subjectKind: 'onboarding',
      subjectId: 'person-1',
      templateId: 'company-contract-v1',
      mediaId: 'media-1',
      title: 'Company contract',
      status: 'sent',
      providerId: '',
      envelopeId: '',
      generation: 1,
      createdAt: new Date('2026-12-04T12:00:00.000Z'),
      createdBy: 'staff_1',
      submissionId: 'sub-1',
      address: 'Somewhere',
      evId: 'ev-1',
    })
    assert.equal(mem.linkCount(), 1)

    const noSig = await mem.signThroughDoor(true, true, {
      subjectKind: 'onboarding',
      subjectId: 'person-1',
      templateId: 'company-contract-v1',
      signatureMediaId: '',
      accept: true,
      signerUserId: 'driver_1',
    })
    assert.equal(noSig.ok, true)
    if (!noSig.ok) return
    assert.equal(noSig.value.ok, false)
    if (noSig.value.ok) return
    assert.match(noSig.value.error, /signature/i)
    assert.equal(
      mem.findByTemplate('onboarding', 'person-1', 'company-contract-v1')?.status,
      'sent',
    )
    assert.equal(mem.linkCount(), 1)

    const noAccept = await mem.signThroughDoor(true, true, {
      subjectKind: 'onboarding',
      subjectId: 'person-1',
      templateId: 'company-contract-v1',
      signatureMediaId: 'sig-driver-1',
      accept: false,
      signerUserId: 'driver_1',
    })
    assert.equal(noAccept.ok, true)
    if (!noAccept.ok) return
    assert.equal(noAccept.value.ok, false)
    if (noAccept.value.ok) return
    assert.match(noAccept.value.error, /accept/i)
    assert.equal(
      mem.findByTemplate('onboarding', 'person-1', 'company-contract-v1')?.status,
      'sent',
    )
    assert.equal(mem.linkCount(), 1)

    const signed = await mem.signThroughDoor(true, true, {
      subjectKind: 'onboarding',
      subjectId: 'person-1',
      templateId: 'company-contract-v1',
      signatureMediaId: 'sig-driver-1',
      accept: true,
      signerUserId: 'driver_1',
    })
    assert.equal(signed.ok, true)
    if (!signed.ok) return
    assert.equal(signed.value.ok, true)
    assert.equal(mem.linkCount(), 1)

    const selfCountersign = await mem.countersignThroughDoor(true, true, {
      subjectKind: 'onboarding',
      subjectId: 'person-1',
      templateId: 'company-contract-v1',
      countersignerUserId: 'driver_1',
      signatureMediaId: 'sig-manager-self',
      hasDocumentsGrant: true,
    })
    assert.equal(selfCountersign.ok, true)
    if (!selfCountersign.ok) return
    assert.equal(selfCountersign.value.ok, false)
    if (selfCountersign.value.ok) return
    assert.match(selfCountersign.value.error, /cannot countersign/i)

    const after = mem.findByTemplate(
      'onboarding',
      'person-1',
      'company-contract-v1',
    )
    assert.ok(after)
    assert.equal(after.status, 'review')
    assert.equal(after.countersignerUserId, '')
    assert.equal(after.countersignerSignatureMediaId, '')
    assert.equal(mem.linkCount(), 1)
  })
})
