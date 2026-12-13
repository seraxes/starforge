/**
 * Loopback install check the installer polls on 127.0.0.1:3000.
 * Progress done is written only when the build id and compiled allowlist
 * ids match the release that was just exchanged.
 */

import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import {
  installIdentityMatches,
  installIdentityMismatchReason,
  parseInstallIdentityJson,
  type InstallIdentity,
} from '../../src/core/health/install-identity.ts'
import { STARFORGE_SERVICE_USER } from './install-core.mts'
import {
  modulesTaskProgressPath,
  writeModulesTaskHostProgress,
} from './modules-task-progress.mts'
import { parseModulesTaskProgress } from '../../src/core/modules/modules-admin/task-progress.ts'
import type { HostProgressAction } from './starforge-host.mts'

export const LOOPBACK_INSTALL_HEALTH_URL = 'http://127.0.0.1:3000/api/health/install'

/** Written by `npm run build` into the release, then exchanged with `src`. */
export const INSTALL_IDENTITY_REL = path.join('src', 'generated', 'install-identity.json')

export const INSTALL_IDENTITY_TRIES = 30
export const INSTALL_IDENTITY_GAP_MS = 1000

export const INSTALL_IDENTITY_MISSING = 'Build did not write an install identity'
export const INSTALL_IDENTITY_TIMEOUT = 'Install identity check timed out'
export const INSTALL_IDENTITY_DID_NOT_RUN = 'Install identity check did not run'

export type InstallIdentityConfirm = (
  expected: InstallIdentity,
) => Promise<{ ok: true } | { ok: false; detail: string }>

export type InstallOutcomeProgress = {
  rootDir: string
  action: HostProgressAction
  target: string
}

export function installIdentityPath(rootDir: string): string {
  return path.join(rootDir, INSTALL_IDENTITY_REL)
}

export function readInstallIdentityFile(rootDir: string): InstallIdentity | null {
  const filePath = installIdentityPath(rootDir)
  try {
    if (!existsSync(filePath)) return null
    return parseInstallIdentityJson(readFileSync(filePath, 'utf8'))
  } catch {
    return null
  }
}

/**
 * When the gate is required, the release must contain the identity file
 * the build just wrote. Otherwise the check is skipped.
 */
export function loadInstallIdentityForGate(
  releaseDir: string,
  required: boolean,
): { ok: true; identity: InstallIdentity | null } | { ok: false; detail: string } {
  if (!required) return { ok: true, identity: null }
  const identity = readInstallIdentityFile(releaseDir)
  if (!identity) return { ok: false, detail: INSTALL_IDENTITY_MISSING }
  return { ok: true, identity }
}

export function installIdentityGateRequired(opts: {
  requireInstallIdentity?: boolean
  confirmIdentity?: InstallIdentityConfirm
}): boolean {
  return opts.requireInstallIdentity === true || opts.confirmIdentity != null
}

export async function fetchLoopbackInstallHealth(
  url = LOOPBACK_INSTALL_HEALTH_URL,
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const response = await fetchImpl(url, {
    method: 'GET',
    redirect: 'manual',
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(5_000),
  })
  const text = await response.text()
  try {
    return JSON.parse(text) as unknown
  } catch {
    return { ok: false }
  }
}

export async function pollInstallIdentity(opts: {
  expected: InstallIdentity
  probe: () => Promise<unknown>
  tries?: number
  gapMs?: number
  sleep?: (ms: number) => Promise<void>
}): Promise<{ ok: true } | { ok: false; detail: string }> {
  const tries = Math.max(1, opts.tries ?? INSTALL_IDENTITY_TRIES)
  const gapMs = opts.gapMs ?? INSTALL_IDENTITY_GAP_MS
  const sleep = opts.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)))
  let reason = 'no response'
  for (let attempt = 0; attempt < tries; attempt++) {
    try {
      const reported = await opts.probe()
      if (installIdentityMatches(reported, opts.expected)) return { ok: true }
      reason = installIdentityMismatchReason(reported, opts.expected)
    } catch (err) {
      reason = err instanceof Error ? err.message : 'request failed'
    }
    if (attempt < tries - 1) await sleep(gapMs)
  }
  return { ok: false, detail: `${INSTALL_IDENTITY_TIMEOUT} (${reason})` }
}

export async function confirmInstallIdentity(
  expected: InstallIdentity,
  confirm?: InstallIdentityConfirm,
): Promise<{ ok: true } | { ok: false; detail: string }> {
  if (confirm) return confirm(expected)
  return pollInstallIdentity({
    expected,
    probe: () => fetchLoopbackInstallHealth(),
  })
}

function existingActorId(rootDir: string): string {
  try {
    const filePath = modulesTaskProgressPath(rootDir)
    if (!existsSync(filePath)) return ''
    return parseModulesTaskProgress(readFileSync(filePath, 'utf8'))?.actorId ?? ''
  } catch {
    return ''
  }
}

export function writeInstallOutcomeProgress(
  rootDir: string,
  input: {
    action: HostProgressAction
    target: string
    outcome: 'done' | 'failed'
    error?: string
  },
): void {
  const actorId = existingActorId(rootDir)
  if (input.outcome === 'done') {
    writeModulesTaskHostProgress(rootDir, {
      state: 'done',
      action: input.action,
      target: input.target,
      actorId,
    })
    return
  }
  const error = input.error?.trim() || INSTALL_IDENTITY_TIMEOUT
  writeModulesTaskHostProgress(rootDir, {
    state: 'failed',
    action: input.action,
    target: input.target,
    actorId,
    error,
  })
}

/** Progress write must not roll back a release that already matched. */
export function noteInstallOutcome(
  progress: InstallOutcomeProgress | undefined,
  outcome: 'done' | 'failed',
  error?: string,
): void {
  if (!progress) return
  try {
    writeInstallOutcomeProgress(progress.rootDir, {
      action: progress.action,
      target: progress.target,
      outcome,
      error,
    })
    if (process.platform === 'win32') return
    spawnSync('chown', [
      `${STARFORGE_SERVICE_USER}:${STARFORGE_SERVICE_USER}`,
      modulesTaskProgressPath(progress.rootDir),
    ])
  } catch {
    // Exit status still tells the host when this write fails.
  }
}
