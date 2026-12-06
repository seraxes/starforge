/**
 * Browser installer run (B4).
 *
 * Calls the same planners as install.sh (preflight → core → configure → service).
 * Side effects go through an injected host so tests can stub Postgres/systemd/ports.
 * Does not git clone, does not npm run seed, does not install Node/Redis/nginx/Postgres.
 */

import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import {
  CORE_PACKAGE_NAME,
  DEFAULT_ENV_FILE_PATH,
  DEFAULT_NPM_AUTH_FILE_PATH,
  ENV_FILE_MODE,
  GITHUB_PACKAGES_REGISTRY,
  NPM_AUTH_FILE_MODE,
  STARFORGE_SERVICE_USER,
  assertArgvHasNoSecrets,
  assertNoForbiddenEnvEntries,
  assertNpmCiUser,
  buildStarforgeEnvValues,
  buildUnpackSteps,
  formatEnvFile,
  generateInstallSecret,
  parseEnvFile,
  planCoreUnpack,
  planEnvWrite,
  unpackStepsUseGitClone,
  type InstallSecrets,
  type StarforgeEnvValues,
} from './install-core.mts'
import {
  buildAllowlistForSelection,
  planBuildStep,
  planEnvExportForNpmSteps,
  planMigrateStep,
  planOwnerSignup,
  planOwnerSignupProcessEnv,
  planRegistryModuleSync,
  planSecondConfigureRun,
  planWizardSelection,
} from './install-configure.mts'
import { INSTALL_FORM_FIELD_ID } from './install-form.mts'
import { runPreflight, type PreflightProbes } from './install-preflight.mts'
import {
  DEFAULT_NGINX_SITE_AVAILABLE,
  DEFAULT_NGINX_SITE_ENABLED,
  DEFAULT_SYSTEMD_UNIT_PATH,
  DOMAIN_NOT_SET_UP_DETAIL,
  buildNginxSite,
  buildSystemdUnit,
  evaluateInstallFinished,
  planHealthCheckSequence,
  planNginxCertsForInstall,
  planSecondServiceRun,
  resolveTlsPathsFromNginxConfig,
} from './install-service.mts'

export type InstallBrowserRunInput = {
  rootDir: string
  values: Record<string, string>
  selected: string[]
  optionalSelected: string[]
  /** Whether /etc/starforge/npm-token existed when the form was built. */
  npmAuthFileExists: boolean
  envFilePath?: string
  npmAuthFilePath?: string
  /** Optional argv snapshot — must never carry token/password flags. */
  argv?: readonly string[]
}

export type InstallBrowserRunResult = {
  ok: boolean
  finished: boolean
  detail: string
  /** Shown once in admin-inline-ok; never written to env or re-filled into the password input. */
  generatedOwnerPassword?: string
  envAction?: 'write' | 'skip'
  ownerAction?: 'signup' | 'skip'
  unpacked?: boolean
  secrets?: InstallSecrets
}

/**
 * Host side-effects for the browser install run.
 * Production wires a live host; unit tests pass stubs.
 */
export type InstallBrowserRunHost = {
  gatherPreflightProbes: (databaseUrl: string) => PreflightProbes | Promise<PreflightProbes>
  isCorePackageTree: (rootDir: string) => boolean
  unpackCorePackage: (opts: {
    rootDir: string
    packageName: string
    token: string
  }) => void | Promise<void>
  readNpmToken: (authFilePath: string) => string
  writeNpmToken: (authFilePath: string, token: string) => void
  runNpmCi: (opts: { cwd: string; token: string }) => void | Promise<void>
  envFileExists: (envFilePath: string) => boolean
  readEnvFile: (envFilePath: string) => string
  writeEnvFile: (opts: {
    envFilePath: string
    contents: string
    mode: number
  }) => void
  writeAllowlist: (opts: {
    rootDir: string
    selectedIds: string[]
    allowlist: NonNullable<ReturnType<typeof buildAllowlistForSelection>['allowlist']>
  }) => void
  runModulesSync: (opts: {
    cwd: string
    env: Record<string, string>
  }) => void | Promise<void>
  runMigrate: (opts: {
    cwd: string
    env: Record<string, string>
    command: string
  }) => void | Promise<void>
  lookupOwnerEmail: (opts: {
    env: Record<string, string>
    email: string
  }) => Promise<string | null>
  createOwner: (opts: {
    cwd: string
    env: Record<string, string>
    name: string
    email: string
    password: string
  }) => void | Promise<void>
  runBuild: (opts: {
    cwd: string
    env: Record<string, string>
    command: string
  }) => void | Promise<void>
  resolveAbsoluteNodePath: () => string
  writeAndStartSystemd: (opts: {
    unitText: string
    unitPath: string
  }) => void | Promise<void>
  pathExists: (filePath: string) => boolean
  /** Effective nginx config (`nginx -T` on a live host). Tests pass a fixture string. */
  readNginxConfig: () => string | Promise<string>
  writeNginxSite: (opts: {
    configText: string
    sitePath: string
    enabledPath: string
  }) => void | Promise<void>
  checkHealth: (url: string) => Promise<boolean>
}

