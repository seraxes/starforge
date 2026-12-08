/**
 * Writes Module Manager progress into the install tree.
 * The page reads the same file while Install / Update is running.
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import {
  modulesTaskProgressStep,
  type ModulesTaskAction,
  type ModulesTaskProgress,
} from '../../src/core/modules/modules-admin/task-progress.ts'

export const MODULES_TASK_PROGRESS_FILE = 'modules-progress.json'

export function modulesTaskProgressPath(rootDir: string): string {
  return path.join(rootDir, '.starforge', MODULES_TASK_PROGRESS_FILE)
}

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
  const progress: ModulesTaskProgress = {
    target: input.target,
    action: input.action,
    label: step.label,
    percent: step.percent,
    at: new Date().toISOString(),
  }
  const filePath = modulesTaskProgressPath(rootDir)
  mkdirSync(path.dirname(filePath), { recursive: true })
  writeFileSync(filePath, `${JSON.stringify(progress)}\n`, 'utf8')
  return progress
}
