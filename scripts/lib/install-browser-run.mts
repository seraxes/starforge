/**
 * Browser installer run (B4).
 *
 * Calls the same planners as install.sh (preflight → core → configure → service).
 * Side effects go through an injected host so tests can stub Postgres/systemd/ports.
 * Does not git clone, does not npm run seed, does not install Node/Redis/nginx/Postgres.
 */

import { spawn, type SpawnOptions } from 'node:child_process'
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
  defaultEnvFilePath,
  DEFAULT_NPM_AUTH_FILE_PATH,
  ENV_FILE_MODE,
  GITHUB_PACKAGES_REGISTRY,
  NPM_AUTH_FILE_MODE,
  STARFORGE_SERVICE_USER,
  serviceUserAddArgs,
  assertArgvHasNoSecrets,
  assertNoForbiddenEnvEntries,
  assertNpmCiUser,
  serviceUserExecPlans,
  serviceUserRuntimeEnv,
  serviceUserTreePlans,
  ownerSignupArgv,
  buildStarforgeEnvValues,
  buildUnpackSteps,
  formatEnvFile,
  generateInstallSecret,
  parseEnvFile,
  planCoreUnpack,
  planEnvWrite,
  planServerActionsKeyFill,
  unpackStepsUseGitClone,
  type InstallSecrets,
  type StarforgeEnvValues,
} from './install-core.mts'
import { guardEnvFile } from './env-file-guard.mts'
import {
  buildAllowlistForSelection,
  planBaseStarterStep,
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
import {
  assertUnpackedCoreVersion,
  pinnedCorePackageArg,
  resolveStableCoreVersionToPack,
} from './install-core-version.mts'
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
  /** Live step log. Labels are command names; callbacks must not receive secrets. */
  onProgress?: (event: InstallBrowserProgressEvent) => void
}

/** Operator-facing step line. `running` while the command runs, then `done` or `failed`. */
export type InstallBrowserProgressState = 'running' | 'done' | 'failed'

export type InstallBrowserProgressEvent = {
  id: string
  label: string
  state: InstallBrowserProgressState
}

/** Labels shown in the browser log. npm steps name the command that actually runs. */
export const INSTALL_BROWSER_PROGRESS_LABEL = {
  preflight: 'preflight',
  unpack: 'unpack @seraxes/core',
  npmCi: 'npm ci',
  env: 'write starforge.env',
  modulesSync: 'npm run modules:sync',
  owner: 'create owner',
  systemd: 'systemctl enable --now starforge.service',
  nginx: 'nginx',
  health: 'health check',
} as const

function narrowNodeEnv(value: string | undefined): 'development' | 'production' | 'test' {
  if (value === 'development' || value === 'production' || value === 'test') return value
  return 'production'
}

/**
 * Strip tokens, URL passwords, and known secret values before a step line or
 * error is shown. Does not rewrite the success password that the result page
 * shows once — callers pass that string only on failure details.
 */
