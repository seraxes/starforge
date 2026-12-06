/**
 * Pure unlock-graph rules for Onboarding slice 18.
 * One main step stays on identity facts. Entering a step opens that step and its unlock
 * targets; previous open steps stay. Unit tests hit this module without a database.
 */

export type StatusUnlockPair = {
  fromStatusId: string
  toStatusId: string
}

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

function knownIdSet(knownStatusIds: ReadonlyArray<string>): Set<string> {
  const set = new Set<string>()
  for (const id of knownStatusIds) {
    const trimmed = asTrimmed(id)
    if (trimmed) set.add(trimmed)
  }
  return set
}

function pairKey(fromStatusId: string, toStatusId: string): string {
  return `${fromStatusId}\0${toStatusId}`
}

/**
 * Validate a new unlock edge.
 * Self-edge, unknown from/to, and duplicate pairs are refused.
 */
export function validateStatusUnlockEdge(input: {
  fromStatusId: unknown
  toStatusId: unknown
  knownStatusIds: ReadonlyArray<string>
  existingPairs: ReadonlyArray<StatusUnlockPair>
}): { ok: true; fromStatusId: string; toStatusId: string } | { ok: false; error: string } {
  const fromStatusId = asTrimmed(input.fromStatusId)
  const toStatusId = asTrimmed(input.toStatusId)
  if (!fromStatusId) return { ok: false, error: 'From status is required.' }
  if (!toStatusId) return { ok: false, error: 'To status is required.' }
  if (fromStatusId === toStatusId) {
    return { ok: false, error: 'A status cannot unlock itself.' }
  }

  const known = knownIdSet(input.knownStatusIds)
  if (!known.has(fromStatusId)) {
    return { ok: false, error: 'From status is not in the catalog.' }
  }
  if (!known.has(toStatusId)) {
    return { ok: false, error: 'To status is not in the catalog.' }
  }

  const existing = new Set(
    input.existingPairs.map((pair) =>
      pairKey(asTrimmed(pair.fromStatusId), asTrimmed(pair.toStatusId)),
    ),
  )
  if (existing.has(pairKey(fromStatusId, toStatusId))) {
    return { ok: false, error: 'That unlock edge already exists.' }
  }

  return { ok: true, fromStatusId, toStatusId }
}

/** True when any edge uses the status as from or to. */
export function statusIsUsedByUnlockEdge(input: {
  statusId: unknown
  edges: ReadonlyArray<StatusUnlockPair>
}): boolean {
  const statusId = asTrimmed(input.statusId)
  if (!statusId) return false
  return input.edges.some(
    (edge) =>
      asTrimmed(edge.fromStatusId) === statusId || asTrimmed(edge.toStatusId) === statusId,
  )
}

export function statusUsedByUnlockEdgeError(): string {
  return 'Status is used by an unlock edge. Remove the edge first.'
}

/**
 * Status ids to ensure open when a person enters a main step.
 * Includes the entered step and each unlock target. Does not drop previous opens.
 * Does not change the main step to a target.
 */
export function openStatusIdsAfterEntering(input: {
  previousOpenStatusIds: ReadonlyArray<string>
  enteredStatusId: unknown
  unlockTargetStatusIds: ReadonlyArray<string>
}): string[] {
  const enteredStatusId = asTrimmed(input.enteredStatusId)
  const out: string[] = []
  const seen = new Set<string>()

  function push(raw: unknown) {
    const id = asTrimmed(raw)
    if (!id || seen.has(id)) return
    seen.add(id)
    out.push(id)
  }

  for (const id of input.previousOpenStatusIds) push(id)
  if (enteredStatusId) push(enteredStatusId)
  for (const id of input.unlockTargetStatusIds) push(id)
  return out
}

/**
 * Person-card step list: main step first, then other open steps (main not repeated).
 */
export function personCardStepStatusIds(input: {
  mainStatusId: unknown
  openStatusIds: ReadonlyArray<string>
}): { mainStatusId: string; otherOpenStatusIds: string[] } {
  const mainStatusId = asTrimmed(input.mainStatusId)
  const otherOpenStatusIds: string[] = []
  const seen = new Set<string>()
  if (mainStatusId) seen.add(mainStatusId)

  for (const raw of input.openStatusIds) {
    const id = asTrimmed(raw)
    if (!id || seen.has(id)) continue
    seen.add(id)
    otherOpenStatusIds.push(id)
  }

  return { mainStatusId, otherOpenStatusIds }
}

/** Unlock targets for one from-status (unique, trimmed, order kept). */
export function unlockTargetsForStatus(
  fromStatusId: unknown,
  edges: ReadonlyArray<StatusUnlockPair>,
): string[] {
  const from = asTrimmed(fromStatusId)
  if (!from) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const edge of edges) {
    if (asTrimmed(edge.fromStatusId) !== from) continue
    const to = asTrimmed(edge.toStatusId)
    if (!to || seen.has(to)) continue
    seen.add(to)
    out.push(to)
  }
  return out
}
