/**
 * Linux installer core download / npm ci / env rules (I2).
 *
 * Pure checks and planners: callers inject download, extract, and npm runners.
 * Does not run the module wizard, migrate, seed, build, systemd, or nginx.
 * Does not git clone. Consent stays inside @seraxes/core — not a second download.
 */

import { randomBytes } from 'node:crypto'
import path from 'node:path'

export { CORE_PACKAGE_NAME } from './pack-core-package.mts'

export const GITHUB_PACKAGES_REGISTRY = 'https://npm.pkg.github.com'
export const STARFORGE_SERVICE_USER = 'starforge'
/** Same shell as the systemd unit. No login. */
export const SERVICE_USER_LOGIN_SHELL = '/usr/sbin/nologin'
export const SERVICE_USER_HOME = '/var/lib/starforge'

/**
 * `useradd` for the service account. npm ci runs as this user, so the
 * account has to exist before that step. The service step still calls this;
 * useradd is a no-op when the account is already there only if the caller
 * checks `id` first.
 */
export function serviceUserAddArgs(): string[] {
  return [
    '--system',
    '--home-dir',
    SERVICE_USER_HOME,
    '--create-home',
    '--shell',
    SERVICE_USER_LOGIN_SHELL,
    STARFORGE_SERVICE_USER,
  ]
}

/**
 * npm and Next need the directory search bit. A host unit UMask of 0117
 * creates mode 660 directories, and Node then cannot enter `node_modules`.
 * Call this before any install spawn so children create 755 directories.
 */
export function ensureInstallerUmask(): number {
  return process.umask(0o022)
}
export const SERVICE_OWNER = `${STARFORGE_SERVICE_USER}:${STARFORGE_SERVICE_USER}`

/**
 * Directories the app writes. Create them with `install -d -o starforge`
 * so the owner is starforge even when the installer is root.
 * npm ci then creates package folders inside `node_modules` as that user.
 */
export const SERVICE_USER_DIR_NAMES = [
  'media',
  'data',
  'node_modules',
  '.next',
  '.starforge',
  '.npm',
] as const

export function serviceUserDirs(targetDir: string): string[] {
  return SERVICE_USER_DIR_NAMES.map((name) => path.join(targetDir, name))
}

/** `chown -R starforge:starforge <dir>` so unpacked files are not left owned by root. */
export function serviceTreeChownArgs(dir: string): string[] {
  return ['-R', SERVICE_OWNER, dir]
}

/** `install -d -o starforge -g starforge -m 755 <dir>` */
export function serviceUserMkdirArgs(dir: string): string[] {
  return ['-d', '-o', STARFORGE_SERVICE_USER, '-g', STARFORGE_SERVICE_USER, '-m', '755', dir]
}

/**
 * After unpack: the whole install tree is starforge-owned.
 * Locked rule: `.cursor/rules/sf-install-tree-ownership.mdc` and
 * `docs/project-context/docs/decisions/2026-12-09-install-tree-starforge-owned.md`.
 * Do not reintroduce root-owned src/scripts/packages/public.
 */
export function serviceUserTreePlans(targetDir: string): { command: string; args: string[] }[] {
  return [
    { command: 'chown', args: serviceTreeChownArgs(targetDir) },
    ...serviceUserDirs(targetDir).map((dir) => ({
      command: 'install',
      args: serviceUserMkdirArgs(dir),
    })),
  ]
}

/**
 * Start npm / build as starforge via runuser, then sudo.
 * Do not spawn them from the root process: that creates root-owned
 * `node_modules` entries, and the starforge retry cannot mkdir inside them.
 * The sudo plan is only for when runuser itself cannot be executed.
 */
export function serviceUserExecPlans(
  command: string,
  args: string[],
): { command: string; args: string[] }[] {
  return [
    {
      command: 'runuser',
      args: ['-u', STARFORGE_SERVICE_USER, '--', command, ...args],
    },
    {
      command: 'sudo',
      args: [
        '-u',
        STARFORGE_SERVICE_USER,
        '--preserve-env=NODE_AUTH_TOKEN,HOME,npm_config_cache',
        '--',
        command,
        ...args,
      ],
    },
  ]
}