export type InstallBrowserRunner = (
  input: InstallBrowserRunInput,
) => Promise<InstallBrowserRunResult>

/**
 * True when rootDir is already an unpacked @seraxes/core tree (browser already runs from it).
 */
export function treeIsAlreadyCorePackage(rootDir: string): boolean {
  const packageJsonPath = path.join(rootDir, 'package.json')
  if (!existsSync(packageJsonPath)) return false
  try {
    const raw = JSON.parse(readFileSync(packageJsonPath, 'utf8')) as { name?: unknown }
    return raw.name === CORE_PACKAGE_NAME
  } catch {
    return false
  }
}

function failResult(detail: string): InstallBrowserRunResult {
  return { ok: false, finished: false, detail }
}

/**
 * Run the install sequence using existing planners. Host performs I/O.
 */
export async function runInstallBrowser(
  input: InstallBrowserRunInput,
  host: InstallBrowserRunHost,
): Promise<InstallBrowserRunResult> {
  const rootDir = path.resolve(input.rootDir)
  const envFilePath = input.envFilePath ?? DEFAULT_ENV_FILE_PATH
  const npmAuthFilePath = input.npmAuthFilePath ?? DEFAULT_NPM_AUTH_FILE_PATH
  const values = input.values

  const argvCheck = assertArgvHasNoSecrets(input.argv ?? [])
  if (!argvCheck.ok) return failResult(argvCheck.detail)

  const databaseUrl = (values[INSTALL_FORM_FIELD_ID.databaseUrl] ?? '').trim()
  const redisUrl = (values[INSTALL_FORM_FIELD_ID.redisUrl] ?? '').trim()
  const siteUrl = (values[INSTALL_FORM_FIELD_ID.siteUrl] ?? '').trim()
  const ownerEmail = (values[INSTALL_FORM_FIELD_ID.ownerEmail] ?? '').trim()
  const ownerName = (values[INSTALL_FORM_FIELD_ID.ownerName] ?? '').trim()
  const ownerPassword = values[INSTALL_FORM_FIELD_ID.ownerPassword] ?? ''
  const confirmPassword = values[INSTALL_FORM_FIELD_ID.confirmPassword] ?? ''
  const postedToken = (values[INSTALL_FORM_FIELD_ID.githubToken] ?? '').trim()

  // 1. Preflight
  const probes = await host.gatherPreflightProbes(databaseUrl)
  const preflight = runPreflight(probes)
  if (!preflight.ok) {
    const detail = preflight.failures.map((row) => `${row.id}: ${row.detail}`).join('; ')
    return failResult(`Preflight failed — ${detail}`)
  }

  // Token file before npm when the form asked for it (npm-token was missing).
  let token = host.readNpmToken(npmAuthFilePath)
  if (!input.npmAuthFileExists || !token) {
    if (!postedToken && !token) {
      return failResult('GitHub Packages token is required')
    }
    if (postedToken) {
      host.writeNpmToken(npmAuthFilePath, postedToken)
      token = postedToken
    }
  }
  if (!token) {
    return failResult('GitHub Packages token is required')
  }

  // 2. Unpack only if this tree is not already the package
  let unpacked = false
  const alreadyPackage = host.isCorePackageTree(rootDir)
  if (!alreadyPackage) {
    const unpackPlan = planCoreUnpack(CORE_PACKAGE_NAME)
    if (unpackPlan.gitClone) {
      return failResult('Internal error: unpack plan requested git clone')
    }
    if (unpackPlan.separateConsentDownload) {
      return failResult('Internal error: unpack plan requested a separate Consent download')
    }
    await host.unpackCorePackage({
      rootDir,
      packageName: unpackPlan.packageName,
      token,
    })
    unpacked = true
  }

  // 3. npm ci as starforge — never root
  const npmUser = assertNpmCiUser(STARFORGE_SERVICE_USER)
  if (!npmUser.ok) return failResult(npmUser.detail)
  await host.runNpmCi({ cwd: rootDir, token })

  // 4. Write starforge.env once
  const secrets: InstallSecrets = {
    payloadSecret: generateInstallSecret(),
    betterAuthSecret: generateInstallSecret(),
    payCredentialsKey: generateInstallSecret(),
  }
  const built = buildStarforgeEnvValues({
    databaseUrl,
    redisUrl,
    siteUrl,
    ownerEmail,
    secrets,
  })
  if (!built.ok || !built.values) return failResult(built.detail)

  const forbiddenNext = assertNoForbiddenEnvEntries(built.values)
  if (!forbiddenNext.ok) return failResult(forbiddenNext.detail)

  const envExists = host.envFileExists(envFilePath)
  const existingContents = envExists ? host.readEnvFile(envFilePath) : undefined
  const envPlan = planEnvWrite({
    envFileExists: envExists,
    existingContents,
    nextValues: built.values,
  })
  if (!envPlan.ok || !envPlan.plan) return failResult(envPlan.detail)

  let keptSecrets: InstallSecrets
  let envAction: 'write' | 'skip'
  let envValuesForExport: StarforgeEnvValues

  if (envPlan.plan.action === 'skip') {
    envAction = 'skip'
    keptSecrets = {
      payloadSecret: envPlan.plan.existing.PAYLOAD_SECRET,
      betterAuthSecret: envPlan.plan.existing.BETTER_AUTH_SECRET,
      payCredentialsKey: envPlan.plan.existing.SF_PAY_CREDENTIALS_KEY,
    }
    envValuesForExport = envPlan.plan.existing
  } else {
    envAction = 'write'
    keptSecrets = secrets
    envValuesForExport = envPlan.plan.values
    const body = formatEnvFile(envPlan.plan.values)
    const parsed = parseEnvFile(body)
    const forbidden = assertNoForbiddenEnvEntries(parsed)
    if (!forbidden.ok) return failResult(forbidden.detail)
    host.writeEnvFile({
      envFilePath,
      contents: body,
      mode: ENV_FILE_MODE,
    })
  }

  // 5. modules:sync from wizard selection (Consent stays file:)
  const wizard = planWizardSelection({
    optionalSelected: input.optionalSelected,
  })
  if (!wizard.ok || !wizard.selected) return failResult(wizard.detail)

  const allowlist = buildAllowlistForSelection({ selectedIds: wizard.selected })
  if (!allowlist.ok || !allowlist.allowlist) return failResult(allowlist.detail)

  const syncPlan = planRegistryModuleSync({
    selectedIds: allowlist.allowlist.modules,
  })
  if (!syncPlan.ok || !syncPlan.plan) return failResult(syncPlan.detail)
  if (syncPlan.plan.moduleSource !== 'registry') {
    return failResult('modules:sync must use STARFORGE_MODULE_SOURCE=registry')
  }

  host.writeAllowlist({
    rootDir,
    selectedIds: allowlist.allowlist.modules,
    allowlist: allowlist.allowlist,
  })

  const envFileContents =
    envAction === 'skip' && existingContents
      ? existingContents
      : formatEnvFile(envValuesForExport)
  const exported = planEnvExportForNpmSteps({
    envFileContents,
    processEnv: process.env,
    npmAuthToken: token,
  })
  if (!exported.ok || !exported.plan) return failResult(exported.detail)
  if (exported.plan.runsSeed || exported.plan.setsAllowProductionSeed) {
    return failResult('Configure must not run seed or set STARFORGE_ALLOW_PRODUCTION_SEED')
  }

  const npmEnv = exported.plan.env
  await host.runModulesSync({ cwd: rootDir, env: npmEnv })

  // 6. db:migrate
  const migrate = planMigrateStep()
  if (migrate.createsPayloadSchema) {
    return failResult('Migrate must not create a payload schema')
  }
  await host.runMigrate({ cwd: rootDir, env: npmEnv, command: migrate.command })

  // 7. Owner signup (blank password generates; STARFORGE_SEEDING=1 only for that process)
  const second = planSecondConfigureRun()
  if (second.createsSecondOwner || second.runsSeed || second.setsAllowProductionSeed) {
    return failResult('Second configure run must not create another owner or seed')
  }

  const existingOwner = await host.lookupOwnerEmail({ env: npmEnv, email: ownerEmail })
  const ownerPlan = planOwnerSignup({
    email: ownerEmail,
    name: ownerName,
    password: ownerPassword,
    confirmPassword,
    existingOwnerEmail: existingOwner,
  })
  if (!ownerPlan.ok || !ownerPlan.plan) return failResult(ownerPlan.detail)

  let ownerAction: 'signup' | 'skip'
  let generatedOwnerPassword: string | undefined

  if (ownerPlan.plan.action === 'skip') {
    ownerAction = 'skip'
  } else {
    ownerAction = 'signup'
    if (
      ownerPlan.plan.runsSeed ||
      ownerPlan.plan.insertsSfUsersByHand ||
      ownerPlan.plan.setsAllowProductionSeed ||
      ownerPlan.plan.writesPasswordToEnvFile
    ) {
      return failResult(
        'Owner signup must use signUpEmail only (no seed, no env password, no production seed flag)',
      )
    }
    const seedingEnv = planOwnerSignupProcessEnv(npmEnv)
    if (seedingEnv.STARFORGE_SEEDING !== '1') {
      return failResult('Owner signup process must set STARFORGE_SEEDING=1')
    }
    if (seedingEnv.STARFORGE_ALLOW_PRODUCTION_SEED) {
      return failResult('Owner signup must not set STARFORGE_ALLOW_PRODUCTION_SEED')
    }
    await host.createOwner({
      cwd: rootDir,
      env: seedingEnv,
      name: ownerPlan.plan.name,
      email: ownerPlan.plan.email,
      password: ownerPlan.plan.password,
    })
    if (ownerPlan.printPasswordOnce) {
      generatedOwnerPassword = ownerPlan.plan.password
    }
  }

  // 8. Build
  const build = planBuildStep()
  await host.runBuild({ cwd: rootDir, env: npmEnv, command: build.command })

  // Service step: leave env alone on a second pass
  const serviceSecond = planSecondServiceRun({
    envFileExists: true,
    existingContents: envFileContents,
    nextValues: {
      ...envValuesForExport,
      PAYLOAD_SECRET: 'should-not-replace-payload-secret-value!!!!',
      BETTER_AUTH_SECRET: 'should-not-replace-better-auth-secret!!!',
      SF_PAY_CREDENTIALS_KEY: 'should-not-replace-pay-credentials-key!!',
    },
  })
  if (serviceSecond.replacesSecrets || serviceSecond.setsSecureCookiesZero) {
    return failResult('Service step must not replace secrets or set STARFORGE_SECURE_COOKIES=0')
  }
  const leaveEnv = planEnvWrite({
    envFileExists: true,
    existingContents: envFileContents,
    nextValues: envValuesForExport,
  })
  if (!leaveEnv.ok || leaveEnv.plan?.action !== 'skip') {
    return failResult('Service step must leave starforge.env (and secrets) unchanged')
  }

  // 9. systemd then nginx. Cert paths come from the existing nginx server block.
  const nodePath = host.resolveAbsoluteNodePath()
  const unitBuilt = buildSystemdUnit({
    nodePath,
    installDir: rootDir,
    envFilePath,
    unitPath: DEFAULT_SYSTEMD_UNIT_PATH,
  })
  if (!unitBuilt.ok || !unitBuilt.plan) return failResult(unitBuilt.detail)

  await host.writeAndStartSystemd({
    unitText: unitBuilt.plan.unitText,
    unitPath: unitBuilt.plan.unitPath,
  })

  let hostname: string
  try {
    hostname = new URL(siteUrl).hostname
  } catch {
    return failResult(`Invalid site URL: ${siteUrl}`)
  }

  const nginxConfigText = await host.readNginxConfig()
  const resolved = resolveTlsPathsFromNginxConfig(nginxConfigText, hostname)
  const certs = planNginxCertsForInstall({
    resolved,
    pathExists: host.pathExists,
  })
  if (!certs.ok || certs.action !== 'write' || !certs.certPath || !certs.keyPath) {
    return {
      ok: false,
      finished: false,
      detail: certs.detail || DOMAIN_NOT_SET_UP_DETAIL,
      envAction,
      ownerAction,
      unpacked,
      secrets: keptSecrets,
      generatedOwnerPassword,
    }
  }

  const nginxBuilt = buildNginxSite({
    serverName: hostname,
    certPath: certs.certPath,
    keyPath: certs.keyPath,
  })
  if (!nginxBuilt.ok || !nginxBuilt.plan) return failResult(nginxBuilt.detail)

  await host.writeNginxSite({
    configText: nginxBuilt.plan.configText,
    sitePath: DEFAULT_NGINX_SITE_AVAILABLE,
    enabledPath: DEFAULT_NGINX_SITE_ENABLED,
  })

  const healthSeq = planHealthCheckSequence(siteUrl)
  if (!healthSeq.ok || !healthSeq.plan) return failResult(healthSeq.detail)

  const localOk = await host.checkHealth(healthSeq.plan.localUrl)
  if (!localOk) {
    const decision = evaluateInstallFinished({ localOk: false, publicOk: false })
    return {
      ok: false,
      finished: false,
      detail: decision.detail,
      envAction,
      ownerAction,
      unpacked,
      secrets: keptSecrets,
      generatedOwnerPassword,
    }
  }

  const publicOk = await host.checkHealth(healthSeq.plan.publicUrl)
  const decision = evaluateInstallFinished({ localOk: true, publicOk })
  if (!decision.finished) {
    return {
      ok: false,
      finished: false,
      detail: decision.detail,
      envAction,
      ownerAction,
      unpacked,
      secrets: keptSecrets,
      generatedOwnerPassword,
    }
  }

  return {
    ok: true,
    finished: true,
    detail: generatedOwnerPassword
      ? `Install finished. Generated owner password (shown once): ${generatedOwnerPassword}`
      : 'Install finished.',
    generatedOwnerPassword,
    envAction,
    ownerAction,
    unpacked,
    secrets: keptSecrets,
  }
}

