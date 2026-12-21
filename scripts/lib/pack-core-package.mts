/**
 * Helpers for the Starforge core package (C1).
 * Staging omits optional pack packages (host shims stay)
 * so a clean unpack is default-pack + Consent only.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

export const CORE_PACKAGE_NAME = '@seraxes/core'

/** Folder ids under `src/modules` / `packages/module-*` omitted from the core package. */
export const OMITTED_MODULE_FOLDER_IDS = [
  'ads',
  'audit',
  'chat',
  'documents',
  'events',
  'fleet',
  'inspection',
  'lexical-editor',
  'maps',
  'marketplace',
  'notice-bar',
  'notifications',
  'onboarding',
  'payments',
  'profiles',
  'pwa',
  'redirects',
  'resources',
  'search',
  'social',
  'subscriptions',
  'support',
] as const

/**
 * Host trees with no published `@seraxes/module-*` package.
 * These stay out of the core tarball. Installer optional packs keep their
 * thin `src/modules/<id>` shims so modules:sync can see their manifests.
 */
export const UNPUBLISHED_HOST_FOLDERS = [] as const

export const UNPUBLISHED_ALLOWLIST_IDS = [] as const

/** Kept product / particle folders that stay in the published tree. */
export const KEPT_MODULE_FOLDER_IDS = [
  'consent',
  'email-manager',
  'form',
  'forms',
  'media',
  'pages',
  'rich-editor',
] as const

/** npm package names for optional `@seraxes/module-*` (Consent stays). */
export const OMITTED_NPM_PACKAGE_NAMES = [
  '@seraxes/module-ads',
  '@seraxes/module-audit',
  '@seraxes/module-chat',
  '@seraxes/module-documents',
  '@seraxes/module-events',
  '@seraxes/module-fleet',
  '@seraxes/module-inspection',
  '@seraxes/module-lexical-editor',
  '@seraxes/module-maps',
  '@seraxes/module-marketplace',
  '@seraxes/module-notice-bar',
  '@seraxes/module-notifications',
  '@seraxes/module-onboarding',
  '@seraxes/module-payments',
  '@seraxes/module-profiles',
  '@seraxes/module-pwa',
  '@seraxes/module-redirects',
  '@seraxes/module-resources',
  '@seraxes/module-search',
  '@seraxes/module-social',
  '@seraxes/module-subscriptions',
  '@seraxes/module-support',
] as const

/**
 * Default-pack allowlist for the published core package.
 * Host builtins + Media, Forms, Pages, Email Manager, rich editor, Consent.
 */
export const DEFAULT_PACK_MODULE_IDS = [
  'platform:dashboard',
  'platform:better-auth',
  'product:layout-manager',
  'product:page-settings',
  'product:primary-nav',
  'product:font-awesome',
  'product:registration',
  'product:rich-editor',
  'product:posts',
  'product:draft-preview',
  'product:forms',
  'product:email-manager',
  'product:consent',
  'cookie-settings',
  'product:media',
  'product:pages',
  'page-content',
  'site-header',
  'logo',
  'menu',
  'locale-switcher',
  'copyright',
  'spacer',
  'social',
  'custom',
  'login',
  'account-menu',
  'form',
  'atom:analytics',
  'atom:custom-css-js',
  'atom:headroom',
] as const

export type PackageJsonLike = {
  name?: string
  version?: string
  private?: boolean
  description?: string
  dependencies?: Record<string, string>
  publishConfig?: Record<string, unknown>
  repository?: Record<string, unknown>
  [key: string]: unknown
}

export type TsconfigLike = {
  compilerOptions?: {
    paths?: Record<string, string[]>
    [key: string]: unknown
  }
  [key: string]: unknown
}

export function isOmittedModuleFolder(id: string): boolean {
  return (OMITTED_MODULE_FOLDER_IDS as readonly string[]).includes(id)
}

/** Paths bootstrap.sh requires inside the published tarball (`package/` prefix omitted). */
export const CORE_PACKAGE_INSTALLER_PATHS = [
  'install.sh',
  'scripts/install-browser.mts',
  'scripts/lib/install-browser.mts',
  'scripts/lib/install-browser-run.mts',
  'scripts/lib/install-form.mts',
] as const

