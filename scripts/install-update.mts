/**
 * Linux installer update CLI (I5).
 *
 * From the install directory:
 * 1. Download @seraxes/core first. Failed download leaves the service running.
 * 2. Only after download succeeds: stop service, unpack, npm ci as starforge,
 *    modules:sync, db:migrate, npm run build, start service.
 *
 * Does not git pull/clone. Does not change /etc/starforge/starforge.env or media/.
 * Does not replace the three secrets. Does not create a second owner. Does not run seed.
 * No rollback command.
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
  cpSync,
  mkdirSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'

import {
  modulesTaskProgressPath,
  writeModulesTaskProgress,
} from './lib/modules-task-progress.mts'

import {
  CORE_PACKAGE_NAME,
  DEFAULT_ENV_FILE_PATH,
  DEFAULT_NPM_AUTH_FILE_PATH,
  GITHUB_PACKAGES_REGISTRY,
  STARFORGE_SERVICE_USER,
  assertNpmCiUser,
  serviceUserExecPlans,
  serviceUserMkdirArgs,
  serviceUserRuntimeEnv,
  serviceUserTreePlans,
  buildUnpackSteps,
  parseEnvFile,
  planCoreUnpack,
  unpackStepsUseGitClone,
} from './lib/install-core.mts'
import {
  INSTALL_FORM_FIELD_ID,
  buildInstallFormFields,
  requireInstallFormField,
} from './lib/install-form.mts'
import {
  SYSTEMD_UNIT_NAME,
  assertUpdateDoesNotRunSeed,
  assertUpdateHasNoGit,
  decideAfterDownloadFailure,
  decideAfterDownloadSuccess,
  mediaPathForTarget,
  parseInstallUpdateArgs,
  planModulesCoreUpdatePostDownload,
  planUpdatePostDownload,
  planUpdatePreservation,
  planUpdateSteps,
} from './lib/install-update.mts'

class UpdateFailed extends Error {}

function fail(message: string): never {
  console.error(`FAIL  install-update: ${message}`)
  // Throw so a stopped service is started again in `finally`. process.exit skips it.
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
  destDir: string
  token: string
}): { ok: true; tarballPath: string } | { ok: false; detail: string } {
  mkdirSync(opts.destDir, { recursive: true })
  const plan = planCoreUnpack(opts.packageName)
  if (plan.gitClone) {
    return { ok: false, detail: 'Internal error: unpack plan requested git clone' }
  }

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
      ['pack', opts.packageName, `--pack-destination=${opts.destDir}`],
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
        detail: `Failed to download ${opts.packageName}: ${result.stderr || result.stdout}`,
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

function unpackTarball(tarballPath: string, targetDir: string): void {
  const extractDir = mkdtempSync(path.join(tmpdir(), 'starforge-update-extract-'))
  try {
    const steps = buildUnpackSteps({ tarballPath, targetDir, extractDir })
    if (unpackStepsUseGitClone(steps)) {
      fail('Refusing to unpack via git clone')
    }
    mkdirSync(targetDir, { recursive: true })
    const tar = runCapture('tar', ['-xzf', tarballPath, '-C', extractDir])
    if (!tar.ok) {
      fail(`tar extract failed: ${tar.stderr || tar.stdout}`)
    }
    const pkgDir = path.join(extractDir, 'package')
    if (!existsSync(pkgDir)) {
      fail('npm pack layout missing package/ after extract')
    }
    // Overwrite package files; media/ is not in the core package and stays.
    cpSync(pkgDir, targetDir, { recursive: true, force: true })
  } finally {
    rmSync(extractDir, { recursive: true, force: true })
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
      lastDetail = result.stderr || result.stdout
      // A real npm/build failure must not be retried. Retry only when the launcher is missing.
      if (result.status !== null) {
        fail(`${command} ${args.join(' ')} as ${STARFORGE_SERVICE_USER} failed: ${lastDetail}`)
      }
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
    fail(`${command} ${args.join(' ')} failed: ${result.stderr || result.stdout}`)
  }
}

function loadEnvForNpm(envFilePath: string, token: string): NodeJS.ProcessEnv {
  if (!existsSync(envFilePath)) {
    fail(`Env file missing: ${envFilePath}`)
  }
  const parsed = parseEnvFile(readFileSync(envFilePath, 'utf8'))
  const env: NodeJS.ProcessEnv = { ...process.env }
  for (const [key, value] of Object.entries(parsed)) {
    env[key] = value
  }
  env.NODE_AUTH_TOKEN = token
  env.STARFORGE_MODULE_SOURCE = 'registry'
  delete env.STARFORGE_SEEDING
  delete env.STARFORGE_ALLOW_PRODUCTION_SEED
  return env
}

function stopService(): void {
  if (process.platform === 'win32') {
    log(`Skipping systemctl stop ${SYSTEMD_UNIT_NAME} on Windows`)
    return
  }
  const stop = runCapture('systemctl', ['stop', SYSTEMD_UNIT_NAME])
  if (!stop.ok) {
    fail(`systemctl stop ${SYSTEMD_UNIT_NAME} failed: ${stop.stderr || stop.stdout}`)
  }
  log(`Stopped ${SYSTEMD_UNIT_NAME}`)
}

function startService(): void {
  if (process.platform === 'win32') {
    log(`Skipping systemctl start ${SYSTEMD_UNIT_NAME} on Windows`)
    return
  }
  const start = runCapture('systemctl', ['start', SYSTEMD_UNIT_NAME])
  if (!start.ok) {
    fail(`systemctl start ${SYSTEMD_UNIT_NAME} failed: ${start.stderr || start.stdout}`)
  }
  log(`Started ${SYSTEMD_UNIT_NAME}`)
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  const parsed = parseInstallUpdateArgs(argv)
  if (!parsed.ok) {
    fail(parsed.detail)
  }

  const targetDir = path.resolve(parsed.targetDir || process.cwd())
  const envFilePath = parsed.envFilePath || DEFAULT_ENV_FILE_PATH
  const npmAuthFilePath = parsed.npmAuthFilePath || DEFAULT_NPM_AUTH_FILE_PATH
  const packageName = parsed.corePackage || CORE_PACKAGE_NAME

  const includeModulesSync = parsed.includeModulesSync !== false
  const plannedSteps = planUpdateSteps({
    packageName,
    targetDir,
    extractDir: path.join(tmpdir(), 'starforge-update-plan'),
    includeModulesSync,
  })
  const noGit = assertUpdateHasNoGit(plannedSteps)
  if (!noGit.ok) fail(noGit.detail)
  const noSeed = assertUpdateDoesNotRunSeed(plannedSteps)
  if (!noSeed.ok) fail(noSeed.detail)
  if (!includeModulesSync) {
    log('Settings core-update: skipping modules:sync of optional packs')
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

  // Download first — never stop the service before this succeeds.
  ensureStateDir(targetDir)
  const packDir = mkdtempSync(path.join(tmpdir(), 'starforge-update-pack-'))
  let serviceStopped = false
  let serviceStarted = false
  try {
    log(`Downloading ${packageName} before stopping the service (not git clone)`)
    reportCoreProgress(targetDir, 'download')
    let tarballPath = ''
    try {
      const downloaded = downloadCoreTarball({
        packageName,
        destDir: packDir,
        token,
      })
      if (!downloaded.ok) {
        const gate = decideAfterDownloadFailure(downloaded.detail)
        console.error(`FAIL  install-update: ${gate.detail}`)
        log('Service was not stopped — site stays up')
        return 1
      }
      tarballPath = downloaded.tarballPath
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

    serviceStopped = true
    try {
      reportCoreProgress(targetDir, 'stop')
      stopService()
      reportCoreProgress(targetDir, 'unpack')
      log(`Unpacking into ${targetDir}`)
      unpackTarball(tarballPath, targetDir)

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

      ensureNpmrc(targetDir)
      // tar/cp (and .npmrc) ran as root — reclaim the tree and create app dirs as starforge.
      ensureServiceUserTree(targetDir)
      const npmEnv = loadEnvForNpm(envFilePath, token)

      reportCoreProgress(targetDir, 'npm-ci')
      log(`Running npm ci as ${STARFORGE_SERVICE_USER}`)
      runAsStarforge('npm', ['ci'], { cwd: targetDir, env: npmEnv })

      if (includeModulesSync) {
        log('Running modules:sync')
        runAsStarforge('npm', ['run', 'modules:sync'], {
          cwd: targetDir,
          env: npmEnv,
        })
      } else {
        log('Skipping modules:sync (core-update keeps starforge.modules.json)')
      }

      reportCoreProgress(targetDir, 'migrate')
      log('Running db:migrate')
      runAsStarforge('npm', ['run', 'db:migrate'], { cwd: targetDir, env: npmEnv })

      reportCoreProgress(targetDir, 'build')
      log('Running npm run build')
      runAsStarforge('npm', ['run', 'build'], { cwd: targetDir, env: npmEnv })

      reportCoreProgress(targetDir, 'start')
      startService()
      serviceStarted = true
      log(
        includeModulesSync
          ? 'Update finished (env and media/ unchanged; no seed; no rollback command).'
          : 'Core update finished (env, media/, and starforge.modules.json unchanged; no modules:sync; no seed).',
      )
      return 0
    } finally {
      if (serviceStopped && !serviceStarted && process.platform !== 'win32') {
        log('A step failed after the service was stopped — starting it again')
        const restart = runCapture('systemctl', ['start', SYSTEMD_UNIT_NAME])
        if (!restart.ok) {
          log(
            `systemctl start ${SYSTEMD_UNIT_NAME} failed: ${restart.stderr || restart.stdout}`,
          )
        } else {
          log(`Started ${SYSTEMD_UNIT_NAME}`)
        }
      }
    }
  } finally {
    rmSync(packDir, { recursive: true, force: true })
  }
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
