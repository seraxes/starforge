/**
 * Linux installer update rules (I5).
 *
 * From the install directory (`install.sh update`):
 * 1. Resolve the version from `stable`'s package.json, pack that `@seraxes/core`
 *    version, extract, and require the unpacked version to match — before any stop.
 * 2. If that download / version check fails, do not stop the running service —
 *    the site stays up.
 * 3. After download succeeds: unpack into `<targetDir>.release` (instance
 *    allowlist copied in; media/ not copied), run npm ci → modules:sync or
 *    pinned reinstall → build there while the service still
 *    serves the live tree. Stop only after build exits 0, then db:migrate, then exchange the
 *    code paths into the live directory (aside to `.previous`), re-apply
 *    ownership, and start. Progress done is written only when the loopback
 *    install check reports that build's id and the compiled allowlist ids.
 *    A failed build leaves the live tree alone and
 *    removes `.release`. A failed switch renames the failed live names to
 *    `<target>.failed`, puts `.previous` back, and starts. The next apply
 *    replaces that one `.failed` tree.
 *
 * Does not git pull or git clone. Does not change /etc/starforge/starforge.env or media/.
 * Does not replace the three secrets. Does not create a second owner. Does not run seed.
 * There is no rollback command. A failed switch renames `.previous` back into place.
 *
 * Planners plus injectable staged-update runners — no systemd / npm in tests.
 */

import {
  cpSync,
  existsSync,
  mkdirSync,
  renameSync,
  rmSync,
} from 'node:fs'
import path from 'node:path'

import type { InstallIdentity } from '../../src/core/health/install-identity.ts'
import {
  INSTALL_IDENTITY_DID_NOT_RUN,
  confirmInstallIdentity,
  installIdentityGateRequired,
  loadInstallIdentityForGate,
  noteInstallOutcome,
  type InstallIdentityConfirm,
  type InstallOutcomeProgress,
} from './install-health.mts'
import { CORE_PACKAGE_NAME } from './pack-core-package.mts'
import {
  pinnedCorePackageArg,
} from './install-core-version.mts'
import {
  DEFAULT_ENV_FILE_PATH,
  DEFAULT_NPM_AUTH_FILE_PATH,
  GITHUB_PACKAGES_REGISTRY,
  STARFORGE_SERVICE_USER,
  assertArgvHasNoSecrets,
  buildUnpackSteps,
  parseEnvFile,
  planCoreUnpack,
  planEnvWrite,
  readSecretsFromEnvValues,
  unpackStepsUseGitClone,
  type InstallResult,
  type InstallSecrets,
  type StarforgeEnvValues,
} from './install-core.mts'
import { SYSTEMD_UNIT_NAME } from './install-service.mts'
import {
  ANOTHER_UPDATE_RUNNING,
  acquireUpdateLock,
  acquireUpdateLockExclusiveCreate,
  acquireUpdateLockFlock,
  updateLockPath,
  withInstallUpdateLock,
} from './install-update-lock.mts'
import {
  loadEnvForNpm,
  loadEnvForNpmFromFiles,
  readNpmTokenFromFile,
} from './install-env.mts'
import {
  applyCoreUnpack,
  type PinnedPack,
} from './install-unpack.mts'

export {
  assertUnpackedCoreVersion,
  pinnedCorePackageArg,
  resolveCoreVersionToPack,
  resolveStableCoreVersionToPack,
} from './install-core-version.mts'

export {
  CORE_PACKAGE_NAME,
  DEFAULT_ENV_FILE_PATH,
  DEFAULT_NPM_AUTH_FILE_PATH,
  GITHUB_PACKAGES_REGISTRY,
  STARFORGE_SERVICE_USER,
  SYSTEMD_UNIT_NAME,
  ANOTHER_UPDATE_RUNNING,
  acquireUpdateLock,
  acquireUpdateLockExclusiveCreate,
  acquireUpdateLockFlock,
  updateLockPath,
  withInstallUpdateLock,
  loadEnvForNpm,
  loadEnvForNpmFromFiles,
  readNpmTokenFromFile,
}

export const MEDIA_DIR_NAME = 'media'

/** Sibling staging tree: `<targetDir>.release`. */
export const RELEASE_DIR_SUFFIX = '.release'
/** Last asided live tree an operator can copy back by hand: `<targetDir>.previous`. */
export const PREVIOUS_DIR_SUFFIX = '.previous'
/**
 * Failed live names kept for diagnosis after a switch fails: `<targetDir>.failed`.
 * One tree. The next apply replaces it.
 */
