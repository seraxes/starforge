/**
 * Root host helper rules (Settings → Modules socket).
 *
 * The socket server lives in scripts/starforge-host.mts. It replies
 * `{ ok: true, accepted: true }` and closes the client before spawn of
 * install.sh. Child stdout/stderr go to HOST_LOG_PATH — never into the
 * socket reply. Progress for the page is `.starforge/modules-progress.json`.
 */

import { ANOTHER_UPDATE_RUNNING } from './install-update-lock.mts'

export const HOST_LOG_PATH = '/var/log/starforge/host.log'

/**
 * Mode for `/run/starforge/host.sock` after listen.
 * Host UMask 0022 yields srwxr-xr-x; connect needs group write → srw-rw----.
 */
export const HOST_SOCKET_MODE = 0o660

/** Mode for `/run/starforge` so the starforge group can reach the socket. */
export const HOST_SOCKET_DIR_MODE = 0o750

export const HOST_ERROR_CORE_UPDATE_FAILED = 'Core update failed.'
export const HOST_ERROR_MODULE_APPLY_FAILED = 'Module apply failed.'
export const HOST_ERROR_INSTALLER_MISSING = 'Installer is missing.'
export const HOST_ERROR_ANOTHER_UPDATE_RUNNING = ANOTHER_UPDATE_RUNNING

export type HostInstallCommand = 'core-update' | 'modules-apply'

export type HostSocketReply =
  | { ok: true; accepted: true }
  | { ok: true }
  | { ok: false; error: string }

export type HostInstallRunOutcome =
  | { kind: 'missing-installer' }
  | { kind: 'ok' }
  | { kind: 'failed'; command: HostInstallCommand }

export type HostProgressAction = 'core-update' | 'install' | 'update' | 'remove'

export type HostProgressWrite =
  | {
      state: 'accepted'
      action: HostProgressAction
      target: string
      actorId: string
    }
  | {
      state: 'done'
      action: HostProgressAction
      target: string
      actorId: string
    }
  | {
      state: 'failed'
      action: HostProgressAction
      target: string
      actorId: string
      error: string
    }

const FAILURE_LOG_SECRET =
  /(NODE_AUTH_TOKEN|GITHUB_TOKEN|_authToken|ghp_|github_pat_)/i

/**
 * Last lines of an update log for the Modules page. Drops token lines.
 * The socket reply stays a fixed sentence; this text is the progress error.
 */
export function tailUpdateLog(
  body: string,
  maxLines = 40,
  maxChars = 3500,
): string {
  const lines = body
    .replace(/\u001b\[[0-9;]*[A-Za-z]/g, '')
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() && !FAILURE_LOG_SECRET.test(line))
  let text = lines.slice(-maxLines).join('\n').trim()
  if (text.length > maxChars) text = text.slice(text.length - maxChars).trim()
  return text
}

/** Fixed sentence plus the update log, when there is one. */
export function formatHostFailure(summary: string, logTail: string): string {
  const tail = logTail.trim()
  if (!tail || tail === summary) return summary
  return `${summary}\n${tail}`
}

/**
 * Fixed socket error sentences. Never include a path, registry URL, or npm output.
 */
export function hostFailureMessage(
  kind: 'missing-installer' | HostInstallCommand,
): string {
  if (kind === 'missing-installer') return HOST_ERROR_INSTALLER_MISSING
  if (kind === 'core-update') return HOST_ERROR_CORE_UPDATE_FAILED
  return HOST_ERROR_MODULE_APPLY_FAILED
}

export function hostSocketReply(outcome: HostInstallRunOutcome): HostSocketReply {
  if (outcome.kind === 'ok') return { ok: true, accepted: true }
  if (outcome.kind === 'missing-installer') {
    return { ok: false, error: hostFailureMessage('missing-installer') }
  }
  return { ok: false, error: hostFailureMessage(outcome.command) }
}

export function hostAcceptedReply(): HostSocketReply {
  return { ok: true, accepted: true }
}

export type HostCommandCallbacks = {
  reply: (reply: HostSocketReply) => void
  /** Called only after reply. Invoke onExit when the child finishes. */
  spawn: (
    args: string[],
    onExit: (status: number | null, error?: Error) => void,
  ) => void
  writeProgress: (progress: HostProgressWrite) => void
}

