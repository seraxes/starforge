/**
 * Root host helper for Settings → Modules (M5).
 *
 * Listens on `/run/starforge/host.sock` and runs:
 *   modules-apply → install.sh modules apply <action> <id>
 *   core-update   → install.sh core-update
 *
 * Replies `{ ok: true, accepted: true }` and closes the socket before
 * spawn of install.sh so Core Update can restart Next without killing the
 * waiting Modules request. The page follows `.starforge/modules-progress.json`.
 *
 * The Next process never calls systemctl; it only talks to this socket.
 * Child stdout/stderr append to /var/log/starforge/host.log. Socket failures
 * are fixed sentences (no path, registry URL, or npm output).
 *
 * Usage:
 *   node scripts/starforge-host.mts
 *   node scripts/starforge-host.mts --socket /run/starforge/host.sock
 */

import { spawn } from 'node:child_process'
import {
  chmodSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  unlinkSync,
  writeSync,
} from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { DEFAULT_HOST_SOCK_PATH } from './lib/modules-apply.mts'
import {
  bumpModulesTaskProgress,
  writeModulesTaskHostProgress,
} from './lib/modules-task-progress.mts'
import {
  HOST_LOG_PATH,
  HOST_SOCKET_DIR_MODE,
  HOST_SOCKET_MODE,
  createHostCommandSession,
  tailUpdateLog,
  type HostProgressWrite,
} from './lib/starforge-host.mts'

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

function ensureHostLogDir(): boolean {
  const dir = path.dirname(HOST_LOG_PATH)
  if (existsSync(dir)) return true
  try {
    mkdirSync(dir, { recursive: true, mode: 0o755 })
    return true
  } catch {
    return false
  }
}

function appendHostLog(line: string): void {
  ensureHostLogDir()
  try {
    const fd = openSync(HOST_LOG_PATH, 'a', 0o640)
    try {
      writeSync(fd, `${new Date().toISOString()} ${line}\n`)
    } finally {
      closeSync(fd)
    }
  } catch (err) {
    log(
      `could not write ${HOST_LOG_PATH}: ${
        err instanceof Error ? err.message : String(err)
      }`,
    )
  }
}

function writeProgress(progress: HostProgressWrite): void {
  try {
    writeModulesTaskHostProgress(ROOT, progress)
  } catch (err) {
    appendHostLog(
      `progress write failed: ${
        err instanceof Error ? err.message : String(err)
      }`,
    )
  }
}

/** Load the tree that Core Update just swapped in. Detached so this process can exit. */
function reloadHostAfterCoreUpdate(args: string[], status: number | null): void {
  if (process.platform === 'win32') return
  if (status !== 0) return
  if (!args.includes('core-update')) return
  const child = spawn('systemctl', ['restart', 'starforge-host.service'], {
    detached: true,
    stdio: 'ignore',
  })
  child.unref()
}

function spawnInstallSh(
  args: string[],
  onExit: (status: number | null, error?: Error) => void,
): void {
  const installSh = path.join(ROOT, 'install.sh')
  if (!ensureHostLogDir()) {
    appendHostLog(`could not create log dir for ${args.join(' ')}`)
    onExit(1)
    return
  }

  let logFd: number
  try {
    logFd = openSync(HOST_LOG_PATH, 'a', 0o640)
  } catch (err) {
    appendHostLog(
      `could not open log: ${err instanceof Error ? err.message : String(err)}`,
    )
    onExit(1, err instanceof Error ? err : new Error(String(err)))
    return
  }

  try {
    writeSync(
      logFd,
      `${new Date().toISOString()} start ${args.join(' ')}\n`,
    )
  } catch (err) {
    closeSync(logFd)
    onExit(1, err instanceof Error ? err : new Error(String(err)))
    return
  }

  // Do not capture stdout/stderr — long npm ci/build must not hit maxBuffer.
  // UMask 0117 on this process would make npm create mode 660 directories.
  process.umask(0o022)
  const child = spawn('bash', [installSh, ...args], {
    cwd: ROOT,
    shell: false,
    env: process.env,
    stdio: ['ignore', logFd, logFd],
  })

  let settled = false
  const finish = (status: number | null, error?: Error) => {
    if (settled) return
    settled = true
    try {
      writeSync(
        logFd,
        `${new Date().toISOString()} end ${args.join(' ')} status=${
          status ?? 'null'
        }${error ? ` error=${error.message}` : ''}\n`,
      )
    } catch {
      /* ignore */
    }
    try {
      closeSync(logFd)
    } catch {
      /* ignore */
    }
    onExit(status, error)
  }

  child.on('error', (err) => {
    finish(1, err)
  })
  child.on('close', (code) => {
    finish(code)
  })
}

function main(): void {
  const { socketPath } = parseArgs(process.argv.slice(2))
  const dir = path.dirname(socketPath)
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  // Do not set the service UMask to 0117. That mode drops the search bit on
  // node_modules and the next start cannot enter it. The socket directory is
  // chmod 750 here; the socket itself is chmod 660 after listen (group write).
  try {
    chmodSync(dir, HOST_SOCKET_DIR_MODE)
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

  const installSh = path.join(ROOT, 'install.sh')
  const session = createHostCommandSession({
    installShExists: () => existsSync(installSh),
    readFailureLog: () => {
      try {
        if (!existsSync(HOST_LOG_PATH)) return ''
        return tailUpdateLog(readFileSync(HOST_LOG_PATH, 'utf8'))
      } catch {
        return ''
      }
    },
  })

  const server = net.createServer((socket) => {
    let buf = ''
    socket.setEncoding('utf8')
    socket.on('data', (chunk: string) => {
      buf += chunk
      const nl = buf.indexOf('\n')
      if (nl < 0) return
      const line = buf.slice(0, nl).trim()
      buf = buf.slice(nl + 1)

      session.handleLine(line, {
        writeProgress,
        reply: (result) => {
          socket.write(`${JSON.stringify(result)}\n`)
          socket.end()
        },
        spawn: (args, onExit) => {
          const label = args.join(' ')
          log(`accepted ${label}`)
          const stopTick = setInterval(() => {
            try {
              bumpModulesTaskProgress(ROOT)
            } catch {
              /* a tick must not take down the helper */
            }
          }, 1000)
          spawnInstallSh(args, (status, error) => {
            clearInterval(stopTick)
            onExit(status, error)
            reloadHostAfterCoreUpdate(args, error ? 1 : status)
          })
        },
      })
    })
    socket.on('error', (err) => {
      log(`client error: ${err.message}`)
    })
  })

  server.on('error', (err) => {
    fail(err.message)
  })

  server.listen(socketPath, () => {
    // UMask 0022 yields srwxr-xr-x; connect needs group write → srw-rw----.
    try {
      chmodSync(socketPath, HOST_SOCKET_MODE)
    } catch (err) {
      fail(
        `Could not chmod ${socketPath}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      )
    }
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
