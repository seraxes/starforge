/**
 * Linux installer update CLI (I5).
 *
 * From the install directory:
 * 1. Resolve `@seraxes/core` from `stable`'s package.json, pack that version,
 *    extract, and require the unpacked version to match. Failed download or
 *    version mismatch leaves the service running.
 * 2. After that succeeds: unpack into `<install>.release` (instance allowlist
 *    kept; media/ not copied), run npm ci → modules:sync or pinned reinstall →
 *    db:migrate → build there while the service still serves the live tree.
 *    Stop only after build exits 0, exchange into the live directory (aside to
 *    `.previous`), re-apply ownership, start. A failed build leaves the live
 *    tree alone; a failed switch puts that tree back. No rollback command.
 *
 * Does not git pull/clone. Does not change `<install>/.env` or media/.
 * Does not replace the three secrets. Does not create a second owner. Does not run seed.
 * Does not read `.starforge/modules-check-result.json` for the version.
 *
 * Usage:
 *   npx tsx scripts/install-update.mts
 *   bash install.sh update
 */

import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  mkdirSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'

import { pinnedPackInstallArgs } from './lib/install-unpack.mts'
import {
  modulesTaskProgressPath,
  writeModulesTaskProgress,
} from './lib/modules-task-progress.mts'

import {
  CORE_PACKAGE_NAME,
  defaultEnvFilePath,
  DEFAULT_NPM_AUTH_FILE_PATH,
  GITHUB_PACKAGES_REGISTRY,
  STARFORGE_SERVICE_USER,
  assertNpmCiUser,
  ensureInstallerUmask,
  serviceUserExecPlans,
  serviceUserMkdirArgs,
  serviceUserRuntimeEnv,
  serviceUserTreePlans,
  buildUnpackSteps,
  planCoreUnpack,
  unpackStepsUseGitClone,
} from './lib/install-core.mts'
import { guardEnvFile } from './lib/env-file-guard.mts'
import { writeAppSystemdUnitFile } from './lib/install-service.mts'
import {
  loadEnvForNpm,
  readNpmTokenFromFile,
} from './lib/install-env.mts'
import { withInstallUpdateLock } from './lib/install-update-lock.mts'
import {
  INSTALL_FORM_FIELD_ID,
  buildInstallFormFields,
  requireInstallFormField,
} from './lib/install-form.mts'
import {
  SYSTEMD_UNIT_NAME,
  assertUnpackedCoreVersion,
  assertUpdateDoesNotRunSeed,
  assertUpdateHasNoGit,
  decideAfterDownloadFailure,
  decideAfterDownloadSuccess,
  mediaPathForTarget,
  parseInstallUpdateArgs,
  pinnedCorePackageArg,
  planModulesCoreUpdatePostDownload,
  planUpdatePostDownload,
  planUpdatePreservation,
  decideServiceSpawn,
  planUpdateSteps,
  resolveStableCoreVersionToPack,
  runStagedCoreUpdate,
} from './lib/install-update.mts'

class UpdateFailed extends Error {}

function fail(message: string): never {
  console.error(`FAIL  install-update: ${message}`)
  // Throw (do not process.exit) so lock/temp cleanup in callers still runs.
  throw new UpdateFailed(message)
}

function log(message: string): void {
  console.log(`install-update: ${message}`)
}

function reportCoreProgress(rootDir: string, key: string): void {
  try {
    writeModulesTaskProgress(rootDir, {
      target: 'core',
      action: 'core-update',
      kind: 'core',
      key,
    })
    if (process.platform !== 'win32') {
      runCapture('chown', [
        `${STARFORGE_SERVICE_USER}:${STARFORGE_SERVICE_USER}`,
        modulesTaskProgressPath(rootDir),
      ])
    }
  } catch (err) {
    log(
      `progress not written: ${err instanceof Error ? err.message : String(err)}`,
    )
  }
}

