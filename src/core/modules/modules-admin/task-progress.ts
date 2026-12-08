/**
 * One-line progress for Module Manager Install / Update.
 * Percentages are the share of the whole task, not of one step.
 * Host accept/done/failed uses `state`; older files omit it and still parse.
 */

export type ModulesTaskAction = 'core-update' | 'install' | 'update' | 'remove'

export type ModulesTaskProgressState = 'accepted' | 'done' | 'failed'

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
  { key: 'allowlist', label: 'Updating module list', percent: 12 },
  { key: 'sync', label: 'Syncing packages', percent: 38 },
  { key: 'migrate', label: 'Migrating database', percent: 58 },
  { key: 'build', label: 'Building', percent: 84 },
  { key: 'restart', label: 'Restarting service', percent: 100 },
] as const

export function modulesTaskProgressStep(
  kind: 'core' | 'pack',
  key: string,
): { label: string; percent: number } {
  const list = kind === 'core' ? CORE_UPDATE_PROGRESS : PACK_APPLY_PROGRESS
  const hit = list.find((step) => step.key === key)
  if (!hit) return { label: 'Working', percent: 0 }
  return { label: hit.label, percent: hit.percent }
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
    }
  } catch {
    return null
  }
}