/**
 * Owner signup registers its own `server-only` hook. Do not `--require` a
 * CommonJS preload: under this package that file runs as ESM and `require`
 * throws before the script starts.
 */
export function ownerSignupArgv(): { command: string; args: string[] } {
  return {
    command: process.execPath,
    args: ['node_modules/tsx/dist/cli.mjs', 'scripts/install-create-owner.mts'],
  }
}

/**
 * reset-admin worker registers its own `server-only` hook (same as create-owner).
 */
export function ownerResetAdminArgv(): { command: string; args: string[] } {
  return {
    command: process.execPath,
    args: ['node_modules/tsx/dist/cli.mjs', 'scripts/install-reset-admin.mts'],
  }
}

/**
 * npm steps drop from root to starforge. HOME must not stay /root, or the
 * cache and logs are written where that user cannot go.
 */
export function serviceUserRuntimeEnv(
  base: NodeJS.ProcessEnv,
  homeDir: string,
): NodeJS.ProcessEnv {
  const home = homeDir.trim()
  if (!home) return { ...base }
  return {
    ...base,
    HOME: home,
    npm_config_cache: path.join(home, '.npm'),
  }
}
/** Previous live path. Copied to `<install>/.env` only when that file is missing. */
export const LEGACY_ENV_FILE_PATH = '/etc/starforge/starforge.env'
export const ENV_FILE_BASENAME = '.env'
/** Live env file: `<install>/.env`. */
export function defaultEnvFilePath(installDir: string = process.cwd()): string {
  return path.join(path.resolve(installDir), ENV_FILE_BASENAME)
}
/** @deprecated Use defaultEnvFilePath(installDir). Kept for call sites that still import the name. */
export const DEFAULT_ENV_FILE_PATH = defaultEnvFilePath()
/** Root-only file holding the GitHub Packages token for npm (not a process arg). */
export const DEFAULT_NPM_AUTH_FILE_PATH = '/etc/starforge/npm-token'
export const ENV_FILE_MODE = 0o600
export const NPM_AUTH_FILE_MODE = 0o600
export const MIN_SIGNING_SECRET_LENGTH = 32
export const TRUSTED_PROXY_HOPS = '1'

/**
 * Keys written into `<install>/.env` — nothing else.
 * NEXT_SERVER_ACTIONS_ENCRYPTION_KEY is generated once and then preserved.
 * NEXT_DEPLOYMENT_ID is not a key: a deployment id mismatch forces a full navigation.
 */
export const STARFORGE_ENV_KEYS = [
  'DATABASE_URL',
  'REDIS_URL',
  'PAYLOAD_SECRET',
  'BETTER_AUTH_SECRET',
  'SF_PAY_CREDENTIALS_KEY',
  'NEXT_SERVER_ACTIONS_ENCRYPTION_KEY',
  'BETTER_AUTH_URL',
  'NEXT_PUBLIC_APP_URL',
  'STARFORGE_TRUSTED_PROXY_HOPS',
  'STARFORGE_ADMIN_EMAILS',
  'STARFORGE_DEVELOPER_ADMIN_EMAILS',
] as const

export type StarforgeEnvKey = (typeof STARFORGE_ENV_KEYS)[number]

/**
 * Must never appear in starforge.env.
 * NODE_AUTH_TOKEN stays in the root-only npm auth file; owner password is never persisted here.
 */
export const FORBIDDEN_STARFORGE_ENV_KEYS = [
  'NODE_AUTH_TOKEN',
  'GITHUB_TOKEN',
  'OWNER_PASSWORD',
  'STARFORGE_OWNER_PASSWORD',
  'PASSWORD',
] as const

