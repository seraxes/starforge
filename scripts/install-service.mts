/**
 * Linux installer service step CLI (I4).
 *
 * After a passing configure step (I3):
 * 1. Write starforge.service (User=starforge / nologin; absolute Node; NODE_ENV=production;
 *    Restart=on-failure; listen 127.0.0.1:3000 — not npm run start).
 * 2. Start the unit (systemd is already on the server).
 * 3. Check TLS cert/key files; if missing, stop unfinished (no HTTPS site written).
 * 4. Write nginx site (proxy headers + client_max_body_size 12m) and reload.
 * 5. GET local /api/health must return "ok":true before the public https URL.
 *    Finished only when the public URL also returns "ok":true.
 *
 * Does not set STARFORGE_SECURE_COOKIES=0. Does not replace the three secrets.
 * Does not implement install.sh update.
 *
 * Usage:
 *   npx tsx scripts/install-service.mts --tls-cert /path/fullchain.pem --tls-key /path/privkey.pem
 *   bash install.sh   # thin wrapper: preflight → core → configure → this script
 */

import { spawnSync } from 'node:child_process'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { createInterface } from 'node:readline'

import {
  DEFAULT_ENV_FILE_PATH,
  STARFORGE_SERVICE_USER,
  parseEnvFile,
  planEnvWrite,
  type StarforgeEnvValues,
} from './lib/install-core.mts'
import {
  DEFAULT_NGINX_SITE_AVAILABLE,
  DEFAULT_NGINX_SITE_ENABLED,
  DEFAULT_SYSTEMD_UNIT_PATH,
  SERVICE_USER_SHELL,
  assertDoesNotSetSecureCookiesZero,
  buildNginxSite,
  buildSystemdUnit,
  defaultTlsPathsForSiteUrl,
  evaluateInstallFinished,
  healthBodyIsOk,
  parseInstallServiceArgs,
  planHealthCheckSequence,
  planHttpsNginxWrite,
  planSecondServiceRun,
} from './lib/install-service.mts'

function fail(message: string): never {
  console.error(`FAIL  install-service: ${message}`)
  process.exit(1)
}

function log(message: string): void {
  console.log(`install-service: ${message}`)
}

function runCapture(
  command: string,
  args: string[],
  opts: { cwd?: string; env?: NodeJS.ProcessEnv } = {},
): { ok: boolean; stdout: string; stderr: string; status: number | null } {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    shell: false,
    cwd: opts.cwd,
    env: opts.env ?? process.env,
  })
  if (result.error) {
    return { ok: false, stdout: '', stderr: result.error.message, status: null }
  }
  const stdout = typeof result.stdout === 'string' ? result.stdout : ''
  const stderr = typeof result.stderr === 'string' ? result.stderr : ''
  const status = typeof result.status === 'number' ? result.status : null
  return { ok: status === 0, stdout, stderr, status }
}

