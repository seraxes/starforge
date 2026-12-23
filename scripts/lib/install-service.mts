/**
 * Linux installer service step rules (I4).
 *
 * After configure (I3):
 * 1. Write and start starforge.service (absolute Node path; not npm run start).
 * 2. Take ssl_certificate paths from the hostname's existing nginx server block.
 *    No matching block, or those files not on disk → stop unfinished (domain is not set up).
 * 3. Proxy to 127.0.0.1:3000 with Host / X-Real-IP / X-Forwarded-* and 12m body size.
 * 4. Require local /api/health ok before the public https URL; finished only when both ok.
 *
 * Pure planners — callers inject systemd/nginx/health runners.
 * Does not implement install.sh update. Does not set STARFORGE_SECURE_COOKIES=0.
 */

import { writeFileSync } from 'node:fs'
import path from 'node:path'

import {
  STARFORGE_SERVICE_USER,
  defaultEnvFilePath,
  planEnvWrite,
  type InstallResult,
  type StarforgeEnvValues,
} from './install-core.mts'

export { STARFORGE_SERVICE_USER, defaultEnvFilePath }

export const SYSTEMD_UNIT_NAME = 'starforge.service'
/**
 * Kernel keeps the app. The pack-apply compiler uses a higher
 * OOMScoreAdjust so the build is the preferred victim.
 */
export const APP_OOM_SCORE_ADJUST = -500
export const DEFAULT_SYSTEMD_UNIT_PATH = `/etc/systemd/system/${SYSTEMD_UNIT_NAME}`
export const HOST_SYSTEMD_UNIT_NAME = 'starforge-host.service'
export const DEFAULT_HOST_SYSTEMD_UNIT_PATH = `/etc/systemd/system/${HOST_SYSTEMD_UNIT_NAME}`
/** systemd RuntimeDirectory= → /run/starforge for host.sock. */
export const HOST_RUNTIME_DIRECTORY = 'starforge'
export const HOST_SCRIPT_RELATIVE = path.join('scripts', 'starforge-host.mts')
export const DEFAULT_NGINX_SITE_AVAILABLE = '/etc/nginx/sites-available/starforge'
export const DEFAULT_NGINX_SITE_ENABLED = '/etc/nginx/sites-enabled/starforge'
export const DEFAULT_LISTEN_HOST = '127.0.0.1'
export const DEFAULT_LISTEN_PORT = 3000
export const CLIENT_MAX_BODY_SIZE = '12m'
/**
 * Static retry page for nginx-generated 502/503. Outside the app tree so the
 * short gap still has a page when the install directory is stopped.
 * Not used while the old process is serving: no proxy_intercept_errors.
 */
export const NGINX_UNAVAILABLE_PAGE_PATH = '/var/lib/starforge/unavailable.html'
export const NGINX_UNAVAILABLE_LOCATION = '/starforge-unavailable.html'
export const NGINX_UNAVAILABLE_PAGE_HTML = `<!DOCTYPE html>
<html lang="en" data-starforge-unavailable="1">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Starforge is restarting</title>
  <meta http-equiv="refresh" content="3">
</head>
<body>
  <p>Starforge is restarting. This page retries in a few seconds.</p>
</body>
</html>
`
export const LOCAL_HEALTH_URL = `http://${DEFAULT_LISTEN_HOST}:${DEFAULT_LISTEN_PORT}/api/health`
export const SERVICE_USER_SHELL = '/usr/sbin/nologin'
export const NEXT_START_RELATIVE = path.join('node_modules', 'next', 'dist', 'bin', 'next')

export type SystemdUnitPlan = {
  unitName: typeof SYSTEMD_UNIT_NAME
  unitPath: string
  user: typeof STARFORGE_SERVICE_USER
  shell: typeof SERVICE_USER_SHELL
  workingDirectory: string
  nodeEnv: 'production'
  restart: 'on-failure'
  listenHost: typeof DEFAULT_LISTEN_HOST
  listenPort: typeof DEFAULT_LISTEN_PORT
  /** Absolute path to the Node binary that passed preflight. */
  nodePath: string
  execStart: string
  /** Always false — npm leaves a child that outlives stop. */
  usesNpmRunStart: false
  envFilePath: string
  unitText: string
}

export type HostSystemdUnitPlan = {
  unitName: typeof HOST_SYSTEMD_UNIT_NAME
  unitPath: string
  user: 'root'
  workingDirectory: string
  runtimeDirectory: typeof HOST_RUNTIME_DIRECTORY
  nodePath: string
  execStart: string
  /** Always false — host helper is node + scripts/starforge-host.mts. */
  usesNpmRunStart: false
  unitText: string
}