/** Explicitly left unset by the installer (I2). */
export const UNSET_INSTALL_ENV_KEYS = [
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_USER',
  'SMTP_PASS',
  'SMTP_SECURE',
  'RESEND_API_KEY',
  'S3_ENDPOINT',
  'S3_BUCKET',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'FACEBOOK_CLIENT_ID',
  'FACEBOOK_CLIENT_SECRET',
  'APPLE_CLIENT_ID',
  'APPLE_TEAM_ID',
  'APPLE_KEY_ID',
  'APPLE_PRIVATE_KEY',
  'STARFORGE_ENV_EDITOR',
  'STARFORGE_ALLOW_PRODUCTION_SEED',
  'STARFORGE_CONTENT_CACHE',
] as const

export type InstallResult = {
  ok: boolean
  detail: string
}

export type InstallSecrets = {
  payloadSecret: string
  betterAuthSecret: string
  payCredentialsKey: string
  /** Stable Next server-actions key. Generated once, then preserved. */
  serverActionsEncryptionKey: string
}

export type StarforgeEnvValues = {
  DATABASE_URL: string
  REDIS_URL: string
  PAYLOAD_SECRET: string
  BETTER_AUTH_SECRET: string
  SF_PAY_CREDENTIALS_KEY: string
  NEXT_SERVER_ACTIONS_ENCRYPTION_KEY: string
  BETTER_AUTH_URL: string
  NEXT_PUBLIC_APP_URL: string
  STARFORGE_TRUSTED_PROXY_HOPS: string
  STARFORGE_ADMIN_EMAILS: string
  STARFORGE_DEVELOPER_ADMIN_EMAILS: string
}

export type EnvWritePlan =
  | { action: 'write'; values: StarforgeEnvValues; mode: typeof ENV_FILE_MODE }
  | { action: 'skip'; reason: string; existing: StarforgeEnvValues }

export type CoreUnpackPlan = {
  method: 'npm-pack-extract'
  packageName: string
  registry: string
  /** Always false — the server never clones this repository. */
  gitClone: false
  /** Consent is inside the core package; no separate download. */
  separateConsentDownload: false
}

export type NpmCiGate = InstallResult & {
  user: string
}

const PLACEHOLDER_EXACT = new Set([
  'dev-only-change-me-to-a-long-random-string',
  'dev-only-better-auth-secret-change-me',
  'dev-only-payments-credentials-key',
])

export function isPlaceholderSecret(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return false
  if (PLACEHOLDER_EXACT.has(trimmed)) return true
  const lower = trimmed.toLowerCase()
  return lower.includes('dev-only') || lower.includes('change-me')
}

export function generateInstallSecret(byteLength = 32): string {
  return randomBytes(byteLength).toString('base64url')
}

