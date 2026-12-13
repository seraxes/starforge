/**
 * Install identity for the process that is listening.
 *
 * Public health stays `{ ok, service, database }`. The loopback install
 * check adds the build id compiled into this process and the allowlist ids
 * compiled into the registry. A request that arrived through nginx does
 * not get that list. Next.js writes `x-forwarded-*` on every request,
 * including a direct loopback fetch, so those headers alone are not nginx.
 *
 * The boot check compares those compiled ids with `starforge.modules.json`.
 * A site-settings off toggle is not part of the comparison.
 */

export const HEALTH_SERVICE = 'starforge-core' as const

export const BOOT_MISMATCH_DETAIL = 'Module registry does not match the allowlist'

/**
 * nginx on this host sets `X-Real-IP`. Next.js does not.
 * A direct connection has no `X-Real-IP`. Next still fills
 * `x-forwarded-for` with the loopback peer.
 */
export const NGINX_REAL_IP_HEADER = 'x-real-ip'

const LOOPBACK_FORWARDED_HOPS = new Set([
  '127.0.0.1',
  '::1',
  '::ffff:127.0.0.1',
  'localhost',
])

export type InstallIdentity = {
  buildId: string
  modules: readonly string[]
}

export type AllowlistIdFile = {
  flavor?: unknown
  presets?: Record<string, unknown>
  modules?: unknown
}

export type PublicHealthBody = {
  ok: boolean
  service: typeof HEALTH_SERVICE
  database: 'up' | 'down'
  timestamp: string
  error?: string
}

export type InstallHealthBody = PublicHealthBody & {
  buildId: string
  modules: string[]
}