export const FAILED_DIR_SUFFIX = '.failed'

/**
 * Paths moved live ↔ `.previous` ↔ `.release` during the post-build switch.
 * media/ and .starforge/ stay in the live directory.
 * starforge.modules.json stays too, unless the caller sets `includeAllowlist`.
 * next.config.ts moves with Core so transpilePackages stays current.
 */
export const UPDATE_EXCHANGE_NAMES = [
  'src',
  'scripts',
  'packages',
  'public',
  'package.json',
  'npm-shrinkwrap.json',
  'node_modules',
  '.next',
  'next.config.ts',
] as const

export type UpdateExchangeName = (typeof UPDATE_EXCHANGE_NAMES)[number]

export type UpdatePhase =
  | 'download-core'
  | 'unpack-core'
  | 'npm-ci'
  | 'reinstall-pinned'
  | 'modules-sync'
  | 'db-migrate'
  | 'build'
  | 'stop-service'
  | 'exchange'
  | 'start-service'

export type UpdateStep = {
  phase: UpdatePhase
  kind: string
  args: string[]
}

export type DownloadGateDecision =
  | {
      downloadOk: false
      stopService: false
      continueUpdate: false
      leavesSiteUp: true
      detail: string
    }
  | {
      downloadOk: true
      /** Stop happens only after the release build; download success leaves the site up. */
      stopService: false
      continueUpdate: true
      leavesSiteUp: true
      detail: string
    }

export type UpdatePreservationPlan = {
  touchesEnvFile: false
  touchesMedia: false
  replacesSecrets: false
  createsOwner: false
  runsSeed: false
  hasRollbackCommand: false
  usesGit: false
  envAction: 'skip'
  keptSecrets: InstallSecrets
  mediaDirName: typeof MEDIA_DIR_NAME
}

export type UpdatePostDownloadPlan = {
  orderedPhases: readonly UpdatePhase[]
  npmCiUser: typeof STARFORGE_SERVICE_USER
  moduleSource: 'registry'
  migrateCommand: 'db:migrate'
  buildCommand: 'build'
  serviceUnit: typeof SYSTEMD_UNIT_NAME
  createsOwner: false
  runsSeed: false
  hasRollbackCommand: false
}

const POST_DOWNLOAD_PHASES: readonly UpdatePhase[] = [
  'unpack-core',
  'npm-ci',
  'modules-sync',
  'build',
  'stop-service',
  'db-migrate',
  'exchange',
  'start-service',
] as const

const POST_DOWNLOAD_PHASES_NO_SYNC: readonly UpdatePhase[] = [
  'unpack-core',
  'npm-ci',
  'reinstall-pinned',
  'build',
  'stop-service',
  'db-migrate',
  'exchange',
  'start-service',
] as const

export function releaseDirForTarget(targetDir: string): string {
  return `${targetDir}${RELEASE_DIR_SUFFIX}`
}

export function previousDirForTarget(targetDir: string): string {
  return `${targetDir}${PREVIOUS_DIR_SUFFIX}`
}

export function failedDirForTarget(targetDir: string): string {
  return `${targetDir}${FAILED_DIR_SUFFIX}`
}

/**
 * A numeric exit or a signal is a real command failure. Retry the next
 * launcher only when this one never started (no status and no signal).
 * A killed build must not be started again on `nice` / `sudo`.
 */
export function decideServiceSpawn(result: {
  status: number | null
  signal?: string | null
}): { kind: 'ok' } | { kind: 'fail'; detail: string } | { kind: 'retry' } {
  if (result.signal) {
    return { kind: 'fail', detail: `killed by ${result.signal}` }
  }
  if (result.status === 0) return { kind: 'ok' }
  if (result.status !== null) {
    return { kind: 'fail', detail: `exit ${result.status}` }
  }
  return { kind: 'retry' }
}

/**
 * Full ordered update plan. Download (pinned version + verify) is always first —
 * before any stop. Unpack / ci / sync / migrate / build run in `.release` while
 * the service stays up; stop → exchange → start come only after build.
 * Settings → Modules Core Update passes `includeModulesSync: false`.
 */