export type NginxSitePlan = {
  serverName: string
  upstream: string
  clientMaxBodySize: typeof CLIENT_MAX_BODY_SIZE
  proxyHeaders: readonly [
    'Host',
    'X-Real-IP',
    'X-Forwarded-For',
    'X-Forwarded-Proto',
    'X-Forwarded-Host',
    'X-Forwarded-Port',
  ]
  certPath: string
  keyPath: string
  configText: string
  /** Absolute path outside the app tree. */
  unavailablePagePath: typeof NGINX_UNAVAILABLE_PAGE_PATH
  unavailablePageHtml: string
}

export type HealthCheckSequence = {
  /** Local always precedes public. */
  ordered: readonly ['local', 'public']
  localUrl: typeof LOCAL_HEALTH_URL
  publicUrl: string
  finishedOnlyIfPublicOk: true
}

export type InstallFinishedDecision = {
  finished: boolean
  detail: string
  checkedPublic: boolean
}

export type SecondServiceRunPlan = {
  replacesSecrets: false
  setsSecureCookiesZero: false
  continuesAfterCertsExist: true
}

/**
 * Refuse relative or empty Node paths. ExecStart must use the absolute binary.
 */
export function assertAbsoluteNodePath(nodePath: string): InstallResult {
  const trimmed = nodePath.trim()
  if (!trimmed) {
    return { ok: false, detail: 'Node path is required' }
  }
  if (!path.isAbsolute(trimmed)) {
    return {
      ok: false,
      detail: `Node path must be absolute (got ${trimmed})`,
    }
  }
  if (/\bnpm(\.cmd)?$/i.test(path.basename(trimmed))) {
    return {
      ok: false,
      detail: 'ExecStart must use the Node binary, not npm',
    }
  }
  return { ok: true, detail: 'Node path is absolute' }
}

export function buildNextStartExec(
  nodePath: string,
  installDir: string,
  opts: { host?: string; port?: number } = {},
): InstallResult & { execStart?: string; nextBin?: string } {
  const nodeCheck = assertAbsoluteNodePath(nodePath)
  if (!nodeCheck.ok) return { ok: false, detail: nodeCheck.detail }

  const install = installDir.trim()
  if (!install || !path.isAbsolute(install)) {
    return { ok: false, detail: `Install directory must be absolute (got ${installDir})` }
  }

  const host = opts.host ?? DEFAULT_LISTEN_HOST
  const port = opts.port ?? DEFAULT_LISTEN_PORT
  const nextBin = path.join(install, NEXT_START_RELATIVE)
  const execStart = [
    nodePath.trim(),
    nextBin,
    'start',
    '-H',
    host,
    '-p',
    String(port),
  ].join(' ')

  if (/\bnpm\s+run\s+start\b/i.test(execStart)) {
    return { ok: false, detail: 'ExecStart must not use npm run start' }
  }

  return { ok: true, detail: 'ExecStart ready', execStart, nextBin }
}

/** Paths the app unit may write under ProtectSystem=strict. */
export function appSystemdReadWritePaths(installDir: string): string[] {
  const root = path.resolve(installDir)
  const envFilePath = defaultEnvFilePath(root)
  return [
    path.join(root, 'media'),
    path.join(root, 'data'),
    path.join(root, '.starforge'),
    path.join(root, '.next'),
    path.join(root, 'node_modules'),
    envFilePath,
    `${envFilePath}.bak`,
    `${envFilePath}.bak.prev`,
  ]
}

/**
 * Refuse an app unit that omits hardening or the owned ReadWritePaths.
 * Host unit keeps its own inline checks; this checker sits next to them.
 */
export function assertAppSystemdUnitHardening(
  unitText: string,
  installDir: string,
): InstallResult {
  if (!unitText.includes('NoNewPrivileges=yes')) {
    return { ok: false, detail: 'App systemd unit must set NoNewPrivileges=yes' }
  }
  if (!unitText.includes('ProtectSystem=strict')) {
    return { ok: false, detail: 'App systemd unit must set ProtectSystem=strict' }
  }
  if (!unitText.includes('ProtectHome=yes')) {
    return { ok: false, detail: 'App systemd unit must set ProtectHome=yes' }
  }
  if (!unitText.includes('PrivateTmp=yes')) {
    return { ok: false, detail: 'App systemd unit must set PrivateTmp=yes' }
  }
  if (!unitText.includes(`OOMScoreAdjust=${APP_OOM_SCORE_ADJUST}`)) {
    return {
      ok: false,
      detail: `App systemd unit must set OOMScoreAdjust=${APP_OOM_SCORE_ADJUST}`,
    }
  }
  for (const rwPath of appSystemdReadWritePaths(installDir)) {
    if (!unitText.includes(rwPath)) {
      return {
        ok: false,
        detail: `App systemd unit must allow ReadWritePaths for ${rwPath}`,
      }
    }
  }
  return { ok: true, detail: 'App systemd unit hardening present' }
}