export function assertSecretsValid(secrets: InstallSecrets): InstallResult {
  const { payloadSecret, betterAuthSecret, payCredentialsKey } = secrets
  if (!payloadSecret.trim()) {
    return { ok: false, detail: 'PAYLOAD_SECRET must not be empty' }
  }
  if (!betterAuthSecret.trim()) {
    return { ok: false, detail: 'BETTER_AUTH_SECRET must not be empty' }
  }
  if (!payCredentialsKey.trim()) {
    return { ok: false, detail: 'SF_PAY_CREDENTIALS_KEY must not be empty' }
  }
  if (payloadSecret.length < MIN_SIGNING_SECRET_LENGTH) {
    return {
      ok: false,
      detail: `PAYLOAD_SECRET must be at least ${MIN_SIGNING_SECRET_LENGTH} characters`,
    }
  }
  if (betterAuthSecret.length < MIN_SIGNING_SECRET_LENGTH) {
    return {
      ok: false,
      detail: `BETTER_AUTH_SECRET must be at least ${MIN_SIGNING_SECRET_LENGTH} characters`,
    }
  }
  if (isPlaceholderSecret(payloadSecret)) {
    return { ok: false, detail: 'PAYLOAD_SECRET looks like a placeholder' }
  }
  if (isPlaceholderSecret(betterAuthSecret)) {
    return { ok: false, detail: 'BETTER_AUTH_SECRET looks like a placeholder' }
  }
  if (isPlaceholderSecret(payCredentialsKey)) {
    return { ok: false, detail: 'SF_PAY_CREDENTIALS_KEY looks like a placeholder' }
  }
  if (
    payloadSecret === betterAuthSecret ||
    payloadSecret === payCredentialsKey ||
    betterAuthSecret === payCredentialsKey
  ) {
    return { ok: false, detail: 'The three secrets must differ from each other' }
  }
  const serverActionsEncryptionKey = secrets.serverActionsEncryptionKey ?? ''
  if (!serverActionsEncryptionKey.trim()) {
    return { ok: false, detail: 'NEXT_SERVER_ACTIONS_ENCRYPTION_KEY must not be empty' }
  }
  if (serverActionsEncryptionKey.length < MIN_SIGNING_SECRET_LENGTH) {
    return {
      ok: false,
      detail: `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY must be at least ${MIN_SIGNING_SECRET_LENGTH} characters`,
    }
  }
  if (isPlaceholderSecret(serverActionsEncryptionKey)) {
    return { ok: false, detail: 'NEXT_SERVER_ACTIONS_ENCRYPTION_KEY looks like a placeholder' }
  }
  if (
    serverActionsEncryptionKey === payloadSecret ||
    serverActionsEncryptionKey === betterAuthSecret ||
    serverActionsEncryptionKey === payCredentialsKey
  ) {
    return {
      ok: false,
      detail: 'NEXT_SERVER_ACTIONS_ENCRYPTION_KEY must differ from the other secrets',
    }
  }
  return { ok: true, detail: 'Secrets are distinct, long enough, and not placeholders' }
}

/**
 * A deployment id mismatch makes Next replace the document with a full navigation.
 * The installer must not write one.
 */
export function assertNoDeploymentId(keys: Iterable<string>): InstallResult {
  const found: string[] = []
  for (const key of keys) {
    const upper = key.trim().toUpperCase()
    if (!upper) continue
    if (upper === 'NEXT_DEPLOYMENT_ID' || upper === 'DEPLOYMENT_ID') {
      found.push(key.trim())
    }
  }
  if (found.length > 0) {
    return {
      ok: false,
      detail: `Installer must not set a deployment id (${found.join(', ')}); a mismatch forces a full navigation`,
    }
  }
  return { ok: true, detail: 'No deployment id' }
}

export function normalizeSiteUrl(raw: string): InstallResult & { url?: string } {
  const trimmed = raw.trim().replace(/\/+$/, '')
  if (!trimmed) {
    return { ok: false, detail: 'Site URL is required' }
  }
  if (!/^https:\/\//i.test(trimmed)) {
    return { ok: false, detail: `Site URL must be https:// (got ${trimmed})` }
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:') {
      return { ok: false, detail: `Site URL must be https:// (got ${trimmed})` }
    }
    // Token / password must not ride in the URL.
    if (parsed.username || parsed.password) {
      return {
        ok: false,
        detail: 'Site URL must not embed credentials (token/password are not part of a URL)',
      }
    }
  } catch {
    return { ok: false, detail: `Site URL is not a valid URL (${trimmed})` }
  }
  return { ok: true, detail: 'Site URL ok', url: trimmed }
}

export function assertEnvKeysAllowed(
  keys: Iterable<string>,
): InstallResult & { forbidden?: string[] } {
  const forbidden: string[] = []
  const forbid = new Set(
    FORBIDDEN_STARFORGE_ENV_KEYS.map((k) => k.toUpperCase()),
  )
  for (const key of keys) {
    const upper = key.trim().toUpperCase()
    if (!upper) continue
    if (forbid.has(upper)) {
      forbidden.push(key.trim())
      continue
    }
    // Catch password-ish keys even if not in the fixed list.
    if (upper.includes('PASSWORD') || upper === 'NODE_AUTH_TOKEN') {
      forbidden.push(key.trim())
    }
  }
  if (forbidden.length > 0) {
    return {
      ok: false,
      detail: `starforge.env must not store ${forbidden.join(', ')}`,
      forbidden,
    }
  }
  return { ok: true, detail: 'Env keys are allowed' }
}

