/**
 * Linux installer preflight rules (I1).
 *
 * Pure checks only: callers inject host probes. Does not install or upgrade
 * Node, Postgres, Redis, or nginx. Reports every failed row, then the CLI stops.
 */

/** Same floor as package.json engines; CI Node 22 does not cap this. */
export const NODE_ENGINES_RANGE = '^22.23.4 || >=24.22.1'

export const MIN_POSTGRES_MAJOR = 16
export const MIN_REDIS_MAJOR = 7
export const MIN_NGINX_VERSION = '1.18.0'
/** Matches the install plan: at least 2 GiB free for `npm run build` (heap floor). */
export const MIN_FREE_RAM_BYTES = 2 * 1024 * 1024 * 1024
/** @deprecated Use BUILD_HEAP_FLOOR_MB from build-memory.mts. */
export const BUILD_NODE_HEAP_MB = 2048

export type PreflightRowId = 'node' | 'postgres' | 'redis' | 'nginx' | 'ram'

export type PreflightRowResult = {
  id: PreflightRowId
  ok: boolean
  detail: string
}

export type SemVer = {
  major: number
  minor: number
  patch: number
}

export type NodeProbe = {
  /** `process.version` style (`v22.23.4`) or bare (`22.23.4`). */
  version: string
}

export type PostgresProbe = {
  /** Server version string, e.g. `16.4` or `17.2 (Debian …)`. */
  version: string
  acceptsConnection: boolean
  /** From `SHOW listen_addresses` (split). Ignored when `host` is not this machine. */
  listenAddresses: string[]
  /**
   * Host from `DATABASE_URL`. Loopback still requires listen_addresses on
   * 127.0.0.1. Any other host is a remote database and skips that check.
   */
  host?: string
}

export type RedisProbe = {
  /** From INFO server `redis_version`, e.g. `7.2.5`. */
  version: string
  /** `redis-cli ping` body. */
  ping: string
  /** From `CONFIG GET bind`. */
  bindAddresses: string[]
}

export type NginxProbe = {
  /** From `nginx -v`, e.g. `1.24.0`. */
  version: string
  binaryRuns: boolean
  serviceUp: boolean
}

export type RamProbe = {
  freeBytes: number
}

export type PreflightProbes = {
  node: NodeProbe | null
  postgres: PostgresProbe | null
  redis: RedisProbe | null
  nginx: NginxProbe | null
  ram: RamProbe | null
}

export type PreflightReport = {
  rows: PreflightRowResult[]
  ok: boolean
  failures: PreflightRowResult[]
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', '::1', 'localhost'])

export function parseSemVer(raw: string): SemVer | null {
  const cleaned = raw.trim().replace(/^v/i, '')
  const match = cleaned.match(/^(\d+)\.(\d+)\.(\d+)/)
  if (!match) {
    const short = cleaned.match(/^(\d+)\.(\d+)\b/)
    if (!short) return null
    return {
      major: Number(short[1]),
      minor: Number(short[2]),
      patch: 0,
    }
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  }
}

export function compareSemVer(a: SemVer, b: SemVer): number {
  if (a.major !== b.major) return a.major < b.major ? -1 : 1
  if (a.minor !== b.minor) return a.minor < b.minor ? -1 : 1
  if (a.patch !== b.patch) return a.patch < b.patch ? -1 : 1
  return 0
}

export function formatSemVer(v: SemVer): string {
  return `${v.major}.${v.minor}.${v.patch}`
}

/**
 * `^22.23.4 || >=24.22.1` — Node 23 fails; later 22.x and 24.22.1+ pass.
 */
export function nodeVersionSatisfiesEngines(versionRaw: string): boolean {
  const v = parseSemVer(versionRaw)
  if (!v) return false
  if (v.major === 22) {
    return compareSemVer(v, { major: 22, minor: 23, patch: 4 }) >= 0
  }
  if (v.major >= 24) {
    if (v.major === 24) {
      return compareSemVer(v, { major: 24, minor: 22, patch: 1 }) >= 0
    }
    return true
  }
  return false
}

export function databaseHost(url: string): string | null {
  const trimmed = url.trim()
  if (!trimmed) return null
  try {
    const host = new URL(trimmed).hostname.trim().toLowerCase()
    return host || null
  } catch {
    return null
  }
}

export function isLoopbackHost(host: string): boolean {
  const value = host.trim().toLowerCase()
  return value === '127.0.0.1' || value === 'localhost' || value === '::1'
}

export function isLoopbackOnlyBind(addresses: readonly string[]): boolean {
  const parts = addresses
    .flatMap((entry) => entry.split(/[,\s]+/))
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean)
  if (parts.length === 0) return false
  let sawBind = false
  for (const part of parts) {
    // Redis `bind 127.0.0.1 -::1` means "do not bind ::1".
    if (part.startsWith('-')) continue
    sawBind = true
    if (part === '*' || part === '0.0.0.0' || part === '::' || part === '[::]') {
      return false
    }
    if (LOOPBACK_HOSTS.has(part)) continue
    // Unbracketed IPv6 loopback already covered; reject any other host/IP.
    if (part === 'localhost') continue
    return false
  }
  return sawBind
}