/**
 * Build the systemd unit text. Uses absolute Node + next start (not npm).
 * Hardened: NoNewPrivileges, ProtectSystem=strict, ProtectHome, PrivateTmp,
 * OOMScoreAdjust=-500. Write only media/, data/, .starforge/, .next/,
 * node_modules/, and the install-dir `.env` plus its backups.
 * No MemoryMax — the compiler scope carries the soft MemoryHigh.
 */
export function buildSystemdUnit(opts: {
  nodePath: string
  installDir: string
  envFilePath?: string
  unitPath?: string
}): InstallResult & { plan?: SystemdUnitPlan } {
  const installDir = path.resolve(opts.installDir)
  const built = buildNextStartExec(opts.nodePath, installDir)
  if (!built.ok || !built.execStart) return { ok: false, detail: built.detail }

  const envFilePath = opts.envFilePath || defaultEnvFilePath(installDir)
  const unitPath = opts.unitPath || DEFAULT_SYSTEMD_UNIT_PATH
  const nodePath = opts.nodePath.trim()
  const readWritePaths = appSystemdReadWritePaths(installDir)

  const unitText = [
    '[Unit]',
    'Description=Starforge',
    'After=network.target',
    '',
    '[Service]',
    'Type=simple',
    `User=${STARFORGE_SERVICE_USER}`,
    `Group=${STARFORGE_SERVICE_USER}`,
    `WorkingDirectory=${installDir}`,
    'Environment=NODE_ENV=production',
    `Environment=STARFORGE_ENV_FILE=${envFilePath}`,
    `EnvironmentFile=${envFilePath}`,
    `ExecStartPre=+${nodePath} ${path.join(installDir, 'scripts', 'env-file-guard.mts')} --env ${envFilePath}`,
    `ReadWritePaths=${readWritePaths.join(' ')}`,
    'NoNewPrivileges=yes',
    'ProtectSystem=strict',
    'ProtectHome=yes',
    'PrivateTmp=yes',
    `OOMScoreAdjust=${APP_OOM_SCORE_ADJUST}`,
    `ExecStart=${built.execStart}`,
    'Restart=on-failure',
    'RestartSec=5',
    '',
    '[Install]',
    'WantedBy=multi-user.target',
    '',
  ].join('\n')

  if (systemdUnitUsesNpmStart(unitText)) {
    return { ok: false, detail: 'Systemd unit must not use npm run start' }
  }
  if (!unitText.includes(nodePath)) {
    return { ok: false, detail: 'Systemd unit ExecStart must include the absolute Node path' }
  }
  const hardening = assertAppSystemdUnitHardening(unitText, installDir)
  if (!hardening.ok) return { ok: false, detail: hardening.detail }

  return {
    ok: true,
    detail: 'Systemd unit ready',
    plan: {
      unitName: SYSTEMD_UNIT_NAME,
      unitPath,
      user: STARFORGE_SERVICE_USER,
      shell: SERVICE_USER_SHELL,
      workingDirectory: installDir,
      nodeEnv: 'production',
      restart: 'on-failure',
      listenHost: DEFAULT_LISTEN_HOST,
      listenPort: DEFAULT_LISTEN_PORT,
      nodePath,
      execStart: built.execStart,
      usesNpmRunStart: false,
      envFilePath,
      unitText,
    },
  }
}

/** Rewrite the app unit so EnvironmentFile follows `<install>/.env`. */
export function writeAppSystemdUnitFile(opts: {
  nodePath: string
  installDir: string
  envFilePath?: string
  unitPath?: string
}): InstallResult {
  const built = buildSystemdUnit(opts)
  if (!built.ok || !built.plan) return { ok: false, detail: built.detail }
  writeFileSync(built.plan.unitPath, built.plan.unitText, { encoding: 'utf8' })
  return { ok: true, detail: built.plan.unitPath }
}

export function systemdUnitUsesNpmStart(unitText: string): boolean {
  return /\bnpm(\.cmd)?\s+run\s+start\b/i.test(unitText)
}

export function systemdUnitUsesAbsoluteNode(
  unitText: string,
  nodePath: string,
): boolean {
  const trimmed = nodePath.trim()
  if (!path.isAbsolute(trimmed)) return false
  const execLine = unitText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.startsWith('ExecStart='))
  if (!execLine) return false
  const value = execLine.slice('ExecStart='.length).trim()
  return value.startsWith(trimmed)
}

/**
 * Build the starforge-host.service unit text. Runs as root with the absolute
 * Node binary + scripts/starforge-host.mts (not npm run start). Does not call
 * systemctl.
 */