export function redactInstallProgressText(text: string, secrets: readonly string[]): string {
  let out = text
  const unique = [...new Set(secrets.map((value) => value.trim()).filter((value) => value.length >= 6))]
  unique.sort((a, b) => b.length - a.length)
  for (const secret of unique) {
    out = out.split(secret).join('[redacted]')
  }
  return out
    .replace(/ghp_[A-Za-z0-9_]+/g, '[redacted]')
    .replace(/github_pat_[A-Za-z0-9_]+/g, '[redacted]')
    .replace(/gho_[A-Za-z0-9_]+/g, '[redacted]')
    .replace(/(postgres(?:ql)?:\/\/[^:\s/'"<>]+:)[^@\s/'"<>]+@/gi, '$1[redacted]@')
    .replace(/(rediss?:\/\/[^:\s/'"<>]*:)[^@\s/'"<>]+@/gi, '$1[redacted]@')
    .replace(
      /(NODE_AUTH_TOKEN|GITHUB_TOKEN|PAYLOAD_SECRET|BETTER_AUTH_SECRET|SF_PAY_CREDENTIALS_KEY|NEXT_SERVER_ACTIONS_ENCRYPTION_KEY|SF_INSTALL_OWNER_PASSWORD)\s*=\s*\S+/g,
      '$1=[redacted]',
    )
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
    /** Version from `stable`'s package.json — packs `@seraxes/core@<version>`. */
    version: string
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
  }) => void | Promise<void>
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
  /** Logo, welcome page, primary menu. Not the demo seed. */
  runStarter: (opts: {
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
    unavailablePagePath?: string
    unavailablePageHtml?: string
  }) => void | Promise<void>
  checkHealth: (url: string) => Promise<boolean>
  /**
   * Drop the installer listener before systemd starts `next start` on port 3000.
   * Without this, the app exits EADDRINUSE and the health check hits the installer page.
   */
  prepareServicePort?: () => void | Promise<void>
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

type ProgressTracker = {
  noteSecret: (value: string | undefined) => void
  beginStep: (id: string, label: string) => void
  finishOpen: () => void
  failOpen: (
    detail: string,
    extra?: Partial<InstallBrowserRunResult>,
  ) => InstallBrowserRunResult
  attempt: <T>(
    fn: () => Promise<T> | T,
    extra?: Partial<InstallBrowserRunResult>,
  ) => Promise<{ ok: true; value: T } | { ok: false; result: InstallBrowserRunResult }>
}

function createProgressTracker(
  onProgress: InstallBrowserRunInput['onProgress'],
): ProgressTracker {
  const secretValues: string[] = []
  let openStep: { id: string; label: string } | null = null

  const noteSecret = (value: string | undefined) => {
    const trimmed = (value ?? '').trim()
    if (trimmed.length >= 6) secretValues.push(trimmed)
  }

  const beginStep = (id: string, label: string) => {
    if (openStep) {
      onProgress?.({ id: openStep.id, label: openStep.label, state: 'done' })
    }
    openStep = { id, label }
    onProgress?.({ id, label, state: 'running' })
  }

  const finishOpen = () => {
    if (!openStep) return
    onProgress?.({ id: openStep.id, label: openStep.label, state: 'done' })
    openStep = null
  }

  const failOpen = (
    detail: string,
    extra?: Partial<InstallBrowserRunResult>,
  ): InstallBrowserRunResult => {
    if (openStep) {
      onProgress?.({ id: openStep.id, label: openStep.label, state: 'failed' })
      openStep = null
    }
    return {
      ...extra,
      ok: false,
      finished: false,
      detail: redactInstallProgressText(detail, secretValues),
    }
  }

  async function attempt<T>(
    fn: () => Promise<T> | T,
    extra?: Partial<InstallBrowserRunResult>,
  ): Promise<{ ok: true; value: T } | { ok: false; result: InstallBrowserRunResult }> {
    try {
      return { ok: true, value: await fn() }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return { ok: false, result: failOpen(message, extra) }
    }
  }

  return { noteSecret, beginStep, finishOpen, failOpen, attempt }
}

function databaseUrlPassword(databaseUrl: string): string {
  const match = databaseUrl.match(/^[a-z][a-z0-9+.-]*:\/\/[^:/?#]+:([^@/]+)@/i)
  return match?.[1] ?? ''
}

/**
 * Run the install sequence using existing planners. Host performs I/O.
 * Reports each command as it starts and when it finishes. Failure details are
 * redacted; the generated owner password stays only on the success result.
 */
export async function runInstallBrowser(
  input: InstallBrowserRunInput,
  host: InstallBrowserRunHost,
): Promise<InstallBrowserRunResult> {
  const progress = createProgressTracker(input.onProgress)
  const { noteSecret, beginStep, finishOpen, failOpen, attempt } = progress
  const rootDir = path.resolve(input.rootDir)
  const envFilePath = input.envFilePath ?? defaultEnvFilePath(rootDir)
  const npmAuthFilePath = input.npmAuthFilePath ?? DEFAULT_NPM_AUTH_FILE_PATH
  const values = input.values

  const argvCheck = assertArgvHasNoSecrets(input.argv ?? [])
  if (!argvCheck.ok) return failOpen(argvCheck.detail)

  const databaseUrl = (values[INSTALL_FORM_FIELD_ID.databaseUrl] ?? '').trim()
  const redisUrl = (values[INSTALL_FORM_FIELD_ID.redisUrl] ?? '').trim()
  const siteUrl = (values[INSTALL_FORM_FIELD_ID.siteUrl] ?? '').trim()
  const ownerEmail = (values[INSTALL_FORM_FIELD_ID.ownerEmail] ?? '').trim()
  const ownerName = (values[INSTALL_FORM_FIELD_ID.ownerName] ?? '').trim()
  const ownerPassword = values[INSTALL_FORM_FIELD_ID.ownerPassword] ?? ''
  const confirmPassword = values[INSTALL_FORM_FIELD_ID.confirmPassword] ?? ''
  const postedToken = (values[INSTALL_FORM_FIELD_ID.githubToken] ?? '').trim()
  noteSecret(databaseUrl)
  noteSecret(databaseUrlPassword(databaseUrl))
  noteSecret(ownerPassword)
  noteSecret(confirmPassword)
  noteSecret(postedToken)

  // 1. Preflight
  beginStep('preflight', INSTALL_BROWSER_PROGRESS_LABEL.preflight)
  const probesAttempt = await attempt(() => host.gatherPreflightProbes(databaseUrl))
  if (!probesAttempt.ok) return probesAttempt.result
  const preflight = runPreflight(probesAttempt.value)
  if (!preflight.ok) {
    const detail = preflight.failures.map((row) => `${row.id}: ${row.detail}`).join('; ')
    return failOpen(`Preflight failed — ${detail}`)
  }

  // Token file before npm when the form asked for it (npm-token was missing).
  let token = ''
  const tokenRead = await attempt(() => host.readNpmToken(npmAuthFilePath))
  if (!tokenRead.ok) return tokenRead.result
  token = tokenRead.value
  noteSecret(token)
  if (!input.npmAuthFileExists || !token) {
    if (!postedToken && !token) {
      return failOpen('GitHub Packages token is required')
    }
    if (postedToken) {
      const tokenWrite = await attempt(() => host.writeNpmToken(npmAuthFilePath, postedToken))
      if (!tokenWrite.ok) return tokenWrite.result
      token = postedToken
      noteSecret(token)
    }
  }
  if (!token) {
    return failOpen('GitHub Packages token is required')
  }

  // 2. Unpack only if this tree is not already the package
  beginStep('unpack', INSTALL_BROWSER_PROGRESS_LABEL.unpack)
  let unpacked = false
  const alreadyPackage = host.isCorePackageTree(rootDir)
  if (!alreadyPackage) {
    const unpackPlan = planCoreUnpack(CORE_PACKAGE_NAME)
    if (unpackPlan.gitClone) {
      return failOpen('Internal error: unpack plan requested git clone')
    }
    if (unpackPlan.separateConsentDownload) {
      return failOpen('Internal error: unpack plan requested a separate Consent download')
    }
    const versionAttempt = await attempt(() =>
      resolveStableCoreVersionToPack({ token }),
    )
    if (!versionAttempt.ok) return versionAttempt.result
    const resolvedVersion = versionAttempt.value
    if (!resolvedVersion.ok || !resolvedVersion.version) {
      return failOpen(resolvedVersion.detail)
    }
    const coreVersion = resolvedVersion.version
    const unpackedAttempt = await attempt(() =>
      host.unpackCorePackage({
        rootDir,
        packageName: unpackPlan.packageName,
        version: coreVersion,
        token,
      }),
    )
    if (!unpackedAttempt.ok) return unpackedAttempt.result
    unpacked = true
  }

  // 3. npm ci as starforge — never root
  beginStep('npm-ci', INSTALL_BROWSER_PROGRESS_LABEL.npmCi)
  const npmUser = assertNpmCiUser(STARFORGE_SERVICE_USER)
  if (!npmUser.ok) return failOpen(npmUser.detail)
  const npmCi = await attempt(() => host.runNpmCi({ cwd: rootDir, token }))
  if (!npmCi.ok) return npmCi.result

  // 4. Write starforge.env once
  beginStep('env', INSTALL_BROWSER_PROGRESS_LABEL.env)
  const secrets: InstallSecrets = {
    payloadSecret: generateInstallSecret(),
    betterAuthSecret: generateInstallSecret(),
    payCredentialsKey: generateInstallSecret(),
    serverActionsEncryptionKey: generateInstallSecret(),
  }
  noteSecret(secrets.payloadSecret)
  noteSecret(secrets.betterAuthSecret)
  noteSecret(secrets.payCredentialsKey)
  noteSecret(secrets.serverActionsEncryptionKey)
  const built = buildStarforgeEnvValues({
    databaseUrl,
    redisUrl,
    siteUrl,
    ownerEmail,
    secrets,
  })
  if (!built.ok || !built.values) return failOpen(built.detail)

  const forbiddenNext = assertNoForbiddenEnvEntries(built.values)
  if (!forbiddenNext.ok) return failOpen(forbiddenNext.detail)

  const envExists = host.envFileExists(envFilePath)
  const existingContents = envExists ? host.readEnvFile(envFilePath) : undefined
  const envPlan = planEnvWrite({
    envFileExists: envExists,
    existingContents,
    nextValues: built.values,
  })
  if (!envPlan.ok || !envPlan.plan) return failOpen(envPlan.detail)

  let keptSecrets: InstallSecrets
  let envAction: 'write' | 'skip'
  let envValuesForExport: StarforgeEnvValues

  if (envPlan.plan.action === 'skip') {
    envAction = 'skip'
    const fill = planServerActionsKeyFill({
      existingContents: existingContents ?? '',
      generatedKey: built.values.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY,
      payloadSecret: envPlan.plan.existing.PAYLOAD_SECRET,
      betterAuthSecret: envPlan.plan.existing.BETTER_AUTH_SECRET,
      payCredentialsKey: envPlan.plan.existing.SF_PAY_CREDENTIALS_KEY,
    })
    if (!fill.ok || fill.contents === undefined) return failOpen(fill.detail)
    let exportValues = envPlan.plan.existing
    if (fill.filled) {
      const envWrite = await attempt(() =>
        host.writeEnvFile({
          envFilePath,
          contents: fill.contents ?? '',
          mode: ENV_FILE_MODE,
        }),
      )
      if (!envWrite.ok) return envWrite.result
      exportValues = {
        ...envPlan.plan.existing,
        NEXT_SERVER_ACTIONS_ENCRYPTION_KEY: built.values.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY,
      }
    }
    keptSecrets = {
      payloadSecret: exportValues.PAYLOAD_SECRET,
      betterAuthSecret: exportValues.BETTER_AUTH_SECRET,
      payCredentialsKey: exportValues.SF_PAY_CREDENTIALS_KEY,
      serverActionsEncryptionKey: exportValues.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY,
    }
    noteSecret(keptSecrets.payloadSecret)
    noteSecret(keptSecrets.betterAuthSecret)
    noteSecret(keptSecrets.payCredentialsKey)
    noteSecret(keptSecrets.serverActionsEncryptionKey)
    envValuesForExport = exportValues
  } else {
    envAction = 'write'
    keptSecrets = secrets
    noteSecret(secrets.serverActionsEncryptionKey)
    envValuesForExport = envPlan.plan.values
    const body = formatEnvFile(envPlan.plan.values)
    const parsed = parseEnvFile(body)
    const forbidden = assertNoForbiddenEnvEntries(parsed)
    if (!forbidden.ok) return failOpen(forbidden.detail)
    const envWrite = await attempt(() =>
      host.writeEnvFile({
        envFilePath,
        contents: body,
        mode: ENV_FILE_MODE,
      }),
    )
    if (!envWrite.ok) return envWrite.result
  }

  // 5. modules:sync from wizard selection (Consent stays file:)
  beginStep('modules-sync', INSTALL_BROWSER_PROGRESS_LABEL.modulesSync)
  const wizard = planWizardSelection({
    optionalSelected: input.optionalSelected,
  })
  if (!wizard.ok || !wizard.selected) return failOpen(wizard.detail)

  const allowlist = buildAllowlistForSelection({ selectedIds: wizard.selected })
  if (!allowlist.ok || !allowlist.allowlist) return failOpen(allowlist.detail)
  const chosenAllowlist = allowlist.allowlist

  const syncPlan = planRegistryModuleSync({
    selectedIds: chosenAllowlist.modules,
  })
  if (!syncPlan.ok || !syncPlan.plan) return failOpen(syncPlan.detail)
  if (syncPlan.plan.moduleSource !== 'registry') {
    return failOpen('modules:sync must use STARFORGE_MODULE_SOURCE=registry')
  }

  const allowlistWrite = await attempt(() =>
    host.writeAllowlist({
      rootDir,
      selectedIds: chosenAllowlist.modules,
      allowlist: chosenAllowlist,
    }),
  )
  if (!allowlistWrite.ok) return allowlistWrite.result

  const envFileContents =
    envAction === 'skip' && existingContents
      ? existingContents
      : formatEnvFile(envValuesForExport)
  const exported = planEnvExportForNpmSteps({
    envFileContents,
    processEnv: process.env,
    npmAuthToken: token,
  })
  if (!exported.ok || !exported.plan) return failOpen(exported.detail)
  if (exported.plan.runsSeed || exported.plan.setsAllowProductionSeed) {
    return failOpen('Configure must not run seed or set STARFORGE_ALLOW_PRODUCTION_SEED')
  }

  const npmEnv = exported.plan.env
  const modulesSync = await attempt(() => host.runModulesSync({ cwd: rootDir, env: npmEnv }))
  if (!modulesSync.ok) return modulesSync.result

  // 6. db:migrate
  const migrate = planMigrateStep()
  beginStep('migrate', `npm run ${migrate.command}`)
  if (migrate.createsPayloadSchema) {
    return failOpen('Migrate must not create a payload schema')
  }
  const migrated = await attempt(() =>
    host.runMigrate({ cwd: rootDir, env: npmEnv, command: migrate.command }),
  )
  if (!migrated.ok) return migrated.result

  // 7. Base starter (logo, welcome page, primary menu). Not the demo seed.
  const starter = planBaseStarterStep()
  beginStep('starter', `npm run ${starter.command}`)
  if (starter.runsSeed || starter.setsAllowProductionSeed || starter.replacesExistingContent) {
    return failOpen(
      'Base starter must not run seed, set STARFORGE_ALLOW_PRODUCTION_SEED, or replace existing content',
    )
  }
  const starterEnv = { ...npmEnv }
  delete starterEnv.STARFORGE_SEEDING
  delete starterEnv.STARFORGE_ALLOW_PRODUCTION_SEED
  const starterRun = await attempt(() =>
    host.runStarter({ cwd: rootDir, env: starterEnv, command: starter.command }),
  )
  if (!starterRun.ok) return starterRun.result

  // 8. Owner signup (blank password generates; STARFORGE_SEEDING=1 only for that process)
  beginStep('owner', INSTALL_BROWSER_PROGRESS_LABEL.owner)
  const second = planSecondConfigureRun()
  if (second.createsSecondOwner || second.runsSeed || second.setsAllowProductionSeed) {
    return failOpen('Second configure run must not create another owner or seed')
  }

  const existingOwnerAttempt = await attempt(() =>
    host.lookupOwnerEmail({ env: npmEnv, email: ownerEmail }),
  )
  if (!existingOwnerAttempt.ok) return existingOwnerAttempt.result
  const ownerPlan = planOwnerSignup({
    email: ownerEmail,
    name: ownerName,
    password: ownerPassword,
    confirmPassword,
    existingOwnerEmail: existingOwnerAttempt.value,
  })
  if (!ownerPlan.ok || !ownerPlan.plan) return failOpen(ownerPlan.detail)
  const ownerSignup = ownerPlan.plan

  let ownerAction: 'signup' | 'skip'
  let generatedOwnerPassword: string | undefined

  if (ownerSignup.action === 'skip') {
    ownerAction = 'skip'
  } else {
    ownerAction = 'signup'
    if (
      ownerSignup.runsSeed ||
      ownerSignup.insertsSfUsersByHand ||
      ownerSignup.setsAllowProductionSeed ||
      ownerSignup.writesPasswordToEnvFile
    ) {
      return failOpen(
        'Owner signup must use signUpEmail only (no seed, no env password, no production seed flag)',
      )
    }
    const seedingEnv = planOwnerSignupProcessEnv(npmEnv)
    if (seedingEnv.STARFORGE_SEEDING !== '1') {
      return failOpen('Owner signup process must set STARFORGE_SEEDING=1')
    }
    if (seedingEnv.STARFORGE_ALLOW_PRODUCTION_SEED) {
      return failOpen('Owner signup must not set STARFORGE_ALLOW_PRODUCTION_SEED')
    }
    noteSecret(ownerSignup.password)
    const created = await attempt(() =>
      host.createOwner({
        cwd: rootDir,
        env: seedingEnv,
        name: ownerSignup.name,
        email: ownerSignup.email,
        password: ownerSignup.password,
      }),
    )
    if (!created.ok) return created.result
    if (ownerPlan.printPasswordOnce) {
      generatedOwnerPassword = ownerSignup.password
    }
  }

  // 9. Build
  const build = planBuildStep()
  beginStep('build', `npm run ${build.command}`)
  const builtRun = await attempt(() =>
    host.runBuild({ cwd: rootDir, env: npmEnv, command: build.command }),
  )
  if (!builtRun.ok) return builtRun.result

  // Service step: leave env alone on a second pass
  beginStep('systemd', INSTALL_BROWSER_PROGRESS_LABEL.systemd)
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
    return failOpen('Service step must not replace secrets or set STARFORGE_SECURE_COOKIES=0')
  }
  const leaveEnv = planEnvWrite({
    envFileExists: true,
    existingContents: envFileContents,
    nextValues: envValuesForExport,
  })
  if (!leaveEnv.ok || leaveEnv.plan?.action !== 'skip') {
    return failOpen('Service step must leave starforge.env (and secrets) unchanged')
  }

  // 9. systemd then nginx. Cert paths come from the existing nginx server block.
  const nodePath = host.resolveAbsoluteNodePath()
  const unitBuilt = buildSystemdUnit({
    nodePath,
    installDir: rootDir,
    envFilePath,
    unitPath: DEFAULT_SYSTEMD_UNIT_PATH,
  })
  if (!unitBuilt.ok || !unitBuilt.plan) return failOpen(unitBuilt.detail)
  const unitPlan = unitBuilt.plan

  if (host.prepareServicePort) {
    const released = await attempt(() => host.prepareServicePort!())
    if (!released.ok) return released.result
  }

  const started = await attempt(() =>
    host.writeAndStartSystemd({
      unitText: unitPlan.unitText,
      unitPath: unitPlan.unitPath,
    }),
  )
  if (!started.ok) return started.result

  beginStep('nginx', INSTALL_BROWSER_PROGRESS_LABEL.nginx)
  let hostname: string
  try {
    hostname = new URL(siteUrl).hostname
  } catch {
    return failOpen(`Invalid site URL: ${siteUrl}`)
  }

  const nginxRead = await attempt(() => host.readNginxConfig())
  if (!nginxRead.ok) return nginxRead.result
  const resolved = resolveTlsPathsFromNginxConfig(nginxRead.value, hostname)
  const certs = planNginxCertsForInstall({
    resolved,
    pathExists: host.pathExists,
  })
  const stepContext = {
    envAction,
    ownerAction,
    unpacked,
    secrets: keptSecrets,
    generatedOwnerPassword,
  }
  if (!certs.ok || certs.action !== 'write' || !certs.certPath || !certs.keyPath) {
    return failOpen(certs.detail || DOMAIN_NOT_SET_UP_DETAIL, stepContext)
  }

  const nginxBuilt = buildNginxSite({
    serverName: hostname,
    certPath: certs.certPath,
    keyPath: certs.keyPath,
  })
  if (!nginxBuilt.ok || !nginxBuilt.plan) return failOpen(nginxBuilt.detail, stepContext)
  const nginxPlan = nginxBuilt.plan

  const nginxWrite = await attempt(
    () =>
      host.writeNginxSite({
        configText: nginxPlan.configText,
        sitePath: DEFAULT_NGINX_SITE_AVAILABLE,
        enabledPath: DEFAULT_NGINX_SITE_ENABLED,
        unavailablePagePath: nginxPlan.unavailablePagePath,
        unavailablePageHtml: nginxPlan.unavailablePageHtml,
      }),
    stepContext,
  )
  if (!nginxWrite.ok) return nginxWrite.result

  beginStep('health', INSTALL_BROWSER_PROGRESS_LABEL.health)
  const healthSeq = planHealthCheckSequence(siteUrl)
  if (!healthSeq.ok || !healthSeq.plan) return failOpen(healthSeq.detail, stepContext)
  const healthPlan = healthSeq.plan

  const localAttempt = await attempt(() => host.checkHealth(healthPlan.localUrl), stepContext)
  if (!localAttempt.ok) return localAttempt.result
  if (!localAttempt.value) {
    const decision = evaluateInstallFinished({ localOk: false, publicOk: false })
    return failOpen(decision.detail, stepContext)
  }

  const publicAttempt = await attempt(
    () => host.checkHealth(healthPlan.publicUrl),
    stepContext,
  )
  if (!publicAttempt.ok) return publicAttempt.result
  const decision = evaluateInstallFinished({ localOk: true, publicOk: publicAttempt.value })
  if (!decision.finished) {
    return failOpen(decision.detail, stepContext)
  }

  finishOpen()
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

export { NPM_AUTH_FILE_MODE, ENV_FILE_MODE, defaultEnvFilePath, DEFAULT_NPM_AUTH_FILE_PATH }

export type InstallCommandCapture = {
  ok: boolean
  stdout: string
  stderr: string
  status: number | null
}

/**
 * Child processes must not use spawnSync. That blocks the installer HTTP
 * server, so the progress page stays on "waiting for the first command"
 * until the command exits.
 */
export function runCapture(
  command: string,
  args: string[],
  opts: { cwd?: string; env?: NodeJS.ProcessEnv; uid?: number; gid?: number } = {},
): Promise<InstallCommandCapture> {
  return new Promise((resolve) => {
    let settled = false
    const finish = (value: InstallCommandCapture) => {
      if (settled) return
      settled = true
      resolve(value)
    }
    const spawnOpts: SpawnOptions = {
      cwd: opts.cwd,
      env: opts.env ?? process.env,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
    if (opts.uid !== undefined) spawnOpts.uid = opts.uid
    if (opts.gid !== undefined) spawnOpts.gid = opts.gid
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

async function resolveStarforgeIds(): Promise<{ uid: number; gid: number } | null> {
  if (process.platform === 'win32') return null
  const uidResult = await runCapture('id', ['-u', STARFORGE_SERVICE_USER])
  const gidResult = await runCapture('id', ['-g', STARFORGE_SERVICE_USER])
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

let serviceTreePreparedFor = ''

async function ensureServiceUserTree(targetDir: string): Promise<void> {
  if (process.platform === 'win32' || serviceTreePreparedFor === targetDir) return
  for (const plan of serviceUserTreePlans(targetDir)) {
    const result = await runCapture(plan.command, plan.args)
    if (!result.ok) {
      throw new Error(
        `${plan.command} ${targetDir} as ${STARFORGE_SERVICE_USER} failed: ${result.stderr || result.stdout}`,
      )
    }
  }
  serviceTreePreparedFor = targetDir
}

async function runAsStarforge(
  command: string,
  args: string[],
  opts: { cwd: string; env: NodeJS.ProcessEnv },
): Promise<void> {
  const isRoot =
    typeof process.getuid === 'function' ? process.getuid() === 0 : currentNpmUser() === 'root'
  let ids = await resolveStarforgeIds()

  if (isRoot && !ids && process.platform !== 'win32') {
    await runCapture('useradd', serviceUserAddArgs())
    ids = await resolveStarforgeIds()
  }

  if (isRoot) {
    if (!ids) {
      throw new Error(`Refusing to run as root (create the ${STARFORGE_SERVICE_USER} user first)`)
    }
    const gate = assertNpmCiUser(STARFORGE_SERVICE_USER)
    if (!gate.ok) throw new Error(gate.detail)

    await ensureServiceUserTree(opts.cwd)
    const env = serviceUserRuntimeEnv(opts.env, opts.cwd)
    let lastDetail = ''
    for (const plan of serviceUserExecPlans(command, args)) {
      const result = await runCapture(plan.command, plan.args, { cwd: opts.cwd, env })
      if (result.ok) return
      lastDetail = commandFailureText(result.stdout, result.stderr)
      if (result.status !== null) {
        throw new Error(
          `${command} ${args.join(' ')} as ${STARFORGE_SERVICE_USER} failed: ${lastDetail}`,
        )
      }
    }
    throw new Error(
      `Could not start ${command} as ${STARFORGE_SERVICE_USER}: ${lastDetail || 'runuser and sudo missing'}`,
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
  const result = await runCapture(command, args, { cwd: opts.cwd, env: opts.env })
  if (!result.ok) {
    throw new Error(
      `${command} ${args.join(' ')} failed: ${commandFailureText(result.stdout, result.stderr)}`,
    )
  }
}

/** Keep the tail. Typecheck diagnostics are on stdout, after a long Serwist warning on stderr. */
function commandFailureText(stdout: string, stderr: string): string {
  const text = [stderr.trim(), stdout.trim()].filter(Boolean).join('\n')
  const max = 6000
  if (text.length <= max) return text
  return text.slice(text.length - max)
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

async function fetchHealthOnce(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(5_000),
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

async function liveFetchHealth(url: string): Promise<boolean> {
  const { probeUntilOk } = await import('./install-service.mts')
  // next start needs the port free, then a few seconds before /api/health answers.
  return probeUntilOk(() => fetchHealthOnce(url), { tries: 15, gapMs: 2000 })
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
        return await gatherHostProbes(databaseUrl)
      }),
    isCorePackageTree: treeIsAlreadyCorePackage,
    unpackCorePackage: async ({ rootDir, packageName, version, token }) => {
      const packArg = pinnedCorePackageArg(packageName, version)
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
          const pack = await runCapture(
            'npm',
            ['pack', packArg, `--pack-destination=${packDir}`],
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
            const tar = await runCapture('tar', ['-xzf', tarballPath, '-C', extractDir])
            if (!tar.ok) throw new Error(`tar extract failed: ${tar.stderr || tar.stdout}`)
            const pkgDir = path.join(extractDir, 'package')
            if (!existsSync(pkgDir)) {
              throw new Error('npm pack layout missing package/ after extract')
            }
            const packageJsonPath = path.join(pkgDir, 'package.json')
            if (!existsSync(packageJsonPath)) {
              throw new Error('Unpacked core package is missing package.json')
            }
            const verified = assertUnpackedCoreVersion(
              readFileSync(packageJsonPath, 'utf8'),
              version,
            )
            if (!verified.ok) {
              throw new Error(verified.detail)
            }
            mkdirSync(rootDir, { recursive: true })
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
    runNpmCi: async ({ cwd, token }) => {
      ensureNpmrc(cwd)
      await runAsStarforge('npm', ['ci'], {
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
    writeEnvFile: async ({ envFilePath, contents, mode }) => {
      mkdirSync(path.dirname(envFilePath), { recursive: true })
      writeFileSync(envFilePath, contents, { encoding: 'utf8', mode })
      try {
        chmodSync(envFilePath, mode)
      } catch {
        // Non-posix.
      }
      if (process.platform !== 'win32') {
        await runCapture('chown', [
          `${STARFORGE_SERVICE_USER}:${STARFORGE_SERVICE_USER}`,
          envFilePath,
        ])
      }
      guardEnvFile({ envFilePath })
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
    runModulesSync: async ({ cwd, env }) => {
      await runAsStarforge('npm', ['run', 'modules:sync'], {
        cwd,
        env: { ...env, NODE_ENV: narrowNodeEnv(env.NODE_ENV) },
      })
    },
    runMigrate: async ({ cwd, env, command }) => {
      await runAsStarforge('npm', ['run', command], {
        cwd,
        env: { ...env, NODE_ENV: narrowNodeEnv(env.NODE_ENV) },
      })
    },
    runStarter: async ({ cwd, env, command }) => {
      await runAsStarforge('npm', ['run', command], {
        cwd,
        env: { ...env, NODE_ENV: narrowNodeEnv(env.NODE_ENV) },
      })
    },
    lookupOwnerEmail: ({ env, email }) => liveLookupOwnerEmail(env, email),
    createOwner: async ({ cwd, env, name, email, password }) => {
      const childEnv: NodeJS.ProcessEnv = {
        ...env,
        NODE_ENV: narrowNodeEnv(env.NODE_ENV),
        SF_INSTALL_OWNER_NAME: name,
        SF_INSTALL_OWNER_EMAIL: email,
        SF_INSTALL_OWNER_PASSWORD: password,
      }
      const signup = ownerSignupArgv()
      await runAsStarforge(signup.command, signup.args, {
        cwd,
        env: childEnv,
      })
    },
    runBuild: async ({ cwd, env, command }) => {
      await runAsStarforge('npm', ['run', command], {
        cwd,
        env: { ...env, NODE_ENV: narrowNodeEnv(env.NODE_ENV) },
      })
    },
    resolveAbsoluteNodePath: () => {
      if (process.execPath && path.isAbsolute(process.execPath)) {
        return process.execPath
      }
      throw new Error('Could not resolve an absolute Node path')
    },
    writeAndStartSystemd: async ({ unitText, unitPath }) => {
      mkdirSync(path.dirname(unitPath), { recursive: true })
      writeFileSync(unitPath, unitText, 'utf8')
      if (process.platform === 'win32') return
      const reload = await runCapture('systemctl', ['daemon-reload'])
      if (!reload.ok) {
        throw new Error(`systemctl daemon-reload failed: ${reload.stderr || reload.stdout}`)
      }
      const enable = await runCapture('systemctl', ['enable', '--now', 'starforge.service'])
      if (!enable.ok) {
        throw new Error(
          `systemctl enable --now starforge.service failed: ${enable.stderr || enable.stdout}`,
        )
      }
    },
    pathExists: (filePath) => existsSync(filePath),
    readNginxConfig: async () => (await runCapture('nginx', ['-T'])).stdout,
    writeNginxSite: async ({
      configText,
      sitePath,
      enabledPath,
      unavailablePagePath,
      unavailablePageHtml,
    }) => {
      if (unavailablePagePath && unavailablePageHtml) {
        mkdirSync(path.dirname(unavailablePagePath), { recursive: true })
        writeFileSync(unavailablePagePath, unavailablePageHtml, {
          encoding: 'utf8',
          mode: 0o644,
        })
      }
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
      const test = await runCapture('nginx', ['-t'])
      if (!test.ok) {
        throw new Error(`nginx -t failed: ${test.stderr || test.stdout}`)
      }
      const reload = await runCapture('systemctl', ['reload', 'nginx'])
      if (!reload.ok) {
        const alt = await runCapture('nginx', ['-s', 'reload'])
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
  beforeServiceStart?: () => void | Promise<void>
}): InstallBrowserRunner {
  const host = createLiveInstallBrowserHost(opts)
  if (opts?.beforeServiceStart) host.prepareServicePort = opts.beforeServiceStart
  return (input) => runInstallBrowser(input, host)
}