async function promptLine(question: string): Promise<string> {
  if (!process.stdin.isTTY) {
    fail(`Missing required value (${question.trim()}) and stdin is not a TTY`)
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  try {
    return await new Promise<string>((resolve) => {
      rl.question(question, (answer) => resolve(answer))
    })
  } finally {
    rl.close()
  }
}

function resolveAbsoluteNodePath(explicit?: string): string {
  if (explicit?.trim()) {
    const resolved = path.isAbsolute(explicit.trim())
      ? explicit.trim()
      : path.resolve(explicit.trim())
    return resolved
  }
  if (process.execPath && path.isAbsolute(process.execPath)) {
    return process.execPath
  }
  const which = runCapture(process.platform === 'win32' ? 'where' : 'command', [
    ...(process.platform === 'win32' ? [] : ['-v']),
    'node',
  ])
  const line = which.stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(Boolean)
  if (line && path.isAbsolute(line)) return line
  fail('Could not resolve an absolute Node path (pass --node-path)')
}

function ensureServiceUser(): void {
  if (process.platform === 'win32') {
    log(`Skipping ${STARFORGE_SERVICE_USER} user ensure on Windows`)
    return
  }
  const idCheck = runCapture('id', ['-u', STARFORGE_SERVICE_USER])
  if (idCheck.ok) {
    const shellCheck = runCapture('getent', ['passwd', STARFORGE_SERVICE_USER])
    const shellField = shellCheck.stdout.trim().split(':').at(-1) ?? ''
    if (shellField && !/nologin|false/i.test(shellField)) {
      log(
        `Warning: ${STARFORGE_SERVICE_USER} shell is ${shellField} (prefer ${SERVICE_USER_SHELL})`,
      )
    }
    return
  }
  const isRoot = typeof process.getuid === 'function' && process.getuid() === 0
  if (!isRoot) {
    fail(
      `Service user ${STARFORGE_SERVICE_USER} does not exist (create with shell ${SERVICE_USER_SHELL})`,
    )
  }
  const created = runCapture('useradd', [
    '--system',
    '--home-dir',
    '/var/lib/starforge',
    '--create-home',
    '--shell',
    SERVICE_USER_SHELL,
    STARFORGE_SERVICE_USER,
  ])
  if (!created.ok) {
    fail(
      `Failed to create ${STARFORGE_SERVICE_USER}: ${created.stderr || created.stdout}`,
    )
  }
  log(`Created ${STARFORGE_SERVICE_USER} with shell ${SERVICE_USER_SHELL}`)
}

function writeUnitAndStart(opts: {
  unitText: string
  unitPath: string
  skipStart?: boolean
}): void {
  const dir = path.dirname(opts.unitPath)
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  writeFileSync(opts.unitPath, opts.unitText, 'utf8')
  log(`Wrote ${opts.unitPath}`)

  if (opts.skipStart || process.platform === 'win32') {
    log('Skipping systemctl start (skip-start or non-Linux)')
    return
  }

  const reload = runCapture('systemctl', ['daemon-reload'])
  if (!reload.ok) {
    fail(`systemctl daemon-reload failed: ${reload.stderr || reload.stdout}`)
  }
  const enable = runCapture('systemctl', ['enable', '--now', 'starforge.service'])
  if (!enable.ok) {
    fail(`systemctl enable --now starforge.service failed: ${enable.stderr || enable.stdout}`)
  }
  log('starforge.service enabled and started')
}

function writeNginxSite(opts: {
  configText: string
  sitePath: string
  enabledPath: string
}): void {
  const dir = path.dirname(opts.sitePath)
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  writeFileSync(opts.sitePath, opts.configText, 'utf8')
  log(`Wrote ${opts.sitePath}`)

  if (process.platform === 'win32') {
    log('Skipping nginx enable/reload on Windows')
    return
  }

  const enabledDir = path.dirname(opts.enabledPath)
  if (existsSync(enabledDir)) {
    try {
      if (existsSync(opts.enabledPath)) {
        const st = lstatSync(opts.enabledPath)
        if (st.isSymbolicLink() || st.isFile()) unlinkSync(opts.enabledPath)
      }
      symlinkSync(opts.sitePath, opts.enabledPath)
      log(`Linked ${opts.enabledPath} → ${opts.sitePath}`)
    } catch (err) {
      // conf.d-style installs may not use sites-enabled.
      log(
        `Could not link sites-enabled (${err instanceof Error ? err.message : 'error'}); site file is written`,
      )
    }
  }

  const test = runCapture('nginx', ['-t'])
  if (!test.ok) {
    fail(`nginx -t failed: ${test.stderr || test.stdout}`)
  }
  const reload = runCapture('systemctl', ['reload', 'nginx'])
  if (!reload.ok) {
    const alt = runCapture('nginx', ['-s', 'reload'])
    if (!alt.ok) {
      fail(`nginx reload failed: ${reload.stderr || alt.stderr || reload.stdout}`)
    }
  }
  log('nginx reloaded')
}

async function fetchHealth(url: string): Promise<{ ok: boolean; body: string; detail: string }> {
  try {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(15_000),
    })
    const body = await response.text()
    const ok = response.ok && healthBodyIsOk(body)
    return {
      ok,
      body,
      detail: ok
        ? `${url} → ok:true`
        : `${url} → HTTP ${response.status} body=${body.slice(0, 200)}`,
    }
  } catch (err) {
    return {
      ok: false,
      body: '',
      detail: `${url} → ${err instanceof Error ? err.message : 'request failed'}`,
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitLocalHealth(url: string, attempts = 30): Promise<{ ok: boolean; detail: string }> {
  let last = { ok: false, detail: 'not attempted' }
  for (let i = 0; i < attempts; i++) {
    const result = await fetchHealth(url)
    last = { ok: result.ok, detail: result.detail }
    if (result.ok) return last
    await sleep(1000)
  }
  return last
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  const parsed = parseInstallServiceArgs(argv)
  if (!parsed.ok) fail(parsed.detail)

  const targetDir = path.resolve(parsed.targetDir || process.cwd())
  const envFilePath = parsed.envFilePath || DEFAULT_ENV_FILE_PATH

  if (!existsSync(envFilePath)) {
    fail(`Env file missing: ${envFilePath} (run the core install step first)`)
  }
  const envFileContents = readFileSync(envFilePath, 'utf8')
  const secureCookies = assertDoesNotSetSecureCookiesZero(envFileContents)
  if (!secureCookies.ok) fail(secureCookies.detail)

  const envValues = parseEnvFile(envFileContents)
  const siteUrl =
    parsed.siteUrl?.trim() ||
    envValues.NEXT_PUBLIC_APP_URL?.trim() ||
    envValues.BETTER_AUTH_URL?.trim() ||
    ''
  if (!siteUrl) fail('Site URL missing (pass --site-url or set NEXT_PUBLIC_APP_URL in the env file)')

  const second = planSecondServiceRun({
    envFileExists: true,
    existingContents: envFileContents,
    nextValues: {
      DATABASE_URL: envValues.DATABASE_URL ?? '',
      REDIS_URL: envValues.REDIS_URL ?? '',
      PAYLOAD_SECRET: 'should-not-replace-payload-secret-value!!!!',
      BETTER_AUTH_SECRET: 'should-not-replace-better-auth-secret!!!',
      SF_PAY_CREDENTIALS_KEY: 'should-not-replace-pay-credentials-key!!',
      BETTER_AUTH_URL: siteUrl,
      NEXT_PUBLIC_APP_URL: siteUrl,
      STARFORGE_TRUSTED_PROXY_HOPS: envValues.STARFORGE_TRUSTED_PROXY_HOPS ?? '1',
      STARFORGE_ADMIN_EMAILS: envValues.STARFORGE_ADMIN_EMAILS ?? '',
      STARFORGE_DEVELOPER_ADMIN_EMAILS:
        envValues.STARFORGE_DEVELOPER_ADMIN_EMAILS ?? '',
    } satisfies StarforgeEnvValues,
  })
  if (second.replacesSecrets || second.setsSecureCookiesZero) {
    fail('Internal error: service step must not replace secrets or set STARFORGE_SECURE_COOKIES=0')
  }
  // Re-affirm env file leave-alone (I2 rule carries through second runs).
  const leaveEnv = planEnvWrite({
    envFileExists: true,
    existingContents: envFileContents,
    nextValues: {
      DATABASE_URL: envValues.DATABASE_URL ?? '',
      REDIS_URL: envValues.REDIS_URL ?? '',
      PAYLOAD_SECRET: envValues.PAYLOAD_SECRET ?? '',
      BETTER_AUTH_SECRET: envValues.BETTER_AUTH_SECRET ?? '',
      SF_PAY_CREDENTIALS_KEY: envValues.SF_PAY_CREDENTIALS_KEY ?? '',
      BETTER_AUTH_URL: envValues.BETTER_AUTH_URL ?? siteUrl,
      NEXT_PUBLIC_APP_URL: envValues.NEXT_PUBLIC_APP_URL ?? siteUrl,
      STARFORGE_TRUSTED_PROXY_HOPS: envValues.STARFORGE_TRUSTED_PROXY_HOPS ?? '1',
      STARFORGE_ADMIN_EMAILS: envValues.STARFORGE_ADMIN_EMAILS ?? '',
      STARFORGE_DEVELOPER_ADMIN_EMAILS:
        envValues.STARFORGE_DEVELOPER_ADMIN_EMAILS ?? '',
    },
  })
  if (!leaveEnv.ok || leaveEnv.plan?.action !== 'skip') {
    fail('Service step must leave /etc/starforge/starforge.env (and secrets) unchanged')
  }
  log('Env file left unchanged (three secrets not replaced)')

  const nodePath = resolveAbsoluteNodePath(parsed.nodePath)
  const unitBuilt = buildSystemdUnit({
    nodePath,
    installDir: targetDir,
    envFilePath,
    unitPath: parsed.unitPath || DEFAULT_SYSTEMD_UNIT_PATH,
  })
  if (!unitBuilt.ok || !unitBuilt.plan) fail(unitBuilt.detail)

  ensureServiceUser()
  writeUnitAndStart({
    unitText: unitBuilt.plan.unitText,
    unitPath: unitBuilt.plan.unitPath,
    skipStart: parsed.skipStart,
  })

  let certPath = parsed.tlsCert?.trim() || ''
  let keyPath = parsed.tlsKey?.trim() || ''
  if (!certPath || !keyPath) {
    const defaults = defaultTlsPathsForSiteUrl(siteUrl)
    if (defaults.ok && defaults.certPath && defaults.keyPath) {
      certPath = certPath || defaults.certPath
      keyPath = keyPath || defaults.keyPath
      log(`TLS paths defaulted for ${defaults.hostname}: cert=${certPath}`)
    }
  }
  if (!certPath || !keyPath) {
    if (process.stdin.isTTY) {
      if (!certPath) certPath = (await promptLine('TLS certificate path (fullchain.pem): ')).trim()
      if (!keyPath) keyPath = (await promptLine('TLS private key path (privkey.pem): ')).trim()
    }
  }
  if (!certPath || !keyPath) {
    fail(
      'TLS certificate and key paths are required (--tls-cert / --tls-key). Install is not finished.',
    )
  }

  const httpsPlan = planHttpsNginxWrite({
    certPath,
    keyPath,
    certExists: existsSync(certPath),
    keyExists: existsSync(keyPath),
  })
  if (!httpsPlan.ok || httpsPlan.action !== 'write') {
    fail(httpsPlan.detail)
  }

  let hostname: string
  try {
    hostname = new URL(siteUrl).hostname
  } catch {
    fail(`Invalid site URL: ${siteUrl}`)
  }

  const nginxBuilt = buildNginxSite({
    serverName: hostname,
    certPath,
    keyPath,
  })
  if (!nginxBuilt.ok || !nginxBuilt.plan) fail(nginxBuilt.detail)

  const sitePath = parsed.nginxSitePath || DEFAULT_NGINX_SITE_AVAILABLE
  writeNginxSite({
    configText: nginxBuilt.plan.configText,
    sitePath,
    enabledPath: DEFAULT_NGINX_SITE_ENABLED,
  })

  const healthSeq = planHealthCheckSequence(siteUrl)
  if (!healthSeq.ok || !healthSeq.plan) fail(healthSeq.detail)

  log(`Checking local health first: ${healthSeq.plan.localUrl}`)
  const local = await waitLocalHealth(healthSeq.plan.localUrl)
  if (!local.ok) {
    const decision = evaluateInstallFinished({ localOk: false, publicOk: false })
    fail(`${local.detail}. ${decision.detail}`)
  }
  log(local.detail)

  log(`Checking public health: ${healthSeq.plan.publicUrl}`)
  const publicHealth = await fetchHealth(healthSeq.plan.publicUrl)
  const decision = evaluateInstallFinished({
    localOk: true,
    publicOk: publicHealth.ok,
  })
  if (!decision.finished) {
    fail(`${publicHealth.detail}. ${decision.detail}`)
  }

  console.log('')
  console.log(`Install finished. Public URL: ${siteUrl}`)
  console.log(`Health: ${healthSeq.plan.publicUrl} → ok:true`)
  console.log('')
  return 0
}

const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('install-service.mts') ||
    process.argv[1].endsWith('install-service.ts') ||
    process.argv[1].includes('install-service'))

if (isDirectRun) {
  main().then(
    (code) => process.exit(code),
    (err) => {
      console.error(err)
      process.exit(1)
    },
  )
}