export function buildHostSystemdUnit(opts: {
  nodePath: string
  installDir: string
  unitPath?: string
}): InstallResult & { plan?: HostSystemdUnitPlan } {
  const nodeCheck = assertAbsoluteNodePath(opts.nodePath)
  if (!nodeCheck.ok) return { ok: false, detail: nodeCheck.detail }

  const installDir = opts.installDir.trim()
  if (!installDir || !path.isAbsolute(installDir)) {
    return {
      ok: false,
      detail: `Install directory must be absolute (got ${opts.installDir})`,
    }
  }

  const resolvedInstall = path.resolve(installDir)
  const nodePath = opts.nodePath.trim()
  const hostScript = path.join(resolvedInstall, HOST_SCRIPT_RELATIVE)
  const execStart = `${nodePath} ${hostScript}`
  const unitPath = opts.unitPath || DEFAULT_HOST_SYSTEMD_UNIT_PATH

  const unitText = [
    '[Unit]',
    'Description=Starforge host helper',
    'After=network.target',
    '',
    '[Service]',
    'Type=simple',
    'User=root',
    // Group starforge so host.sock is root:starforge; Next (User=starforge) can connect.
    `Group=${STARFORGE_SERVICE_USER}`,
    `WorkingDirectory=${resolvedInstall}`,
    `RuntimeDirectory=${HOST_RUNTIME_DIRECTORY}`,
    'RuntimeDirectoryMode=0750',
    'LogsDirectory=starforge',
    `ReadWritePaths=${resolvedInstall}`,
    'NoNewPrivileges=yes',
    'ProtectSystem=strict',
    'PrivateTmp=yes',
    'UMask=0022',
    `ExecStart=${execStart}`,
    'Restart=on-failure',
    'RestartSec=5',
    '',
    '[Install]',
    'WantedBy=multi-user.target',
    '',
  ].join('\n')

  if (systemdUnitUsesNpmStart(unitText)) {
    return { ok: false, detail: 'Host systemd unit must not use npm run start' }
  }
  if (!unitText.includes(nodePath)) {
    return {
      ok: false,
      detail: 'Host systemd unit ExecStart must include the absolute Node path',
    }
  }
  if (!unitText.includes('NoNewPrivileges=yes')) {
    return { ok: false, detail: 'Host systemd unit must set NoNewPrivileges=yes' }
  }
  if (!unitText.includes('ProtectSystem=strict')) {
    return { ok: false, detail: 'Host systemd unit must set ProtectSystem=strict' }
  }
  if (!unitText.includes('PrivateTmp=yes')) {
    return { ok: false, detail: 'Host systemd unit must set PrivateTmp=yes' }
  }
  if (!unitText.includes(`Group=${STARFORGE_SERVICE_USER}`)) {
    return {
      ok: false,
      detail: `Host systemd unit must set Group=${STARFORGE_SERVICE_USER}`,
    }
  }
  if (unitText.includes('Group=root')) {
    return { ok: false, detail: 'Host systemd unit must not set Group=root' }
  }
  if (!unitText.includes('UMask=0022')) {
    return { ok: false, detail: 'Host systemd unit must set UMask=0022' }
  }
  if (unitText.includes('UMask=0117')) {
    return { ok: false, detail: 'Host systemd unit must not set UMask=0117' }
  }

  return {
    ok: true,
    detail: 'Host systemd unit ready',
    plan: {
      unitName: HOST_SYSTEMD_UNIT_NAME,
      unitPath,
      user: 'root',
      workingDirectory: resolvedInstall,
      runtimeDirectory: HOST_RUNTIME_DIRECTORY,
      nodePath,
      execStart,
      usesNpmRunStart: false,
      unitText,
    },
  }
}

/**
 * Certificate files must exist before an HTTPS nginx site is written.
 * Missing files → stop; that run is not finished.
 */
export function planHttpsNginxWrite(opts: {
  certPath: string
  keyPath: string
  certExists: boolean
  keyExists: boolean
}): InstallResult & {
  action?: 'write' | 'stop'
  missing?: string[]
} {
  const certPath = opts.certPath.trim()
  const keyPath = opts.keyPath.trim()
  if (!certPath || !keyPath) {
    return {
      ok: false,
      detail: 'TLS certificate and key paths are required',
      action: 'stop',
      missing: [!certPath ? '(cert path empty)' : '', !keyPath ? '(key path empty)' : ''].filter(
        Boolean,
      ),
    }
  }

  const missing: string[] = []
  if (!opts.certExists) missing.push(certPath)
  if (!opts.keyExists) missing.push(keyPath)

  if (missing.length > 0) {
    return {
      ok: false,
      detail: `TLS certificate files missing: ${missing.join(', ')}. Install is not finished — place the files and run install again.`,
      action: 'stop',
      missing,
    }
  }

  return {
    ok: true,
    detail: 'Certificate files present — HTTPS nginx site may be written',
    action: 'write',
  }
}