export function checkNode(probe: NodeProbe | null): PreflightRowResult {
  if (!probe) {
    return {
      id: 'node',
      ok: false,
      detail: `Node.js not found (need ${NODE_ENGINES_RANGE})`,
    }
  }
  const parsed = parseSemVer(probe.version)
  if (!parsed) {
    return {
      id: 'node',
      ok: false,
      detail: `Node.js version unreadable (${probe.version}); need ${NODE_ENGINES_RANGE}`,
    }
  }
  if (!nodeVersionSatisfiesEngines(probe.version)) {
    return {
      id: 'node',
      ok: false,
      detail: `Node.js ${formatSemVer(parsed)} fails engines ${NODE_ENGINES_RANGE}`,
    }
  }
  return {
    id: 'node',
    ok: true,
    detail: `Node.js ${formatSemVer(parsed)} satisfies ${NODE_ENGINES_RANGE}`,
  }
}

export function checkPostgres(probe: PostgresProbe | null): PreflightRowResult {
  if (!probe) {
    return {
      id: 'postgres',
      ok: false,
      detail: `PostgreSQL not found (need ${MIN_POSTGRES_MAJOR}+)`,
    }
  }
  if (!probe.acceptsConnection) {
    return {
      id: 'postgres',
      ok: false,
      detail: 'PostgreSQL did not accept a connection',
    }
  }
  const parsed = parseSemVer(probe.version)
  if (!parsed) {
    return {
      id: 'postgres',
      ok: false,
      detail: `PostgreSQL version unreadable (${probe.version}); need ${MIN_POSTGRES_MAJOR}+`,
    }
  }
  if (parsed.major < MIN_POSTGRES_MAJOR) {
    return {
      id: 'postgres',
      ok: false,
      detail: `PostgreSQL ${formatSemVer(parsed)} is older than ${MIN_POSTGRES_MAJOR}`,
    }
  }
  const remote = Boolean(probe.host && !isLoopbackHost(probe.host))
  if (!remote && !isLoopbackOnlyBind(probe.listenAddresses)) {
    return {
      id: 'postgres',
      ok: false,
      detail: `PostgreSQL listen_addresses must be 127.0.0.1 only (got ${probe.listenAddresses.join(', ') || '(empty)'})`,
    }
  }
  return {
    id: 'postgres',
    ok: true,
    detail: remote
      ? `PostgreSQL ${formatSemVer(parsed)} accepts connections at ${probe.host}`
      : `PostgreSQL ${formatSemVer(parsed)} accepts connections on loopback`,
  }
}