function headerValue(
  headers: { get(name: string): string | null },
  name: string,
): string {
  const value = headers.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

/** True when an X-Forwarded-For list contains a hop that is not the loopback peer. */
export function xForwardedForNamesAProxy(value: string): boolean {
  const hops = value
    .split(',')
    .map((hop) => hop.trim().toLowerCase())
    .filter(Boolean)
  if (hops.length === 0) return false
  return hops.some((hop) => !LOOPBACK_FORWARDED_HOPS.has(hop))
}

/**
 * True when nginx (or another reverse proxy) forwarded the request.
 * Next's own `x-forwarded-proto`, `x-forwarded-host`, `x-forwarded-port`,
 * and a loopback-only `x-forwarded-for` do not count.
 */
export function requestArrivedThroughForwardedHeaders(headers: {
  get(name: string): string | null
}): boolean {
  if (headerValue(headers, NGINX_REAL_IP_HEADER)) return true
  if (headerValue(headers, 'forwarded')) return true
  const forwardedFor = headerValue(headers, 'x-forwarded-for')
  return forwardedFor.length > 0 && xForwardedForNamesAProxy(forwardedFor)
}

function asIdList(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null
  const out: string[] = []
  for (const row of raw) {
    if (typeof row !== 'string' || !row.trim()) return null
    out.push(row.trim())
  }
  return out
}

function uniqSorted(ids: readonly string[]): string[] {
  return [...new Set(ids)].sort((a, b) => a.localeCompare(b))
}

export function sameModuleIdSet(left: readonly string[], right: readonly string[]): boolean {
  const a = uniqSorted(left)
  const b = uniqSorted(right)
  if (a.length !== b.length) return false
  return a.every((id, index) => id === b[index])
}

/**
 * Active ids from `presets[flavor]`, otherwise `modules`.
 * An empty preset for the active flavor fails closed. Generate refuses that
 * shape, so a boot check must not fall through to `modules` and call it a match.
 */
export function activeAllowlistIds(
  file: AllowlistIdFile,
): { ok: true; ids: string[] } | { ok: false; detail: string } {
  const flavor =
    typeof file.flavor === 'string' && file.flavor.trim() ? file.flavor.trim() : 'core'
  const presets = file.presets
  if (presets && typeof presets === 'object' && Object.prototype.hasOwnProperty.call(presets, flavor)) {
    const ids = asIdList(presets[flavor])
    if (!ids || ids.length === 0) {
      return { ok: false, detail: BOOT_MISMATCH_DETAIL }
    }
    return { ok: true, ids: uniqSorted(ids) }
  }
  const modules = asIdList(file.modules)
  if (!modules) return { ok: false, detail: BOOT_MISMATCH_DETAIL }
  return { ok: true, ids: uniqSorted(modules) }
}

/**
 * Same closure modules:generate applies: fixed required ids, then hard requires.
 * An id that is not in the compiled requires map fails closed.
 */
export function closeAllowlistIds(
  requested: readonly string[],
  fixedRequired: readonly string[],
  requires: Readonly<Record<string, readonly string[]>>,
): { ok: true; ids: string[] } | { ok: false; detail: string } {
  const known = new Set(Object.keys(requires))
  const start = uniqSorted([...requested, ...fixedRequired])
  for (const id of start) {
    if (!known.has(id)) return { ok: false, detail: BOOT_MISMATCH_DETAIL }
  }
  const out = new Set(start)
  const queue = [...start]
  const walked = new Set<string>()
  while (queue.length) {
    const id = queue.pop()
    if (!id || walked.has(id)) continue
    walked.add(id)
    for (const dep of requires[id] ?? []) {
      if (!known.has(dep)) return { ok: false, detail: BOOT_MISMATCH_DETAIL }
      if (!out.has(dep)) {
        out.add(dep)
        queue.push(dep)
      }
    }
  }
  return { ok: true, ids: uniqSorted([...out]) }
}

/**
 * Compiled registry ids versus the allowlist file on disk.
 * `moduleToggles` is accepted and ignored: a site-settings off toggle is data.
 */
export function assessRegistryAllowlistBoot(input: {
  compiledIds: readonly string[]
  fixedRequiredIds: readonly string[]
  requires: Readonly<Record<string, readonly string[]>>
  allowlistFile: AllowlistIdFile
  moduleToggles?: Readonly<Record<string, boolean>>
}): { ok: true } | { ok: false; detail: string } {
  const active = activeAllowlistIds(input.allowlistFile)
  if (!active.ok) return active
  const closed = closeAllowlistIds(active.ids, input.fixedRequiredIds, input.requires)
  if (!closed.ok) return closed
  if (!sameModuleIdSet(closed.ids, input.compiledIds)) {
    return { ok: false, detail: BOOT_MISMATCH_DETAIL }
  }
  return { ok: true }
}

export function parseAllowlistedModuleIdsSource(source: string): string[] | null {
  const line = source.split('\n').find((row) => row.startsWith('export const ALLOWLISTED_MODULE_IDS = '))
  if (!line) return null
  const start = line.indexOf('[')
  const end = line.lastIndexOf(']')
  if (start < 0 || end <= start) return null
  try {
    const parsed = JSON.parse(line.slice(start, end + 1)) as unknown
    const ids = asIdList(parsed)
    if (!ids) return null
    return uniqSorted(ids)
  } catch {
    return null
  }
}

export function parseInstallIdentityJson(body: string): InstallIdentity | null {
  try {
    const raw = JSON.parse(body) as { buildId?: unknown; modules?: unknown }
    if (typeof raw.buildId !== 'string' || !raw.buildId.trim()) return null
    const modules = asIdList(raw.modules)
    if (!modules) return null
    return { buildId: raw.buildId, modules: uniqSorted(modules) }
  } catch {
    return null
  }
}

export function installIdentityMatches(reported: unknown, expected: InstallIdentity): boolean {
  if (!reported || typeof reported !== 'object') return false
  const body = reported as { ok?: unknown; buildId?: unknown; modules?: unknown }
  if (body.ok !== true) return false
  if (typeof body.buildId !== 'string' || body.buildId !== expected.buildId) return false
  if (!Array.isArray(body.modules) || body.modules.some((id) => typeof id !== 'string')) return false
  return sameModuleIdSet(body.modules as string[], expected.modules)
}

export function installIdentityMismatchReason(reported: unknown, expected: InstallIdentity): string {
  if (!reported || typeof reported !== 'object') return 'unreadable health body'
  const body = reported as { ok?: unknown; buildId?: unknown; modules?: unknown }
  if (body.ok !== true) return 'health not ok'
  if (typeof body.buildId !== 'string') return 'install health omitted the build id'
  if (body.buildId !== expected.buildId) return 'build id mismatch'
  return 'allowlist id mismatch'
}

export function healthHttpResult(input: {
  audience: 'public' | 'install'
  forwarded: boolean
  databaseUp: boolean
  databaseError?: string
  bootOk: boolean
  buildId: string
  modules: readonly string[]
  timestamp: string
}): { status: number; body: PublicHealthBody | InstallHealthBody } {
  const ok = input.databaseUp && input.bootOk
  const body: PublicHealthBody = {
    ok,
    service: HEALTH_SERVICE,
    database: input.databaseUp ? 'up' : 'down',
    timestamp: input.timestamp,
  }
  if (!ok) {
    body.error = !input.databaseUp
      ? input.databaseError?.trim() || 'unknown database error'
      : BOOT_MISMATCH_DETAIL
  }
  const revealModules = input.audience === 'install' && !input.forwarded
  if (!revealModules) {
    return { status: ok ? 200 : 503, body }
  }
  const identified: InstallHealthBody = {
    ...body,
    buildId: input.buildId,
    modules: uniqSorted(input.modules),
  }
  return { status: ok ? 200 : 503, body: identified }
}
