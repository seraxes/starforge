/**
 * Writes Module Manager progress into the install tree.
 * The page reads the same file while Install / Update is running.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import {
  appendFinishedModulesTaskStep,
  modulesTaskProgressStep,
  modulesTaskStageCeiling,
  parseModulesTaskProgress,
  type ModulesTaskAction,
  type ModulesTaskProgress,
} from '../../src/core/modules/modules-admin/task-progress.ts'
import type { HostProgressWrite } from './starforge-host.mts'

export const MODULES_TASK_PROGRESS_FILE = 'modules-progress.json'

export function modulesTaskProgressPath(rootDir: string): string {
  return path.join(rootDir, '.starforge', MODULES_TASK_PROGRESS_FILE)
}

function readExistingProgress(filePath: string): ModulesTaskProgress | null {
  try {
    if (!existsSync(filePath)) return null
    return parseModulesTaskProgress(readFileSync(filePath, 'utf8'))
  } catch {
    return null
  }
}

function writeProgressFile(
  filePath: string,
  progress: ModulesTaskProgress,
): void {
  mkdirSync(path.dirname(filePath), { recursive: true })
  writeFileSync(filePath, `${JSON.stringify(progress)}\n`, 'utf8')
}

/**
 * One point at a time, never past the stage ceiling, never 100 until done.
 */
export function advanceModulesTaskPercent(
  current: number,
  stageCeiling = 99,
): number {
  const ceiling = Math.max(
    0,
    Math.min(99, Number.isFinite(stageCeiling) ? Math.floor(stageCeiling) : 99),
  )
  if (!Number.isFinite(current) || current < 0) {
    return ceiling > 0 ? 1 : 0
  }
  if (current >= ceiling) return ceiling
  const next = Math.floor(current) + 1
  return next > ceiling ? ceiling : next
}

/**
 * Step line from install.sh / modules apply. Keeps actorId from the host's
 * accepted write so a later done read can audit the same admin.
 * Finished stages append to `steps`. Percent ticks only up to this stage's
 * ceiling until the next stage key is written.
 */
export function writeModulesTaskProgress(
  rootDir: string,
  input: {
    target: string
    action: ModulesTaskAction
    kind: 'core' | 'pack'
    key: string
  },
): ModulesTaskProgress {
  const step = modulesTaskProgressStep(input.kind, input.key)
  const filePath = modulesTaskProgressPath(rootDir)
  const existing = readExistingProgress(filePath)
  const live =
    existing && existing.state !== 'done' && existing.state !== 'failed'
      ? existing
      : null
  const steps = appendFinishedModulesTaskStep(live, step.key)
  const stageCeiling = modulesTaskStageCeiling(step.percent)
  const progress: ModulesTaskProgress = {
    target: input.target,
    action: input.action,
    label: step.label,
    percent: live?.percent ?? 0,
    at: new Date().toISOString(),
    stageKey: step.key,
    stageCeiling,
    ...(steps.length > 0 ? { steps } : {}),
    ...(live?.state ? { state: live.state } : {}),
    ...(live?.actorId ? { actorId: live.actorId } : {}),
    ...(live?.audited ? { audited: live.audited } : {}),
  }
  writeProgressFile(filePath, progress)
  return progress
}

/** While Install / Update is running, move the console forward by 1% (capped). */
export function bumpModulesTaskProgress(rootDir: string): ModulesTaskProgress | null {
  const filePath = modulesTaskProgressPath(rootDir)
  const existing = readExistingProgress(filePath)
  if (!existing) return null
  if (existing.state === 'done' || existing.state === 'failed') return existing
  const ceiling =
    typeof existing.stageCeiling === 'number'
      ? existing.stageCeiling
      : 99
  const percent = advanceModulesTaskPercent(existing.percent, ceiling)
  if (percent === existing.percent) return existing
  const progress: ModulesTaskProgress = {
    ...existing,
    percent,
    at: new Date().toISOString(),
  }
  writeProgressFile(filePath, progress)
  return progress
}

/**
 * Host accept / done / failed. No npm output, paths, or registry URLs.
 */
export function writeModulesTaskHostProgress(
  rootDir: string,
  input: HostProgressWrite,
): ModulesTaskProgress {
  const filePath = modulesTaskProgressPath(rootDir)
  const existing = readExistingProgress(filePath)
  const at = new Date().toISOString()

  if (input.state === 'accepted') {
    const progress: ModulesTaskProgress = {
      target: input.target,
      action: input.action,
      label: 'Starting',
      percent: 0,
      at,
      state: 'accepted',
      actorId: input.actorId,
      stageKey: 'accepted',
      stageCeiling: 0,
      steps: [],
    }
    writeProgressFile(filePath, progress)
    return progress
  }

  if (input.state === 'failed') {
    const progress: ModulesTaskProgress = {
      target: input.target,
      action: input.action,
      label: input.error,
      percent: existing?.percent ?? 0,
      at,
      state: 'failed',
      actorId: input.actorId,
      error: input.error,
      ...(existing?.stageKey ? { stageKey: existing.stageKey } : {}),
      ...(existing?.stageCeiling !== undefined
        ? { stageCeiling: existing.stageCeiling }
        : {}),
      ...(existing?.steps?.length ? { steps: existing.steps } : {}),
    }
    writeProgressFile(filePath, progress)
    return progress
  }

  const steps = appendFinishedModulesTaskStep(
    existing
      ? {
          stageKey: existing.stageKey,
          label: existing.label,
          steps: existing.steps,
        }
      : null,
    'done',
  )

  const progress: ModulesTaskProgress = {
    target: input.target,
    action: input.action,
    label: existing?.label?.trim() || 'Done',
    percent: 100,
    at,
    state: 'done',
    actorId: input.actorId,
    stageKey: 'done',
    stageCeiling: 100,
    ...(steps.length > 0 ? { steps } : {}),
    ...(existing?.audited ? { audited: existing.audited } : {}),
  }
  writeProgressFile(filePath, progress)
  return progress
}
