/**
 * Linux installer configure step CLI (I3).
 *
 * After a passing core step (I2):
 * 1. Module wizard for optional modules only (default pack locked).
 * 2. modules:sync with STARFORGE_MODULE_SOURCE=registry (Consent stays file:).
 * 3. Export /etc/starforge/starforge.env for db:migrate, starter, and build.
 * 4. npm run starter — default logo, welcome page, and primary menu. Not the demo seed.
 * 5. Create the owner through Better Auth signUpEmail with STARFORGE_SEEDING=1.
 *
 * Does not run npm run seed. Does not set STARFORGE_ALLOW_PRODUCTION_SEED.
 * Does not install systemd or nginx (I4). Does not write install.sh update.
 *
 * Usage:
 *   npx tsx scripts/install-configure.mts --owner-name 'Site Owner' --yes
 *   bash install.sh   # thin wrapper: preflight → core → this script → service
 */

import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { createInterface } from 'node:readline'

import {
  DEFAULT_ENV_FILE_PATH,
  DEFAULT_NPM_AUTH_FILE_PATH,
  STARFORGE_SERVICE_USER,
  serviceUserAddArgs,
  assertNpmCiUser,
  serviceUserExecPlans,
  serviceUserRuntimeEnv,
  serviceUserTreePlans,
  ownerSignupArgv,
  parseEnvFile,
} from './lib/install-core.mts'
import {
  DEFAULT_PACK_MODULE_IDS,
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
  parseInstallConfigureArgs,
} from './lib/install-configure.mts'
import {
  INSTALL_FORM_FIELD_ID,
  buildInstallFormFields,
  listInstallFormCheckboxModuleIds,
  requireInstallFormField,
} from './lib/install-form.mts'

function fail(message: string): never {
  console.error(`FAIL  install-configure: ${message}`)
  process.exit(1)
}