export function planUpdateSteps(opts: {
  packageName?: string
  targetDir: string
  extractDir: string
  tarballPath?: string
  serviceUnit?: string
  /**
   * `install.sh update` keeps optional packs in sync (default true).
   * Settings → Modules `core-update` skips `modules:sync` (false).
   */
  includeModulesSync?: boolean
  /**
   * Version from `stable`'s package.json. When set, npm pack uses
   * `@seraxes/core@<version>` and a verify-unpacked-version step runs before stop.
   */
  stableVersion?: string
} = { targetDir: '.', extractDir: '/tmp/starforge-update-extract' }): UpdateStep[] {
  const packageName = opts.packageName ?? CORE_PACKAGE_NAME
  const unit = opts.serviceUnit ?? SYSTEMD_UNIT_NAME
  const includeModulesSync = opts.includeModulesSync !== false
  const unpack = planCoreUnpack(packageName)
  const tarballPath = opts.tarballPath ?? path.join('/tmp', 'starforge-core-update.tgz')
  const releaseDir = releaseDirForTarget(opts.targetDir)
  const unpackSteps = buildUnpackSteps({
    tarballPath,
    targetDir: releaseDir,
    extractDir: opts.extractDir,
  })
  const packArg = opts.stableVersion
    ? pinnedCorePackageArg(packageName, opts.stableVersion)
    : packageName

  const steps: UpdateStep[] = [
    {
      phase: 'download-core',
      kind: unpack.method,
      args: ['npm', 'pack', packArg, `--registry=${unpack.registry}`],
    },
  ]
  if (opts.stableVersion) {
    steps.push({
      phase: 'download-core',
      kind: 'verify-unpacked-version',
      args: [opts.stableVersion],
    })
  }

  for (const step of unpackSteps) {
    steps.push({
      phase: 'unpack-core',
      kind: step.kind,
      args: step.args,
    })
  }

  steps.push({
    phase: 'npm-ci',
    kind: 'npm-ci',
    args: ['npm', 'ci'],
  })
  if (includeModulesSync) {
    steps.push({
      phase: 'modules-sync',
      kind: 'npm-run',
      args: ['npm', 'run', 'modules:sync'],
    })
  } else {
    // Versions come from the preserved allowlist at unpack time, not from the catalog.
    steps.push({
      phase: 'reinstall-pinned',
      kind: 'npm-install-exact',
      args: ['npm', 'install', '--save-exact', '--no-audit', '--no-fund'],
    })
  }
  steps.push(
    {
      phase: 'build',
      kind: 'npm-run',
      args: ['npm', 'run', 'build'],
    },
    {
      phase: 'stop-service',
      kind: 'systemctl-stop',
      args: ['systemctl', 'stop', unit],
    },
    {
      phase: 'db-migrate',
      kind: 'npm-run',
      args: ['npm', 'run', 'db:migrate'],
    },
    {
      phase: 'exchange',
      kind: 'exchange-release',
      args: [releaseDir, opts.targetDir, previousDirForTarget(opts.targetDir)],
    },
    {
      phase: 'start-service',
      kind: 'systemctl-start',
      args: ['systemctl', 'start', unit],
    },
  )

  return steps
}

/**
 * Settings → Modules Core Update: same as `install.sh update` but no
 * `modules:sync` of optional packs, and no allowlist write.
 * When `stableVersion` is set, npm pack args use `@seraxes/core@<version>`.
 */
export function planModulesCoreUpdateSteps(opts: {
  packageName?: string
  targetDir: string
  extractDir: string
  tarballPath?: string
  serviceUnit?: string
  /** Stable Core version — npm pack uses `@seraxes/core@<version>`. */
  stableVersion?: string
} = { targetDir: '.', extractDir: '/tmp/starforge-update-extract' }): UpdateStep[] {
  return planUpdateSteps({
    ...opts,
    includeModulesSync: false,
  })
}

export function planModulesCoreUpdatePostDownload(): UpdatePostDownloadPlan {
  return {
    orderedPhases: POST_DOWNLOAD_PHASES_NO_SYNC,
    npmCiUser: STARFORGE_SERVICE_USER,
    moduleSource: 'registry',
    migrateCommand: 'db:migrate',
    buildCommand: 'build',
    serviceUnit: SYSTEMD_UNIT_NAME,
    createsOwner: false,
    runsSeed: false,
    hasRollbackCommand: false,
  }
}

