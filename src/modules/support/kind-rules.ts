/**
 * Pure Support kind-catalog rules.
 * Store / actions call these; unit tests hit this module without a database.
 *
 * Statuses are fixed: new / in_progress / waiting / done / rejected.
 * A kind only relabels those five. A sixth status is refused.
 */

export const SUPPORT_KIND_STATUSES = [
  'new',
  'in_progress',
  'waiting',
  'done',
  'rejected',
] as const

export type SupportKindStatus = (typeof SUPPORT_KIND_STATUSES)[number]

export const SUPPORT_WHO_MAY_OPEN = ['driver', 'staff', 'both'] as const

export type SupportWhoMayOpen = (typeof SUPPORT_WHO_MAY_OPEN)[number]

export const DEFAULT_STATUS_LABELS: Readonly<Record<SupportKindStatus, string>> = {
  new: 'New',
  in_progress: 'In progress',
  waiting: 'Waiting',
  done: 'Done',
  rejected: 'Rejected',
}

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

function asBool(raw: unknown, fallback = true): boolean {
  if (typeof raw === 'boolean') return raw
  if (raw == null || raw === '') return fallback
  const s = String(raw).trim().toLowerCase()
  if (s === '1' || s === 'true' || s === 'on' || s === 'yes') return true
  if (s === '0' || s === 'false' || s === 'off' || s === 'no') return false
  return fallback
}

const WHO_SET = new Set<string>(SUPPORT_WHO_MAY_OPEN)
const STATUS_SET = new Set<string>(SUPPORT_KIND_STATUSES)

/** Slugify a label or typed key into the value stored on tickets later. */
export function slugifySupportKindKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64)
}

export function isSupportWhoMayOpen(raw: unknown): raw is SupportWhoMayOpen {
  return WHO_SET.has(asTrimmed(raw))
}

export function isSupportKindStatus(raw: unknown): raw is SupportKindStatus {
  return STATUS_SET.has(asTrimmed(raw))
}

export type SupportStatusLabels = Record<SupportKindStatus, string>

export type KindFieldInput = {
  key?: unknown
  label?: unknown
  enabled?: unknown
  formDefinitionId?: unknown
  whoMayOpen?: unknown
  dueHours?: unknown
  statusLabels?: unknown
  templateReceivedId?: unknown
  templateAnsweredId?: unknown
  templateClosedId?: unknown
  sortOrder?: unknown
}

export type KindFieldValues = {
  key: string
  label: string
  enabled: boolean
  formDefinitionId: string
  whoMayOpen: SupportWhoMayOpen
  dueHours: number
  statusLabels: SupportStatusLabels
  templateReceivedId: string
  templateAnsweredId: string
  templateClosedId: string
  sortOrder: number
}

/**
 * Parse status labels. Only the five fixed keys are accepted.
 * Unknown keys (a sixth status) are refused. Empty per-status label falls back
 * to the default English word for that status.
 */
export function parseStatusLabels(
  raw: unknown,
  fallback: SupportStatusLabels = { ...DEFAULT_STATUS_LABELS },
): { ok: true; values: SupportStatusLabels } | { ok: false; error: string } {
  if (raw == null || raw === '') {
    return { ok: true, values: { ...fallback } }
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Status labels must be an object of the five fixed statuses.' }
  }
  const obj = raw as Record<string, unknown>
  for (const key of Object.keys(obj)) {
    if (!STATUS_SET.has(key)) {
      return {
        ok: false,
        error: `Unknown status “${key}”. Only new, in_progress, waiting, done, and rejected are allowed.`,
      }
    }
  }
  const values: SupportStatusLabels = { ...fallback }
  for (const status of SUPPORT_KIND_STATUSES) {
    if (obj[status] === undefined) continue
    const label = asTrimmed(obj[status])
    values[status] = label || DEFAULT_STATUS_LABELS[status]
  }
  return { ok: true, values }
}

/**
 * Catalog fields. Empty label / empty key / duplicate key refused.
 * who-may-open outside driver|staff|both refused. Negative due hours refused.
 * A sixth status key is refused.
 */
