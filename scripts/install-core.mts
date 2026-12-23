/**
 * Linux installer core step CLI (I2).
 *
 * After a passing preflight:
 * 1. Resolve `@seraxes/core` from `stable`'s package.json, pack that version
 *    (not the npm `latest` tag), extract, and require the unpacked version to
 *    match before copying onto the target.
 * 2. Unpack into the target directory (Consent is inside the package).
 * 3. Run npm ci as the starforge user (refuses root).
 * 4. Write `<install>/.env` once (mode 600); a second run leaves secrets alone.
 *
 * NODE_AUTH_TOKEN is read from a root-only file — never a process argument,
 * never a starforge.env key. Owner password is not handled here (I3).
 * Does not read `.starforge/modules-check-result.json` for the version.
 *
 * Usage:
 *   npx tsx scripts/install-core.mts --site-url https://example.com \
 *     --database-url 'postgresql://…' --redis-url 'redis://127.0.0.1:6379' \
 *     --owner-email owner@example.com
 *   bash install.sh   # thin wrapper: preflight then this script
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
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'

import {
  CORE_PACKAGE_NAME,
  defaultEnvFilePath,
  DEFAULT_NPM_AUTH_FILE_PATH,
  ENV_FILE_MODE,
  GITHUB_PACKAGES_REGISTRY,
  NPM_AUTH_FILE_MODE,
  STARFORGE_SERVICE_USER,
  assertNoForbiddenEnvEntries,
  assertNpmCiUser,
  serviceUserExecPlans,
  serviceUserRuntimeEnv,
  serviceUserTreePlans,
  buildStarforgeEnvValues,
  buildUnpackSteps,
  formatEnvFile,
  generateInstallSecret,
  parseEnvFile,
  parseInstallCoreArgs,
  planCoreUnpack,
  planEnvWrite,
  planServerActionsKeyFill,
  unpackStepsUseGitClone,
  type InstallSecrets,
  type StarforgeEnvValues,
} from './lib/install-core.mts'
import { guardEnvFile } from './lib/env-file-guard.mts'
import {
  INSTALL_FORM_FIELD_ID,
  buildInstallFormFields,
  requireInstallFormField,
} from './lib/install-form.mts'
import {
  assertUnpackedCoreVersion,
  pinnedCorePackageArg,
  resolveStableCoreVersionToPack,
} from './lib/install-core-version.mts'

function fail(message: string): never {
  console.error(`FAIL  install-core: ${message}`)
  process.exit(1)
}

function log(message: string): void {
  console.log(`install-core: ${message}`)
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
    // Minimal hidden prompt without depending on external packages.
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
  // Allow either bare token or NODE_AUTH_TOKEN=…
  const match = raw.match(/^(?:NODE_AUTH_TOKEN|GITHUB_TOKEN)\s*=\s*(.+)$/m)
  if (match) return match[1].trim().replace(/^["']|["']$/g, '')
  // First non-comment line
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
    // Windows / non-posix: mode on writeFileSync may be ignored.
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
  // Do not overwrite an existing .npmrc from the unpacked package if present —
  // only ensure registry auth form when missing auth lines.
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
}): string {
  mkdirSync(opts.destDir, { recursive: true })
  const plan = planCoreUnpack(opts.packageName)
  if (plan.gitClone) {
    fail('Internal error: unpack plan requested git clone')
  }
  if (plan.separateConsentDownload) {
    fail('Internal error: unpack plan requested a separate Consent download')
  }
  const packArg = pinnedCorePackageArg(opts.packageName, opts.version)

  const npmDir = mkdtempSync(path.join(tmpdir(), 'starforge-npmrc-'))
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
      fail(
        `Failed to download ${packArg} from GitHub Packages: ${result.stderr || result.stdout}`,
      )
    }
    const lines = result.stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
    const tarballName = lines[lines.length - 1]
    if (!tarballName?.endsWith('.tgz')) {
      fail(`npm pack did not report a tarball (got: ${JSON.stringify(lines)})`)
    }
    const tarballPath = path.isAbsolute(tarballName)
      ? tarballName
      : path.join(opts.destDir, path.basename(tarballName))
    if (!existsSync(tarballPath)) {
      fail(`Downloaded tarball missing: ${tarballPath}`)
    }
    return tarballPath
  } finally {
    rmSync(npmDir, { recursive: true, force: true })
  }
}

/**
 * Extract and require package/package.json to match `expectedVersion` before copy.
 */
