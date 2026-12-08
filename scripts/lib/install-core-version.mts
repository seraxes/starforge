/**
 * Pin `@seraxes/core` downloads to the version on the git `stable` branch.
 *
 * Reads that version from stable's package.json (not from
 * `.starforge/modules-check-result.json`). Packs `@seraxes/core@<version>`,
 * then requires the unpacked package/package.json version to match before the
 * install directory is replaced (and before any service stop on update).
 *
 * Callers inject the package.json body or the version in tests — no GitHub/npm.
 */

import {
  parseStableCoreVersion,
  STABLE_PACKAGE_JSON_URL,
} from './modules-check.mts'
import type { InstallResult } from './install-core.mts'

/** Exact `MAJOR.MINOR.PATCH` — same shape Check now and the core package use. */
export const EXACT_CORE_SEMVER = /^\d+\.\d+\.\d+$/

export { STABLE_PACKAGE_JSON_URL, parseStableCoreVersion }

/**
 * npm pack argument for a pinned core version (`@seraxes/core@0.2.0`).
 * Never returns the bare package name alone.
 */
export function pinnedCorePackageArg(
  packageName: string,
  version: string,
): string {
  return `${packageName}@${version}`
}

/**
 * Resolve the version to pack from a stable package.json body.
 * Missing or non-semver version → not ok (same as a failed download).
 */
export function resolveCoreVersionToPack(
  packageJsonBody: string,
): InstallResult & { version?: string } {
  let version: string
  try {
    version = parseStableCoreVersion(packageJsonBody)
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err)
    return { ok: false, detail }
  }
  if (!EXACT_CORE_SEMVER.test(version)) {
    return {
      ok: false,
      detail: `stable package.json version is not exact semver (got ${JSON.stringify(version)})`,
    }
  }
  return {
    ok: true,
    detail: `Stable core version ${version}`,
    version,
  }
}

/**
 * Require the unpacked package/package.json version to equal the version packed.
 * Mismatch or missing version → not ok (download failure; do not stop the service).
 */
export function assertUnpackedCoreVersion(
  packageJsonBody: string,
  expectedVersion: string,
): InstallResult {
  let version: string
  try {
    version = parseStableCoreVersion(packageJsonBody)
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err)
    return {
      ok: false,
      detail: `Unpacked core package.json is invalid: ${detail}`,
    }
  }
  if (version !== expectedVersion) {
    return {
      ok: false,
      detail: `Unpacked core version ${version} does not match requested ${expectedVersion}`,
    }
  }
  return {
    ok: true,
    detail: `Unpacked core version matches ${expectedVersion}`,
  }
}

/**
 * Download stable's package.json body. Token is optional (public repo).
 * Never logs the token. Tests inject the body instead of calling this.
 */
export async function fetchStablePackageJsonBody(opts: {
  token: string | null
  url?: string
  fetchImpl?: typeof fetch
}): Promise<InstallResult & { body?: string }> {
  const url = opts.url ?? STABLE_PACKAGE_JSON_URL
  const fetchImpl = opts.fetchImpl ?? fetch
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github.raw',
    'User-Agent': 'starforge-install-core-version',
  }
  if (opts.token) {
    headers.Authorization = `Bearer ${opts.token}`
  }
  try {
    const res = await fetchImpl(url, { headers })
    if (!res.ok) {
      return {
        ok: false,
        detail: `Failed to download stable package.json (${res.status})`,
      }
    }
    const body = await res.text()
    return { ok: true, detail: 'Downloaded stable package.json', body }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return {
      ok: false,
      detail: `Failed to download stable package.json: ${message}`,
    }
  }
}

/**
 * Fetch stable package.json and resolve the pinned core version.
 */
export async function resolveStableCoreVersionToPack(opts: {
  token: string | null
  url?: string
  fetchImpl?: typeof fetch
}): Promise<InstallResult & { version?: string }> {
  const fetched = await fetchStablePackageJsonBody(opts)
  if (!fetched.ok || fetched.body == null) {
    return { ok: false, detail: fetched.detail }
  }
  return resolveCoreVersionToPack(fetched.body)
}
