/**
 * Keep a copy of the Starforge env file and restore it when the live file
 * is missing, empty, or overwritten with placeholder secrets.
 *
 * Backup files sit beside the env file:
 *   .env.bak
 *   .env.bak.prev
 *
 * A usable file is never replaced by a backup. After a usable read, the
 * previous backup rotates to `.bak.prev` and the current file becomes `.bak`.
 */

import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'

import {
  ENV_FILE_MODE,
  LEGACY_ENV_FILE_PATH,
  STARFORGE_SERVICE_USER,
  defaultEnvFilePath,
} from './install-core.mts'

export const ENV_BACKUP_MODE = 0o600

const REQUIRED_USABLE_KEYS = [
  'DATABASE_URL',
  'PAYLOAD_SECRET',
  'BETTER_AUTH_SECRET',
  'SF_PAY_CREDENTIALS_KEY',
] as const

export type EnvFileGuardResult = {
  ok: boolean
  action: 'backed-up' | 'restored' | 'unchanged' | 'missing'
  detail: string
  envFilePath: string
  backupPath: string
  previousBackupPath: string
}

export function envBackupPath(envFilePath: string): string {
  return `${envFilePath}.bak`
}

export function envPreviousBackupPath(envFilePath: string): string {
  return `${envFilePath}.bak.prev`
}

function parseEnvKeys(raw: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq <= 0) continue
    const key = trimmed.slice(0, eq).trim()
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue
    out[key] = trimmed.slice(eq + 1).trim()
  }
  return out
}

function isPlaceholderSecret(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return false
  const lower = trimmed.toLowerCase()
  return lower.includes('dev-only') || lower.includes('change-me')
}

/** True when the file still has the production boot secrets and no placeholders. */
export function envFileLooksUsable(raw: string): boolean {
  if (!raw.trim()) return false
  const parsed = parseEnvKeys(raw)
  for (const key of REQUIRED_USABLE_KEYS) {
    const value = (parsed[key] ?? '').trim()
    if (!value) return false
    if (key !== 'DATABASE_URL' && isPlaceholderSecret(value)) return false
  }
  return true
}

function readIfPresent(filePath: string): string | null {
  if (!existsSync(filePath)) return null
  return readFileSync(filePath, 'utf8')
}

function writeSecretFile(filePath: string, contents: string, mode: number): void {
  mkdirSync(path.dirname(filePath), { recursive: true })
  writeFileSync(filePath, contents, { encoding: 'utf8', mode })
  try {
    chmodSync(filePath, mode)
  } catch {
    // Non-posix hosts may ignore mode.
  }
}

function chownEnvFile(filePath: string): void {
  if (process.platform === 'win32') return
  spawnSync('chown', [`${STARFORGE_SERVICE_USER}:${STARFORGE_SERVICE_USER}`, filePath], {
    stdio: 'ignore',
  })
}

function chownBackupFile(filePath: string): void {
  if (process.platform === 'win32') return
  spawnSync('chown', [`${STARFORGE_SERVICE_USER}:${STARFORGE_SERVICE_USER}`, filePath], {
    stdio: 'ignore',
  })
}

/** Copy `/etc/starforge/starforge.env` to `<install>/.env` when the install-dir file is missing. */
export function migrateLegacyEnvFileIfMissing(opts: {
  envFilePath: string
  legacyPath?: string
}): boolean {
  const envFilePath = opts.envFilePath.trim()
  if (!envFilePath || existsSync(envFilePath)) return false
  const legacyPath = opts.legacyPath?.trim() || LEGACY_ENV_FILE_PATH
  if (path.resolve(envFilePath) === path.resolve(legacyPath)) return false
  if (!existsSync(legacyPath)) return false
  mkdirSync(path.dirname(envFilePath), { recursive: true })
  copyFileSync(legacyPath, envFilePath)
  try {
    chmodSync(envFilePath, ENV_FILE_MODE)
  } catch {
    // Non-posix hosts may ignore mode.
  }
  chownEnvFile(envFilePath)
  return true
}

/** Create backup sidecars so systemd ReadWritePaths does not ignore a missing path. */
export function ensureEnvSidecarFiles(envFilePath: string): void {
  const current = readIfPresent(envFilePath)
  if (current === null) return
  const backupPath = envBackupPath(envFilePath)
  const previousBackupPath = envPreviousBackupPath(envFilePath)
  if (!existsSync(backupPath)) {
    writeSecretFile(backupPath, current, ENV_BACKUP_MODE)
    chownBackupFile(backupPath)
  }
  if (!existsSync(previousBackupPath)) {
    const backup = readIfPresent(backupPath) ?? current
    writeSecretFile(previousBackupPath, backup, ENV_BACKUP_MODE)
    chownBackupFile(previousBackupPath)
  }
}

