import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  RESOURCES_HANDOVER_SUBJECT_KIND,
  RESOURCES_HANDOVER_TEMPLATE_ID,
  attachHandoverIdsToIssueMovements,
  buildHandoverDocumentValues,
  resolveIssueHandoverProtocol,
  type HandoverDocumentsRenderInput,
} from './handover-protocol'
import type { ResourceMovementPlan } from './types'

function issuePlan(partial?: Partial<ResourceMovementPlan>): ResourceMovementPlan {
  return {
    itemId: 'ritem_1',
    typeId: 'rtype_1',
    kind: 'issue',
    quantity: 1,
    holderKind: 'user',
    holderId: 'user_a',
    actorUserId: 'staff_1',
    documentLinkId: '',
    mediaId: '',
    ticketId: '',
    ...partial,
  }
}

describe('resources handover protocol (R3)', () => {
  it('type does not require a protocol: does not call Documents; ids stay empty (success path)', async () => {
    let called = 0
    const result = await resolveIssueHandoverProtocol(
      {
        handoverDocumentRequired: false,
        personUserId: 'user_a',
        personName: 'Ada',
        itemLabel: 'Scanner 14',
        typeLabel: 'Scanner',
        actorUserId: 'staff_1',
        authorized: true,
      },
      {
        renderViaDocuments: async () => {
          called += 1
          throw new Error('Documents must not run when the type does not require a protocol')
        },
      },
    )
    assert.deepEqual(result, {
      ok: true,
      mediaId: '',
      documentLinkId: '',
      calledDocuments: false,
    })
    assert.equal(called, 0)
  })

  it('Documents door disabled: issue still proceeds with empty ids (success path)', async () => {
    let called = 0
    const result = await resolveIssueHandoverProtocol(
      {
        handoverDocumentRequired: true,
        personUserId: 'user_a',
        itemLabel: 'Scanner 14',
        actorUserId: 'staff_1',
        authorized: true,
      },
      {
        renderViaDocuments: async (args) => {
          called += 1
          assert.equal(args.templateId, RESOURCES_HANDOVER_TEMPLATE_ID)
          assert.equal(args.subjectKind, RESOURCES_HANDOVER_SUBJECT_KIND)
          assert.equal(args.subjectId, 'user_a')
          return { ok: false, reason: 'disabled' }
        },
      },
    )
    assert.deepEqual(result, {
      ok: true,
      mediaId: '',
      documentLinkId: '',
      calledDocuments: true,
    })
    assert.equal(called, 1)
  })

  it('Documents returns a media id: store media id and link id (success path)', async () => {
    const seen: { input?: HandoverDocumentsRenderInput } = {}
    const result = await resolveIssueHandoverProtocol(
      {
        handoverDocumentRequired: true,
        personUserId: 'user_a',
        personName: 'Ada Lovelace',
        itemLabel: 'Scanner 14',
        typeLabel: 'Scanner',
        actorUserId: 'staff_1',
        authorized: true,
      },
      {
        renderViaDocuments: async (args) => {
          seen.input = args
          return {
            ok: true,
            value: {
              ok: true,
              mediaId: 'media_handover_1',
              link: { id: 'dlink_handover_1' },
            },
          }
        },
      },
    )
    assert.deepEqual(result, {
      ok: true,
      mediaId: 'media_handover_1',
      documentLinkId: 'dlink_handover_1',
      calledDocuments: true,
    })
    const captured = seen.input
    if (!captured) throw new Error('documents render was not called')
    assert.equal(captured.subjectKind, RESOURCES_HANDOVER_SUBJECT_KIND)
    assert.equal(captured.subjectId, 'user_a')
    assert.equal(captured.templateId, RESOURCES_HANDOVER_TEMPLATE_ID)
    assert.deepEqual(
      captured.values,
      buildHandoverDocumentValues({
        personUserId: 'user_a',
        personName: 'Ada Lovelace',
        itemLabel: 'Scanner 14',
        typeLabel: 'Scanner',
      }),
    )
  })

  it('Documents render error (including missing template): refuse the issue (failure path)', async () => {
    const result = await resolveIssueHandoverProtocol(
      {
        handoverDocumentRequired: true,
        personUserId: 'user_a',
        itemLabel: 'Scanner 14',
        actorUserId: 'staff_1',
        authorized: true,
      },
      {
        renderViaDocuments: async () => ({
          ok: true,
          value: { ok: false, error: 'Template not found.' },
        }),
      },
    )
    assert.equal(result.ok, false)
    if (result.ok) return
    assert.match(result.error, /Template not found/i)
    assert.equal(result.calledDocuments, true)
  })

  it('attachHandoverIdsToIssueMovements fills issue only; return stays empty', () => {
    const returnPlan: ResourceMovementPlan = {
      ...issuePlan({ kind: 'return', holderId: 'user_old' }),
      kind: 'return',
    }
    const patched = attachHandoverIdsToIssueMovements(
      [returnPlan, issuePlan({ holderId: 'user_b' })],
      { mediaId: 'media_1', documentLinkId: 'dlink_1' },
    )
    assert.equal(patched.length, 2)
    assert.equal(patched[0]?.kind, 'return')
    assert.equal(patched[0]?.mediaId, '')
    assert.equal(patched[0]?.documentLinkId, '')
    assert.equal(patched[1]?.kind, 'issue')
    assert.equal(patched[1]?.mediaId, 'media_1')
    assert.equal(patched[1]?.documentLinkId, 'dlink_1')
  })

  it('transfer render refuse leaves no movements to write (failure path)', async () => {
    // Pure plan still builds return+issue; store must not write when resolve fails.
    const refused = await resolveIssueHandoverProtocol(
      {
        handoverDocumentRequired: true,
        personUserId: 'user_b',
        itemLabel: 'Scanner 14',
        actorUserId: 'staff_1',
        authorized: true,
      },
      {
        renderViaDocuments: async () => ({
          ok: true,
          value: { ok: false, error: 'Missing template resources-handover.' },
        }),
      },
    )
    assert.equal(refused.ok, false)
    if (refused.ok) return
    // Caller must skip applyHolderPlan — neither return nor issue is written.
    assert.equal('mediaId' in refused, false)
  })
})