export function checkRedis(probe: RedisProbe | null): PreflightRowResult {
  if (!probe) {
    return {
      id: 'redis',
      ok: false,
      detail: `Redis not found (need ${MIN_REDIS_MAJOR}+ on 127.0.0.1)`,
    }
  }
  const ping = probe.ping.trim()
  if (ping !== 'PONG') {
    return {
      id: 'redis',
      ok: false,
      detail: `redis-cli ping returned ${JSON.stringify(ping)} (need PONG)`,
    }
  }
  const parsed = parseSemVer(probe.version)
  if (!parsed) {
    return {
      id: 'redis',
      ok: false,
      detail: `Redis version unreadable (${probe.version}); need ${MIN_REDIS_MAJOR}+`,
    }
  }
  if (parsed.major < MIN_REDIS_MAJOR) {
    return {
      id: 'redis',
      ok: false,
      detail: `Redis ${formatSemVer(parsed)} is older than ${MIN_REDIS_MAJOR}`,
    }
  }
  if (!isLoopbackOnlyBind(probe.bindAddresses)) {
    return {
      id: 'redis',
      ok: false,
      detail: `Redis bind must be 127.0.0.1 only (got ${probe.bindAddresses.join(', ') || '(empty)'})`,
    }
  }
  return {
    id: 'redis',
    ok: true,
    detail: `Redis ${formatSemVer(parsed)} responds PONG on loopback`,
  }
}

export function checkNginx(probe: NginxProbe | null): PreflightRowResult {
  if (!probe) {
    return {
      id: 'nginx',
      ok: false,
      detail: `nginx not found (need ${MIN_NGINX_VERSION}+, binary runs, service up)`,
    }
  }
  if (!probe.binaryRuns) {
    return {
      id: 'nginx',
      ok: false,
      detail: 'nginx binary did not run',
    }
  }
  const parsed = parseSemVer(probe.version)
  const min = parseSemVer(MIN_NGINX_VERSION)
  if (!parsed || !min) {
    return {
      id: 'nginx',
      ok: false,
      detail: `nginx version unreadable (${probe.version}); need ${MIN_NGINX_VERSION}+`,
    }
  }
  if (compareSemVer(parsed, min) < 0) {
    return {
      id: 'nginx',
      ok: false,
      detail: `nginx ${formatSemVer(parsed)} is older than ${MIN_NGINX_VERSION}`,
    }
  }
  if (!probe.serviceUp) {
    return {
      id: 'nginx',
      ok: false,
      detail: `nginx ${formatSemVer(parsed)} binary ok but service is not up`,
    }
  }
  return {
    id: 'nginx',
    ok: true,
    detail: `nginx ${formatSemVer(parsed)} runs and service is up`,
  }
}

export function checkRam(probe: RamProbe | null): PreflightRowResult {
  if (!probe) {
    return {
      id: 'ram',
      ok: false,
      detail: 'Free RAM could not be measured (need at least 2 GB)',
    }
  }
  if (probe.freeBytes < MIN_FREE_RAM_BYTES) {
    const freeGiB = probe.freeBytes / (1024 * 1024 * 1024)
    return {
      id: 'ram',
      ok: false,
      detail: `Free RAM ${freeGiB.toFixed(2)} GiB is under 2 GiB (build heap floor is ${BUILD_NODE_HEAP_MB} MB; sized from free RAM above that)`,
    }
  }
  const freeGiB = probe.freeBytes / (1024 * 1024 * 1024)
  return {
    id: 'ram',
    ok: true,
    detail: `Free RAM ${freeGiB.toFixed(2)} GiB meets the 2 GiB floor`,
  }
}

export function runPreflight(probes: PreflightProbes): PreflightReport {
  const rows: PreflightRowResult[] = [
    checkNode(probes.node),
    checkPostgres(probes.postgres),
    checkRedis(probes.redis),
    checkNginx(probes.nginx),
    checkRam(probes.ram),
  ]
  const failures = rows.filter((row) => !row.ok)
  return { rows, ok: failures.length === 0, failures }
}

export function formatPreflightReport(report: PreflightReport): string {
  const lines: string[] = ['Starforge installer preflight']
  for (const row of report.rows) {
    lines.push(`${row.ok ? 'PASS' : 'FAIL'}  ${row.id}: ${row.detail}`)
  }
  if (!report.ok) {
    lines.push('')
    lines.push(
      `${report.failures.length} check(s) failed. Fix every FAIL row, then run the installer again.`,
    )
  } else {
    lines.push('')
    lines.push('All preflight checks passed.')
  }
  return lines.join('\n')
}