/** Operator-facing stop when the live nginx site does not already serve this hostname. */
export const DOMAIN_NOT_SET_UP_DETAIL =
  'The domain is not set up. Install is not finished.'

export type NginxTlsResolution = InstallResult & {
  /** False when this run must stay unfinished. Omitted when paths were found. */
  finished?: false
  certPath?: string
  keyPath?: string
}

export type NginxCertPlan = NginxTlsResolution & {
  action: 'write' | 'stop'
}

/**
 * Read ssl_certificate and ssl_certificate_key from the server block whose
 * server_name includes hostname. Pure: config text in, paths out. Does not
 * invent Let's Encrypt paths and does not touch the disk.
 */
export function resolveTlsPathsFromNginxConfig(
  configText: string,
  hostname: string,
): NginxTlsResolution {
  const host = normalizeNginxHostname(hostname)
  if (!host) {
    return { ok: false, finished: false, detail: DOMAIN_NOT_SET_UP_DETAIL }
  }

  for (const body of extractNginxServerBlockBodies(configText)) {
    const names = nginxServerNameTokens(body)
    const matches = names.some((name) => normalizeNginxHostname(name) === host)
    if (!matches) continue
    const certPath = firstNginxDirective(body, 'ssl_certificate')
    const keyPath = firstNginxDirective(body, 'ssl_certificate_key')
    if (!certPath || !keyPath) continue
    return {
      ok: true,
      detail: 'TLS paths from the nginx server block for this hostname',
      certPath,
      keyPath,
    }
  }

  return { ok: false, finished: false, detail: DOMAIN_NOT_SET_UP_DETAIL }
}

/**
 * Resolver plus on-disk check. Missing block or missing files both stop
 * unfinished with the same "domain is not set up" detail.
 */
export function planNginxCertsForInstall(opts: {
  resolved: NginxTlsResolution
  pathExists: (filePath: string) => boolean
}): NginxCertPlan {
  if (!opts.resolved.ok || !opts.resolved.certPath || !opts.resolved.keyPath) {
    return {
      ok: false,
      action: 'stop',
      finished: false,
      detail: DOMAIN_NOT_SET_UP_DETAIL,
    }
  }
  if (!opts.pathExists(opts.resolved.certPath) || !opts.pathExists(opts.resolved.keyPath)) {
    return {
      ok: false,
      action: 'stop',
      finished: false,
      detail: DOMAIN_NOT_SET_UP_DETAIL,
      certPath: opts.resolved.certPath,
      keyPath: opts.resolved.keyPath,
    }
  }
  return {
    ok: true,
    action: 'write',
    detail: opts.resolved.detail,
    certPath: opts.resolved.certPath,
    keyPath: opts.resolved.keyPath,
  }
}

function normalizeNginxHostname(hostname: string): string {
  return hostname.trim().replace(/\.$/, '').toLowerCase()
}

function stripNginxComments(configText: string): string {
  let out = ''
  let quote: '"' | "'" | null = null
  for (let i = 0; i < configText.length; i++) {
    const ch = configText[i] ?? ''
    if (quote) {
      out += ch
      if (ch === '\\') {
        const next = configText[i + 1]
        if (next !== undefined) {
          out += next
          i += 1
        }
        continue
      }
      if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      out += ch
      continue
    }
    if (ch === '#') {
      while (i + 1 < configText.length && configText[i + 1] !== '\n') i += 1
      continue
    }
    out += ch
  }
  return out
}

function isNginxServerKeywordAt(text: string, index: number): boolean {
  if (text.slice(index, index + 6).toLowerCase() !== 'server') return false
  const prev = index === 0 ? '' : (text[index - 1] ?? '')
  if (prev && /[\w.]/.test(prev)) return false
  const next = text[index + 6] ?? ''
  if (next && /[\w.]/.test(next)) return false
  return true
}

function readNginxBraceBody(text: string, openBraceIndex: number): string | null {
  if (text[openBraceIndex] !== '{') return null
  let depth = 0
  let quote: '"' | "'" | null = null
  for (let i = openBraceIndex; i < text.length; i++) {
    const ch = text[i] ?? ''
    if (quote) {
      if (ch === '\\') {
        i += 1
        continue
      }
      if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      continue
    }
    if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) return text.slice(openBraceIndex + 1, i)
    }
  }
  return null
}

