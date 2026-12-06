/**
 * Helpers for the Starforge core package (C1).
 * Staging omits optional P1–P16 trees (and unpackaged PrimeOne packs)
 * so a clean unpack is default-pack + Consent only.
 */

export const CORE_PACKAGE_NAME = '@starforge/core'

/** Folder ids under `src/modules` / `packages/module-*` omitted from the core package. */
export const OMITTED_MODULE_FOLDER_IDS = [
  'ads',
  'audit',
  'documents',
  'events',
  'fleet',
  'inspection',
  'lexical-editor',
  'maps',
  'marketplace',
  'notice-bar',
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

/** npm package names for optional `@starforge/module-*` (Consent stays). */
export const OMITTED_NPM_PACKAGE_NAMES = [
  '@starforge/module-ads',
  '@starforge/module-audit',
  '@starforge/module-documents',
  '@starforge/module-events',
  '@starforge/module-lexical-editor',
  '@starforge/module-maps',
  '@starforge/module-marketplace',
  '@starforge/module-notice-bar',
  '@starforge/module-onboarding',
  '@starforge/module-payments',
  '@starforge/module-profiles',
  '@starforge/module-pwa',
  '@starforge/module-redirects',
  '@starforge/module-search',
  '@starforge/module-social',
  '@starforge/module-subscriptions',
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

export function slimPackageJson(
  pkg: PackageJsonLike,
  opts: { version: string },
): PackageJsonLike {
  const deps = { ...(pkg.dependencies ?? {}) }
  for (const name of OMITTED_NPM_PACKAGE_NAMES) {
    delete deps[name]
  }
  deps['@starforge/module-consent'] = 'file:packages/module-consent'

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
      'npm-shrinkwrap.json',
      'starforge.modules.json',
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
    if (key === '@starforge/module-consent' || key === '@starforge/module-consent/*') continue
    if (key.startsWith('@starforge/module-')) {
      delete paths[key]
    }
  }
  const exclude = Array.isArray(tsconfig.exclude) ? [...(tsconfig.exclude as string[])] : []
  for (const row of ['dist', '**/*.test.ts', '**/*.test.tsx', 'scripts/**/*.test.ts'] as const) {
    if (!exclude.includes(row)) exclude.push(row)
  }
  return {
    ...tsconfig,
    compilerOptions: {
      ...tsconfig.compilerOptions,
      paths,
    },
    exclude,
  }
}

export function slimTranspilePackages(packages: string[]): string[] {
  return packages.filter((name) => name === '@starforge/module-consent')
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
        name: '@starforge/module-consent',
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

export function rewriteNextConfigTranspile(source: string): string {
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
  const replacement = `transpilePackages: [
    '@starforge/module-consent',
  `
  return `${source.slice(0, start)}${replacement}${source.slice(close)}`
}

export function assertNoOmittedTrees(pathsPresent: string[]): string[] {
  const bad: string[] = []
  for (const p of pathsPresent) {
    const norm = p.replace(/\\/g, '/')
    for (const id of OMITTED_MODULE_FOLDER_IDS) {
      if (
        norm === `src/modules/${id}` ||
        norm.startsWith(`src/modules/${id}/`) ||
        norm === `packages/module-${id}` ||
        norm.startsWith(`packages/module-${id}/`)
      ) {
        bad.push(norm)
      }
    }
  }
  return [...new Set(bad)].sort()
}

export function assertManifestIndexOmitsOptionals(source: string): string[] {
  const bad: string[] = []
  for (const id of OMITTED_MODULE_FOLDER_IDS) {
    if (source.includes(`./${id}/`) || source.includes(`'./${id}/`) || source.includes(`"./${id}/`)) {
      bad.push(id)
    }
  }
  return bad
}

/**
 * Allowlist / manifest ids for omitted packs (product:… and particle ids).
 * Used to strip `optionalRequires` from keeper manifests in the staged tree.
 */
export const OMITTED_MODULE_ALLOWLIST_IDS = [
  'product:ads',
  'product:audit',
  'product:documents',
  'product:events',
  'product:fleet',
  'product:inspection',
  'product:lexical-editor',
  'product:maps',
  'product:marketplace',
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
export function stripOmittedOptionalRequires(source: string): string {
  const omitted = new Set<string>(OMITTED_MODULE_ALLOWLIST_IDS)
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