export function assertNoForbiddenEnvEntries(
  values: Record<string, string>,
): InstallResult {
  return assertEnvKeysAllowed(Object.keys(values))
}

export function planCoreUnpack(packageName = '@seraxes/core'): CoreUnpackPlan {
  return {
    method: 'npm-pack-extract',
    packageName,
    registry: GITHUB_PACKAGES_REGISTRY,
    gitClone: false,
    separateConsentDownload: false,
  }
}

/**
 * Steps to unpack an npm-pack tarball into targetDir.
 * Never includes git clone.
 */
export function buildUnpackSteps(opts: {
  tarballPath: string
  targetDir: string
  extractDir: string
}): { kind: string; args: string[] }[] {
  const pkgDir = path.join(opts.extractDir, 'package')
  return [
    { kind: 'mkdir', args: [opts.extractDir] },
    { kind: 'tar-extract', args: [opts.tarballPath, opts.extractDir] },
    { kind: 'copy-tree', args: [pkgDir, opts.targetDir] },
  ]
}

export function unpackStepsUseGitClone(
  steps: readonly { kind: string; args: string[] }[],
): boolean {
  for (const step of steps) {
    if (step.kind === 'git-clone') return true
    if (step.kind === 'exec') {
      const joined = step.args.join(' ')
      if (/\bgit\s+clone\b/i.test(joined)) return true
    }
  }
  return false
}

/**
 * npm ci must run as the starforge service user — never as root.
 * The installer process may be root; the npm step itself must drop privileges.
 */
export function assertNpmCiUser(user: string): NpmCiGate {
  const trimmed = user.trim()
  if (!trimmed || trimmed === 'root' || trimmed === '0') {
    return {
      ok: false,
      user: trimmed || '(empty)',
      detail: 'npm ci must run as starforge, not root',
    }
  }
  if (trimmed !== STARFORGE_SERVICE_USER) {
    return {
      ok: false,
      user: trimmed,
      detail: `npm ci must run as ${STARFORGE_SERVICE_USER} (got ${trimmed})`,
    }
  }
  return {
    ok: true,
    user: trimmed,
    detail: `npm ci will run as ${STARFORGE_SERVICE_USER}`,
  }
}

export function parseEnvFile(contents: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim()
    let value = line.slice(eq + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    out[key] = value
  }
  return out
}

export function formatEnvFile(values: StarforgeEnvValues): string {
  const keyCheck = assertEnvKeysAllowed(Object.keys(values))
  if (!keyCheck.ok) {
    throw new Error(keyCheck.detail)
  }
  const deployment = assertNoDeploymentId(Object.keys(values))
  if (!deployment.ok) {
    throw new Error(deployment.detail)
  }
  const lines: string[] = [
    '# Starforge production env — written by the Linux installer (I2).',
    '# Do not put NODE_AUTH_TOKEN or the owner password in this file.',
    '',
  ]
  for (const key of STARFORGE_ENV_KEYS) {
    lines.push(`${key}=${values[key]}`)
  }
  lines.push('')
  return lines.join('\n')
}