function extractNginxServerBlockBodies(configText: string): string[] {
  const text = stripNginxComments(configText)
  const bodies: string[] = []
  let quote: '"' | "'" | null = null
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] ?? ''
    if (quote) {
      if (ch === '\\') {
        i += 1
        continue
      }
      if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      continue
    }
    if (!isNginxServerKeywordAt(text, i)) continue
    let j = i + 'server'.length
    while (j < text.length && /\s/.test(text[j] ?? '')) j += 1
    if (text[j] !== '{') continue
    const body = readNginxBraceBody(text, j)
    if (body == null) break
    bodies.push(body)
    i = j + body.length
  }
  return bodies
}

function splitNginxArgs(chunk: string): string[] {
  const args: string[] = []
  let i = 0
  while (i < chunk.length) {
    while (i < chunk.length && /\s/.test(chunk[i] ?? '')) i += 1
    if (i >= chunk.length) break
    const q = chunk[i]
    if (q === '"' || q === "'") {
      const end = chunk.indexOf(q, i + 1)
      if (end === -1) {
        args.push(chunk.slice(i + 1))
        break
      }
      args.push(chunk.slice(i + 1, end))
      i = end + 1
      continue
    }
    const start = i
    while (i < chunk.length && !/\s/.test(chunk[i] ?? '')) i += 1
    args.push(chunk.slice(start, i))
  }
  return args
}

function nginxServerNameTokens(body: string): string[] {
  const re = /(?:^|[^\w.-])server_name\s+([^;]+);/gi
  const tokens: string[] = []
  for (const match of body.matchAll(re)) {
    tokens.push(...splitNginxArgs(match[1] ?? ''))
  }
  return tokens.filter((token) => token && token !== '_')
}

function firstNginxDirective(body: string, name: string): string | null {
  const re = new RegExp(`(?:^|[^\\w.-])${name}\\s+([^;]+);`, 'i')
  const match = body.match(re)
  if (!match) return null
  const value = splitNginxArgs(match[1] ?? '')[0]?.trim() ?? ''
  return value || null
}

/**
 * HTTPS nginx site proxying to the local Node listener.
 */
export function buildNginxSite(opts: {
  serverName: string
  certPath: string
  keyPath: string
  upstreamHost?: string
  upstreamPort?: number
  clientMaxBodySize?: string
}): InstallResult & { plan?: NginxSitePlan } {
  const serverName = opts.serverName.trim()
  if (!serverName) return { ok: false, detail: 'server_name is required' }
  const certPath = opts.certPath.trim()
  const keyPath = opts.keyPath.trim()
  if (!certPath || !keyPath) {
    return { ok: false, detail: 'TLS certificate and key paths are required' }
  }

  const upstreamHost = opts.upstreamHost ?? DEFAULT_LISTEN_HOST
  const upstreamPort = opts.upstreamPort ?? DEFAULT_LISTEN_PORT
  const clientMaxBodySize = opts.clientMaxBodySize ?? CLIENT_MAX_BODY_SIZE
  const upstream = `http://${upstreamHost}:${upstreamPort}`

  const proxyHeaders = [
    'Host',
    'X-Real-IP',
    'X-Forwarded-For',
    'X-Forwarded-Proto',
    'X-Forwarded-Host',
    'X-Forwarded-Port',
  ] as const

  const configText = [
    '# Starforge — written by the Linux installer (I4).',
    'server {',
    '  listen 80;',
    `  server_name ${serverName};`,
    '  return 301 https://$host$request_uri;',
    '}',
    '',
    'server {',
    '  listen 443 ssl http2;',
    `  server_name ${serverName};`,
    '',
    `  ssl_certificate ${certPath};`,
    `  ssl_certificate_key ${keyPath};`,
    '',
    `  client_max_body_size ${clientMaxBodySize};`,
    '',
    '  # Retry page only when nginx itself generates 502/503 (Node is down).',
    '  # No proxy_intercept_errors: a response from the old process is passed through.',
    `  error_page 502 =502 ${NGINX_UNAVAILABLE_LOCATION};`,
    `  error_page 503 =503 ${NGINX_UNAVAILABLE_LOCATION};`,
    `  location = ${NGINX_UNAVAILABLE_LOCATION} {`,
    '    internal;',
    `    alias ${NGINX_UNAVAILABLE_PAGE_PATH};`,
    '  }',
    '',
    '  location / {',
    `    proxy_pass ${upstream};`,
    '    proxy_http_version 1.1;',
    '    proxy_set_header Host $host;',
    '    proxy_set_header X-Real-IP $remote_addr;',
    '    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;',
    '    proxy_set_header X-Forwarded-Proto $scheme;',
    '    proxy_set_header X-Forwarded-Host $host;',
    '    proxy_set_header X-Forwarded-Port $server_port;',
    '  }',
    '}',
    '',
  ].join('\n')

  const headerCheck = assertNginxProxyHeaders(configText)
  if (!headerCheck.ok) return { ok: false, detail: headerCheck.detail }
  if (!configText.includes(`client_max_body_size ${clientMaxBodySize}`)) {
    return { ok: false, detail: `nginx config must set client_max_body_size ${clientMaxBodySize}` }
  }

  return {
    ok: true,
    detail: 'nginx site ready',
    plan: {
      serverName,
      upstream,
      clientMaxBodySize: CLIENT_MAX_BODY_SIZE,
      proxyHeaders,
      certPath,
      keyPath,
      configText,
      unavailablePagePath: NGINX_UNAVAILABLE_PAGE_PATH,
      unavailablePageHtml: NGINX_UNAVAILABLE_PAGE_HTML,
    },
  }
}

