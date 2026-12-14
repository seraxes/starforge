/**
 * Check-now spawn runner + test hook.
 * Kept out of `actions.ts` so `'use server'` only exports async Server Actions.
 */

import { spawn } from 'node:child_process'

import type { ModulesCheckCommand } from './check-argv'

export type ModulesCheckNowRunner = (
  command: ModulesCheckCommand,
) => Promise<{ ok: true } | { ok: false; error: string }>

/** Test hook — production leaves this null and uses spawn. */
let checkNowRunnerOverride: ModulesCheckNowRunner | null = null

/** @internal tests only */
export function setModulesCheckNowRunnerForTests(
  runner: ModulesCheckNowRunner | null,
): void {
  checkNowRunnerOverride = runner
}

export function defaultCheckNowRunner(
  command: ModulesCheckCommand,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return new Promise((resolve) => {
    const child = spawn(command.command, [...command.args], {
      cwd:
        command.workingDirectory === '.'
          ? process.cwd()
          : command.workingDirectory,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
    let stdout = ''
    let stderr = ''
    child.stdout?.on('data', (chunk: Buffer | string) => {
      stdout += String(chunk)
    })
    child.stderr?.on('data', (chunk: Buffer | string) => {
      stderr += String(chunk)
    })
    child.on('error', (err) => {
      resolve({
        ok: false,
        error: err.message || 'Failed to start modules:check',
      })
    })
    child.on('close', (code) => {
      if (code === 0) {
        resolve({ ok: true })
        return
      }
      const detail =
        stderr.trim() ||
        stdout.trim() ||
        `modules:check exited with code ${code ?? 'unknown'}`
      resolve({ ok: false, error: detail })
    })
  })
}

export function resolveCheckNowRunner(): ModulesCheckNowRunner {
  return checkNowRunnerOverride ?? defaultCheckNowRunner
}
