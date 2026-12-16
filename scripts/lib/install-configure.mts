/**
 * Linux installer configure step rules (I3).
 *
 * After core unpack + /etc/starforge/starforge.env (I2):
 * 1. Module wizard for optional packs only — default pack stays locked.
 * 2. modules:sync with STARFORGE_MODULE_SOURCE=registry (Consent stays file:).
 * 3. Export the env file for db:migrate, starter, and build (NEXT_PUBLIC_APP_URL at build).
 * 4. After migrate, npm run starter (logo, welcome page, primary menu) when the site is empty.
 * 5. Create the owner through Better Auth signUpEmail with STARFORGE_SEEDING=1.
 *
 * Pure planners — callers inject sync/migrate/build/starter/signup runners.
 * Does not install systemd or nginx. Does not run npm run seed.
 */

import { randomBytes } from 'node:crypto'

import {
  DEFAULT_PACK_MODULE_IDS,
  OMITTED_NPM_PACKAGE_NAMES,
} from './pack-core-package.mts'
import {
  assertArgvHasNoSecrets,
  parseEnvFile,
  type InstallResult,
} from './install-core.mts'

export { DEFAULT_PACK_MODULE_IDS }

/** Consent ships inside @seraxes/core — never a registry download. */
export const CONSENT_MODULE_ID = 'product:consent'
export const CONSENT_PACKAGE_NAME = '@seraxes/module-consent'

export const MIN_OWNER_PASSWORD_LENGTH = 8

/** Optional packs the installer wizard may toggle (P1–P16 style). */
export const INSTALLER_OPTIONAL_MODULE_IDS = [
  'product:ads',
  'product:audit',
  'product:chat',
  'product:documents',
  'product:events',
  'product:fleet',
  'product:inspection',
  'product:lexical-editor',
  'product:maps',
  'product:marketplace',
  'product:notifications',
  'product:onboarding',
  'product:payments',
  'product:profiles',
  'product:pwa',
  'product:redirects',
  'product:resources',
  'product:search',
  'product:social',
  'product:subscriptions',
  'product:support',
  'notice-bar',
] as const

export type InstallerOptionalModuleId =
  (typeof INSTALLER_OPTIONAL_MODULE_IDS)[number]

export type RegistryPackageSpec = {
  name: string
  version: string
  localPath: string
}

/**
 * Catalog of optional `@seraxes/module-*` packages for registry sync.
 * Consent is intentionally absent — it stays `file:packages/module-consent`.
 */
export const OPTIONAL_MODULE_REGISTRY_PACKAGES: Record<
  InstallerOptionalModuleId,
  RegistryPackageSpec
> = {
  'product:ads': {
    name: '@seraxes/module-ads',
    version: '0.1.0',
    localPath: 'packages/module-ads',
  },
  'product:audit': {
    name: '@seraxes/module-audit',
    version: '0.1.0',
    localPath: 'packages/module-audit',
  },
  'product:chat': {
    name: '@seraxes/module-chat',
    version: '0.1.0',
    localPath: 'packages/module-chat',
  },
  'product:documents': {
    name: '@seraxes/module-documents',
    version: '0.1.0',
    localPath: 'packages/module-documents',
  },
  'product:events': {
    name: '@seraxes/module-events',
    version: '0.1.0',
    localPath: 'packages/module-events',
  },
  'product:fleet': {
    name: '@seraxes/module-fleet',
    version: '0.3.0',
    localPath: 'packages/module-fleet',
  },
  'product:inspection': {
    name: '@seraxes/module-inspection',
    version: '0.1.0',
    localPath: 'packages/module-inspection',
  },
  'product:lexical-editor': {
    name: '@seraxes/module-lexical-editor',
    version: '0.1.0',
    localPath: 'packages/module-lexical-editor',
  },
  'product:maps': {
    name: '@seraxes/module-maps',
    version: '0.1.0',
    localPath: 'packages/module-maps',
  },
  'product:marketplace': {
    name: '@seraxes/module-marketplace',
    version: '0.1.0',
    localPath: 'packages/module-marketplace',
  },
  'product:notifications': {
    name: '@seraxes/module-notifications',
    version: '0.1.0',
    localPath: 'packages/module-notifications',
  },
  'product:onboarding': {
    name: '@seraxes/module-onboarding',
    version: '0.1.0',
    localPath: 'packages/module-onboarding',
  },
  'product:payments': {
    name: '@seraxes/module-payments',
    version: '0.1.0',
    localPath: 'packages/module-payments',
  },
  'product:profiles': {
    name: '@seraxes/module-profiles',
    version: '0.1.0',
    localPath: 'packages/module-profiles',
  },
  'product:pwa': {
    name: '@seraxes/module-pwa',
    version: '0.1.0',
    localPath: 'packages/module-pwa',
  },
  'product:redirects': {
    name: '@seraxes/module-redirects',
    version: '0.1.0',
    localPath: 'packages/module-redirects',
  },
  'product:resources': {
    name: '@seraxes/module-resources',
    version: '0.3.0',
    localPath: 'packages/module-resources',
  },
  'product:search': {
    name: '@seraxes/module-search',
    version: '0.1.0',
    localPath: 'packages/module-search',
  },
  'product:social': {
    name: '@seraxes/module-social',
    version: '0.1.0',
    localPath: 'packages/module-social',
  },
  'product:subscriptions': {
    name: '@seraxes/module-subscriptions',
    version: '0.1.0',
    localPath: 'packages/module-subscriptions',
  },
  'product:support': {
    name: '@seraxes/module-support',
    version: '0.6.0',
    localPath: 'packages/module-support',
  },
  'notice-bar': {
    name: '@seraxes/module-notice-bar',
    version: '0.1.0',
    localPath: 'packages/module-notice-bar',
  },
}