/**
 * The retry page must not live under the install tree. Exchange and a stopped
 * Node process must not take the file with them.
 */
export function nginxUnavailablePageIsOutsideAppTree(
  pagePath: string,
  installDir: string,
): boolean {
  const page = pagePath.trim().replace(/\\/g, '/').replace(/\/+$/, '')
  const install = installDir.trim().replace(/\\/g, '/').replace(/\/+$/, '')
  if (!page.startsWith('/')) return false
  if (!install) return true
  if (page === install || page.startsWith(`${install}/`)) return false
  return true
}

export function assertNginxProxyHeaders(configText: string): InstallResult {
  const required = [
    { name: 'Host', pattern: /proxy_set_header\s+Host\s+/i },
    { name: 'X-Real-IP', pattern: /proxy_set_header\s+X-Real-IP\s+/i },
    { name: 'X-Forwarded-For', pattern: /proxy_set_header\s+X-Forwarded-For\s+/i },
    { name: 'X-Forwarded-Proto', pattern: /proxy_set_header\s+X-Forwarded-Proto\s+/i },
    { name: 'X-Forwarded-Host', pattern: /proxy_set_header\s+X-Forwarded-Host\s+/i },
  ]
  const missing = required.filter((r) => !r.pattern.test(configText)).map((r) => r.name)
  if (missing.length > 0) {
    return {
      ok: false,
      detail: `nginx site missing proxy_set_header: ${missing.join(', ')}`,
    }
  }
  return { ok: true, detail: 'Proxy headers present' }
}

export function nginxConfigHasClientMaxBodySize(
  configText: string,
  size: string = CLIENT_MAX_BODY_SIZE,
): boolean {
  return new RegExp(`client_max_body_size\\s+${size.replace('.', '\\.')}\\s*;`).test(
    configText,
  )
}

export function planHealthCheckSequence(publicHttpsUrl: string): InstallResult & {
  plan?: HealthCheckSequence
} {
  const trimmed = publicHttpsUrl.trim().replace(/\/+$/, '')
  if (!trimmed) return { ok: false, detail: 'Public https URL is required' }
  if (!/^https:\/\//i.test(trimmed)) {
    return { ok: false, detail: `Public URL must be https:// (got ${trimmed})` }
  }
  return {
    ok: true,
    detail: 'Health checks: local then public',
    plan: {
      ordered: ['local', 'public'],
      localUrl: LOCAL_HEALTH_URL,
      publicUrl: `${trimmed}/api/health`,
      finishedOnlyIfPublicOk: true,
    },
  }
}

/**
 * Retry a health probe. `next start` is not listening for the first few seconds
 * after the installer releases port 3000.
 */
export async function probeUntilOk(
  attempt: () => Promise<boolean>,
  opts: { tries: number; gapMs: number; sleep?: (ms: number) => Promise<void> },
): Promise<boolean> {
  const tries = Math.max(1, opts.tries)
  const sleep = opts.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)))
  for (let i = 0; i < tries; i++) {
    if (await attempt()) return true
    if (i < tries - 1) await sleep(opts.gapMs)
  }
  return false
}

export function healthBodyIsOk(body: string): boolean {
  const trimmed = body.trim()
  if (!trimmed) return false
  try {
    const parsed = JSON.parse(trimmed) as { ok?: unknown }
    return parsed.ok === true
  } catch {
    return /"ok"\s*:\s*true/.test(trimmed)
  }
}

/**
 * Local must pass before public is considered. Failed public → not finished.
 */
export function evaluateInstallFinished(opts: {
  localOk: boolean
  publicOk: boolean
}): InstallFinishedDecision {
  if (!opts.localOk) {
    return {
      finished: false,
      detail: 'Local health check failed — public URL was not used to finish',
      checkedPublic: false,
    }
  }
  if (!opts.publicOk) {
    return {
      finished: false,
      detail:
        'Public https health check failed — install is not finished (fix certificate/DNS and run again)',
      checkedPublic: true,
    }
  }
  return {
    finished: true,
    detail: 'Local and public health checks passed — install finished',
    checkedPublic: true,
  }
}

