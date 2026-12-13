/**
 * Live health responses. Public GET /api/health does not list modules.
 * The install route lists the compiled build id and allowlist ids only when
 * the request did not arrive through nginx. Next's synthetic `x-forwarded-*`
 * headers on a loopback fetch still reveal the list. `X-Real-IP` does not.
 */

import 'server-only'

import { readFileSync } from 'node:fs'
import path from 'node:path'

import { sql } from 'drizzle-orm'

import { db } from '@/core/db'
import { INSTALL_BUILD_ID } from '@/generated/install-build-id'
import {
  ALLOWLISTED_MODULE_IDS,
  FIXED_REQUIRED_MODULE_IDS,
  MODULE_REQUIRES,
} from '@/generated/module-registry'

import {
  assessRegistryAllowlistBoot,
  healthHttpResult,
  requestArrivedThroughForwardedHeaders,
  type AllowlistIdFile,
  type InstallHealthBody,
  type PublicHealthBody,
} from './install-identity'

export async function probeHealthDatabase(): Promise<{ up: boolean; error?: string }> {
  try {
    await db.execute(sql`select 1`)
    return { up: true }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'unknown database error'
    return { up: false, error: message }
  }
}

export function bootAgainstInstalledAllowlist(
  rootDir = process.cwd(),
): { ok: true } | { ok: false; detail: string } {
  let file: AllowlistIdFile | null = null
  try {
    const parsed = JSON.parse(readFileSync(path.join(rootDir, 'starforge.modules.json'), 'utf8')) as unknown
    if (parsed && typeof parsed === 'object') file = parsed as AllowlistIdFile
  } catch {
    file = null
  }
  if (!file) {
    return { ok: false, detail: 'Module registry does not match the allowlist' }
  }
  return assessRegistryAllowlistBoot({
    compiledIds: ALLOWLISTED_MODULE_IDS,
    fixedRequiredIds: FIXED_REQUIRED_MODULE_IDS,
    requires: MODULE_REQUIRES,
    allowlistFile: file,
  })
}

export async function publicHealthResponse(
  now = new Date(),
): Promise<{ status: number; body: PublicHealthBody }> {
  const database = await probeHealthDatabase()
  const boot = bootAgainstInstalledAllowlist()
  const result = healthHttpResult({
    audience: 'public',
    forwarded: false,
    databaseUp: database.up,
    databaseError: database.error,
    bootOk: boot.ok,
    buildId: INSTALL_BUILD_ID,
    modules: ALLOWLISTED_MODULE_IDS,
    timestamp: now.toISOString(),
  })
  return { status: result.status, body: result.body as PublicHealthBody }
}

export async function installHealthResponse(
  headers: { get(name: string): string | null },
  now = new Date(),
): Promise<{ status: number; body: PublicHealthBody | InstallHealthBody }> {
  const database = await probeHealthDatabase()
  const boot = bootAgainstInstalledAllowlist()
  return healthHttpResult({
    audience: 'install',
    forwarded: requestArrivedThroughForwardedHeaders(headers),
    databaseUp: database.up,
    databaseError: database.error,
    bootOk: boot.ok,
    buildId: INSTALL_BUILD_ID,
    modules: ALLOWLISTED_MODULE_IDS,
    timestamp: now.toISOString(),
  })
}