const OPTIONAL_ID_SET = new Set<string>(INSTALLER_OPTIONAL_MODULE_IDS)

export function uniqSortedIds(ids: readonly string[]): string[] {
  return [...new Set(ids.map((id) => id.trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b),
  )
}

/**
 * Merge default pack + optional picks. Refuses any attempt to drop a default-pack id.
 */
export function planWizardSelection(opts: {
  optionalSelected?: readonly string[]
  /** Ids the operator tried to deselect from the locked default pack. */
  attemptedDropDefault?: readonly string[]
  defaultPackIds?: readonly string[]
}): InstallResult & { selected?: string[]; droppedDefault?: string[] } {
  const defaultPack = opts.defaultPackIds ?? DEFAULT_PACK_MODULE_IDS
  const attempted = uniqSortedIds(opts.attemptedDropDefault ?? []).filter((id) =>
    defaultPack.includes(id as (typeof DEFAULT_PACK_MODULE_IDS)[number]),
  )
  if (attempted.length > 0) {
    return {
      ok: false,
      detail: `Default pack cannot be turned off: ${attempted.join(', ')}`,
      droppedDefault: attempted,
    }
  }

  const optional = uniqSortedIds(opts.optionalSelected ?? [])
  const unknown = optional.filter((id) => !OPTIONAL_ID_SET.has(id))
  if (unknown.length > 0) {
    return {
      ok: false,
      detail: `Unknown optional module id(s): ${unknown.join(', ')}`,
    }
  }

  const selected = uniqSortedIds([...defaultPack, ...optional])
  for (const id of defaultPack) {
    if (!selected.includes(id)) {
      return {
        ok: false,
        detail: `Default pack cannot be turned off: ${id}`,
        droppedDefault: [id],
      }
    }
  }

  return {
    ok: true,
    detail: `Wizard selection locked default pack (${defaultPack.length}) + ${optional.length} optional`,
    selected,
  }
}

export function assertDefaultPackLocked(
  selected: readonly string[],
  defaultPackIds: readonly string[] = DEFAULT_PACK_MODULE_IDS,
): InstallResult & { missing?: string[] } {
  const missing = defaultPackIds.filter((id) => !selected.includes(id))
  if (missing.length > 0) {
    return {
      ok: false,
      detail: `Default pack cannot be turned off: ${missing.join(', ')}`,
      missing,
    }
  }
  return { ok: true, detail: 'Default pack stays selected' }
}

export type RegistrySyncPlan = {
  moduleSource: 'registry'
  /** Packages npm will fetch from GitHub Packages. */
  toDownload: { id: string; name: string; version: string }[]
  /** Allowlisted but not fetched (Consent / already in core). */
  keepFile: { id: string; name: string; localPath: string }[]
  /** Registry-known optional packs left off — must not download. */
  omitted: { id: string; name: string }[]
}

/**
 * Plan registry sync: download only chosen optional packages.
 * Consent stays file: inside the core package. Off modules are omitted.
 */
export function planRegistryModuleSync(opts: {
  selectedIds: readonly string[]
  registryPackages?: Record<string, RegistryPackageSpec>
  optionalCatalog?: Record<string, RegistryPackageSpec>
}): InstallResult & { plan?: RegistrySyncPlan } {
  const lock = assertDefaultPackLocked(opts.selectedIds)
  if (!lock.ok) return { ok: false, detail: lock.detail }

  const selected = new Set(opts.selectedIds)
  const catalog = {
    ...OPTIONAL_MODULE_REGISTRY_PACKAGES,
    ...(opts.optionalCatalog ?? {}),
    ...(opts.registryPackages ?? {}),
  }

  const toDownload: RegistrySyncPlan['toDownload'] = []
  const keepFile: RegistrySyncPlan['keepFile'] = []
  const omitted: RegistrySyncPlan['omitted'] = []

  // Consent: always keep file when selected; never download.
  if (selected.has(CONSENT_MODULE_ID)) {
    keepFile.push({
      id: CONSENT_MODULE_ID,
      name: CONSENT_PACKAGE_NAME,
      localPath: 'packages/module-consent',
    })
  }

  for (const id of INSTALLER_OPTIONAL_MODULE_IDS) {
    const spec = catalog[id]
    if (!spec) continue
    if (selected.has(id)) {
      toDownload.push({ id, name: spec.name, version: spec.version })
    } else {
      omitted.push({ id, name: spec.name })
    }
  }

  // Guard: Consent must never appear in the download list.
  if (toDownload.some((row) => row.id === CONSENT_MODULE_ID || row.name === CONSENT_PACKAGE_NAME)) {
    return {
      ok: false,
      detail: 'Consent must not be downloaded from the registry (it is inside the core package)',
    }
  }

  // Guard: omitted packages must not be scheduled for download.
  const omittedNames = new Set(omitted.map((row) => row.name))
  for (const row of toDownload) {
    if (omittedNames.has(row.name)) {
      return {
        ok: false,
        detail: `Internal error: ${row.name} is both download and omitted`,
      }
    }
  }

  return {
    ok: true,
    detail: `Registry sync: download ${toDownload.length}, keep-file ${keepFile.length}, omit ${omitted.length}`,
    plan: {
      moduleSource: 'registry',
      toDownload,
      keepFile,
      omitted,
    },
  }
}

/** Whether sync should use file: for this registry row (Consent). */
export function registryPackageUsesFileSource(id: string, packageName: string): boolean {
  return id === CONSENT_MODULE_ID || packageName === CONSENT_PACKAGE_NAME
}

export type NpmStepEnvPlan = {
  env: Record<string, string>
  seesDatabaseUrl: boolean
  seesNextPublicAppUrl: boolean
  seesRedisUrl: boolean
  setsSeeding: boolean
  setsAllowProductionSeed: boolean
  runsSeed: boolean
  createsPayloadSchema: boolean
}

/**
 * Build the child-process env for migrate / build from the env file contents.
 * Does not set STARFORGE_SEEDING or STARFORGE_ALLOW_PRODUCTION_SEED.
 * Does not create a payload schema.
 */
export function planEnvExportForNpmSteps(opts: {
  envFileContents: string
  processEnv?: NodeJS.ProcessEnv
  /** NODE_AUTH_TOKEN from the root-only npm auth file (not starforge.env). */
  npmAuthToken?: string
}): InstallResult & { plan?: NpmStepEnvPlan } {
  const parsed = parseEnvFile(opts.envFileContents)
  if (!parsed.DATABASE_URL?.trim()) {
    return { ok: false, detail: 'Env file is missing DATABASE_URL' }
  }
  if (!parsed.NEXT_PUBLIC_APP_URL?.trim()) {
    return { ok: false, detail: 'Env file is missing NEXT_PUBLIC_APP_URL (required at build time)' }
  }

  const base: Record<string, string> = {}
  for (const [key, value] of Object.entries(opts.processEnv ?? {})) {
    if (value !== undefined) base[key] = value
  }
  for (const [key, value] of Object.entries(parsed)) {
    base[key] = value
  }

  // Never persist or invent these from the installer configure step.
  delete base.STARFORGE_SEEDING
  delete base.STARFORGE_ALLOW_PRODUCTION_SEED
  delete base.OWNER_PASSWORD
  delete base.STARFORGE_OWNER_PASSWORD
  delete base.PASSWORD

  if (opts.npmAuthToken?.trim()) {
    base.NODE_AUTH_TOKEN = opts.npmAuthToken.trim()
  }

  base.STARFORGE_MODULE_SOURCE = 'registry'

  return {
    ok: true,
    detail: 'Env file exported for migrate/build',
    plan: {
      env: base,
      seesDatabaseUrl: Boolean(base.DATABASE_URL?.trim()),
      seesNextPublicAppUrl: Boolean(base.NEXT_PUBLIC_APP_URL?.trim()),
      seesRedisUrl: Boolean(base.REDIS_URL?.trim()),
      setsSeeding: base.STARFORGE_SEEDING === '1',
      setsAllowProductionSeed: base.STARFORGE_ALLOW_PRODUCTION_SEED === '1',
      runsSeed: false,
      createsPayloadSchema: false,
    },
  }
}

export type MigrateStepPlan = {
  command: 'db:migrate'
  createsPayloadSchema: false
  dropsLeftoverPayloadSchema: true
  requiresEnvFile: true
}

export function planMigrateStep(): MigrateStepPlan {
  return {
    command: 'db:migrate',
    createsPayloadSchema: false,
    dropsLeftoverPayloadSchema: true,
    requiresEnvFile: true,
  }
}

/**
 * Base starter after migrate. Not the demo seed.
 * Replaces nothing when the site already has pages or a menu (the script is idempotent).
 */
export type BaseStarterStepPlan = {
  command: 'starter'
  runsSeed: false
  setsAllowProductionSeed: false
  replacesExistingContent: false
  requiresEnvFile: true
}

export function planBaseStarterStep(): BaseStarterStepPlan {
  return {
    command: 'starter',
    runsSeed: false,
    setsAllowProductionSeed: false,
    replacesExistingContent: false,
    requiresEnvFile: true,
  }
}

export type BuildStepPlan = {
  command: 'build'
  requiresNextPublicAppUrl: true
  requiresEnvFile: true
}

export function planBuildStep(): BuildStepPlan {
  return {
    command: 'build',
    requiresNextPublicAppUrl: true,
    requiresEnvFile: true,
  }
}

export function generateOwnerPassword(byteLength = 18): string {
  return randomBytes(byteLength).toString('base64url')
}

export function assertOwnerPassword(
  password: string,
  confirmPassword: string,
): InstallResult {
  if (password.length < MIN_OWNER_PASSWORD_LENGTH) {
    return {
      ok: false,
      detail: `Password must be at least ${MIN_OWNER_PASSWORD_LENGTH} characters`,
    }
  }
  if (password !== confirmPassword) {
    return { ok: false, detail: 'Passwords do not match' }
  }
  return { ok: true, detail: 'Owner password ok' }
}

export type OwnerSignupPlan =
  | {
      action: 'signup'
      email: string
      name: string
      password: string
      generatedPassword: boolean
      seedingEnv: '1'
      usesSignUpEmail: true
      runsSeed: false
      insertsSfUsersByHand: false
      setsAllowProductionSeed: false
      writesPasswordToEnvFile: false
    }
  | {
      action: 'skip'
      email: string
      reason: string
      runsSeed: false
      insertsSfUsersByHand: false
      setsAllowProductionSeed: false
      writesPasswordToEnvFile: false
    }

/**
 * Plan owner creation through Better Auth signUpEmail.
 * Blank password → generate once. Existing owner → skip (no second owner).
 */
export function planOwnerSignup(opts: {
  email: string
  name: string
  password: string
  confirmPassword?: string
  existingOwnerEmail?: string | null
}): InstallResult & { plan?: OwnerSignupPlan; printPasswordOnce?: boolean } {
  const email = opts.email.trim().toLowerCase()
  const name = opts.name.trim()
  if (!email || !email.includes('@')) {
    return { ok: false, detail: 'Owner email is required' }
  }
  if (!name) {
    return { ok: false, detail: 'Owner name is required' }
  }

  if (opts.existingOwnerEmail?.trim()) {
    return {
      ok: true,
      detail: 'Owner already exists — skipping signup (no second owner)',
      plan: {
        action: 'skip',
        email: opts.existingOwnerEmail.trim().toLowerCase(),
        reason: 'owner already exists',
        runsSeed: false,
        insertsSfUsersByHand: false,
        setsAllowProductionSeed: false,
        writesPasswordToEnvFile: false,
      },
    }
  }

  let password = opts.password
  let generatedPassword = false
  if (!password.trim()) {
    password = generateOwnerPassword()
    generatedPassword = true
  } else {
    const check = assertOwnerPassword(password, opts.confirmPassword ?? '')
    if (!check.ok) return { ok: false, detail: check.detail }
  }

  return {
    ok: true,
    detail: generatedPassword
      ? 'Owner signup planned with generated password'
      : 'Owner signup planned through signUpEmail',
    printPasswordOnce: generatedPassword,
    plan: {
      action: 'signup',
      email,
      name,
      password,
      generatedPassword,
      seedingEnv: '1',
      usesSignUpEmail: true,
      runsSeed: false,
      insertsSfUsersByHand: false,
      setsAllowProductionSeed: false,
      writesPasswordToEnvFile: false,
    },
  }
}

/**
 * Env overlay for the one signup process only.
 * Caller must not leave STARFORGE_SEEDING=1 on migrate/build/start.
 */
export function planOwnerSignupProcessEnv(
  baseEnv: Record<string, string>,
): Record<string, string> {
  const env = { ...baseEnv }
  env.STARFORGE_SEEDING = '1'
  delete env.STARFORGE_ALLOW_PRODUCTION_SEED
  return env
}

export type SecondConfigureRunPlan = {
  createsSecondOwner: false
  replacesSecrets: false
  runsSeed: false
  setsAllowProductionSeed: false
}

export function planSecondConfigureRun(): SecondConfigureRunPlan {
  return {
    createsSecondOwner: false,
    replacesSecrets: false,
    runsSeed: false,
    setsAllowProductionSeed: false,
  }
}

export function buildAllowlistForSelection(opts: {
  selectedIds: readonly string[]
  version?: string
  existingRegistry?: Record<string, RegistryPackageSpec>
}): InstallResult & {
  allowlist?: {
    flavor: string
    hero: string
    modules: string[]
    presets: Record<string, string[]>
    registryPackages: Record<string, RegistryPackageSpec>
  }
} {
  const lock = assertDefaultPackLocked(opts.selectedIds)
  if (!lock.ok) return { ok: false, detail: lock.detail }

  const optionalSelected = opts.selectedIds.filter((id) => OPTIONAL_ID_SET.has(id))
  const wizard = planWizardSelection({ optionalSelected })
  if (!wizard.ok) return { ok: false, detail: wizard.detail }

  const version = opts.version ?? '0.1.0'
  // Keep requires-closure extras (particles) from the caller; always include default pack.
  const modules = uniqSortedIds([
    ...DEFAULT_PACK_MODULE_IDS,
    ...opts.selectedIds,
  ])
  const registryPackages: Record<string, RegistryPackageSpec> = {
    ...(opts.existingRegistry ?? {}),
    [CONSENT_MODULE_ID]: {
      name: CONSENT_PACKAGE_NAME,
      version,
      localPath: 'packages/module-consent',
    },
  }

  for (const id of INSTALLER_OPTIONAL_MODULE_IDS) {
    if (!modules.includes(id)) continue
    const spec = OPTIONAL_MODULE_REGISTRY_PACKAGES[id]
    registryPackages[id] = { ...spec, version: spec.version || version }
  }

  return {
    ok: true,
    detail: `Allowlist ready (${modules.length} ids)`,
    allowlist: {
      flavor: 'custom',
      hero: 'default',
      modules,
      presets: { custom: modules },
      registryPackages,
    },
  }
}

export function parseInstallConfigureArgs(argv: readonly string[]): InstallResult & {
  ownerName?: string
  ownerEmail?: string
  moduleIds?: string[]
  yes?: boolean
  targetDir?: string
  envFilePath?: string
  npmAuthFilePath?: string
} {
  const secretArgv = assertArgvHasNoSecrets(argv)
  if (!secretArgv.ok) return { ok: false, detail: secretArgv.detail }

  const out: {
    ownerName?: string
    ownerEmail?: string
    moduleIds?: string[]
    yes?: boolean
    targetDir?: string
    envFilePath?: string
    npmAuthFilePath?: string
  } = {}

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--yes' || arg === '-y') {
      out.yes = true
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

    const ownerName = take('owner-name')
    if (ownerName !== undefined) {
      out.ownerName = ownerName
      continue
    }
    const ownerEmail = take('owner-email')
    if (ownerEmail !== undefined) {
      out.ownerEmail = ownerEmail
      continue
    }
    const moduleIds = take('module-ids')
    if (moduleIds !== undefined) {
      out.moduleIds = moduleIds
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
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
    if (arg.startsWith('-')) {
      return { ok: false, detail: `Unknown flag: ${arg}` }
    }
  }

  return { ok: true, detail: 'Args parsed', ...out }
}

/** Sanity: optional catalog names match the omitted npm package set (minus none). */
export function optionalCatalogCoversOmittedPackages(): InstallResult {
  const catalogNames = new Set(
    Object.values(OPTIONAL_MODULE_REGISTRY_PACKAGES).map((s) => s.name),
  )
  const missing = OMITTED_NPM_PACKAGE_NAMES.filter((name) => !catalogNames.has(name))
  if (missing.length > 0) {
    return {
      ok: false,
      detail: `Optional catalog missing package(s): ${missing.join(', ')}`,
    }
  }
  if (catalogNames.has(CONSENT_PACKAGE_NAME)) {
    return {
      ok: false,
      detail: 'Consent must not be in the optional registry catalog',
    }
  }
  return { ok: true, detail: 'Optional catalog covers omitted packages' }
}