function runCapture(
  command: string,
  args: string[],
  opts: { cwd?: string; env?: NodeJS.ProcessEnv; uid?: number; gid?: number } = {},
): {
  ok: boolean
  stdout: string
  stderr: string
  status: number | null
  signal: NodeJS.Signals | null
} {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    shell: false,
    cwd: opts.cwd,
    env: opts.env ?? process.env,
    uid: opts.uid,
    gid: opts.gid,
  })
  const signal = result.signal ?? null
  if (result.error && !signal) {
    return { ok: false, stdout: '', stderr: result.error.message, status: null, signal: null }
  }
  const stdout = typeof result.stdout === 'string' ? result.stdout : ''
  const stderr = typeof result.stderr === 'string' ? result.stderr : ''
  const status = typeof result.status === 'number' ? result.status : null
  return { ok: status === 0 && !signal, stdout, stderr, status, signal }
}

async function promptLine(question: string, hide = false): Promise<string> {
  if (!process.stdin.isTTY) {
    fail(`Missing required value (${question.trim()}) and stdin is not a TTY`)
  }
  if (hide && process.stdin.isTTY) {
    process.stdout.write(question)
    return await new Promise<string>((resolve, reject) => {
      const chunks: Buffer[] = []
      const wasRaw = process.stdin.isRaw
      process.stdin.setRawMode?.(true)
      process.stdin.resume()
      const onData = (buf: Buffer) => {
        for (const byte of buf) {
          if (byte === 3) {
            cleanup()
            reject(new Error('Interrupted'))
            return
          }
          if (byte === 10 || byte === 13) {
            cleanup()
            process.stdout.write('\n')
            resolve(Buffer.concat(chunks).toString('utf8'))
            return
          }
          if (byte === 127 || byte === 8) {
            chunks.pop()
            continue
          }
          chunks.push(Buffer.from([byte]))
        }
      }
      const cleanup = () => {
        process.stdin.off('data', onData)
        process.stdin.setRawMode?.(wasRaw ?? false)
        process.stdin.pause()
      }
      process.stdin.on('data', onData)
    })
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

function ensureNpmrc(targetDir: string): void {
  const npmrcPath = path.join(targetDir, '.npmrc')
  const lines = [
    'legacy-peer-deps=true',
    `@seraxes:registry=${GITHUB_PACKAGES_REGISTRY}`,
    `//npm.pkg.github.com/:_authToken=\${NODE_AUTH_TOKEN}`,
    '',
  ]
  if (existsSync(npmrcPath)) {
    const existing = readFileSync(npmrcPath, 'utf8')
    if (
      existing.includes('npm.pkg.github.com') &&
      existing.includes('_authToken')
    ) {
      return
    }
  }
  writeFileSync(npmrcPath, lines.join('\n'), 'utf8')
}

function downloadCoreTarball(opts: {
  packageName: string
  version: string
  destDir: string
  token: string
}): { ok: true; tarballPath: string } | { ok: false; detail: string } {
  mkdirSync(opts.destDir, { recursive: true })
  const plan = planCoreUnpack(opts.packageName)
  if (plan.gitClone) {
    return { ok: false, detail: 'Internal error: unpack plan requested git clone' }
  }
  const packArg = pinnedCorePackageArg(opts.packageName, opts.version)

  const npmDir = mkdtempSync(path.join(tmpdir(), 'starforge-update-npmrc-'))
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
    const result = runCapture(
      'npm',
      ['pack', packArg, `--pack-destination=${opts.destDir}`],
      {
        cwd: npmDir,
        env: {
          ...process.env,
          NODE_AUTH_TOKEN: opts.token,
        },
      },
    )
    if (!result.ok) {
      return {
        ok: false,
        detail: `Failed to download ${packArg}: ${result.stderr || result.stdout}`,
      }
    }
    const lines = result.stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
    const tarballName = lines[lines.length - 1]
    if (!tarballName?.endsWith('.tgz')) {
      return {
        ok: false,
        detail: `npm pack did not report a tarball (got: ${JSON.stringify(lines)})`,
      }
    }
    const tarballPath = path.isAbsolute(tarballName)
      ? tarballName
      : path.join(opts.destDir, path.basename(tarballName))
    if (!existsSync(tarballPath)) {
      return { ok: false, detail: `Downloaded tarball missing: ${tarballPath}` }
    }
    return { ok: true, tarballPath }
  } finally {
    rmSync(npmDir, { recursive: true, force: true })
  }
}

/**
 * Extract the tarball and require package/package.json to match `expectedVersion`.
 * Does not touch the install directory. Caller stops the service only after this ok.
 */
function extractAndVerifyCoreTarball(opts: {
  tarballPath: string
  extractDir: string
  expectedVersion: string
}): { ok: true; packageDir: string } | { ok: false; detail: string } {
  const steps = buildUnpackSteps({
    tarballPath: opts.tarballPath,
    targetDir: '/dev/null',
    extractDir: opts.extractDir,
  })
  if (unpackStepsUseGitClone(steps)) {
    return { ok: false, detail: 'Refusing to unpack via git clone' }
  }
  mkdirSync(opts.extractDir, { recursive: true })
  const tar = runCapture('tar', ['-xzf', opts.tarballPath, '-C', opts.extractDir])
  if (!tar.ok) {
    return { ok: false, detail: `tar extract failed: ${tar.stderr || tar.stdout}` }
  }
  const packageDir = path.join(opts.extractDir, 'package')
  if (!existsSync(packageDir)) {
    return { ok: false, detail: 'npm pack layout missing package/ after extract' }
  }
  const packageJsonPath = path.join(packageDir, 'package.json')
  if (!existsSync(packageJsonPath)) {
    return { ok: false, detail: 'Unpacked core package is missing package.json' }
  }
  const verified = assertUnpackedCoreVersion(
    readFileSync(packageJsonPath, 'utf8'),
    opts.expectedVersion,
  )
  if (!verified.ok) {
    return { ok: false, detail: verified.detail }
  }
  return { ok: true, packageDir }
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

let serviceTreePreparedFor = ''

function ensureServiceUserTree(targetDir: string): void {
  if (process.platform === 'win32') return
  if (serviceTreePreparedFor === targetDir) return
  for (const plan of serviceUserTreePlans(targetDir)) {
    const result = runCapture(plan.command, plan.args)
    if (!result.ok) {
      fail(
        `${plan.command} ${targetDir} as ${STARFORGE_SERVICE_USER} failed: ${result.stderr || result.stdout}`,
      )
    }
  }
  serviceTreePreparedFor = targetDir
  log(`App directories are owned by ${STARFORGE_SERVICE_USER}`)
}

function ensureStateDir(targetDir: string): void {
  if (process.platform === 'win32') return
  const dir = path.join(targetDir, '.starforge')
  const made = runCapture('install', serviceUserMkdirArgs(dir))
  if (!made.ok) {
    log(
      `Could not create ${dir} as ${STARFORGE_SERVICE_USER}: ${made.stderr || made.stdout}`,
    )
  }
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
      fail(
        `Refusing to run as root (create the ${STARFORGE_SERVICE_USER} user first)`,
      )
    }
    const gate = assertNpmCiUser(STARFORGE_SERVICE_USER)
    if (!gate.ok) fail(gate.detail)

    ensureServiceUserTree(opts.cwd)
    const env = serviceUserRuntimeEnv(opts.env, opts.cwd)
    let lastDetail = ''
    for (const plan of serviceUserExecPlans(command, args)) {
      const result = runCapture(plan.command, plan.args, { cwd: opts.cwd, env })
      if (result.ok) return
      const output = [result.stdout, result.stderr]
        .map((part) => (typeof part === 'string' ? part.trim() : ''))
        .filter(Boolean)
        .join('\n')
      const decision = decideServiceSpawn({
        status: result.status,
        signal: result.signal,
      })
      // A real npm/build failure must not be retried. Retry only when the launcher is missing.
      if (decision.kind === 'fail') {
        fail(
          `${command} ${args.join(' ')} as ${STARFORGE_SERVICE_USER} failed: ${output || decision.detail}`,
        )
      }
      lastDetail = output || lastDetail
    }
    fail(
      `Could not start ${command} as ${STARFORGE_SERVICE_USER}: ${lastDetail || 'runuser and sudo missing'}`,
    )
  }

  const who = currentNpmUser()
  const asStarforge = assertNpmCiUser(who)
  if (!asStarforge.ok) {
    // Non-Linux / test hosts may not have the service user — still run when not root.
    log(`Running ${command} as ${who} (no ${STARFORGE_SERVICE_USER} drop)`)
  }
  const result = runCapture(command, args, { cwd: opts.cwd, env: opts.env })
  if (!result.ok) {
    fail(
      `${command} ${args.join(' ')} failed: ${[result.stdout, result.stderr]
        .map((part) => (typeof part === 'string' ? part.trim() : ''))
        .filter(Boolean)
        .join('\n')}`,
    )
  }
}