export function downloadComesBeforeStop(
  steps: readonly UpdateStep[],
): boolean {
  const downloadIdx = steps.findIndex((s) => s.phase === 'download-core')
  const stopIdx = steps.findIndex((s) => s.phase === 'stop-service')
  return downloadIdx >= 0 && stopIdx > downloadIdx
}

/**
 * True when the unpacked-version check is planned before stop-service.
 */
export function verifyUnpackedVersionComesBeforeStop(
  steps: readonly UpdateStep[],
): boolean {
  const verifyIdx = steps.findIndex((s) => s.kind === 'verify-unpacked-version')
  const stopIdx = steps.findIndex((s) => s.phase === 'stop-service')
  return verifyIdx >= 0 && stopIdx > verifyIdx
}

/**
 * Failed download: leave the service alone so the site stays up.
 */
export function decideAfterDownloadFailure(
  detail = 'Core package download failed — leaving the running service up',
): DownloadGateDecision {
  return {
    downloadOk: false,
    stopService: false,
    continueUpdate: false,
    leavesSiteUp: true,
    detail,
  }
}

/**
 * Successful download: stage in `.release` while the service stays up.
 * Stop happens only after migrate and build succeed.
 */
export function decideAfterDownloadSuccess(
  detail = 'Core package downloaded — building in the release directory while the service stays up',
): DownloadGateDecision {
  return {
    downloadOk: true,
    stopService: false,
    continueUpdate: true,
    leavesSiteUp: true,
    detail,
  }
}

/**
 * Seed `<targetDir>.release` with the instance allowlist, then unpack the
 * verified package with the same rules as a live update (media/ not copied;
 * starforge.modules.json written back unchanged).
 */
export function prepareReleaseDirectory(opts: {
  targetDir: string
  packageDir: string
}): { releaseDir: string; reinstall: PinnedPack[] } {
  const releaseDir = releaseDirForTarget(opts.targetDir)
  const allowlistPath = path.join(opts.targetDir, 'starforge.modules.json')
  if (!existsSync(allowlistPath)) {
    throw new Error('Refusing release prepare: instance starforge.modules.json is missing')
  }
  rmSync(releaseDir, { recursive: true, force: true })
  mkdirSync(releaseDir, { recursive: true })
  cpSync(allowlistPath, path.join(releaseDir, 'starforge.modules.json'))
  const liveNpmrc = path.join(opts.targetDir, '.npmrc')
  if (existsSync(liveNpmrc)) {
    cpSync(liveNpmrc, path.join(releaseDir, '.npmrc'))
  }
  const applied = applyCoreUnpack({
    packageDir: opts.packageDir,
    targetDir: releaseDir,
  })
  return { releaseDir, reinstall: applied.reinstall }
}

/** Core update omits the allowlist. Pack apply includes it in the same rename set. */
function namesForExchange(includeAllowlist: boolean): readonly string[] {
  if (!includeAllowlist) return UPDATE_EXCHANGE_NAMES
  return [...UPDATE_EXCHANGE_NAMES, 'starforge.modules.json']
}

/**
 * Move the listed live paths aside into `.previous`, then move the same paths
 * from `.release` into the live directory. Does not touch media/ or .starforge/.
 * Leaves `starforge.modules.json` in place unless `includeAllowlist` is set.
 * Replaces `.previous` only when a new aside is about to be written.
 * Replaces `<target>.failed` so the next apply keeps one diagnosis tree.
 */
export function exchangeReleaseIntoLive(opts: {
  targetDir: string
  releaseDir: string
  previousDir: string
  /**
   * Pack apply sets this so `starforge.modules.json` moves with `node_modules`
   * and `.next`. Core update leaves it unset.
   */
  includeAllowlist?: boolean
}): void {
  const names = namesForExchange(opts.includeAllowlist === true)
  rmSync(failedDirForTarget(opts.targetDir), { recursive: true, force: true })
  rmSync(opts.previousDir, { recursive: true, force: true })
  mkdirSync(opts.previousDir, { recursive: true })
  for (const name of names) {
    const livePath = path.join(opts.targetDir, name)
    const releasePath = path.join(opts.releaseDir, name)
    const previousPath = path.join(opts.previousDir, name)
    if (existsSync(livePath)) {
      renameSync(livePath, previousPath)
    }
    if (existsSync(releasePath)) {
      renameSync(releasePath, livePath)
    }
  }
}