export { NPM_AUTH_FILE_MODE, ENV_FILE_MODE, DEFAULT_ENV_FILE_PATH, DEFAULT_NPM_AUTH_FILE_PATH }

function runCapture(
  command: string,
  args: string[],
  opts: { cwd?: string; env?: NodeJS.ProcessEnv; uid?: number; gid?: number } = {},
): { ok: boolean; stdout: string; stderr: string; status: number | null } {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    shell: false,
    cwd: opts.cwd,
    env: opts.env ?? process.env,
    uid: opts.uid,
    gid: opts.gid,
  })
  if (result.error) {
    return { ok: false, stdout: '', stderr: result.error.message, status: null }
  }
  const stdout = typeof result.stdout === 'string' ? result.stdout : ''
  const stderr = typeof result.stderr === 'string' ? result.stderr : ''
  const status = typeof result.status === 'number' ? result.status : null
  return { ok: status === 0, stdout, stderr, status }
}

function readNpmTokenFromFile(authFilePath: string): string {
  if (!existsSync(authFilePath)) return ''
  const raw = readFileSync(authFilePath, 'utf8').trim()
  if (!raw) return ''
  const match = raw.match(/^(?:NODE_AUTH_TOKEN|GITHUB_TOKEN)\s*=\s*(.+)$/m)
  if (match) return match[1].trim().replace(/^["']|["']$/g, '')
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    if (trimmed.includes('=')) continue
    return trimmed
  }
  return raw
}

function writeNpmTokenFile(authFilePath: string, token: string): void {
  mkdirSync(path.dirname(authFilePath), { recursive: true })
  writeFileSync(authFilePath, `${token.trim()}\n`, {
    encoding: 'utf8',
    mode: NPM_AUTH_FILE_MODE,
  })
  try {
    chmodSync(authFilePath, NPM_AUTH_FILE_MODE)
  } catch {
    // Non-posix hosts may ignore mode.
  }
}

function resolveStarforgeIds(): { uid: number; gid: number } | null {
  if (process.platform === 'win32') return null
  const uidResult = runCapture('id', ['-u', STARFORGE_SERVICE_USER])
  const gidResult = runCapture('id', ['-g', STARFORGE_SERVICE_USER])
  if (!uidResult.ok || !gidResult.ok) return null
  const uid = Number(uidResult.stdout.trim())
  const gid = Number(gidResult.stdout.trim())
  if (!Number.isFinite(uid) || !Number.isFinite(gid)) return null
  return { uid, gid }
}

function currentNpmUser(): string {
  if (typeof process.getuid === 'function' && process.getuid() === 0) {
    return 'root'
  }
  const user = (process.env.USER || process.env.USERNAME || '').trim()
  return user || 'unknown'
}

function ensureNpmrc(targetDir: string): void {
  const npmrcPath = path.join(targetDir, '.npmrc')
  if (existsSync(npmrcPath)) {
    const existing = readFileSync(npmrcPath, 'utf8')
    if (existing.includes('npm.pkg.github.com') && existing.includes('_authToken')) {
      return
    }
  }
  writeFileSync(
    npmrcPath,
    [
      'legacy-peer-deps=true',
      `@seraxes:registry=${GITHUB_PACKAGES_REGISTRY}`,
      '//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}',
      '',
    ].join('\n'),
    'utf8',
  )
}

function runAsStarforge(
  command: string,
  args: string[],
  opts: { cwd: string; env: NodeJS.ProcessEnv },
): void {
  const isRoot =
    typeof process.getuid === 'function' ? process.getuid() === 0 : currentNpmUser() === 'root'
  const ids = resolveStarforgeIds()

  if (isRoot) {
    if (!ids) {
      throw new Error(`Refusing to run as root (create the ${STARFORGE_SERVICE_USER} user first)`)
    }
    const gate = assertNpmCiUser(STARFORGE_SERVICE_USER)
    if (!gate.ok) throw new Error(gate.detail)

    const direct = runCapture(command, args, {
      cwd: opts.cwd,
      env: opts.env,
      uid: ids.uid,
      gid: ids.gid,
    })
    if (direct.ok) return

    const runuser = runCapture(
      'runuser',
      ['-u', STARFORGE_SERVICE_USER, '--', command, ...args],
      { cwd: opts.cwd, env: opts.env },
    )
    if (runuser.ok) return

    const sudo = runCapture('sudo', ['-u', STARFORGE_SERVICE_USER, command, ...args], {
      cwd: opts.cwd,
      env: opts.env,
    })
    if (sudo.ok) return

    throw new Error(
      `${command} ${args.join(' ')} as ${STARFORGE_SERVICE_USER} failed: ${direct.stderr || runuser.stderr || sudo.stderr || direct.stdout}`,
    )
  }

  const who = currentNpmUser()
  const asStarforge = assertNpmCiUser(who)
  if (!asStarforge.ok) {
    if (process.platform === 'win32' || !ids) {
      // Dev / test hosts without the service user.
    } else {
      throw new Error(asStarforge.detail)
    }
  }
  const result = runCapture(command, args, { cwd: opts.cwd, env: opts.env })
  if (!result.ok) {
    throw new Error(`${command} ${args.join(' ')} failed: ${result.stderr || result.stdout}`)
  }
}

async function liveLookupOwnerEmail(
  env: Record<string, string>,
  email: string,
): Promise<string | null> {
  const needle = email.trim().toLowerCase()
  if (!needle || !env.DATABASE_URL) return null
  try {
    const { Client } = await import('pg')
    const client = new Client({ connectionString: env.DATABASE_URL })
    await client.connect()
    try {
      const result = await client.query<{ email: string }>(
        `SELECT email FROM sf_users WHERE lower(email) = $1 LIMIT 1`,
        [needle],
      )
      const found = result.rows[0]?.email
      return found ? found.toLowerCase() : null
    } finally {
      await client.end()
    }
  } catch {
    return null
  }
}

async function liveFetchHealth(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(15_000),
    })
    const body = await response.text()
    if (!response.ok) return false
    try {
      const parsed = JSON.parse(body.trim()) as { ok?: unknown }
      return parsed.ok === true
    } catch {
      return /"ok"\s*:\s*true/.test(body)
    }
  } catch {
    return false
  }
}