/**
 * `files` entries that must be present so npm pack keeps the installer.
 * Directory entries cover every path under that directory.
 */
export function missingCorePackageFiles(files: readonly string[]): string[] {
  const listed = new Set(files)
  const missing: string[] = []
  for (const rel of CORE_PACKAGE_INSTALLER_PATHS) {
    if (listed.has(rel)) continue
    const covered = files.some((entry) => rel === entry || rel.startsWith(`${entry}/`))
    if (!covered) missing.push(rel)
  }
  return missing
}

export function slimPackageJson(
  pkg: PackageJsonLike,
  opts: { version: string },
): PackageJsonLike {
  const deps = { ...(pkg.dependencies ?? {}) }
  for (const name of OMITTED_NPM_PACKAGE_NAMES) {
    delete deps[name]
  }
  deps['@seraxes/module-consent'] = 'file:packages/module-consent'

  return {
    ...pkg,
    name: CORE_PACKAGE_NAME,
    version: opts.version,
    private: false,
    description:
      'Starforge core app — default pack (Core, Media, Forms, Pages, Email Manager, rich editor, Consent). Optional modules install separately.',
    dependencies: deps,
    files: [
      'src',
      'packages/module-consent',
      'scripts',
      'public',
      'media',
      'install.sh',
      'npm-shrinkwrap.json',
      'starforge.modules.json',
      'module-catalog.json',
      'tsconfig.json',
      'next.config.ts',
      'drizzle.config.ts',
      'eslint.config.mjs',
      'postcss.config.mjs',
      'components.json',
      '.npmrc',
      '.env.example',
      'README.md',
      'AGENTS.md',
    ],
    publishConfig: {
      registry: 'https://npm.pkg.github.com',
    },
    repository: {
      type: 'git',
      url: 'https://github.com/seraxes/starforge.git',
    },
  }
}

export function slimTsconfigPaths(tsconfig: TsconfigLike): TsconfigLike {
  const paths = { ...(tsconfig.compilerOptions?.paths ?? {}) }
  for (const key of Object.keys(paths)) {
    if (key === '@seraxes/module-consent' || key === '@seraxes/module-consent/*') continue
    if (key.startsWith('@seraxes/module-')) {
      delete paths[key]
    }
  }
  const exclude = Array.isArray(tsconfig.exclude) ? [...(tsconfig.exclude as string[])] : []
  for (const row of ['dist', '**/*.test.ts', '**/*.test.tsx', 'scripts/**/*.test.ts'] as const) {
    if (!exclude.includes(row)) exclude.push(row)
  }
  // Optional host shims import `@seraxes/module-*`. Next must not typecheck
  // them until modules:sync installs the package and generate imports the shim.
  for (const id of OMITTED_MODULE_FOLDER_IDS) {
    if ((UNPUBLISHED_HOST_FOLDERS as readonly string[]).includes(id)) continue
    const row = `src/modules/${id}/**`
    if (!exclude.includes(row)) exclude.push(row)
  }
  return withAllowImportingTsExtensions({
    ...tsconfig,
    compilerOptions: {
      ...tsconfig.compilerOptions,
      paths,
    },
    exclude,
  })
}

/**
 * Next build typechecks `scripts/*.ts`. Those files import `.mts` helpers,
 * which TypeScript refuses unless this flag is on. An older instance
 * `tsconfig.json` can lack it after Core unpack left compiler options behind.
 */
export function withAllowImportingTsExtensions(tsconfig: TsconfigLike): TsconfigLike {
  if (tsconfig.compilerOptions?.allowImportingTsExtensions === true) return tsconfig
  return {
    ...tsconfig,
    compilerOptions: {
      ...tsconfig.compilerOptions,
      allowImportingTsExtensions: true,
    },
  }
}

export function slimTranspilePackages(packages: string[]): string[] {
  return packages.filter((name) => name === '@seraxes/module-consent')
}

/**
 * Folder of an optional `@seraxes/module-*` pack. In-tree modules (Media,
 * Forms, Email Manager) return null — they have no separate package.
 */