export function buildStarforgeEnvValues(input: {
  databaseUrl: string
  redisUrl: string
  siteUrl: string
  ownerEmail: string
  secrets: InstallSecrets
}): InstallResult & { values?: StarforgeEnvValues } {
  const site = normalizeSiteUrl(input.siteUrl)
  if (!site.ok || !site.url) return { ok: false, detail: site.detail }

  const databaseUrl = input.databaseUrl.trim()
  if (!databaseUrl) {
    return { ok: false, detail: 'DATABASE_URL is required' }
  }
  const redisUrl = input.redisUrl.trim()
  if (!redisUrl) {
    return { ok: false, detail: 'REDIS_URL is required' }
  }
  const ownerEmail = input.ownerEmail.trim()
  if (!ownerEmail || !ownerEmail.includes('@')) {
    return { ok: false, detail: 'Owner email is required' }
  }

  const secretCheck = assertSecretsValid(input.secrets)
  if (!secretCheck.ok) return { ok: false, detail: secretCheck.detail }

  const values: StarforgeEnvValues = {
    DATABASE_URL: databaseUrl,
    REDIS_URL: redisUrl,
    PAYLOAD_SECRET: input.secrets.payloadSecret,
    BETTER_AUTH_SECRET: input.secrets.betterAuthSecret,
    SF_PAY_CREDENTIALS_KEY: input.secrets.payCredentialsKey,
    NEXT_SERVER_ACTIONS_ENCRYPTION_KEY: input.secrets.serverActionsEncryptionKey,
    BETTER_AUTH_URL: site.url,
    NEXT_PUBLIC_APP_URL: site.url,
    STARFORGE_TRUSTED_PROXY_HOPS: TRUSTED_PROXY_HOPS,
    STARFORGE_ADMIN_EMAILS: ownerEmail,
    STARFORGE_DEVELOPER_ADMIN_EMAILS: ownerEmail,
  }

  const forbidden = assertNoForbiddenEnvEntries(values)
  if (!forbidden.ok) return { ok: false, detail: forbidden.detail }

  return { ok: true, detail: 'Env values ready', values }
}

/**
 * First run writes the env file. A second run leaves it unchanged, including
 * NEXT_SERVER_ACTIONS_ENCRYPTION_KEY when that line is already set.
 * A missing encryption key is filled by planServerActionsKeyFill, not by replacing
 * the other secrets here.
 */
export function planEnvWrite(opts: {
  envFileExists: boolean
  existingContents?: string
  nextValues: StarforgeEnvValues
}): InstallResult & { plan?: EnvWritePlan } {
  const forbiddenNext = assertNoForbiddenEnvEntries(opts.nextValues)
  if (!forbiddenNext.ok) {
    return { ok: false, detail: forbiddenNext.detail }
  }
  const deploymentNext = assertNoDeploymentId(Object.keys(opts.nextValues))
  if (!deploymentNext.ok) {
    return { ok: false, detail: deploymentNext.detail }
  }

  if (opts.envFileExists) {
    const existing = parseEnvFile(opts.existingContents ?? '')
    const forbiddenExisting = assertEnvKeysAllowed(Object.keys(existing))
    if (!forbiddenExisting.ok) {
      return { ok: false, detail: forbiddenExisting.detail }
    }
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
      STARFORGE_TRUSTED_PROXY_HOPS:
        existing.STARFORGE_TRUSTED_PROXY_HOPS ?? TRUSTED_PROXY_HOPS,
      STARFORGE_ADMIN_EMAILS: existing.STARFORGE_ADMIN_EMAILS ?? '',
      STARFORGE_DEVELOPER_ADMIN_EMAILS:
        existing.STARFORGE_DEVELOPER_ADMIN_EMAILS ?? '',
    }
    return {
      ok: true,
      detail: 'Env file already exists — leaving secrets and file unchanged',
      plan: {
        action: 'skip',
        reason: 'env file already exists',
        existing: required,
      },
    }
  }

  return {
    ok: true,
    detail: 'Env file will be written once',
    plan: {
      action: 'write',
      values: opts.nextValues,
      mode: ENV_FILE_MODE,
    },
  }
}

export function readSecretsFromEnvValues(values: StarforgeEnvValues): InstallSecrets {
  return {
    payloadSecret: values.PAYLOAD_SECRET,
    betterAuthSecret: values.BETTER_AUTH_SECRET,
    payCredentialsKey: values.SF_PAY_CREDENTIALS_KEY,
    serverActionsEncryptionKey: values.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY ?? '',
  }
}