function unpackTarball(
  tarballPath: string,
  targetDir: string,
  expectedVersion: string,
): void {
  const extractDir = mkdtempSync(path.join(tmpdir(), 'starforge-core-extract-'))
  try {
    const steps = buildUnpackSteps({ tarballPath, targetDir, extractDir })
    if (unpackStepsUseGitClone(steps)) {
      fail('Refusing to unpack via git clone')
    }
    const tar = runCapture('tar', ['-xzf', tarballPath, '-C', extractDir])
    if (!tar.ok) {
      fail(`tar extract failed: ${tar.stderr || tar.stdout}`)
    }
    const pkgDir = path.join(extractDir, 'package')
    if (!existsSync(pkgDir)) {
      fail('npm pack layout missing package/ after extract')
    }
    const packageJsonPath = path.join(pkgDir, 'package.json')
    if (!existsSync(packageJsonPath)) {
      fail('Unpacked core package is missing package.json')
    }
    const verified = assertUnpackedCoreVersion(
      readFileSync(packageJsonPath, 'utf8'),
      expectedVersion,
    )
    if (!verified.ok) {
      fail(verified.detail)
    }
    mkdirSync(targetDir, { recursive: true })
    // Copy package contents into the install directory (overwrite files, keep media/).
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

function runNpmCiAsStarforge(cwd: string, token: string): void {
  ensureNpmrc(cwd)
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_AUTH_TOKEN: token,
    npm_config_engine_strict: 'true',
  }

  const isRoot =
    typeof process.getuid === 'function' ? process.getuid() === 0 : currentNpmUser() === 'root'
  const ids = resolveStarforgeIds()

  if (isRoot) {
    // Installer may be root; npm ci itself must drop to starforge.
    if (!ids) {
      fail(
        `npm ci refused as root (create the ${STARFORGE_SERVICE_USER} user first)`,
      )
    }
    const gate = assertNpmCiUser(STARFORGE_SERVICE_USER)
    if (!gate.ok) fail(gate.detail)

    for (const plan of serviceUserTreePlans(cwd)) {
      const prepared = runCapture(plan.command, plan.args)
      if (!prepared.ok) {
        fail(
          `${plan.command} ${cwd} as ${STARFORGE_SERVICE_USER} failed: ${prepared.stderr || prepared.stdout}`,
        )
      }
    }
    const runEnv = serviceUserRuntimeEnv(env, cwd)
    let lastDetail = ''
    for (const plan of serviceUserExecPlans('npm', ['ci'])) {
      const result = runCapture(plan.command, plan.args, { cwd, env: runEnv })
      if (result.ok) return
      lastDetail = result.stderr || result.stdout
      if (result.status !== null) {
        fail(`npm ci as ${STARFORGE_SERVICE_USER} failed: ${lastDetail}`)
      }
    }
    fail(
      `Could not start npm ci as ${STARFORGE_SERVICE_USER}: ${lastDetail || 'runuser and sudo missing'}`,
    )
  }

  // Non-root process: must already be the service user.
  const who = currentNpmUser()
  const asStarforge = assertNpmCiUser(who)
  if (!asStarforge.ok) {
    fail(asStarforge.detail)
  }
  const result = runCapture('npm', ['ci'], { cwd, env })
  if (!result.ok) {
    fail(`npm ci failed: ${result.stderr || result.stdout}`)
  }
}

function writeEnvFileOnce(opts: {
  envFilePath: string
  values: StarforgeEnvValues
}): { wrote: boolean; secrets: InstallSecrets } {
  const exists = existsSync(opts.envFilePath)
  const existingContents = exists ? readFileSync(opts.envFilePath, 'utf8') : undefined
  const planned = planEnvWrite({
    envFileExists: exists,
    existingContents,
    nextValues: opts.values,
  })
  if (!planned.ok || !planned.plan) {
    fail(planned.detail)
  }
  if (planned.plan.action === 'skip') {
    log(planned.detail)
    const fill = planServerActionsKeyFill({
      existingContents: existingContents ?? '',
      generatedKey: opts.values.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY,
      payloadSecret: planned.plan.existing.PAYLOAD_SECRET,
      betterAuthSecret: planned.plan.existing.BETTER_AUTH_SECRET,
      payCredentialsKey: planned.plan.existing.SF_PAY_CREDENTIALS_KEY,
    })
    if (!fill.ok || fill.contents === undefined) fail(fill.detail)
    if (fill.filled) {
      persistEnvFile(opts.envFilePath, fill.contents)
      log('Wrote NEXT_SERVER_ACTIONS_ENCRYPTION_KEY once; other secrets unchanged')
    }
    guardEnvFile({ envFilePath: opts.envFilePath })
    const kept = parseEnvFile(fill.contents)
    return {
      wrote: fill.filled,
      secrets: {
        payloadSecret: kept.PAYLOAD_SECRET ?? '',
        betterAuthSecret: kept.BETTER_AUTH_SECRET ?? '',
        payCredentialsKey: kept.SF_PAY_CREDENTIALS_KEY ?? '',
        serverActionsEncryptionKey: kept.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY ?? '',
      },
    }
  }

  const body = formatEnvFile(planned.plan.values)
  // Re-check forbidden keys on the serialized map.
  const parsed = parseEnvFile(body)
  const forbidden = assertNoForbiddenEnvEntries(parsed)
  if (!forbidden.ok) fail(forbidden.detail)
  persistEnvFile(opts.envFilePath, body)
  guardEnvFile({ envFilePath: opts.envFilePath })
  log(`Wrote ${opts.envFilePath} (mode ${ENV_FILE_MODE.toString(8)})`)
  return {
    wrote: true,
    secrets: {
      payloadSecret: planned.plan.values.PAYLOAD_SECRET,
      betterAuthSecret: planned.plan.values.BETTER_AUTH_SECRET,
      payCredentialsKey: planned.plan.values.SF_PAY_CREDENTIALS_KEY,
      serverActionsEncryptionKey: planned.plan.values.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY,
    },
  }
}

function persistEnvFile(envFilePath: string, body: string): void {
  mkdirSync(path.dirname(envFilePath), { recursive: true })
  writeFileSync(envFilePath, body, { encoding: 'utf8', mode: ENV_FILE_MODE })
  try {
    chmodSync(envFilePath, ENV_FILE_MODE)
  } catch {
    // Non-posix hosts may ignore mode.
  }
  // Best-effort: starforge owns the install-dir env file so Environment can write it.
  if (process.platform !== 'win32') {
    runCapture('chown', [`${STARFORGE_SERVICE_USER}:${STARFORGE_SERVICE_USER}`, envFilePath])
  }
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  const parsed = parseInstallCoreArgs(argv)
  if (!parsed.ok) {
    fail(parsed.detail)
  }

  const targetDir = path.resolve(parsed.targetDir || process.cwd())
  const envFilePath = parsed.envFilePath || defaultEnvFilePath(targetDir)
  const npmAuthFilePath = parsed.npmAuthFilePath || DEFAULT_NPM_AUTH_FILE_PATH
  const packageName = parsed.corePackage || CORE_PACKAGE_NAME

  let siteUrl = parsed.siteUrl?.trim() || ''
  let databaseUrl = parsed.databaseUrl?.trim() || ''
  let redisUrl = parsed.redisUrl?.trim() || ''
  let ownerEmail = parsed.ownerEmail?.trim() || ''

  let token = readNpmTokenFromFile(npmAuthFilePath)
  const formFields = buildInstallFormFields({ npmAuthFileExists: Boolean(token) })
  const formPrompt = (id: string) => requireInstallFormField(formFields, id).terminalPrompt

  if (!siteUrl) siteUrl = (await promptLine(formPrompt(INSTALL_FORM_FIELD_ID.siteUrl))).trim()
  if (!databaseUrl) {
    databaseUrl = (await promptLine(formPrompt(INSTALL_FORM_FIELD_ID.databaseUrl))).trim()
  }
  if (!redisUrl) redisUrl = (await promptLine(formPrompt(INSTALL_FORM_FIELD_ID.redisUrl))).trim()
  if (!ownerEmail) {
    ownerEmail = (await promptLine(formPrompt(INSTALL_FORM_FIELD_ID.ownerEmail))).trim()
  }

  if (!token) {
    const tokenField = requireInstallFormField(formFields, INSTALL_FORM_FIELD_ID.githubToken)
    token = (await promptLine(tokenField.terminalPrompt, true)).trim()
    if (!token) fail('GitHub Packages token is required to download the core package')
    writeNpmTokenFile(npmAuthFilePath, token)
    log(`Stored npm auth token in ${npmAuthFilePath} (mode ${NPM_AUTH_FILE_MODE.toString(8)}, root-only)`)
  } else {
    log(`Using npm auth token from ${npmAuthFilePath}`)
  }

  // Resolve stable version, download, verify, unpack (no git clone, not latest).
  const packDir = mkdtempSync(path.join(tmpdir(), 'starforge-core-pack-'))
  try {
    const resolved = await resolveStableCoreVersionToPack({ token })
    if (!resolved.ok || !resolved.version) {
      fail(resolved.detail)
    }
    const packArg = pinnedCorePackageArg(packageName, resolved.version)
    log(`Downloading ${packArg} (not git clone, not latest)`)
    const tarball = downloadCoreTarball({
      packageName,
      version: resolved.version,
      destDir: packDir,
      token,
    })
    log(`Unpacking into ${targetDir}`)
    unpackTarball(tarball, targetDir, resolved.version)
  } finally {
    rmSync(packDir, { recursive: true, force: true })
  }

  log(`Running npm ci as ${STARFORGE_SERVICE_USER}`)
  runNpmCiAsStarforge(targetDir, token)

  const secrets: InstallSecrets = {
    payloadSecret: generateInstallSecret(),
    betterAuthSecret: generateInstallSecret(),
    payCredentialsKey: generateInstallSecret(),
    serverActionsEncryptionKey: generateInstallSecret(),
  }
  const built = buildStarforgeEnvValues({
    databaseUrl,
    redisUrl,
    siteUrl,
    ownerEmail,
    secrets,
  })
  if (!built.ok || !built.values) {
    fail(built.detail)
  }

  writeEnvFileOnce({ envFilePath, values: built.values })
  log('Core install step finished (wizard / migrate / owner / build / systemd / nginx are later slices).')
  return 0
}

const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('install-core.mts') ||
    process.argv[1].endsWith('install-core.ts') ||
    process.argv[1].includes('install-core'))

if (isDirectRun) {
  main().then(
    (code) => process.exit(code),
    (err) => {
      console.error(err)
      process.exit(1)
    },
  )
}