export function optionalPackFolder(moduleId: string): string | null {
  const folder = moduleId.startsWith('product:')
    ? moduleId.slice('product:'.length)
    : moduleId
  if ((OMITTED_MODULE_FOLDER_IDS as readonly string[]).includes(folder)) return folder
  return null
}

/**
 * True when the pack source or the installed npm package can satisfy host
 * shims. A bare `package.json` with no `src/index.ts` does not count — that
 * is what a failed or stub install leaves behind.
 */
export function optionalPackPresent(root: string, folder: string): boolean {
  const name = `module-${folder}`
  return (
    optionalPackDirReady(path.join(root, 'packages', name)) ||
    optionalPackDirReady(path.join(root, 'node_modules', '@seraxes', name))
  )
}

function optionalPackDirReady(dir: string): boolean {
  if (!existsSync(path.join(dir, 'package.json'))) return false
  return existsSync(path.join(dir, 'src', 'index.ts')) || existsSync(path.join(dir, 'src', 'index.js'))
}

/**
 * Optional packs whose host shims must stay out of `next build`.
 * Core update does not replace `tsconfig.json`, so an older install still
 * typechecks every file under `src/modules/<id>` after the package moved out.
 */
export function unresolvedOptionalPackFolders(root: string): string[] {
  return OMITTED_MODULE_FOLDER_IDS.filter((folder) => !optionalPackPresent(root, folder))
}

/** Globs added so a missing pack's shims and the tests that import them are not roots. */
export function withMissingPackTypecheckExcludes(
  tsconfig: TsconfigLike,
  folders: readonly string[],
): TsconfigLike {
  if (folders.length === 0) return tsconfig
  const exclude = Array.isArray(tsconfig.exclude) ? [...(tsconfig.exclude as string[])] : []
  const add = [
    ...folders.map((folder) => `src/modules/${folder}/**`),
    '**/*.test.ts',
    '**/*.test.tsx',
    'scripts/**/*.test.ts',
  ]
  let changed = false
  for (const row of add) {
    if (!exclude.includes(row)) {
      exclude.push(row)
      changed = true
    }
  }
  if (!changed) return tsconfig
  return { ...tsconfig, exclude }
}

/**
 * Heal the instance `tsconfig.json` before `next build`.
 * Always turns on `allowImportingTsExtensions` so Core scripts can import
 * `.mts` helpers. Also excludes optional packs that are not installed.
 * Returns the folder ids that were excluded.
 */
export function applyMissingPackTypecheckExcludes(root: string): string[] {
  const folders = unresolvedOptionalPackFolders(root)
  const tsPath = path.join(root, 'tsconfig.json')
  if (!existsSync(tsPath)) return [...folders]
  const current = JSON.parse(readFileSync(tsPath, 'utf8')) as TsconfigLike
  const withFlag = withAllowImportingTsExtensions(current)
  const next =
    folders.length === 0 ? withFlag : withMissingPackTypecheckExcludes(withFlag, folders)
  if (next === current) return [...folders]
  writeFileSync(tsPath, `${JSON.stringify(next, null, 2)}\n`)
  return [...folders]
}

/**
 * Drop allowlist ids whose optional package is not installed, and ids that
 * hard-require one of those. An old core preset still names Resources and
 * Support after they moved into packages. Generating their shims fails the
 * build until the package is actually installed.
 */
export function keepModulesWhosePackIsPresent(
  root: string,
  ids: readonly string[],
  manifests: readonly { id: string; requires?: readonly string[] }[],
): { kept: string[]; skipped: string[] } {
  const byId = new Map(manifests.map((entry) => [entry.id, entry]))
  const missing = new Set<string>()
  for (const id of ids) {
    const folder = optionalPackFolder(id)
    if (folder && !optionalPackPresent(root, folder)) missing.add(id)
  }
  let grew = true
  while (grew) {
    grew = false
    for (const id of ids) {
      if (missing.has(id)) continue
      const reqs = byId.get(id)?.requires ?? []
      if (reqs.some((req) => missing.has(req))) {
        missing.add(id)
        grew = true
      }
    }
  }
  return {
    kept: ids.filter((id) => !missing.has(id)),
    skipped: ids.filter((id) => missing.has(id)),
  }
}