function rotateAndBackup(opts: {
  envFilePath: string
  backupPath: string
  previousBackupPath: string
  contents: string
}): void {
  const existingBackup = readIfPresent(opts.backupPath)
  if (existingBackup !== null && existingBackup !== opts.contents) {
    writeSecretFile(opts.previousBackupPath, existingBackup, ENV_BACKUP_MODE)
    chownBackupFile(opts.previousBackupPath)
  }
  writeSecretFile(opts.backupPath, opts.contents, ENV_BACKUP_MODE)
  chownBackupFile(opts.backupPath)
}

function restoreFrom(sourcePath: string, envFilePath: string, contents: string): void {
  writeSecretFile(envFilePath, contents, ENV_FILE_MODE)
  chownEnvFile(envFilePath)
  void sourcePath
}

/**
 * Restore a missing or unusable env file from backup, then refresh the copy.
 * Does not print file contents.
 */
export function guardEnvFile(opts?: {
  envFilePath?: string
}): EnvFileGuardResult {
  const envFilePath = opts?.envFilePath?.trim() || defaultEnvFilePath()
  migrateLegacyEnvFileIfMissing({ envFilePath })
  const backupPath = envBackupPath(envFilePath)
  const previousBackupPath = envPreviousBackupPath(envFilePath)
  const current = readIfPresent(envFilePath)
  const currentUsable = current !== null && envFileLooksUsable(current)

  if (!currentUsable) {
    const backup = readIfPresent(backupPath)
    const previous = readIfPresent(previousBackupPath)
    const restoreSource =
      backup !== null && envFileLooksUsable(backup)
        ? { path: backupPath, contents: backup }
        : previous !== null && envFileLooksUsable(previous)
          ? { path: previousBackupPath, contents: previous }
          : null

    if (!restoreSource) {
      return {
        ok: current !== null,
        action: current === null ? 'missing' : 'unchanged',
        detail:
          current === null
            ? `Env file missing and no usable backup: ${envFilePath}`
            : `Env file is unusable and no usable backup: ${envFilePath}`,
        envFilePath,
        backupPath,
        previousBackupPath,
      }
    }

    restoreFrom(restoreSource.path, envFilePath, restoreSource.contents)
    rotateAndBackup({
      envFilePath,
      backupPath,
      previousBackupPath,
      contents: restoreSource.contents,
    })
    ensureEnvSidecarFiles(envFilePath)
    return {
      ok: true,
      action: 'restored',
      detail: `Restored ${envFilePath} from ${restoreSource.path}`,
      envFilePath,
      backupPath,
      previousBackupPath,
    }
  }

  const backup = readIfPresent(backupPath)
  if (backup === current) {
    ensureEnvSidecarFiles(envFilePath)
    return {
      ok: true,
      action: 'unchanged',
      detail: `Env backup already matches ${envFilePath}`,
      envFilePath,
      backupPath,
      previousBackupPath,
    }
  }

  rotateAndBackup({
    envFilePath,
    backupPath,
    previousBackupPath,
    contents: current ?? '',
  })
  ensureEnvSidecarFiles(envFilePath)
  return {
    ok: true,
    action: 'backed-up',
    detail: `Copied ${envFilePath} to ${backupPath}`,
    envFilePath,
    backupPath,
    previousBackupPath,
  }
}

/** Copy an overlay such as `.env.local` before a rewrite. Overlay keys vary, so any non-empty file is kept. */
export function backupOverlayFile(overlayPath: string): void {
  const current = readIfPresent(overlayPath)
  if (current === null || !current.trim()) return
  const backupPath = envBackupPath(overlayPath)
  const previousBackupPath = envPreviousBackupPath(overlayPath)
  const existingBackup = readIfPresent(backupPath)
  if (existingBackup !== null && existingBackup !== current) {
    writeSecretFile(previousBackupPath, existingBackup, ENV_BACKUP_MODE)
  }
  writeSecretFile(backupPath, current, ENV_BACKUP_MODE)
}

export function restoreOverlayFileIfMissing(overlayPath: string): boolean {
  if (existsSync(overlayPath)) return false
  const backup = readIfPresent(envBackupPath(overlayPath))
  const previous = readIfPresent(envPreviousBackupPath(overlayPath))
  const contents =
    backup !== null && backup.trim()
      ? backup
      : previous !== null && previous.trim()
        ? previous
        : null
  if (contents === null) return false
  writeSecretFile(overlayPath, contents, ENV_BACKUP_MODE)
  return true
}