function requireNpmEnv(envFilePath: string, token: string): NodeJS.ProcessEnv {
  const loaded = loadEnvForNpm({ envFilePath, token })
  if (!loaded.ok) fail(loaded.detail)
  return loaded.env
}

function controlService(verb: 'stop' | 'start' | 'restart'): void {
  if (process.platform === 'win32') {
    log(`Skipping systemctl ${verb} ${SYSTEMD_UNIT_NAME} on Windows`)
    return
  }
  const result = runCapture('systemctl', [verb, SYSTEMD_UNIT_NAME])
  if (!result.ok) {
    fail(`systemctl ${verb} ${SYSTEMD_UNIT_NAME} failed: ${result.stderr || result.stdout}`)
  }
  const label = verb === 'stop' ? 'Stopped' : verb === 'start' ? 'Started' : 'Restarted'
  log(`${label} ${SYSTEMD_UNIT_NAME}`)
}

function stopService(): void {
  controlService('stop')
}

function refreshAppUnit(installDir: string, envFilePath: string): void {
  if (process.platform === 'win32') {
    log('Skipping systemd unit rewrite on Windows')
    return
  }
  const written = writeAppSystemdUnitFile({
    nodePath: process.execPath,
    installDir,
    envFilePath,
  })
  if (!written.ok) fail(written.detail)
  const reload = runCapture('systemctl', ['daemon-reload'])
  if (!reload.ok) {
    fail(`systemctl daemon-reload failed: ${reload.stderr || reload.stdout}`)
  }
  log(`Rewrote ${SYSTEMD_UNIT_NAME} to load ${envFilePath}`)
}