export function buildCoreStarforgeModulesJson(version: string): Record<string, unknown> {
  return {
    $comment:
      'Published core package allowlist — default pack only. Optional modules are not on disk; install them from GitHub Packages via modules:sync.',
    flavor: 'default',
    hero: 'default',
    presets: {
      default: [...DEFAULT_PACK_MODULE_IDS],
    },
    modules: [...DEFAULT_PACK_MODULE_IDS],
    registryPackages: {
      'product:consent': {
        name: '@seraxes/module-consent',
        version,
        localPath: 'packages/module-consent',
      },
    },
  }
}

/** Manifest-index source for the published core package (keepers only). */
export function buildCoreManifestIndexSource(): string {
  return `/**
 * Aggregated module manifests for \`npm run modules:generate\`.
 * Core package — default pack only (optional modules are not on disk).
 */

import { hostModuleManifests } from '@/core/modules/host-manifests'
import type { StarforgeModuleManifest } from '@/core/modules/define-module'

import consentManifest from './consent/manifest'
import cookieSettingsParticleManifest from './consent/particles/cookie-settings-manifest'
import emailManagerManifest from './email-manager/manifest'
import formParticleManifest from './form/manifest'
import formsManifest from './forms/manifest'
import mediaManifest from './media/manifest'
import pagesManifest from './pages/manifest'
import richEditorManifest from './rich-editor/manifest'

/** All installable manifests (host + packs). Source of truth for codegen. */
export const ALL_MODULE_MANIFESTS: StarforgeModuleManifest[] = [
  ...hostModuleManifests,
  formsManifest,
  richEditorManifest,
  emailManagerManifest,
  consentManifest,
  cookieSettingsParticleManifest,
  mediaManifest,
  pagesManifest,
  formParticleManifest,
]

export function getModuleManifest(id: string): StarforgeModuleManifest | undefined {
  return ALL_MODULE_MANIFESTS.find((entry) => entry.id === id)
}
`
}

/** Consent plus every optional pack that ships TypeScript source. */
export const REQUIRED_TRANSPILE_PACKAGES = [
  '@seraxes/module-consent',
  ...OMITTED_NPM_PACKAGE_NAMES,
] as const

function transpilePackagesSpan(source: string): { open: number; close: number } {
  const marker = 'transpilePackages:'
  const start = source.indexOf(marker)
  if (start < 0) {
    throw new Error('[pack:core] next.config.ts missing transpilePackages')
  }
  const open = source.indexOf('[', start)
  const close = source.indexOf(']', open)
  if (open < 0 || close < 0) {
    throw new Error('[pack:core] next.config.ts transpilePackages array not found')
  }
  return { open, close }
}

export function rewriteNextConfigTranspile(source: string): string {
  const { close } = transpilePackagesSpan(source)
  const start = source.indexOf('transpilePackages:')
  const names = [...REQUIRED_TRANSPILE_PACKAGES]
  const replacement = `transpilePackages: [
${names.map((name) => `    '${name}',`).join('\n')}
  `
  return `${source.slice(0, start)}${replacement}${source.slice(close)}`
}

function listedTranspilePackages(source: string): string[] {
  const { open, close } = transpilePackagesSpan(source)
  const body = source.slice(open + 1, close)
  const names: string[] = []
  const quoted = /['"](@seraxes\/module-[^'"]+)['"]/g
  let match: RegExpExecArray | null
  while ((match = quoted.exec(body))) {
    names.push(match[1])
  }
  return names
}

/**
 * Packs a published Core `next.config.ts` must transpile.
 * Core Update unpacks a new `next.config.ts` into `.release`, then the
 * exchange leaves the instance file behind, so an older install can miss
 * packs added after that install.
 */
export function missingTranspilePackages(source: string): string[] {
  const listed = new Set(listedTranspilePackages(source))
  return REQUIRED_TRANSPILE_PACKAGES.filter((name) => !listed.has(name))
}

