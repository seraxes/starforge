/**
 * Root host helper for Settings → Modules (M5).
 *
 * Listens on `/run/starforge/host.sock` and runs:
 *   modules-apply → install.sh modules apply <action> <id>
 *   core-update   → install.sh core-update
 *
 * The Next process never calls systemctl; it only talks to this socket.
 * Systemd unit wiring for this helper is outside M5 (install-service later).
 *
 * Usage:
 *   npx tsx scripts/starforge-host.mts
 *   npx tsx scripts/starforge-host.mts --socket /run/starforge/host.sock
 */

import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, unlinkSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { DEFAULT_HOST_SOCK_PATH } from './lib/modules-apply.mts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function fail(message: string): never {
  console.error(`FAIL  starforge-host: ${message}`)
  process.exit(1)
}

function log(message: string): void {
  console.log(`starforge-host: ${message}`)
}

function parseArgs(argv: readonly string[]): { socketPath: string } {
  let socketPath = DEFAULT_HOST_SOCK_PATH
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? ''
    if (arg === '--socket' || arg.startsWith('--socket=')) {
      const value =
        arg === '--socket' ? argv[++i] : arg.slice('--socket='.length)
      if (!value?.trim()) fail('--socket requires a path')
      socketPath = value.trim()
      continue
    }
    if (arg.startsWith('-')) fail(`Unknown flag: ${arg}`)
  }
  return { socketPath }
}

function runInstallSh(args: string[]): { ok: boolean; detail: string } {
  const installSh = path.join(ROOT, 'install.sh')
  if (!existsSync(installSh)) {
    return { ok: false, detail: `Missing ${installSh}` }
  }
  const result = spawnSync('bash', [installSh, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    shell: false,
    env: process.env,
  })
  if (result.error) {
    return { ok: false, detail: result.error.message }
  }
  if (result.status !== 0) {
    const stderr = (result.stderr || '').trim()
    const stdout = (result.stdout || '').trim()
    return {
      ok: false,
      detail: stderr || stdout || `install.sh exited ${result.status}`,
    }
  }
  return { ok: true, detail: 'ok' }
}

function handleLine(line: string): { ok: true } | { ok: false; error: string } {
  let raw: unknown
  try {
    raw = JSON.parse(line)
  } catch {
    return { ok: false, error: 'Invalid JSON command' }
  }
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid command object' }
  }
  const cmd = (raw as { cmd?: unknown }).cmd
  if (cmd === 'core-update') {
    log('core-update')
    const ran = runInstallSh(['core-update'])
    return ran.ok ? { ok: true } : { ok: false, error: ran.detail }
  }
  if (cmd === 'modules-apply') {
    const action = String((raw as { action?: unknown }).action ?? '').trim()
    const id = String((raw as { id?: unknown }).id ?? '').trim()
    if (
      action !== 'install' &&
      action !== 'update' &&
      action !== 'remove'
    ) {
      return { ok: false, error: 'modules-apply requires install|update|remove' }
    }
    if (!id) return { ok: false, error: 'modules-apply requires one id' }
    log(`modules-apply ${action} ${id}`)
    const ran = runInstallSh(['modules', 'apply', action, id])
    return ran.ok ? { ok: true } : { ok: false, error: ran.detail }
  }
  return { ok: false, error: `Unknown command: ${String(cmd)}` }
}

function main(): void {
  const { socketPath } = parseArgs(process.argv.slice(2))
  const dir = path.dirname(socketPath)
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  // UMask 0117 makes a new directory mode 660, which drops the search bit.
  // The app user can then not see the socket and reports it missing.
  try {
    chmodSync(dir, 0o750)
  } catch (err) {
    fail(
      `Could not chmod ${dir}: ${err instanceof Error ? err.message : String(err)}`,
    )
  }
  if (existsSync(socketPath)) {
    try {
      unlinkSync(socketPath)
    } catch (err) {
      fail(
        `Could not remove existing socket ${socketPath}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      )
    }
  }

  const server = net.createServer((socket) => {
    let buf = ''
    socket.setEncoding('utf8')
    socket.on('data', (chunk: string) => {
      buf += chunk
      const nl = buf.indexOf('\n')
      if (nl < 0) return
      const line = buf.slice(0, nl).trim()
      buf = buf.slice(nl + 1)
      const result = handleLine(line)
      socket.write(`${JSON.stringify(result)}\n`)
      socket.end()
    })
    socket.on('error', (err) => {
      log(`client error: ${err.message}`)
    })
  })

  server.on('error', (err) => {
    fail(err.message)
  })

  server.listen(socketPath, () => {
    log(`listening on ${socketPath}`)
  })

  const shutdown = () => {
    server.close()
    try {
      if (existsSync(socketPath)) unlinkSync(socketPath)
    } catch {
      /* ignore */
    }
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

main()
