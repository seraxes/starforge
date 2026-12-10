/**
 * Writes Module Manager progress into the install tree.
 * The page reads the same file while Install / Update is running.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import {
  modulesTaskProgressStep,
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
 * One point at a time, and never 100 until the task is done.
 * Long steps used to jump the console (55, then 88) and leave it there.
 */
export function advanceModulesTaskPercent(current: number): number {
  if (!Number.isFinite(current) || current < 0) return 1
  const next = Math.floor(current) + 1
  return next > 99 ? 99 : next
}

/**
 * Step line from install.sh / modules apply. Keeps actorId from the host's
 * accepted write so a later done read can audit the same admin.
 * The label changes with the step. The percent stays where the 1% tick left it.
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
  const progress: ModulesTaskProgress = {
    target: input.target,
    action: input.action,
    label: step.label,
    percent:
      existing && existing.state !== 'done' && existing.state !== 'failed'
        ? existing.percent
        : 0,
    at: new Date().toISOString(),
    ...(existing?.state && existing.state !== 'done' && existing.state !== 'failed'
      ? { state: existing.state }
      : {}),
    ...(existing?.actorId ? { actorId: existing.actorId } : {}),
    ...(existing?.audited ? { audited: existing.audited } : {}),
  }
  writeProgressFile(filePath, progress)
  return progress
}

/** While Install / Update is running, move the console forward by 1%. */
export function bumpModulesTaskProgress(rootDir: string): ModulesTaskProgress | null {
  const filePath = modulesTaskProgressPath(rootDir)
  const existing = readExistingProgress(filePath)
  if (!existing) return null
  if (existing.state === 'done' || existing.state === 'failed') return existing
  const percent = advanceModulesTaskPercent(existing.percent)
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
    }
    writeProgressFile(filePath, progress)
    return progress
  }

  const progress: ModulesTaskProgress = {
    target: input.target,
    action: input.action,
    label: existing?.label?.trim() || 'Done',
    percent: 100,
    at,
    state: 'done',
    actorId: input.actorId,
    ...(existing?.audited ? { audited: existing.audited } : {}),
  }
  writeProgressFile(filePath, progress)
  return progress
}