export function withMissingTranspilePackages(source: string): string {
  const missing = missingTranspilePackages(source)
  if (missing.length === 0) return source
  const { open, close } = transpilePackagesSpan(source)
  const before = source.slice(0, close)
  const trimmed = before.trimEnd()
  const needsComma = !trimmed.endsWith('[') && !trimmed.endsWith(',')
  const insertion = `${needsComma ? ',' : ''}\n${missing.map((name) => `    '${name}',`).join('\n')}\n  `
  return `${before}${insertion}${source.slice(close)}`
}

/**
 * Heal the instance `next.config.ts` before `next build`.
 * Adds any `@seraxes/module-*` pack missing from `transpilePackages`.
 * Returns the package names that were added.
 */
export function applyMissingPackTranspilePackages(root: string): string[] {
  const nextPath = path.join(root, 'next.config.ts')
  if (!existsSync(nextPath)) {
    throw new Error('[modules:generate] next.config.ts is missing')
  }
  const current = readFileSync(nextPath, 'utf8')
  const missing = missingTranspilePackages(current)
  if (missing.length === 0) return []
  writeFileSync(nextPath, withMissingTranspilePackages(current), 'utf8')
  return missing
}

export function assertNoOmittedTrees(pathsPresent: string[]): string[] {
  const bad: string[] = []
  for (const p of pathsPresent) {
    const norm = p.replace(/\\/g, '/')
    for (const id of OMITTED_MODULE_FOLDER_IDS) {
      if (norm === `packages/module-${id}` || norm.startsWith(`packages/module-${id}/`)) {
        bad.push(norm)
      }
    }
    for (const id of UNPUBLISHED_HOST_FOLDERS) {
      if (norm === `src/modules/${id}` || norm.startsWith(`src/modules/${id}/`)) {
        bad.push(norm)
      }
    }
  }
  return [...new Set(bad)].sort()
}

export function assertManifestIndexOmitsOptionals(source: string): string[] {
  const bad: string[] = []
  for (const id of UNPUBLISHED_HOST_FOLDERS) {
    if (source.includes(`./${id}/`) || source.includes(`'./${id}/`) || source.includes(`"./${id}/`)) {
      bad.push(id)
    }
  }
  return bad
}

/** Drop unpublished host packs from a full manifest-index. */
export function stripUnpublishedHostFromManifestIndex(source: string): string {
  const dropNames = UNPUBLISHED_HOST_FOLDERS.map((id) => `${id}Manifest`)
  return source
    .split('\n')
    .filter((line) => {
      if (UNPUBLISHED_HOST_FOLDERS.some((id) => line.includes(`./${id}/`))) return false
      if (dropNames.some((name) => line.includes(name))) return false
      return true
    })
    .join('\n')
}

/**
 * Allowlist / manifest ids for omitted packs (product:… and particle ids).
 * Used to strip `optionalRequires` from keeper manifests in the staged tree.
 */
export const OMITTED_MODULE_ALLOWLIST_IDS = [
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
  'driver-home',
  'search',
  'map',
  'live-map',
  'subscription-plans',
  'event-list',
  'event-upcoming',
  'event-calendar',
  'event-featured',
  'event-mini-calendar',
  'event-detail',
  'event-countdown',
  'social-friends',
  'social-groups',
  'social-pages',
  'social-albums',
  'social-stories',
  'social-search',
  'social-header',
  'social-intro',
  'social-member-friends',
  'social-member-albums',
] as const

/**
 * Drop omitted ids from an `optionalRequires: […]` array in a manifest source.
 * Keeper packs (e.g. Pages → Social) soft-load doors at runtime; the core
 * package must generate without those manifests on disk.
 */
export function stripOmittedOptionalRequires(
  source: string,
  omittedIds: readonly string[] = OMITTED_MODULE_ALLOWLIST_IDS,
): string {
  const omitted = new Set<string>(omittedIds)
  return source.replace(
    /optionalRequires:\s*\[([^\]]*)\]/g,
    (full, inner: string) => {
      const ids = [...inner.matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]!)
      if (!ids.length) return full
      const kept = ids.filter((id) => !omitted.has(id))
      if (kept.length === ids.length) return full
      if (!kept.length) {
        // Remove the property entirely (including a trailing comma on this line).
        return 'optionalRequires: []'
      }
      return `optionalRequires: [${kept.map((id) => `'${id}'`).join(', ')}]`
    },
  )
}
