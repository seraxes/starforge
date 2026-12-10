/**
 * Settings → Modules host helper client (M5).
 *
 * The Next process does not call systemctl. It sends `modules-apply` or
 * `core-update` to `/run/starforge/host.sock`. The host replies
 * `{ ok: true, accepted: true }` before install.sh finishes. Tests inject
 * the sender / socket existence check. A missing socket must not edit the
 * allowlist.
 */

import { existsSync } from 'node:fs'
import net from 'node:net'

export const DEFAULT_HOST_SOCK_PATH = '/run/starforge/host.sock'

export type HostSockModulesApplyCommand = {
  cmd: 'modules-apply'
  action: 'install' | 'update' | 'remove'
  id: string
  actorId: string
}

export type HostSockModulesBatchCommand = {
  cmd: 'modules-apply'
  action: 'batch'
  ids: string[]
  actorId: string
}

export type HostSockCoreUpdateCommand = {
  cmd: 'core-update'
  actorId: string
}

export type HostSockCommand =
  | HostSockModulesApplyCommand
  | HostSockModulesBatchCommand
  | HostSockCoreUpdateCommand

export type HostSockResult =
  | { ok: true; accepted?: true }
  | { ok: false; error: string }

export type HostSockSender = (
  command: HostSockCommand,
  socketPath: string,
) => Promise<HostSockResult>

export type SendHostSockOpts = {
  socketPath?: string
  /** Injected for tests. Production connects over the unix socket. */
  send?: HostSockSender
  /** Injected for tests. Production uses existsSync. */
  socketExists?: (socketPath: string) => boolean
}

/** Test hook — production leaves this null. */
let hostSockSenderOverride: HostSockSender | null = null

/** @internal tests only */
export function setHostSockSenderForTests(sender: HostSockSender | null): void {
  hostSockSenderOverride = sender
}

function encodeCommand(command: HostSockCommand): string {
  return `${JSON.stringify(command)}\n`
}

function parseResponse(body: string): HostSockResult {
  const line = body.trim().split(/\r?\n/)[0] ?? ''
  if (!line) return { ok: false, error: 'Empty response from host helper' }
  try {
    const raw = JSON.parse(line) as {
      ok?: unknown
      error?: unknown
      accepted?: unknown
    }
    if (raw.ok === true) {
      if (raw.accepted === true) return { ok: true, accepted: true }
      return { ok: true }
    }
    const error =
      typeof raw.error === 'string' && raw.error.trim()
        ? raw.error.trim()
        : 'Host helper refused the command'
    return { ok: false, error }
  } catch {
    if (line === 'OK') return { ok: true }
    if (line.startsWith('ERR ')) {
      return { ok: false, error: line.slice(4).trim() || 'Host helper error' }
    }
    return { ok: false, error: `Unrecognized host helper response: ${line}` }
  }
}

function defaultUnixSender(
  command: HostSockCommand,
  socketPath: string,
): Promise<HostSockResult> {
  return new Promise((resolve) => {
    const client = net.createConnection({ path: socketPath })
    let buf = ''
    let settled = false
    const finish = (result: HostSockResult) => {
      if (settled) return
      settled = true
      try {
        client.destroy()
      } catch {
        /* ignore */
      }
      resolve(result)
    }

    client.setEncoding('utf8')
    client.on('connect', () => {
      client.write(encodeCommand(command))
    })
    client.on('data', (chunk: string) => {
      buf += chunk
      if (buf.includes('\n') || buf.trim().length > 0) {
        finish(parseResponse(buf))
      }
    })
    client.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') {
        finish({
          ok: false,
          error:
            'Host helper socket missing. Allowlist was not changed.',
        })
        return
      }
      finish({
        ok: false,
        error: err.message || 'Failed to reach host helper',
      })
    })
    client.on('end', () => {
      if (!settled) finish(parseResponse(buf))
    })
  })
}

/**
 * Send one host command. If the socket path is missing, refuse without
 * writing the allowlist (Next never writes it; the helper does).
 */
export async function sendHostSockCommand(
  command: HostSockCommand,
  opts: SendHostSockOpts = {},
): Promise<HostSockResult> {
  const socketPath = opts.socketPath?.trim() || DEFAULT_HOST_SOCK_PATH
  const exists = opts.socketExists ?? ((p: string) => existsSync(p))
  if (!exists(socketPath)) {
    return {
      ok: false,
      error: 'Host helper socket missing. Allowlist was not changed.',
    }
  }

  const send =
    opts.send ?? hostSockSenderOverride ?? defaultUnixSender
  return send(command, socketPath)
}

/**
 * Gate used by tests and by any in-process apply path: if the socket is
 * missing, do not write the allowlist.
 */
export async function executeModulesApplyIfSocketPresent<T>(opts: {
  socketPath?: string
  socketExists?: (socketPath: string) => boolean
  writeAllowlist: () => T
}): Promise<
  | { ok: true; wroteAllowlist: true; value: T }
  | { ok: false; wroteAllowlist: false; error: string }
> {
  const socketPath = opts.socketPath?.trim() || DEFAULT_HOST_SOCK_PATH
  const exists = opts.socketExists ?? ((p: string) => existsSync(p))
  if (!exists(socketPath)) {
    return {
      ok: false,
      wroteAllowlist: false,
      error: 'Host helper socket missing. Allowlist was not changed.',
    }
  }
  const value = opts.writeAllowlist()
  return { ok: true, wroteAllowlist: true, value }
}
