/**
 * Pure workers-table filter and column helpers.
 * listWorkers applies these; unit tests hit this module without a database.
 *
 * An empty filter hides nobody. statusId / eventKind / eventDay / todoTagId
 * each hide a person who does not match when set.
 */

export type WorkersListFilter = {
  statusId?: string
  /** Matches event.kind exactly. */
  eventKind?: string
  /** Matches event.eventDate (YYYY-MM-DD) exactly. */
  eventDay?: string
  /** Catalog tag id; person must have a follow-up carrying this id. */
  todoTagId?: string
}

export type NormalizedWorkersListFilter = {
  statusId: string
  eventKind: string
  eventDay: string
  todoTagId: string
}

export type WorkerFilterCandidate = {
  statusId: string
  events: Array<{ kind: string; eventDate: string }>
  /** Tag ids from the person’s follow-ups (any follow-up). */
  followUpTagIds: string[]
}

export type WorkerEventStackItem = {
  kind: string
  eventDate: string
}

export function normalizeWorkersListFilter(
  filter?: WorkersListFilter | null,
): NormalizedWorkersListFilter {
  return {
    statusId: String(filter?.statusId ?? '').trim(),
    eventKind: String(filter?.eventKind ?? '').trim(),
    eventDay: String(filter?.eventDay ?? '').trim(),
    todoTagId: String(filter?.todoTagId ?? '').trim(),
  }
}

/** True when every set filter matches. Empty filter set always matches. */
export function workerMatchesWorkersFilter(
  candidate: WorkerFilterCandidate,
  filter?: WorkersListFilter | null,
): boolean {
  const f = normalizeWorkersListFilter(filter)
  const statusId = String(candidate.statusId ?? '').trim()

  if (f.statusId && statusId !== f.statusId) return false

  const events = Array.isArray(candidate.events) ? candidate.events : []
  if (f.eventKind) {
    const kind = f.eventKind
    if (!events.some((event) => String(event.kind ?? '').trim() === kind)) return false
  }
  if (f.eventDay) {
    const day = f.eventDay
    if (!events.some((event) => String(event.eventDate ?? '').trim() === day)) return false
  }

  if (f.todoTagId) {
    const tagId = f.todoTagId
    const tags = Array.isArray(candidate.followUpTagIds) ? candidate.followUpTagIds : []
    if (!tags.some((id) => String(id ?? '').trim() === tagId)) return false
  }

  return true
}

/** Event stack column: each event’s kind and eventDate. */
export function eventStackForWorker(
  events: Array<{ kind?: string; eventDate?: string }>,
): WorkerEventStackItem[] {
  return (Array.isArray(events) ? events : [])
    .map((event) => ({
      kind: String(event.kind ?? '').trim(),
      eventDate: String(event.eventDate ?? '').trim(),
    }))
    .sort((a, b) => {
      if (a.eventDate !== b.eventDate) return a.eventDate.localeCompare(b.eventDate)
      return a.kind.localeCompare(b.kind)
    })
}

/** Notes column: body of the note with the latest createdAt. Empty when none. */
export function latestNoteBody(
  notes: Array<{ body?: string; createdAt?: Date | string | null }>,
): string {
  const list = Array.isArray(notes) ? notes : []
  let best: { body: string; at: number } | null = null
  for (const note of list) {
    const body = String(note.body ?? '').trim()
    const raw = note.createdAt
    const at =
      raw instanceof Date
        ? raw.getTime()
        : typeof raw === 'string' && raw.trim()
          ? Date.parse(raw)
          : Number.NaN
    const time = Number.isFinite(at) ? at : 0
    if (!best || time >= best.at) best = { body, at: time }
  }
  return best?.body ?? ''
}

/** Log column: subject of the mail log with the latest sentAt. Empty when none. */
export function latestMailLogSubject(
  logs: Array<{ subject?: string; sentAt?: Date | string | null }>,
): string {
  const list = Array.isArray(logs) ? logs : []
  let best: { subject: string; at: number } | null = null
  for (const log of list) {
    const subject = String(log.subject ?? '').trim()
    const raw = log.sentAt
    const at =
      raw instanceof Date
        ? raw.getTime()
        : typeof raw === 'string' && raw.trim()
          ? Date.parse(raw)
          : Number.NaN
    const time = Number.isFinite(at) ? at : 0
    if (!best || time >= best.at) best = { subject, at: time }
  }
  return best?.subject ?? ''
}
