/**
 * Progress for Module Manager Install / Update.
 * Percentages are the share of the whole task; each stage has a ceiling.
 * Finished stages stay in `steps` (chat log). Host accept/done/failed uses
 * `state`; older files omit new fields and still parse.
 */

export type ModulesTaskAction = 'core-update' | 'install' | 'update' | 'remove'

export type ModulesTaskProgressState = 'accepted' | 'done' | 'failed'

/** One finished stage line in the progress console. */
export type ModulesTaskProgressStep = {
  key: string
  label: string
}

export type ModulesTaskProgress = {
  /** `core` or a catalog id. */
  target: string
  action: ModulesTaskAction
  /** Short present-tense line, e.g. "Downloading core package". */
  label: string
  /** 0–100 for the whole task. */
  percent: number
  at: string
  /** Host accept before install.sh; done / failed when the child exits. */
  state?: ModulesTaskProgressState
  /** App admin who started the host command. */
  actorId?: string
  /** True after one sf_admin_audit row for this done progress. */
  audited?: boolean
  /** Fixed failure sentence when state is failed. */
  error?: string
  /** Current stage key (`download`, `build`, …). */
  stageKey?: string
  /**
   * Max percent while this stage runs. Tick stops here until the next stage
   * starts. Last stage uses 99 until host writes done → 100.
   */
  stageCeiling?: number
  /** Finished stages (oldest first) — stay visible above the live line. */
  steps?: ModulesTaskProgressStep[]
}

export const CORE_UPDATE_PROGRESS = [
  { key: 'download', label: 'Downloading core package', percent: 12 },
  { key: 'stop', label: 'Stopping service', percent: 22 },
  { key: 'unpack', label: 'Unpacking', percent: 36 },
  { key: 'npm-ci', label: 'Installing dependencies', percent: 55 },
  { key: 'migrate', label: 'Migrating database', percent: 70 },
  { key: 'build', label: 'Building', percent: 88 },
  { key: 'start', label: 'Starting service', percent: 100 },
] as const

export const PACK_APPLY_PROGRESS = [
  { key: 'copy', label: 'Copying release', percent: 8 },
  { key: 'allowlist', label: 'Updating module list', percent: 16 },
  { key: 'sync', label: 'Syncing packages', percent: 36 },
  { key: 'build', label: 'Building', percent: 68 },
  { key: 'stop', label: 'Stopping service', percent: 76 },
  { key: 'migrate', label: 'Migrating database', percent: 86 },
  { key: 'exchange', label: 'Switching release', percent: 94 },
  { key: 'start', label: 'Starting service', percent: 100 },
] as const

export function modulesTaskProgressStep(
  kind: 'core' | 'pack',
  key: string,
): { key: string; label: string; percent: number } {
  const list = kind === 'core' ? CORE_UPDATE_PROGRESS : PACK_APPLY_PROGRESS
  const hit = list.find((step) => step.key === key)
  if (!hit) return { key: key.trim() || 'working', label: 'Working', percent: 0 }
  return { key: hit.key, label: hit.label, percent: hit.percent }
}

/**
 * Tick ceiling for a stage band. Whole-task 100 is reserved for host `done`.
 */
export function modulesTaskStageCeiling(stagePercent: number): number {
  if (!Number.isFinite(stagePercent) || stagePercent <= 0) return 0
  const band = Math.max(0, Math.min(100, Math.round(stagePercent)))
  return band >= 100 ? 99 : band
}

/**
 * When the stage key changes, keep the previous line in the chat log.
 */
export function appendFinishedModulesTaskStep(
  existing: Pick<ModulesTaskProgress, 'stageKey' | 'label' | 'steps'> | null,
  nextKey: string,
): ModulesTaskProgressStep[] {
  const steps = [...(existing?.steps ?? [])]
  const prevKey = existing?.stageKey?.trim() || ''
  const next = nextKey.trim()
  const prevLabel = existing?.label?.trim() || ''
  if (!prevKey || !next || prevKey === next || !prevLabel) return steps
  if (steps.some((row) => row.key === prevKey)) return steps
  steps.push({ key: prevKey, label: prevLabel })
  return steps
}

function parseSteps(raw: unknown): ModulesTaskProgressStep[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined
  const out: ModulesTaskProgressStep[] = []
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue
    const rec = row as { key?: unknown; label?: unknown }
    const key = typeof rec.key === 'string' ? rec.key.trim() : ''
    const label = typeof rec.label === 'string' ? rec.label.trim() : ''
    if (!key || !label) continue
    out.push({ key, label })
  }
  return out.length > 0 ? out : undefined
}

export function parseModulesTaskProgress(body: string): ModulesTaskProgress | null {
  try {
    const raw = JSON.parse(body) as Partial<ModulesTaskProgress>
    if (typeof raw.target !== 'string' || !raw.target.trim()) return null
    if (
      raw.action !== 'core-update' &&
      raw.action !== 'install' &&
      raw.action !== 'update' &&
      raw.action !== 'remove'
    ) {
      return null
    }
    if (typeof raw.label !== 'string' || !raw.label.trim()) return null
    if (typeof raw.percent !== 'number' || !Number.isFinite(raw.percent)) return null
    if (typeof raw.at !== 'string') return null

    let state: ModulesTaskProgressState | undefined
    if (raw.state !== undefined) {
      if (
        raw.state !== 'accepted' &&
        raw.state !== 'done' &&
        raw.state !== 'failed'
      ) {
        return null
      }
      state = raw.state
    }

    const percent = Math.max(0, Math.min(100, Math.round(raw.percent)))
    const actorId =
      typeof raw.actorId === 'string' && raw.actorId.trim()
        ? raw.actorId.trim()
        : undefined
    const error =
      typeof raw.error === 'string' && raw.error.trim()
        ? raw.error.trim()
        : undefined
    const stageKey =
      typeof raw.stageKey === 'string' && raw.stageKey.trim()
        ? raw.stageKey.trim()
        : undefined
    const stageCeiling =
      typeof raw.stageCeiling === 'number' && Number.isFinite(raw.stageCeiling)
        ? Math.max(0, Math.min(99, Math.round(raw.stageCeiling)))
        : undefined
    const steps = parseSteps(raw.steps)

    return {
      target: raw.target.trim(),
      action: raw.action,
      label: raw.label.trim(),
      percent,
      at: raw.at,
      ...(state ? { state } : {}),
      ...(actorId ? { actorId } : {}),
      ...(raw.audited === true ? { audited: true } : {}),
      ...(error ? { error } : {}),
      ...(stageKey ? { stageKey } : {}),
      ...(stageCeiling !== undefined ? { stageCeiling } : {}),
      ...(steps ? { steps } : {}),
    }
  } catch {
    return null
  }
}