/**
 * Production host — same side effects as the terminal install CLIs.
 * Unit tests inject stubs instead.
 */
export function createLiveInstallBrowserHost(opts?: {
  gatherPreflightProbes?: InstallBrowserRunHost['gatherPreflightProbes']
}): InstallBrowserRunHost {
  return {
    gatherPreflightProbes:
      opts?.gatherPreflightProbes ??
      (async (databaseUrl: string) => {
        const { gatherHostProbes } = await import('../install-preflight.mts')
        return gatherHostProbes(databaseUrl)
      }),
    isCorePackageTree: treeIsAlreadyCorePackage,
    unpackCorePackage: ({ rootDir, packageName, token }) => {
      const packDir = mkdtempSync(path.join(tmpdir(), 'starforge-browser-pack-'))
      try {
        const npmDir = mkdtempSync(path.join(tmpdir(), 'starforge-browser-npmrc-'))
        try {
          writeFileSync(
            path.join(npmDir, '.npmrc'),
            [
              'legacy-peer-deps=true',
              `@seraxes:registry=${GITHUB_PACKAGES_REGISTRY}`,
              '//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}',
              '',
            ].join('\n'),
            'utf8',
          )
          const pack = runCapture(
            'npm',
            ['pack', packageName, `--pack-destination=${packDir}`],
            {
              cwd: npmDir,
              env: { ...process.env, NODE_AUTH_TOKEN: token },
            },
          )
          if (!pack.ok) {
            throw new Error(`npm pack failed: ${pack.stderr || pack.stdout}`)
          }
          const lines = pack.stdout
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean)
          const tarballName = lines[lines.length - 1]
          if (!tarballName?.endsWith('.tgz')) {
            throw new Error(`npm pack did not report a tarball`)
          }
          const tarballPath = path.isAbsolute(tarballName)
            ? tarballName
            : path.join(packDir, path.basename(tarballName))
          const extractDir = mkdtempSync(path.join(tmpdir(), 'starforge-browser-extract-'))
          try {
            const steps = buildUnpackSteps({ tarballPath, targetDir: rootDir, extractDir })
            if (unpackStepsUseGitClone(steps)) {
              throw new Error('Refusing to unpack via git clone')
            }
            mkdirSync(rootDir, { recursive: true })
            const tar = runCapture('tar', ['-xzf', tarballPath, '-C', extractDir])
            if (!tar.ok) throw new Error(`tar extract failed: ${tar.stderr || tar.stdout}`)
            const pkgDir = path.join(extractDir, 'package')
            if (!existsSync(pkgDir)) {
              throw new Error('npm pack layout missing package/ after extract')
            }
            cpSync(pkgDir, rootDir, { recursive: true, force: true })
          } finally {
            rmSync(extractDir, { recursive: true, force: true })
          }
        } finally {
          rmSync(npmDir, { recursive: true, force: true })
        }
      } finally {
        rmSync(packDir, { recursive: true, force: true })
      }
    },
    readNpmToken: readNpmTokenFromFile,
    writeNpmToken: writeNpmTokenFile,
    runNpmCi: ({ cwd, token }) => {
      ensureNpmrc(cwd)
      runAsStarforge('npm', ['ci'], {
        cwd,
        env: {
          ...process.env,
          NODE_AUTH_TOKEN: token,
          npm_config_engine_strict: 'true',
        },
      })
    },
    envFileExists: (envFilePath) => existsSync(envFilePath),
    readEnvFile: (envFilePath) => readFileSync(envFilePath, 'utf8'),
    writeEnvFile: ({ envFilePath, contents, mode }) => {
      mkdirSync(path.dirname(envFilePath), { recursive: true })
      writeFileSync(envFilePath, contents, { encoding: 'utf8', mode })
      try {
        chmodSync(envFilePath, mode)
      } catch {
        // Non-posix.
      }
      if (process.platform !== 'win32') {
        runCapture('chown', [`root:${STARFORGE_SERVICE_USER}`, envFilePath])
      }
    },
    writeAllowlist: ({ rootDir, allowlist }) => {
      const allowlistPath = path.join(rootDir, 'starforge.modules.json')
      let existing: Record<string, unknown> = {}
      if (existsSync(allowlistPath)) {
        try {
          existing = JSON.parse(readFileSync(allowlistPath, 'utf8')) as Record<string, unknown>
        } catch {
          existing = {}
        }
      }
      const next = {
        ...existing,
        $comment:
          'Written by the browser installer (B4). Default pack locked; optional modules from GitHub Packages.',
        flavor: allowlist.flavor,
        hero: allowlist.hero,
        presets: {
          ...(typeof existing.presets === 'object' && existing.presets
            ? (existing.presets as Record<string, unknown>)
            : {}),
          ...allowlist.presets,
        },
        modules: allowlist.modules,
        registryPackages: {
          ...(typeof existing.registryPackages === 'object' && existing.registryPackages
            ? (existing.registryPackages as Record<string, unknown>)
            : {}),
          ...allowlist.registryPackages,
        },
      }
      writeFileSync(allowlistPath, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
    },
    runModulesSync: ({ cwd, env }) => {
      runAsStarforge('npm', ['run', 'modules:sync'], { cwd, env })
    },
    runMigrate: ({ cwd, env, command }) => {
      runAsStarforge('npm', ['run', command], { cwd, env })
    },
    lookupOwnerEmail: ({ env, email }) => liveLookupOwnerEmail(env, email),
    createOwner: ({ cwd, env, name, email, password }) => {
      const childEnv: NodeJS.ProcessEnv = {
        ...env,
        SF_INSTALL_OWNER_NAME: name,
        SF_INSTALL_OWNER_EMAIL: email,
        SF_INSTALL_OWNER_PASSWORD: password,
        NODE_OPTIONS:
          `${env.NODE_OPTIONS ?? ''} --no-deprecation --import ./scripts/stub-server-only-loader.mjs`.trim(),
      }
      runAsStarforge('npx', ['tsx', 'scripts/install-create-owner.mts'], {
        cwd,
        env: childEnv,
      })
    },
    runBuild: ({ cwd, env, command }) => {
      runAsStarforge('npm', ['run', command], { cwd, env })
    },
    resolveAbsoluteNodePath: () => {
      if (process.execPath && path.isAbsolute(process.execPath)) {
        return process.execPath
      }
      throw new Error('Could not resolve an absolute Node path')
    },
    writeAndStartSystemd: ({ unitText, unitPath }) => {
      mkdirSync(path.dirname(unitPath), { recursive: true })
      writeFileSync(unitPath, unitText, 'utf8')
      if (process.platform === 'win32') return
      const reload = runCapture('systemctl', ['daemon-reload'])
      if (!reload.ok) {
        throw new Error(`systemctl daemon-reload failed: ${reload.stderr || reload.stdout}`)
      }
      const enable = runCapture('systemctl', ['enable', '--now', 'starforge.service'])
      if (!enable.ok) {
        throw new Error(
          `systemctl enable --now starforge.service failed: ${enable.stderr || enable.stdout}`,
        )
      }
    },
    pathExists: (filePath) => existsSync(filePath),
    readNginxConfig: () => runCapture('nginx', ['-T']).stdout,
    writeNginxSite: ({ configText, sitePath, enabledPath }) => {
      mkdirSync(path.dirname(sitePath), { recursive: true })
      writeFileSync(sitePath, configText, 'utf8')
      if (process.platform === 'win32') return
      const enabledDir = path.dirname(enabledPath)
      if (existsSync(enabledDir)) {
        try {
          if (existsSync(enabledPath)) {
            rmSync(enabledPath, { force: true })
          }
          symlinkSync(sitePath, enabledPath)
        } catch {
          // conf.d-style installs may not use sites-enabled.
        }
      }
      const test = runCapture('nginx', ['-t'])
      if (!test.ok) {
        throw new Error(`nginx -t failed: ${test.stderr || test.stdout}`)
      }
      const reload = runCapture('systemctl', ['reload', 'nginx'])
      if (!reload.ok) {
        const alt = runCapture('nginx', ['-s', 'reload'])
        if (!alt.ok) {
          throw new Error(`nginx reload failed: ${reload.stderr || alt.stderr || reload.stdout}`)
        }
      }
    },
    checkHealth: liveFetchHealth,
  }
}

/** Default runner used by the browser starter. */
export function createLiveInstallBrowserRunner(opts?: {
  gatherPreflightProbes?: InstallBrowserRunHost['gatherPreflightProbes']
}): InstallBrowserRunner {
  const host = createLiveInstallBrowserHost(opts)
  return (input) => runInstallBrowser(input, host)
}