function startService(): void {
  controlService('start')
}

function restartService(): void {
  controlService('restart')
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  ensureInstallerUmask()
  const parsed = parseInstallUpdateArgs(argv)
  if (!parsed.ok) {
    fail(parsed.detail)
  }

  const targetDir = path.resolve(parsed.targetDir || process.cwd())
  const envFilePath = parsed.envFilePath || defaultEnvFilePath(targetDir)
  const npmAuthFilePath = parsed.npmAuthFilePath || DEFAULT_NPM_AUTH_FILE_PATH
  const packageName = parsed.corePackage || CORE_PACKAGE_NAME

  const includeModulesSync = parsed.includeModulesSync !== false
  if (!includeModulesSync) {
    log('Settings core-update: skipping modules:sync of optional packs')
  }

  const guarded = guardEnvFile({ envFilePath })
  if (!guarded.ok) {
    fail(guarded.detail)
  }
  if (guarded.action === 'restored') {
    log(guarded.detail)
  }
  if (!existsSync(envFilePath)) {
    fail(`Update requires existing env file: ${envFilePath}`)
  }
  const existingEnvContents = readFileSync(envFilePath, 'utf8')
  const mediaDir = mediaPathForTarget(targetDir)
  const preservation = planUpdatePreservation({
    envFileExists: true,
    existingContents: existingEnvContents,
    mediaDirExists: existsSync(mediaDir),
  })
  if (!preservation.ok || !preservation.plan) {
    fail(preservation.detail)
  }
  log(
    `Preserving env (${preservation.plan.envAction}) and ${preservation.plan.mediaDirName}/; secrets unchanged`,
  )

  let token = readNpmTokenFromFile(npmAuthFilePath)
  if (!token) {
    const tokenField = requireInstallFormField(
      buildInstallFormFields({ npmAuthFileExists: false }),
      INSTALL_FORM_FIELD_ID.githubToken,
    )
    token = (await promptLine(tokenField.terminalPrompt, true)).trim()
    if (!token) fail('GitHub Packages token is required to download the core package')
  } else {
    log(`Using npm auth token from ${npmAuthFilePath}`)
  }

  const locked = await withInstallUpdateLock({
    installDir: targetDir,
    run: async () => {
      // Resolve stable version, pack, extract, verify — never stop the service before this succeeds.
      ensureStateDir(targetDir)
      const packDir = mkdtempSync(path.join(tmpdir(), 'starforge-update-pack-'))
      const extractDir = mkdtempSync(path.join(tmpdir(), 'starforge-update-extract-'))
      try {
        reportCoreProgress(targetDir, 'download')
        let packageDir = ''
        let stableVersion = ''
        try {
          const resolved = await resolveStableCoreVersionToPack({ token })
          if (!resolved.ok || !resolved.version) {
            const gate = decideAfterDownloadFailure(resolved.detail)
            console.error(`FAIL  install-update: ${gate.detail}`)
            log('Service was not stopped — site stays up')
            return 1
          }
          stableVersion = resolved.version
          const plannedSteps = planUpdateSteps({
            packageName,
            targetDir,
            extractDir,
            includeModulesSync,
            stableVersion,
          })
          const noGit = assertUpdateHasNoGit(plannedSteps)
          if (!noGit.ok) fail(noGit.detail)
          const noSeed = assertUpdateDoesNotRunSeed(plannedSteps)
          if (!noSeed.ok) fail(noSeed.detail)

          const packArg = pinnedCorePackageArg(packageName, stableVersion)
          log(`Downloading ${packArg} before staging the release (not git clone, not latest)`)
          const downloaded = downloadCoreTarball({
            packageName,
            version: stableVersion,
            destDir: packDir,
            token,
          })
          if (!downloaded.ok) {
            const gate = decideAfterDownloadFailure(downloaded.detail)
            console.error(`FAIL  install-update: ${gate.detail}`)
            log('Service was not stopped — site stays up')
            return 1
          }
          const verified = extractAndVerifyCoreTarball({
            tarballPath: downloaded.tarballPath,
            extractDir,
            expectedVersion: stableVersion,
          })
          if (!verified.ok) {
            const gate = decideAfterDownloadFailure(verified.detail)
            console.error(`FAIL  install-update: ${gate.detail}`)
            log('Service was not stopped — site stays up')
            return 1
          }
          packageDir = verified.packageDir
          const gate = decideAfterDownloadSuccess()
          log(gate.detail)
        } catch (err) {
          const detail = err instanceof Error ? err.message : String(err)
          const gate = decideAfterDownloadFailure(detail)
          console.error(`FAIL  install-update: ${gate.detail}`)
          log('Service was not stopped — site stays up')
          return 1
        }

        const post = includeModulesSync
          ? planUpdatePostDownload()
          : planModulesCoreUpdatePostDownload()
        if (post.createsOwner || post.runsSeed || post.hasRollbackCommand) {
          fail('Internal error: update post-download plan violates I5 rules')
        }

        const envAfter = existsSync(envFilePath)
          ? readFileSync(envFilePath, 'utf8')
          : ''
        if (envAfter !== existingEnvContents) {
          fail(`${envFilePath} must not change during update`)
        }
        const secretsAfter = planUpdatePreservation({
          envFileExists: true,
          existingContents: envAfter,
          mediaDirExists: existsSync(mediaDir),
        })
        if (
          !secretsAfter.ok ||
          !secretsAfter.plan ||
          secretsAfter.plan.keptSecrets.payloadSecret !==
            preservation.plan.keptSecrets.payloadSecret ||
          secretsAfter.plan.keptSecrets.betterAuthSecret !==
            preservation.plan.keptSecrets.betterAuthSecret ||
          secretsAfter.plan.keptSecrets.payCredentialsKey !==
            preservation.plan.keptSecrets.payCredentialsKey
        ) {
          fail('The three secrets must stay the same during update')
        }
        if (
          secretsAfter.plan.keptSecrets.serverActionsEncryptionKey !==
          preservation.plan.keptSecrets.serverActionsEncryptionKey
        ) {
          fail('NEXT_SERVER_ACTIONS_ENCRYPTION_KEY must stay the same during update')
        }

        const npmEnv = requireNpmEnv(envFilePath, token)
        reportCoreProgress(targetDir, 'unpack')
        log(`Staging update in ${targetDir}.release while ${SYSTEMD_UNIT_NAME} keeps serving`)

        const staged = await runStagedCoreUpdate({
          targetDir,
          packageDir,
          includeModulesSync,
          requireInstallIdentity: true,
          progress: {
            rootDir: targetDir,
            action: 'core-update',
            target: 'core',
          },
          runners: {
            log,
            npmCi: (cwd) => {
              ensureNpmrc(cwd)
              ensureServiceUserTree(cwd)
              reportCoreProgress(targetDir, 'npm-ci')
              log(`Running npm ci as ${STARFORGE_SERVICE_USER} in ${cwd}`)
              runAsStarforge('npm', ['ci'], { cwd, env: npmEnv })
            },
            modulesSync: (cwd) => {
              log('Running modules:sync')
              runAsStarforge('npm', ['run', 'modules:sync'], { cwd, env: npmEnv })
            },
            reinstallPinned: (cwd, packs) => {
              log(
                `Skipping modules:sync. Reinstalling pinned packs at their allowlist versions: ${packs
                  .map((pack) => `${pack.name}@${pack.version}`)
                  .join(', ')}`,
              )
              runAsStarforge('npm', pinnedPackInstallArgs(packs), { cwd, env: npmEnv })
            },
            migrate: (cwd) => {
              reportCoreProgress(targetDir, 'migrate')
              log('Running db:migrate')
              runAsStarforge('npm', ['run', 'db:migrate'], { cwd, env: npmEnv })
            },
            build: (cwd) => {
              reportCoreProgress(targetDir, 'build')
              log('Running npm run build')
              runAsStarforge('npm', ['run', 'build'], { cwd, env: npmEnv })
            },
            stopService: () => {
              reportCoreProgress(targetDir, 'stop')
              stopService()
            },
            startService: () => {
              reportCoreProgress(targetDir, 'start')
              refreshAppUnit(targetDir, envFilePath)
              startService()
            },
            restartService: () => {
              reportCoreProgress(targetDir, 'start')
              refreshAppUnit(targetDir, envFilePath)
              restartService()
            },
            applyOwnership: (cwd) => {
              ensureServiceUserTree(cwd)
            },
          },
        })
        if (!staged.ok) {
          fail(staged.detail)
        }
        log(
          includeModulesSync
            ? 'Update finished (env and media/ unchanged; no seed; no rollback command).'
            : 'Core update finished (env, media/, and starforge.modules.json unchanged; pinned packs reinstalled; no modules:sync; no seed).',
        )
        return 0
      } finally {
        rmSync(packDir, { recursive: true, force: true })
        rmSync(extractDir, { recursive: true, force: true })
      }
    },
  })
  if (!locked.ok) {
    fail(locked.detail)
  }
  return locked.value
}

const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('install-update.mts') ||
    process.argv[1].endsWith('install-update.ts') ||
    process.argv[1].includes('install-update'))

if (isDirectRun) {
  main().then(
    (code) => process.exit(code),
    (err) => {
      if (!(err instanceof UpdateFailed)) console.error(err)
      process.exit(1)
    },
  )
}