export function validateKindFields(
  input: KindFieldInput,
  existing?: Partial<KindFieldValues>,
  takenKeys: readonly string[] = [],
): { ok: true; values: KindFieldValues } | { ok: false; error: string } {
  const label = asTrimmed(input.label !== undefined ? input.label : existing?.label)
  if (!label) return { ok: false, error: 'Kind label is required.' }

  const keySource =
    input.key !== undefined
      ? asTrimmed(input.key)
      : asTrimmed(existing?.key)
  const key = slugifySupportKindKey(keySource)
  if (!key) return { ok: false, error: 'Kind key is required.' }

  const ownKey = slugifySupportKindKey(asTrimmed(existing?.key))
  const taken = new Set(takenKeys.map((item) => slugifySupportKindKey(item)).filter(Boolean))
  if (taken.has(key) && key !== ownKey) {
    return { ok: false, error: `Kind key “${key}” is already in use.` }
  }

  const whoRaw =
    input.whoMayOpen !== undefined ? input.whoMayOpen : (existing?.whoMayOpen ?? 'both')
  if (!isSupportWhoMayOpen(whoRaw)) {
    return {
      ok: false,
      error: 'Who may open must be driver, staff, or both.',
    }
  }
  const whoMayOpen = asTrimmed(whoRaw) as SupportWhoMayOpen

  let dueHours = existing?.dueHours ?? 24
  if (input.dueHours !== undefined && input.dueHours !== null && input.dueHours !== '') {
    const n =
      typeof input.dueHours === 'number' ? input.dueHours : Number(String(input.dueHours).trim())
    if (!Number.isFinite(n)) return { ok: false, error: 'Due hours must be a number.' }
    if (n < 0) return { ok: false, error: 'Due hours cannot be negative.' }
    dueHours = Math.floor(n)
  }

  const enabled =
    input.enabled !== undefined ? asBool(input.enabled, true) : Boolean(existing?.enabled ?? true)

  const statusFallback: SupportStatusLabels = existing?.statusLabels
    ? { ...existing.statusLabels }
    : { ...DEFAULT_STATUS_LABELS }
  const statusParsed = parseStatusLabels(
    input.statusLabels !== undefined ? input.statusLabels : undefined,
    statusFallback,
  )
  if (!statusParsed.ok) return statusParsed

  let sortOrder = existing?.sortOrder ?? 0
  if (input.sortOrder !== undefined && input.sortOrder !== null && input.sortOrder !== '') {
    const n =
      typeof input.sortOrder === 'number'
        ? input.sortOrder
        : Number(String(input.sortOrder).trim())
    if (!Number.isFinite(n)) return { ok: false, error: 'Sort order must be a number.' }
    sortOrder = Math.floor(n)
  }

  return {
    ok: true,
    values: {
      key,
      label,
      enabled,
      formDefinitionId: asTrimmed(
        input.formDefinitionId !== undefined
          ? input.formDefinitionId
          : (existing?.formDefinitionId ?? ''),
      ),
      whoMayOpen,
      dueHours,
      statusLabels: statusParsed.values,
      templateReceivedId: asTrimmed(
        input.templateReceivedId !== undefined
          ? input.templateReceivedId
          : (existing?.templateReceivedId ?? ''),
      ),
      templateAnsweredId: asTrimmed(
        input.templateAnsweredId !== undefined
          ? input.templateAnsweredId
          : (existing?.templateAnsweredId ?? ''),
      ),
      templateClosedId: asTrimmed(
        input.templateClosedId !== undefined
          ? input.templateClosedId
          : (existing?.templateClosedId ?? ''),
      ),
      sortOrder,
    },
  }
}

/**
 * Delete removes the kind only when no ticket uses the key.
 * The store passes the real count from sf_support_tickets.
 */
export function planDeleteKind(input: {
  ticketCount: number
}): { ok: true } | { ok: false; error: string; kept: true } {
  const count = Number.isFinite(input.ticketCount)
    ? Math.max(0, Math.floor(input.ticketCount))
    : 0
  if (count > 0) {
    return {
      ok: false,
      kept: true,
      error: 'This kind is used on a ticket. Deactivate it instead of deleting.',
    }
  }
  return { ok: true }
}

/** New-ticket kind list: enabled kinds only. */
export function kindsForNewTicket<T extends { enabled: boolean }>(kinds: readonly T[]): T[] {
  return kinds.filter((row) => row.enabled)
}