/**
 * A second service-step run continues (e.g. after certs appear) and never
 * replaces the three secrets or sets STARFORGE_SECURE_COOKIES=0.
 */
export function planSecondServiceRun(opts?: {
  envFileExists?: boolean
  existingContents?: string
  nextValues?: StarforgeEnvValues
}): SecondServiceRunPlan & {
  envAction?: 'skip' | 'write'
  keptSecrets?: {
    payloadSecret: string
    betterAuthSecret: string
    payCredentialsKey: string
    serverActionsEncryptionKey: string
  }
} {
  const base: SecondServiceRunPlan = {
    replacesSecrets: false,
    setsSecureCookiesZero: false,
    continuesAfterCertsExist: true,
  }

  if (!opts?.envFileExists || !opts.nextValues) {
    return base
  }

  const envPlan = planEnvWrite({
    envFileExists: true,
    existingContents: opts.existingContents,
    nextValues: opts.nextValues,
  })
  if (!envPlan.ok || !envPlan.plan) {
    return base
  }
  if (envPlan.plan.action === 'skip') {
    return {
      ...base,
      envAction: 'skip',
      keptSecrets: {
        payloadSecret: envPlan.plan.existing.PAYLOAD_SECRET,
        betterAuthSecret: envPlan.plan.existing.BETTER_AUTH_SECRET,
        payCredentialsKey: envPlan.plan.existing.SF_PAY_CREDENTIALS_KEY,
        serverActionsEncryptionKey:
          envPlan.plan.existing.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY,
      },
    }
  }
  return { ...base, envAction: 'write' }
}

export function assertDoesNotSetSecureCookiesZero(
  envContents: string,
): InstallResult {
  const lines = envContents.split(/\r?\n/)
  for (const raw of lines) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim()
    const value = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '')
    if (key === 'STARFORGE_SECURE_COOKIES' && value === '0') {
      return {
        ok: false,
        detail: 'Installer must not set STARFORGE_SECURE_COOKIES=0',
      }
    }
  }
  return { ok: true, detail: 'STARFORGE_SECURE_COOKIES is not forced to 0' }
}

export function parseInstallServiceArgs(argv: readonly string[]): InstallResult & {
  targetDir?: string
  envFilePath?: string
  nodePath?: string
  siteUrl?: string
  unitPath?: string
  nginxSitePath?: string
  skipStart?: boolean
} {
  const out: {
    targetDir?: string
    envFilePath?: string
    nodePath?: string
    siteUrl?: string
    unitPath?: string
    nginxSitePath?: string
    skipStart?: boolean
  } = {}

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--skip-start') {
      out.skipStart = true
      continue
    }
    const take = (name: string): string | undefined => {
      if (arg === `--${name}`) {
        const next = argv[i + 1]
        if (next === undefined || next.startsWith('--')) return undefined
        i += 1
        return next
      }
      if (arg.startsWith(`--${name}=`)) {
        return arg.slice(`--${name}=`.length)
      }
      return undefined
    }

    const targetDir = take('target-dir')
    if (targetDir !== undefined) {
      out.targetDir = targetDir
      continue
    }
    const envFilePath = take('env-file')
    if (envFilePath !== undefined) {
      out.envFilePath = envFilePath
      continue
    }
    const nodePath = take('node-path')
    if (nodePath !== undefined) {
      out.nodePath = nodePath
      continue
    }
    const siteUrl = take('site-url')
    if (siteUrl !== undefined) {
      out.siteUrl = siteUrl
      continue
    }
    const unitPath = take('unit-path')
    if (unitPath !== undefined) {
      out.unitPath = unitPath
      continue
    }
    const nginxSitePath = take('nginx-site-path')
    if (nginxSitePath !== undefined) {
      out.nginxSitePath = nginxSitePath
      continue
    }
    // Shared flags from earlier installer steps — ignore quietly.
    if (
      arg === '--yes' ||
      arg === '-y' ||
      arg.startsWith('--owner-') ||
      arg.startsWith('--module-ids') ||
      arg.startsWith('--database-url') ||
      arg.startsWith('--redis-url') ||
      arg.startsWith('--npm-auth-file') ||
      arg.startsWith('--core-package')
    ) {
      if (arg.includes('=') === false && i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
        i += 1
      }
      continue
    }
    if (arg.startsWith('-')) {
      return { ok: false, detail: `Unknown flag: ${arg}` }
    }
  }

  return { ok: true, detail: 'Args parsed', ...out }
}
