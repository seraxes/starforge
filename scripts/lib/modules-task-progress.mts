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
 * Step line from install.sh / modules apply. Keeps actorId from the host's
 * accepted write so a later done read can audit the same admin.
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
    percent: step.percent,
    at: new Date().toISOString(),
    ...(existing?.actorId ? { actorId: existing.actorId } : {}),
    ...(existing?.audited ? { audited: existing.audited } : {}),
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