/**
 * After a failed switch, rename each failed live name aside into `<target>.failed`,
 * then rename the matching `.previous` name back into place. Does not delete a
 * live path; that aside rename has to succeed first. Leaves the one `.failed`
 * tree on disk until the next apply replaces it. Not a rollback command.
 * `includeAllowlist` must match the exchange that wrote `.previous`.
 */
export function restoreLiveFromPrevious(opts: {
  targetDir: string
  previousDir: string
  /**
   * Pack apply sets this so the allowlist rolls back with the same rename set.
   * Core update leaves it unset.
   */
  includeAllowlist?: boolean
}): void {
  if (!existsSync(opts.previousDir)) return
  const names = namesForExchange(opts.includeAllowlist === true)
  const failedDir = failedDirForTarget(opts.targetDir)
  const restorations: { name: string; livePath: string; previousPath: string }[] = []
  for (const name of names) {
    const previousPath = path.join(opts.previousDir, name)
    if (!existsSync(previousPath)) continue
    restorations.push({
      name,
      livePath: path.join(opts.targetDir, name),
      previousPath,
    })
  }
  if (restorations.length === 0) return

  const willAsideLive = restorations.some((item) => existsSync(item.livePath))
  if (willAsideLive) {
    mkdirSync(failedDir, { recursive: true })
  }

  for (const item of restorations) {
    if (existsSync(item.livePath)) {
      renameSync(item.livePath, path.join(failedDir, item.name))
    }
    renameSync(item.previousPath, item.livePath)
  }
}

export type StagedUpdateRunners = {
  npmCi: (cwd: string) => void
  modulesSync?: (cwd: string) => void
  reinstallPinned?: (cwd: string, packs: readonly PinnedPack[]) => void
  migrate: (cwd: string) => void
  build: (cwd: string) => void
  stopService: () => void
  startService: () => void
  /**
   * After a failed switch the unit is already active. `systemctl start`
   * does not replace that process. Callers pass `systemctl restart`.
   */
  restartService?: () => void
  applyOwnership?: (targetDir: string) => void
  /** Override for tests; default is exchangeReleaseIntoLive. */
  exchange?: (opts: {
    targetDir: string
    releaseDir: string
    previousDir: string
  }) => void
  log?: (message: string) => void
}

/**
 * Build the new tree in `.release` while the live service stays up, then stop
 * and exchange only after build exits 0. Inject runners — no systemd / npm here.
 */
