/**
 * Linux installer preflight CLI (I1).
 *
 * Gathers host probes and runs scripts/lib/install-preflight.mts rules.
 * Does not install or upgrade Node, Postgres, Redis, or nginx.
 * Prints every failed row, then exits non-zero.
 *
 * Usage:
 *   npx tsx scripts/install-preflight.mts
 *   bash install.sh   # thin wrapper
 */

import { spawn, type SpawnOptions } from 'node:child_process'
import { readFileSync } from 'node:fs'
import os from 'node:os'

import {
  databaseHost,
  formatPreflightReport,
  isLoopbackHost,
  runPreflight,
  type NginxProbe,
  type PostgresProbe,
  type PreflightProbes,
  type RamProbe,
  type RedisProbe,
} from './lib/install-preflight.mts'

function runCapture(
  command: string,
  args: string[],
): Promise<{ ok: boolean; stdout: string; stderr: string; status: number | null }> {
  return new Promise((resolve) => {
    let settled = false
    const finish = (value: { ok: boolean; stdout: string; stderr: string; status: number | null }) => {
      if (settled) return
      settled = true
      resolve(value)
    }
    const spawnOpts: SpawnOptions = {
      env: process.env,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
    const child = spawn(command, args, spawnOpts)
    const stdout: Buffer[] = []
    const stderr: Buffer[] = []
    child.stdout?.on('data', (chunk: Buffer | string) => {
      stdout.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    })
    child.stderr?.on('data', (chunk: Buffer | string) => {
      stderr.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    })
    child.once('error', (error) => {
      finish({ ok: false, stdout: '', stderr: error.message, status: null })
    })
    child.once('close', (status) => {
      finish({
        ok: status === 0,
        stdout: Buffer.concat(stdout).toString('utf8'),
        stderr: Buffer.concat(stderr).toString('utf8'),
        status,
      })
    })
  })
}

function firstLine(text: string): string {
  return text.split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? ''
}

function databaseUrlFromArgs(argv: string[]): string {
  const fromEnv = (process.env.DATABASE_URL ?? '').trim()
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? ''
    if (arg === '--database-url') {
      return (argv[i + 1] ?? '').trim() || fromEnv
    }
    if (arg.startsWith('--database-url=')) {
      return arg.slice('--database-url='.length).trim() || fromEnv
    }
  }
  return fromEnv
}

async function probePostgres(databaseUrl: string): Promise<PostgresProbe | null> {
  const host = databaseUrl ? databaseHost(databaseUrl) : '127.0.0.1'
  const remote = Boolean(host && !isLoopbackHost(host))
  const versionArgs = databaseUrl
    ? [databaseUrl, '-Atqc', 'SHOW server_version;']
    : ['-h', '127.0.0.1', '-Atqc', 'SHOW server_version;']
  const versionResult = await runCapture('psql', versionArgs)
  if (!versionResult.ok) return null
  const version = firstLine(versionResult.stdout)
  if (!version) return null

  let listenAddresses: string[] = []
  if (!remote) {
    const listenResult = await runCapture('psql', [
      '-h',
      '127.0.0.1',
      '-Atqc',
      'SHOW listen_addresses;',
    ])
    const listenRaw = listenResult.ok ? firstLine(listenResult.stdout) : ''
    listenAddresses = listenRaw
      ? listenRaw.split(',').map((part) => part.trim()).filter(Boolean)
      : []
  }

  return {
    version,
    acceptsConnection: true,
    listenAddresses,
    host: host ?? '127.0.0.1',
  }
}

async function probeRedis(): Promise<RedisProbe | null> {
  const pingResult = await runCapture('redis-cli', ['-h', '127.0.0.1', 'ping'])
  if (!pingResult.ok && !pingResult.stdout.trim() && !pingResult.stderr.trim()) {
    return null
  }
  const ping = firstLine(pingResult.stdout) || firstLine(pingResult.stderr)

  const infoResult = await runCapture('redis-cli', ['-h', '127.0.0.1', 'INFO', 'server'])
  if (!infoResult.ok && !infoResult.stdout.includes('redis_version')) {
    if (!ping) return null
  }
  const versionMatch = infoResult.stdout.match(/redis_version:(\S+)/)
  const version = versionMatch?.[1] ?? ''

  const bindResult = await runCapture('redis-cli', ['-h', '127.0.0.1', 'CONFIG', 'GET', 'bind'])
  const bindAddresses: string[] = []
  if (bindResult.ok) {
    const lines = bindResult.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
    // CONFIG GET bind → ["bind", "127.0.0.1 -::1"] (line or RESP-ish plain)
    if (lines.length >= 2 && lines[0] === 'bind') {
      bindAddresses.push(
        ...lines[1].split(/\s+/).map((part) => part.trim()).filter(Boolean),
      )
    } else if (lines.length === 1) {
      bindAddresses.push(
        ...lines[0].split(/\s+/).map((part) => part.trim()).filter(Boolean),
      )
    }
  }

  if (!version && ping !== 'PONG') return null
  return {
    version: version || '0.0.0',
    ping: ping || '',
    bindAddresses,
  }
}

async function probeNginx(): Promise<NginxProbe | null> {
  const versionResult = await runCapture('nginx', ['-v'])
  // nginx -v writes to stderr
  const versionText = `${versionResult.stderr}\n${versionResult.stdout}`
  const versionMatch = versionText.match(/nginx\/(\d+\.\d+\.\d+)/i)
  const binaryRuns =
    Boolean(versionMatch) ||
    versionResult.status === 0 ||
    /nginx\//i.test(versionText)
  if (!binaryRuns && versionResult.status === null && !versionText.trim()) {
    return null
  }
  const version = versionMatch?.[1] ?? '0.0.0'

  const active = await runCapture('systemctl', ['is-active', 'nginx'])
  let serviceUp = firstLine(active.stdout) === 'active'
  if (!serviceUp) {
    const service = await runCapture('service', ['nginx', 'status'])
    serviceUp = service.ok || /is running|active:\s*active/i.test(service.stdout + service.stderr)
  }

  return {
    version,
    binaryRuns: Boolean(versionMatch),
    serviceUp,
  }
}

function probeRam(): RamProbe | null {
  try {
    const meminfo = readFileSync('/proc/meminfo', 'utf8')
    const match = meminfo.match(/^MemAvailable:\s+(\d+)\s+kB/m)
    if (match) {
      return { freeBytes: Number(match[1]) * 1024 }
    }
  } catch {
    // Non-Linux or unreadable; fall through.
  }
  const free = os.freemem()
  if (!Number.isFinite(free) || free < 0) return null
  return { freeBytes: free }
}

export async function gatherHostProbes(databaseUrl = ''): Promise<PreflightProbes> {
  const [postgres, redis, nginx] = await Promise.all([
    probePostgres(databaseUrl),
    probeRedis(),
    probeNginx(),
  ])
  return {
    node: { version: process.version },
    postgres,
    redis,
    nginx,
    ram: probeRam(),
  }
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  const report = runPreflight(await gatherHostProbes(databaseUrlFromArgs(argv)))
  console.log(formatPreflightReport(report))
  return report.ok ? 0 : 1
}

const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('install-preflight.mts') ||
    process.argv[1].endsWith('install-preflight.ts') ||
    process.argv[1].includes('install-preflight'))

if (isDirectRun) {
  main()
    .then((code) => process.exit(code))
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : error)
      process.exit(1)
    })
}
