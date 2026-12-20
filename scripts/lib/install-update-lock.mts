/**
 * Exclusive lock for install.sh update, core-update, and modules apply.
 *
 * Lock file: <install>/.starforge/update.lock
 * Linux production path uses flock (held by a child process).
 * Tests inject acquire, and also cover a portable exclusive-create path.
 */

import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'

export const UPDATE_LOCK_FILE_NAME = 'update.lock'
export const ANOTHER_UPDATE_RUNNING = 'another update is running'

export function updateLockPath(installDir: string): string {
  return path.join(installDir, '.starforge', UPDATE_LOCK_FILE_NAME)
}

export type UpdateLockHandle = {
  release: () => void
}

export type AcquireUpdateLockResult =
  | { ok: true; lock: UpdateLockHandle }
  | { ok: false; detail: string }

function ensureLockParent(lockPath: string): void {
  mkdirSync(path.dirname(lockPath), { recursive: true })
}

/**
 * Portable exclusive create (O_EXCL / wx). Second acquire is refused while the
 * first handle is held. No systemd, no flock binary.
 */
export function acquireUpdateLockExclusiveCreate(
  lockPath: string,
): AcquireUpdateLockResult {
  ensureLockParent(lockPath)
  try {
    const fd = openSync(lockPath, 'wx')
    try {
      writeFileSync(fd, `${process.pid}\n`)
    } catch {
      /* pid write is best-effort */
    }
    let released = false
    return {
      ok: true,
      lock: {
        release() {
          if (released) return
          released = true
          try {
            closeSync(fd)
          } catch {
            /* ignore */
          }
          try {
            unlinkSync(lockPath)
          } catch {
            /* ignore */
          }
        },
      },
    }
  } catch {
    return { ok: false, detail: ANOTHER_UPDATE_RUNNING }
  }
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function killFlockHolder(holder: ChildProcess): void {
  if (holder.pid) {
    try {
      process.kill(-holder.pid, 'SIGTERM')
      return
    } catch {
      /* fall through to a direct kill */
    }
  }
  try {
    holder.kill('SIGTERM')
  } catch {
    /* ignore */
  }
}

/**
 * Linux flock held by a child until release(). Skipped on Windows by callers.
 *
 * The wait must yield to the event loop. A blocking sleep leaves
 * `holder.exitCode` unset after `flock -n` has already failed, so a second
 * acquire looks successful.
 */
export async function acquireUpdateLockFlock(
  lockPath: string,
): Promise<AcquireUpdateLockResult> {
  ensureLockParent(lockPath)
  if (!existsSync(lockPath)) {
    writeFileSync(lockPath, '')
  }

  const which = spawnSync('flock', ['--version'], { encoding: 'utf8' })
  if (which.error || (which.status !== 0 && which.status !== null)) {
    return {
      ok: false,
      detail: which.error?.message || 'flock binary not available',
    }
  }

  const holder: ChildProcess = spawn(
    'flock',
    [
      '-n',
      lockPath,
      '-c',
      'trap "exit 0" TERM INT; while true; do sleep 3600; done',
    ],
    // New process group so release can kill flock and the sleep child that
    // inherited the locked fd.
    { stdio: 'ignore', detached: true },
  )

  const spawnState: { error: Error | null } = { error: null }
  holder.once('error', (error) => {
    spawnState.error = error
  })

  // flock -n exits when the lock is already held. On a busy runner that exit
  // can land after the first 50ms, so keep polling before treating it as held.
  const started = Date.now()
  while (Date.now() - started < 1500) {
    if (spawnState.error) {
      killFlockHolder(holder)
      return { ok: false, detail: spawnState.error.message }
    }
    if (holder.exitCode !== null || holder.signalCode) {
      return { ok: false, detail: ANOTHER_UPDATE_RUNNING }
    }
    await sleepMs(25)
  }

  if (spawnState.error) {
    killFlockHolder(holder)
    return { ok: false, detail: spawnState.error.message }
  }
  if (holder.exitCode !== null || holder.signalCode) {
    return { ok: false, detail: ANOTHER_UPDATE_RUNNING }
  }

  let released = false
  return {
    ok: true,
    lock: {
      release() {
        if (released) return
        released = true
        killFlockHolder(holder)
        // Wait until flock can take the file again so the next update is not
        // refused by a holder that is still exiting.
        spawnSync('flock', ['-w', '5', lockPath, '-c', 'true'], {
          stdio: 'ignore',
        })
      },
    },
  }
}

/**
 * Acquire the install update lock. Default: flock on non-Windows, else exclusive create.
 * Inject `acquire` in unit tests.
 */
export async function acquireUpdateLock(opts: {
  installDir: string
  acquire?: (
    lockPath: string,
  ) => AcquireUpdateLockResult | Promise<AcquireUpdateLockResult>
}): Promise<AcquireUpdateLockResult> {
  const lockPath = updateLockPath(opts.installDir)
  if (opts.acquire) {
    return await opts.acquire(lockPath)
  }
  if (process.platform === 'win32') {
    return acquireUpdateLockExclusiveCreate(lockPath)
  }
  const flocked = await acquireUpdateLockFlock(lockPath)
  if (flocked.ok) return flocked
  // flock missing or failed oddly — exclusive create still serialises two processes.
  if (!flocked.detail.includes(ANOTHER_UPDATE_RUNNING)) {
    return acquireUpdateLockExclusiveCreate(lockPath)
  }
  return flocked
}

/**
 * Run work only when the update lock is free. Second caller gets a clear refusal.
 */
export async function withInstallUpdateLock<T>(opts: {
  installDir: string
  acquire?: (
    lockPath: string,
  ) => AcquireUpdateLockResult | Promise<AcquireUpdateLockResult>
  run: () => T | Promise<T>
}): Promise<{ ok: true; value: T } | { ok: false; detail: string }> {
  const acquired = await acquireUpdateLock({
    installDir: opts.installDir,
    acquire: opts.acquire,
  })
  if (!acquired.ok) {
    return { ok: false, detail: acquired.detail }
  }
  try {
    const value = await opts.run()
    return { ok: true, value }
  } finally {
    acquired.lock.release()
  }
}