export async function runStagedCoreUpdate(opts: {
  targetDir: string
  packageDir: string
  includeModulesSync?: boolean
  /**
   * Production sets this. Done is written only when the loopback check
   * matches the build id and compiled allowlist ids from the release.
   */
  requireInstallIdentity?: boolean
  /** Test double for the loopback poll. Default polls 127.0.0.1:3000. */
  confirmIdentity?: InstallIdentityConfirm
  /** When set, done or failed is written on the install progress file. */
  progress?: InstallOutcomeProgress
  runners: StagedUpdateRunners
}): Promise<InstallResult> {
  const includeModulesSync = opts.includeModulesSync !== false
  const log = opts.runners.log ?? (() => {})
  const previousDir = previousDirForTarget(opts.targetDir)
  const identityRequired = installIdentityGateRequired(opts)
  let expectedIdentity: InstallIdentity | null = null
  let identityMatched = false

  let prepared: { releaseDir: string; reinstall: PinnedPack[] }
  try {
    prepared = prepareReleaseDirectory({
      targetDir: opts.targetDir,
      packageDir: opts.packageDir,
    })
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err)
    rmSync(releaseDirForTarget(opts.targetDir), { recursive: true, force: true })
    noteInstallOutcome(opts.progress, 'failed', detail)
    return { ok: false, detail }
  }
  const releaseDir = prepared.releaseDir

  try {
    opts.runners.npmCi(releaseDir)
    if (includeModulesSync) {
      if (!opts.runners.modulesSync) {
        throw new Error('modules:sync runner is required when includeModulesSync is true')
      }
      opts.runners.modulesSync(releaseDir)
    } else if (prepared.reinstall.length) {
      if (!opts.runners.reinstallPinned) {
        throw new Error('reinstall-pinned runner is required when pinned packs are present')
      }
      opts.runners.reinstallPinned(releaseDir, prepared.reinstall)
    } else {
      log(
        'Skipping modules:sync (core-update keeps starforge.modules.json; no pinned optional packs)',
      )
    }
    opts.runners.build(releaseDir)
    const loaded = loadInstallIdentityForGate(releaseDir, identityRequired)
    if (!loaded.ok) throw new Error(loaded.detail)
    expectedIdentity = loaded.identity
  } catch (err) {
    rmSync(releaseDir, { recursive: true, force: true })
    const detail = err instanceof Error ? err.message : String(err)
    noteInstallOutcome(opts.progress, 'failed', detail)
    return { ok: false, detail }
  }

  let serviceStopped = false
  try {
    opts.runners.stopService()
    serviceStopped = true
    opts.runners.migrate(releaseDir)
    const exchange =
      opts.runners.exchange ??
      ((args) => {
        exchangeReleaseIntoLive(args)
      })
    exchange({
      targetDir: opts.targetDir,
      releaseDir,
      previousDir,
    })
    opts.runners.applyOwnership?.(opts.targetDir)
    rmSync(releaseDir, { recursive: true, force: true })
    opts.runners.startService()
    if (expectedIdentity) {
      const confirmed = await confirmInstallIdentity(expectedIdentity, opts.confirmIdentity)
      if (!confirmed.ok) throw new Error(confirmed.detail)
      identityMatched = true
    }
    if (identityRequired && !identityMatched) {
      throw new Error(INSTALL_IDENTITY_DID_NOT_RUN)
    }
    if (identityMatched) noteInstallOutcome(opts.progress, 'done')
    return { ok: true, detail: 'Staged update exchanged into the live directory' }
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err)
    try {
      restoreLiveFromPrevious({
        targetDir: opts.targetDir,
        previousDir,
      })
      log('Switch failed — put the previous tree back into the live directory')
    } catch (restoreErr) {
      const restoreDetail =
        restoreErr instanceof Error ? restoreErr.message : String(restoreErr)
      log(`Switch restore failed: ${restoreDetail}`)
    }
    rmSync(releaseDir, { recursive: true, force: true })
    if (serviceStopped) {
      const resume = opts.runners.restartService ?? opts.runners.startService
      try {
        resume()
      } catch (startErr) {
        const startDetail =
          startErr instanceof Error ? startErr.message : String(startErr)
        log(`restart after failed switch: ${startDetail}`)
      }
    }
    noteInstallOutcome(opts.progress, 'failed', detail)
    return { ok: false, detail }
  }
}

export function planUpdatePostDownload(): UpdatePostDownloadPlan {
  return {
    orderedPhases: POST_DOWNLOAD_PHASES,
    npmCiUser: STARFORGE_SERVICE_USER,
    moduleSource: 'registry',
    migrateCommand: 'db:migrate',
    buildCommand: 'build',
    serviceUnit: SYSTEMD_UNIT_NAME,
    createsOwner: false,
    runsSeed: false,
    hasRollbackCommand: false,
  }
}

/**
 * Env file and media/ stay as they are. Secrets are not replaced.
 * No second owner, no seed, no rollback command, no git.
 */