function log(message: string): void {
  console.log(`install-configure: ${message}`)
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
  if (process.platform === 'win32' || serviceTreePreparedFor === targetDir) return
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

function runAsStarforge(
  command: string,
  args: string[],
  opts: { cwd: string; env: NodeJS.ProcessEnv },
): void {
  const isRoot =
    typeof process.getuid === 'function' ? process.getuid() === 0 : currentNpmUser() === 'root'
  let ids = resolveStarforgeIds()

  if (isRoot && !ids && process.platform !== 'win32') {
    runCapture('useradd', serviceUserAddArgs())
    ids = resolveStarforgeIds()
  }

  if (isRoot) {
    if (!ids) {
      fail(`Refusing to run as root (create the ${STARFORGE_SERVICE_USER} user first)`)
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
    if (process.platform === 'win32' || !ids) {
      log(`Running ${command} as ${who} (no ${STARFORGE_SERVICE_USER} drop)`)
    } else {
      fail(asStarforge.detail)
    }
  }
  const result = runCapture(command, args, { cwd: opts.cwd, env: opts.env })
  if (!result.ok) {
    fail(`${command} ${args.join(' ')} failed: ${result.stderr || result.stdout}`)
  }
}

function readCurrentModuleIds(targetDir: string): string[] {
  const allowlistPath = path.join(targetDir, 'starforge.modules.json')
  if (!existsSync(allowlistPath)) return []
  try {
    const raw = JSON.parse(readFileSync(allowlistPath, 'utf8')) as {
      modules?: unknown
    }
    if (!Array.isArray(raw.modules)) return []
    return raw.modules.filter((id): id is string => typeof id === 'string' && Boolean(id.trim()))
  } catch {
    return []
  }
}

async function promptOptionalModules(current: Set<string>): Promise<string[]> {
  log(
    'Module wizard — default pack stays on (Core, Media, Forms, Pages, Email Manager, rich editor, Consent)',
  )
  log(
    `Locked product ids: ${DEFAULT_PACK_MODULE_IDS.filter((id) => id.startsWith('product:') || id === 'cookie-settings').join(', ')}`,
  )
  console.log('\nToggle optional packs (Enter = keep default Y/n shown):\n')

  const optionalIds = listInstallFormCheckboxModuleIds(
    buildInstallFormFields({ npmAuthFileExists: true }),
  )
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const chosen: string[] = []
  try {
    for (const id of optionalIds) {
      const on = current.has(id)
      const hint = on ? 'Y/n' : 'y/N'
      const answer = (await rl.question(`  [${hint}] ${id}: `)).trim().toLowerCase()
      let enable = on
      if (answer === 'y' || answer === 'yes') enable = true
      else if (answer === 'n' || answer === 'no') enable = false
      if (enable) chosen.push(id)
    }
  } finally {
    rl.close()
  }
  return chosen
}

function writeAllowlist(targetDir: string, selectedIds: string[]): void {
  const built = buildAllowlistForSelection({ selectedIds })
  if (!built.ok || !built.allowlist) fail(built.detail)

  const syncPlan = planRegistryModuleSync({ selectedIds: built.allowlist.modules })
  if (!syncPlan.ok || !syncPlan.plan) fail(syncPlan.detail)
  log(
    `Registry plan: download ${syncPlan.plan.toDownload.map((r) => r.name).join(', ') || '(none)'}; omit ${syncPlan.plan.omitted.length}; Consent keep-file`,
  )

  const allowlistPath = path.join(targetDir, 'starforge.modules.json')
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
      'Written by the Linux installer configure step (I3). Default pack locked; optional modules from GitHub Packages.',
    flavor: built.allowlist.flavor,
    hero: built.allowlist.hero,
    presets: {
      ...(typeof existing.presets === 'object' && existing.presets
        ? (existing.presets as Record<string, unknown>)
        : {}),
      ...built.allowlist.presets,
    },
    modules: built.allowlist.modules,
    registryPackages: {
      ...(typeof existing.registryPackages === 'object' && existing.registryPackages
        ? (existing.registryPackages as Record<string, unknown>)
        : {}),
      ...built.allowlist.registryPackages,
    },
  }

  writeFileSync(allowlistPath, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  log(`Wrote ${allowlistPath} (${built.allowlist.modules.length} ids)`)
}

async function lookupOwnerEmail(
  env: NodeJS.ProcessEnv,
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
  } catch (err) {
    log(
      `Owner existence check deferred (${err instanceof Error ? err.message : 'unavailable'})`,
    )
    return null
  }
}

function createOwnerViaSignUpEmail(opts: {
  targetDir: string
  env: NodeJS.ProcessEnv
  name: string
  email: string
  password: string
}): void {
  const seedingEnv = planOwnerSignupProcessEnv(
    Object.fromEntries(
      Object.entries(opts.env).filter((entry): entry is [string, string] => entry[1] !== undefined),
    ),
  )
  const childEnv: NodeJS.ProcessEnv = {
    ...seedingEnv,
    SF_INSTALL_OWNER_NAME: opts.name,
    SF_INSTALL_OWNER_EMAIL: opts.email,
    SF_INSTALL_OWNER_PASSWORD: opts.password,
  }
  // Password is env for this one process — never argv, never starforge.env.
  const signup = ownerSignupArgv()
  runAsStarforge(signup.command, signup.args, { cwd: opts.targetDir, env: childEnv })
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  const parsed = parseInstallConfigureArgs(argv)
  if (!parsed.ok) fail(parsed.detail)

  const targetDir = path.resolve(parsed.targetDir || process.cwd())
  const envFilePath = parsed.envFilePath || DEFAULT_ENV_FILE_PATH
  const npmAuthFilePath = parsed.npmAuthFilePath || DEFAULT_NPM_AUTH_FILE_PATH

  if (!existsSync(envFilePath)) {
    fail(`Env file missing: ${envFilePath} (run the core install step first)`)
  }
  const envFileContents = readFileSync(envFilePath, 'utf8')
  const envValues = parseEnvFile(envFileContents)

  const second = planSecondConfigureRun()
  if (second.replacesSecrets || second.createsSecondOwner || second.runsSeed) {
    fail('Internal error: second-run plan must not replace secrets, seed, or create another owner')
  }

  let optionalSelected: string[]
  if (parsed.yes) {
    optionalSelected = parsed.moduleIds ?? []
    log(`Non-interactive wizard (--yes): ${optionalSelected.length} optional module(s)`)
  } else if (parsed.moduleIds) {
    optionalSelected = parsed.moduleIds
  } else if (!process.stdin.isTTY) {
    fail('stdin is not a TTY — pass --module-ids=… or --yes')
  } else {
    optionalSelected = await promptOptionalModules(new Set(readCurrentModuleIds(targetDir)))
  }

  const wizard = planWizardSelection({ optionalSelected })
  if (!wizard.ok || !wizard.selected) fail(wizard.detail)

  writeAllowlist(targetDir, wizard.selected)

  const token = readNpmTokenFromFile(npmAuthFilePath)
  const exported = planEnvExportForNpmSteps({
    envFileContents,
    processEnv: process.env,
    npmAuthToken: token || undefined,
  })
  if (!exported.ok || !exported.plan) fail(exported.detail)
  if (!exported.plan.seesDatabaseUrl || !exported.plan.seesNextPublicAppUrl) {
    fail('Migrate/build env must see DATABASE_URL and NEXT_PUBLIC_APP_URL from the env file')
  }
  if (exported.plan.createsPayloadSchema) {
    fail('Configure step must not create a payload schema')
  }
  if (exported.plan.runsSeed || exported.plan.setsAllowProductionSeed) {
    fail('Configure step must not run seed or set STARFORGE_ALLOW_PRODUCTION_SEED')
  }

  const npmEnv = exported.plan.env

  log('Running modules:sync (STARFORGE_MODULE_SOURCE=registry)')
  runAsStarforge('npm', ['run', 'modules:sync'], { cwd: targetDir, env: npmEnv })

  const migrate = planMigrateStep()
  log(`Running npm run ${migrate.command} (no payload schema create; drop leftover if present)`)
  runAsStarforge('npm', ['run', migrate.command], { cwd: targetDir, env: npmEnv })

  const starter = planBaseStarterStep()
  if (starter.runsSeed || starter.setsAllowProductionSeed || starter.replacesExistingContent) {
    fail('Base starter must not run seed, set STARFORGE_ALLOW_PRODUCTION_SEED, or replace existing content')
  }
  log(`Running npm run ${starter.command} (logo, welcome page, primary menu; not the demo seed)`)
  runAsStarforge('npm', ['run', starter.command], { cwd: targetDir, env: npmEnv })

  let ownerEmail =
    parsed.ownerEmail?.trim() ||
    envValues.STARFORGE_ADMIN_EMAILS?.split(',')[0]?.trim() ||
    ''
  let ownerName = parsed.ownerName?.trim() || ''

  const ownerFields = buildInstallFormFields({ npmAuthFileExists: true })
  const ownerPrompt = (id: string) => requireInstallFormField(ownerFields, id).terminalPrompt

  if (!ownerEmail) {
    ownerEmail = (await promptLine(ownerPrompt(INSTALL_FORM_FIELD_ID.ownerEmail))).trim()
  }
  if (!ownerName) {
    ownerName = (await promptLine(ownerPrompt(INSTALL_FORM_FIELD_ID.ownerName))).trim()
  }

  let password = ''
  let confirm = ''
  if (process.env.SF_INSTALL_OWNER_PASSWORD) {
    // Automation only — never a CLI flag; never written to starforge.env.
    password = process.env.SF_INSTALL_OWNER_PASSWORD
    confirm = process.env.SF_INSTALL_OWNER_PASSWORD_CONFIRM ?? password
  } else if (process.stdin.isTTY) {
    password = (
      await promptLine(ownerPrompt(INSTALL_FORM_FIELD_ID.ownerPassword), true)
    ).trim()
    if (password) {
      confirm = (
        await promptLine(ownerPrompt(INSTALL_FORM_FIELD_ID.confirmPassword), true)
      ).trim()
    }
  }

  const existing = await lookupOwnerEmail(npmEnv, ownerEmail)
  const ownerPlan = planOwnerSignup({
    email: ownerEmail,
    name: ownerName,
    password,
    confirmPassword: confirm,
    existingOwnerEmail: existing,
  })
  if (!ownerPlan.ok || !ownerPlan.plan) fail(ownerPlan.detail)

  if (ownerPlan.plan.action === 'skip') {
    log(`Owner already exists (${ownerPlan.plan.email}) — not creating a second owner`)
  } else {
    if (ownerPlan.plan.runsSeed || ownerPlan.plan.insertsSfUsersByHand) {
      fail('Owner must be created through signUpEmail only')
    }
    if (ownerPlan.plan.setsAllowProductionSeed || ownerPlan.plan.writesPasswordToEnvFile) {
      fail(
        'Owner signup must not set STARFORGE_ALLOW_PRODUCTION_SEED or write the password to the env file',
      )
    }
    log('Creating owner via Better Auth signUpEmail (STARFORGE_SEEDING=1 for this process only)')
    createOwnerViaSignUpEmail({
      targetDir,
      env: npmEnv,
      name: ownerPlan.plan.name,
      email: ownerPlan.plan.email,
      password: ownerPlan.plan.password,
    })
    if (ownerPlan.printPasswordOnce) {
      console.log('')
      console.log('Generated owner password (shown once):')
      console.log(ownerPlan.plan.password)
      console.log('')
    }
    log(`Owner created: ${ownerPlan.plan.email}`)
  }

  const build = planBuildStep()
  log(`Running npm run ${build.command} (NEXT_PUBLIC_APP_URL from env file)`)
  runAsStarforge('npm', ['run', build.command], { cwd: targetDir, env: npmEnv })

  log('Configure step finished (systemd / nginx follow in the service step).')
  return 0
}

const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('install-configure.mts') ||
    process.argv[1].endsWith('install-configure.ts') ||
    process.argv[1].includes('install-configure'))

if (isDirectRun) {
  main().then(
    (code) => process.exit(code),
    (err) => {
      console.error(err)
      process.exit(1)
    },
  )
}
