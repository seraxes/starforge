/**
 * Resources R3 — handover protocol through Documents (pure).
 *
 * Caller passes merge values. Documents does not read Resources tables.
 * Return and lost never call this helper.
 * Tests inject the Documents door result — no database required.
 */

import type { ResourceMovementPlan } from './types'

export const RESOURCES_HANDOVER_TEMPLATE_ID = 'resources-handover' as const
export const RESOURCES_HANDOVER_SUBJECT_KIND = 'user' as const

export type HandoverDocumentsRenderInput = {
  subjectKind: typeof RESOURCES_HANDOVER_SUBJECT_KIND
  subjectId: string
  templateId: typeof RESOURCES_HANDOVER_TEMPLATE_ID
  title: string
  createdBy: string
  values: Record<string, string>
  authorized: boolean
}

/** Shape of `@/modules/documents/api.server` renderDocumentTemplate door result. */
export type HandoverDocumentsDoorResult =
  | {
      ok: true
      value:
        | { ok: true; mediaId: string; link: { id: string } }
        | { ok: false; error: string }
    }
  | { ok: false; reason: 'disabled' }

export type HandoverResolveOk = {
  ok: true
  mediaId: string
  documentLinkId: string
  calledDocuments: boolean
}

export type HandoverResolveFail = {
  ok: false
  error: string
  calledDocuments: boolean
}

/** Merge values passed to Documents render — person + item labels the caller already has. */
export function buildHandoverDocumentValues(input: {
  personUserId: string
  personName?: string
  itemLabel: string
  typeLabel?: string
}): Record<string, string> {
  const values: Record<string, string> = {
    personUserId: String(input.personUserId ?? '').trim(),
    itemLabel: String(input.itemLabel ?? '').trim(),
  }
  const personName = String(input.personName ?? '').trim()
  if (personName) values.personName = personName
  const typeLabel = String(input.typeLabel ?? '').trim()
  if (typeLabel) values.typeLabel = typeLabel
  return values
}

/**
 * Attach Documents ids to issue movements only.
 * Return / lost movements keep empty media and link ids.
 */
export function attachHandoverIdsToIssueMovements(
  movements: readonly ResourceMovementPlan[],
  ids: { mediaId: string; documentLinkId: string },
): ResourceMovementPlan[] {
  const mediaId = String(ids.mediaId ?? '').trim()
  const documentLinkId = String(ids.documentLinkId ?? '').trim()
  return movements.map((row) =>
    row.kind === 'issue'
      ? { ...row, mediaId, documentLinkId }
      : { ...row, mediaId: '', documentLinkId: '' },
  )
}

/**
 * Decide whether an issue (or transfer issue half) needs a Documents render.
 * - Type does not require a protocol → do not call Documents; empty ids.
 * - Documents door disabled → issue still proceeds; empty ids.
 * - Documents returns media + link → store those on the issue movement.
 * - Documents on and render errors (including missing template) → refuse.
 */
export async function resolveIssueHandoverProtocol(
  input: {
    handoverDocumentRequired: boolean
    personUserId: string
    personName?: string
    itemLabel: string
    typeLabel?: string
    actorUserId: string
    authorized: boolean
  },
  deps: {
    renderViaDocuments: (
      args: HandoverDocumentsRenderInput,
    ) => Promise<HandoverDocumentsDoorResult>
  },
): Promise<HandoverResolveOk | HandoverResolveFail> {
  if (!input.handoverDocumentRequired) {
    return {
      ok: true,
      mediaId: '',
      documentLinkId: '',
      calledDocuments: false,
    }
  }

  const personUserId = String(input.personUserId ?? '').trim()
  const actorUserId = String(input.actorUserId ?? '').trim()
  const itemLabel = String(input.itemLabel ?? '').trim()
  const title = itemLabel ? `Handover — ${itemLabel}` : 'Handover protocol'

  const door = await deps.renderViaDocuments({
    subjectKind: RESOURCES_HANDOVER_SUBJECT_KIND,
    subjectId: personUserId,
    templateId: RESOURCES_HANDOVER_TEMPLATE_ID,
    title,
    createdBy: actorUserId,
    values: buildHandoverDocumentValues({
      personUserId,
      personName: input.personName,
      itemLabel,
      typeLabel: input.typeLabel,
    }),
    authorized: input.authorized,
  })

  // Pack off / door missing / authz disabled → still issue with empty ids.
  if (!door.ok) {
    return {
      ok: true,
      mediaId: '',
      documentLinkId: '',
      calledDocuments: true,
    }
  }

  if (!door.value.ok) {
    const error = (door.value.error ?? '').trim() || 'Handover document render failed.'
    return { ok: false, error, calledDocuments: true }
  }

  const mediaId = (door.value.mediaId ?? '').trim()
  const documentLinkId = (door.value.link?.id ?? '').trim()
  if (!mediaId) {
    return {
      ok: false,
      error: 'Handover document render returned no media id.',
      calledDocuments: true,
    }
  }

  return {
    ok: true,
    mediaId,
    documentLinkId,
    calledDocuments: true,
  }
}