export type HostCommandSessionOpts = {
  /** Production checks install.sh on disk. Tests inject. */
  installShExists?: () => boolean
  /** Child log tail, read after install.sh exits. Shown with the failure sentence. */
  readFailureLog?: () => string
}

type ParsedHostCommand =
  | {
      command: 'core-update'
      action: 'core-update'
      target: 'core'
      actorId: string
      args: string[]
    }
  | {
      command: 'modules-apply'
      action: 'install' | 'update' | 'remove'
      target: string
      actorId: string
      args: string[]
    }

function parseHostCommandLine(
  line: string,
): ParsedHostCommand | { ok: false; error: string } {
  let raw: unknown
  try {
    raw = JSON.parse(line)
  } catch {
    return { ok: false, error: 'Invalid JSON command' }
  }
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid command object' }
  }
  const body = raw as {
    cmd?: unknown
    action?: unknown
    id?: unknown
    ids?: unknown
    actorId?: unknown
  }
  const actorId = String(body.actorId ?? '').trim()
  if (!actorId) {
    return { ok: false, error: 'Command requires actorId' }
  }
  const cmd = body.cmd
  if (cmd === 'core-update') {
    return {
      command: 'core-update',
      action: 'core-update',
      target: 'core',
      actorId,
      args: ['core-update'],
    }
  }
  if (cmd === 'modules-apply') {
    const action = String(body.action ?? '').trim()
    if (action === 'batch') {
      const ids = Array.isArray(body.ids)
        ? body.ids.map((entry) => String(entry).trim()).filter(Boolean)
        : []
      if (!ids.length) return { ok: false, error: 'modules-apply batch requires ids' }
      return {
        command: 'modules-apply',
        action: 'update',
        target: 'batch',
        actorId,
        args: ['modules', 'apply', 'batch', ...ids],
      }
    }
    const id = String(body.id ?? '').trim()
    if (action !== 'install' && action !== 'update' && action !== 'remove') {
      return { ok: false, error: 'modules-apply requires install|update|remove' }
    }
    if (!id) return { ok: false, error: 'modules-apply requires one id' }
    return {
      command: 'modules-apply',
      action,
      target: id,
      actorId,
      args: ['modules', 'apply', action, id],
    }
  }
  return { ok: false, error: `Unknown command: ${String(cmd)}` }
}

/**
 * One in-flight install.sh at a time. Reply runs before spawn so Core Update
 * can restart Next without killing the waiting Modules request.
 */
export function createHostCommandSession(opts: HostCommandSessionOpts = {}) {
  let childRunning = false
  const installShExists = opts.installShExists ?? (() => true)
  const readFailureLog = opts.readFailureLog ?? (() => '')

  return {
    isChildRunning(): boolean {
      return childRunning
    },
    handleLine(line: string, cbs: HostCommandCallbacks): void {
      if (childRunning) {
        cbs.reply({
          ok: false,
          error: HOST_ERROR_ANOTHER_UPDATE_RUNNING,
        })
        return
      }

      const parsed = parseHostCommandLine(line)
      if ('ok' in parsed && parsed.ok === false) {
        cbs.reply({ ok: false, error: parsed.error })
        return
      }
      const command = parsed as ParsedHostCommand

      if (!installShExists()) {
        cbs.reply(hostSocketReply({ kind: 'missing-installer' }))
        return
      }

      cbs.writeProgress({
        state: 'accepted',
        action: command.action,
        target: command.target,
        actorId: command.actorId,
      })
      cbs.reply(hostAcceptedReply())

      childRunning = true
      cbs.spawn(command.args, (status, error) => {
        childRunning = false
        const failed =
          Boolean(error) || status === null || status !== 0
        if (failed) {
          cbs.writeProgress({
            state: 'failed',
            action: command.action,
            target: command.target,
            actorId: command.actorId,
            error: formatHostFailure(
              hostFailureMessage(command.command),
              readFailureLog(),
            ),
          })
          return
        }
        cbs.writeProgress({
          state: 'done',
          action: command.action,
          target: command.target,
          actorId: command.actorId,
        })
      })
    },
  }
}