/**
 * Add NEXT_SERVER_ACTIONS_ENCRYPTION_KEY once. When the line is already set,
 * the file bytes stay as they are (same preservation as the other secrets).
 * Does not rewrite DATABASE_URL or the three signing secrets.
 */
export function planServerActionsKeyFill(opts: {
  existingContents: string
  generatedKey: string
  payloadSecret: string
  betterAuthSecret: string
  payCredentialsKey: string
}): InstallResult & { contents?: string; filled: boolean } {
  const existingKey = (parseEnvFile(opts.existingContents).NEXT_SERVER_ACTIONS_ENCRYPTION_KEY ?? '').trim()
  if (existingKey) {
    return {
      ok: true,
      detail: 'NEXT_SERVER_ACTIONS_ENCRYPTION_KEY already set',
      contents: opts.existingContents,
      filled: false,
    }
  }
  const generatedKey = opts.generatedKey.trim()
  const distinct = assertSecretsValid({
    payloadSecret: opts.payloadSecret,
    betterAuthSecret: opts.betterAuthSecret,
    payCredentialsKey: opts.payCredentialsKey,
    serverActionsEncryptionKey: generatedKey,
  })
  if (!distinct.ok) return { ok: false, detail: distinct.detail, filled: false }

  const line = `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=${generatedKey}`
  let contents: string
  if (/^NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=/m.test(opts.existingContents)) {
    contents = opts.existingContents.replace(
      /^NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=.*$/m,
      line,
    )
  } else {
    const trimmed = opts.existingContents.replace(/\s*$/, '')
    contents = `${trimmed}\n${line}\n`
  }
  return {
    ok: true,
    detail: 'NEXT_SERVER_ACTIONS_ENCRYPTION_KEY will be written once',
    contents,
    filled: true,
  }
}

/**
 * Reject argv shapes that would put the GitHub token or owner password on the process command line.
 */
export function assertArgvHasNoSecrets(argv: readonly string[]): InstallResult {
  for (const arg of argv) {
    const lower = arg.toLowerCase()
    if (
      lower.startsWith('--token') ||
      lower.startsWith('--node-auth-token') ||
      lower.startsWith('--github-token') ||
      lower.startsWith('--password') ||
      lower.startsWith('--owner-password')
    ) {
      return {
        ok: false,
        detail:
          'NODE_AUTH_TOKEN and the owner password are not process arguments (use the npm auth file / interactive prompt)',
      }
    }
  }
  return { ok: true, detail: 'Argv has no token/password flags' }
}

export function parseInstallCoreArgs(argv: readonly string[]): InstallResult & {
  siteUrl?: string
  databaseUrl?: string
  redisUrl?: string
  ownerEmail?: string
  targetDir?: string
  envFilePath?: string
  npmAuthFilePath?: string
  corePackage?: string
} {
  const secretArgv = assertArgvHasNoSecrets(argv)
  if (!secretArgv.ok) return { ok: false, detail: secretArgv.detail }

  const out: {
    siteUrl?: string
    databaseUrl?: string
    redisUrl?: string
    ownerEmail?: string
    targetDir?: string
    envFilePath?: string
    npmAuthFilePath?: string
    corePackage?: string
  } = {}

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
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

    const siteUrl = take('site-url')
    if (siteUrl !== undefined) {
      out.siteUrl = siteUrl
      continue
    }
    const databaseUrl = take('database-url')
    if (databaseUrl !== undefined) {
      out.databaseUrl = databaseUrl
      continue
    }
    const redisUrl = take('redis-url')
    if (redisUrl !== undefined) {
      out.redisUrl = redisUrl
      continue
    }
    const ownerEmail = take('owner-email')
    if (ownerEmail !== undefined) {
      out.ownerEmail = ownerEmail
      continue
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