export function planUpdatePreservation(opts: {
  envFileExists: boolean
  existingContents: string
  mediaDirExists: boolean
  /** Would-be next values — ignored when the env file already exists. */
  nextValues?: StarforgeEnvValues
}): InstallResult & { plan?: UpdatePreservationPlan } {
  if (!opts.envFileExists) {
    return {
      ok: false,
      detail: `Update requires an existing env file at ${DEFAULT_ENV_FILE_PATH}`,
    }
  }

  const existing = parseEnvFile(opts.existingContents)
  const required: StarforgeEnvValues = {
    DATABASE_URL: existing.DATABASE_URL ?? '',
    REDIS_URL: existing.REDIS_URL ?? '',
    PAYLOAD_SECRET: existing.PAYLOAD_SECRET ?? '',
    BETTER_AUTH_SECRET: existing.BETTER_AUTH_SECRET ?? '',
    SF_PAY_CREDENTIALS_KEY: existing.SF_PAY_CREDENTIALS_KEY ?? '',
    NEXT_SERVER_ACTIONS_ENCRYPTION_KEY:
      existing.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY ?? '',
    BETTER_AUTH_URL: existing.BETTER_AUTH_URL ?? '',
    NEXT_PUBLIC_APP_URL: existing.NEXT_PUBLIC_APP_URL ?? '',
    STARFORGE_TRUSTED_PROXY_HOPS: existing.STARFORGE_TRUSTED_PROXY_HOPS ?? '1',
    STARFORGE_ADMIN_EMAILS: existing.STARFORGE_ADMIN_EMAILS ?? '',
    STARFORGE_DEVELOPER_ADMIN_EMAILS:
      existing.STARFORGE_DEVELOPER_ADMIN_EMAILS ?? '',
  }

  if (
    !required.PAYLOAD_SECRET ||
    !required.BETTER_AUTH_SECRET ||
    !required.SF_PAY_CREDENTIALS_KEY
  ) {
    return {
      ok: false,
      detail: 'Existing env file is missing one or more of the three secrets',
    }
  }

  const envPlan = planEnvWrite({
    envFileExists: true,
    existingContents: opts.existingContents,
    nextValues: opts.nextValues ?? required,
  })
  if (!envPlan.ok || !envPlan.plan || envPlan.plan.action !== 'skip') {
    return {
      ok: false,
      detail: envPlan.detail || 'Update must leave the env file unchanged',
    }
  }

  if (!opts.mediaDirExists) {
    // media/ may be empty on a fresh install; still do not delete or replace it.
  }

  return {
    ok: true,
    detail: 'Env file and media/ stay unchanged; secrets are not replaced',
    plan: {
      touchesEnvFile: false,
      touchesMedia: false,
      replacesSecrets: false,
      createsOwner: false,
      runsSeed: false,
      hasRollbackCommand: false,
      usesGit: false,
      envAction: 'skip',
      keptSecrets: readSecretsFromEnvValues(envPlan.plan.existing),
      mediaDirName: MEDIA_DIR_NAME,
    },
  }
}

/**
 * True when any planned step would pull or clone via git.
 */
export function updateStepsUseGit(steps: readonly UpdateStep[]): boolean {
  if (unpackStepsUseGitClone(steps)) return true
  for (const step of steps) {
    if (step.kind === 'git-clone' || step.kind === 'git-pull') return true
    const joined = step.args.join(' ')
    if (/\bgit\s+(clone|pull)\b/i.test(joined)) return true
    if (step.args[0] === 'git') return true
  }
  return false
}

export function assertUpdateHasNoGit(
  steps: readonly UpdateStep[],
): InstallResult {
  if (updateStepsUseGit(steps)) {
    return {
      ok: false,
      detail: 'Update must not run git clone or git pull',
    }
  }
  const unpack = planCoreUnpack()
  if (unpack.gitClone) {
    return { ok: false, detail: 'Core unpack plan must not use git clone' }
  }
  return { ok: true, detail: 'Update plan has no git commands' }
}

export function assertUpdateDoesNotRunSeed(
  steps: readonly UpdateStep[],
): InstallResult {
  for (const step of steps) {
    const joined = step.args.join(' ')
    if (/\bnpm\s+run\s+seed\b/i.test(joined) || step.args.includes('seed')) {
      return { ok: false, detail: 'Update must not run npm run seed' }
    }
  }
  return { ok: true, detail: 'Update does not run seed' }
}

export function mediaPathForTarget(targetDir: string): string {
  return path.join(targetDir, MEDIA_DIR_NAME)
}

export function parseInstallUpdateArgs(argv: readonly string[]): InstallResult & {
  targetDir?: string
  envFilePath?: string
  npmAuthFilePath?: string
  corePackage?: string
  /** Settings → Modules core-update: skip modules:sync of optional packs. */
  includeModulesSync?: boolean
} {
  const secretArgv = assertArgvHasNoSecrets(argv)
  if (!secretArgv.ok) return { ok: false, detail: secretArgv.detail }

  const out: {
    targetDir?: string
    envFilePath?: string
    npmAuthFilePath?: string
    corePackage?: string
    includeModulesSync?: boolean
  } = {
    includeModulesSync: true,
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--no-modules-sync') {
      out.includeModulesSync = false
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
    const npmAuthFilePath = take('npm-auth-file')
    if (npmAuthFilePath !== undefined) {
      out.npmAuthFilePath = npmAuthFilePath
      continue
    }
    const corePackage = take('core-package')
    if (corePackage !== undefined) {
      out.corePackage = corePackage
      continue
    }
    if (arg.startsWith('-')) {
      return { ok: false, detail: `Unknown flag: ${arg}` }
    }
  }

  return { ok: true, detail: 'Args parsed', ...out }
}
