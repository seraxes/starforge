/**
 * Linux installer update rules (I5).
 *
 * From the install directory (`install.sh update`):
 * 1. Download the new @seraxes/core package first.
 * 2. If that download fails, do not stop the running service — the site stays up.
 * 3. Only after download succeeds: stop the service, unpack over the app directory,
 *    npm ci as starforge, modules:sync, db:migrate, npm run build, start the service.
 *
 * Does not git pull or git clone. Does not change /etc/starforge/starforge.env or media/.
 * Does not replace the three secrets. Does not create a second owner. Does not run seed.
 * There is no rollback command — restoring the previous package is manual.
 *
 * Pure planners — callers inject download / systemd / npm runners.
 */

import path from 'node:path'

import { CORE_PACKAGE_NAME } from './pack-core-package.mts'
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

export {
  CORE_PACKAGE_NAME,
  DEFAULT_ENV_FILE_PATH,
  DEFAULT_NPM_AUTH_FILE_PATH,
  GITHUB_PACKAGES_REGISTRY,
  STARFORGE_SERVICE_USER,
  SYSTEMD_UNIT_NAME,
}

export const MEDIA_DIR_NAME = 'media'

export type UpdatePhase =
  | 'download-core'
  | 'stop-service'
  | 'unpack-core'
  | 'npm-ci'
  | 'modules-sync'
  | 'db-migrate'
  | 'build'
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
      stopService: true
      continueUpdate: true
      leavesSiteUp: false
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
  'stop-service',
  'unpack-core',
  'npm-ci',
  'modules-sync',
  'db-migrate',
  'build',
  'start-service',
] as const

const POST_DOWNLOAD_PHASES_NO_SYNC: readonly UpdatePhase[] = [
  'stop-service',
  'unpack-core',
  'npm-ci',
  'db-migrate',
  'build',
  'start-service',
] as const

/**
 * Full ordered update plan. Download is always first — before any stop.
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
} = { targetDir: '.', extractDir: '/tmp/starforge-update-extract' }): UpdateStep[] {
  const packageName = opts.packageName ?? CORE_PACKAGE_NAME
  const unit = opts.serviceUnit ?? SYSTEMD_UNIT_NAME
  const includeModulesSync = opts.includeModulesSync !== false
  const unpack = planCoreUnpack(packageName)
  const tarballPath = opts.tarballPath ?? path.join('/tmp', 'starforge-core-update.tgz')
  const unpackSteps = buildUnpackSteps({
    tarballPath,
    targetDir: opts.targetDir,
    extractDir: opts.extractDir,
  })

  const steps: UpdateStep[] = [
    {
      phase: 'download-core',
      kind: unpack.method,
      args: ['npm', 'pack', packageName, `--registry=${unpack.registry}`],
    },
    {
      phase: 'stop-service',
      kind: 'systemctl-stop',
      args: ['systemctl', 'stop', unit],
    },
  ]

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
  }
  steps.push(
    {
      phase: 'db-migrate',
      kind: 'npm-run',
      args: ['npm', 'run', 'db:migrate'],
    },
    {
      phase: 'build',
      kind: 'npm-run',
      args: ['npm', 'run', 'build'],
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
 */
export function planModulesCoreUpdateSteps(opts: {
  packageName?: string
  targetDir: string
  extractDir: string
  tarballPath?: string
  serviceUnit?: string
  /** Stable Core version — recorded on the plan; pack uses npm pack of that name. */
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
 * Successful download: proceed to stop → unpack → ci → sync → migrate → build → start.
 */
export function decideAfterDownloadSuccess(
  detail = 'Core package downloaded — stopping the service to apply the update',
): DownloadGateDecision {
  return {
    downloadOk: true,
    stopService: true,
    continueUpdate: true,
    leavesSiteUp: false,
    detail,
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
