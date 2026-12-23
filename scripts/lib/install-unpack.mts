/**
 * Apply a published @seraxes/core tree onto an existing install.
 *
 * The tarball ships a default-pack allowlist and a slim package.json.
 * The instance allowlist, media/, and pinned optional packs stay.
 * src, scripts, packages, and public are replaced so files the new
 * core removed do not stay behind.
 */

import {
  cpSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'

export const CORE_UNPACK_REPLACE_DIRS = ['src', 'scripts', 'packages', 'public'] as const

const SKIP_PACKAGE_DIRS = new Set([
  'media',
  '.starforge',
  'node_modules',
  '.next',
  '.npm',
  '.git',
])

const PRESERVE_ROOT_FILES = new Set([
  'starforge.modules.json',
  '.npmrc',
  '.env',
  '.env.bak',
  '.env.bak.prev',
  '.env.local',
  '.env.local.bak',
  '.env.local.bak.prev',
])

const PINNED_PACKAGE_NAME = /^@seraxes\/module-[a-z0-9-]+$/
const PINNED_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/
const CONSENT_PACKAGE = '@seraxes/module-consent'

export type PinnedPack = {
  name: string
  version: string
}

type AllowlistShape = {
  modules?: unknown
  registryPackages?: Record<string, { name?: unknown; version?: unknown }>
}

function fail(message: string): never {
  throw new Error(message)
}

function readAllowlist(targetDir: string): { raw: string; parsed: AllowlistShape } {
  const allowlistPath = path.join(targetDir, 'starforge.modules.json')
  if (!existsSync(allowlistPath)) {
    fail('Refusing unpack: instance starforge.modules.json is missing')
  }
  const raw = readFileSync(allowlistPath, 'utf8')
  let parsed: unknown
  try {
    parsed = JSON.parse(raw) as unknown
  } catch {
    fail('Refusing unpack: instance starforge.modules.json is not valid JSON')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    fail('Refusing unpack: instance starforge.modules.json has no modules list')
  }
  const modules = (parsed as AllowlistShape).modules
  if (!Array.isArray(modules)) {
    fail('Refusing unpack: instance starforge.modules.json has no modules list')
  }
  return { raw, parsed: parsed as AllowlistShape }
}

/**
 * Optional packs recorded on the instance allowlist.
 * Consent ships inside the core package. file: specs are a monorepo checkout.
 * Versions stay exactly as written — a newer catalog version is not used.
 */
export function planPinnedPackReinstall(allowlist: unknown): PinnedPack[] {
  if (!allowlist || typeof allowlist !== 'object') return []
  const registry = (allowlist as AllowlistShape).registryPackages
  if (!registry || typeof registry !== 'object') return []
  const out: PinnedPack[] = []
  for (const spec of Object.values(registry)) {
    const name = typeof spec?.name === 'string' ? spec.name.trim() : ''
    const version = typeof spec?.version === 'string' ? spec.version.trim() : ''
    if (!name || name === CONSENT_PACKAGE) continue
    if (version.startsWith('file:')) continue
    if (!PINNED_PACKAGE_NAME.test(name) || !PINNED_VERSION.test(version)) {
      fail(
        `Refusing unpack: registry package ${name || '(missing name)'}@${version || '(missing version)'} is not a pinned @seraxes/module-* version`,
      )
    }
    out.push({ name, version })
  }
  out.sort((a, b) => a.name.localeCompare(b.name))
  return out
}

/** `npm install` argv that puts those pins back after `npm ci` prunes the slim lock. */
export function pinnedPackInstallArgs(packs: readonly PinnedPack[]): string[] {
  return [
    'install',
    '--save-exact',
    '--no-audit',
    '--no-fund',
    ...packs.map((pack) => `${pack.name}@${pack.version}`),
  ]
}

function packageMediaExtras(packageDir: string): string[] {
  const mediaDir = path.join(packageDir, 'media')
  if (!existsSync(mediaDir)) return []
  const names = readdirSync(mediaDir, { recursive: true })
  const extras: string[] = []
  for (const name of names) {
    const rel = String(name).replace(/\\/g, '/')
    if (rel === '.gitkeep' || rel.endsWith('/.gitkeep')) continue
    extras.push(rel)
  }
  return extras
}

/**
 * Copy the extracted `package/` directory onto an existing install.
 * Reads the instance allowlist first and writes those same bytes back.
 * Does not copy `media/`. Refuses before any write when the allowlist is
 * missing or the package carries real files under `media/`.
 */
export function applyCoreUnpack(opts: {
  packageDir: string
  targetDir: string
}): { reinstall: PinnedPack[] } {
  const allowlist = readAllowlist(opts.targetDir)
  const extras = packageMediaExtras(opts.packageDir)
  if (extras.length) {
    fail(
      `Refusing unpack: core package media/ must only contain .gitkeep (found ${extras.join(', ')})`,
    )
  }
  for (const dir of CORE_UNPACK_REPLACE_DIRS) {
    if (!existsSync(path.join(opts.packageDir, dir))) {
      fail(`Refusing unpack: core package is missing ${dir}/`)
    }
  }
  const reinstall = planPinnedPackReinstall(allowlist.parsed)

  for (const dir of CORE_UNPACK_REPLACE_DIRS) {
    const dest = path.join(opts.targetDir, dir)
    rmSync(dest, { recursive: true, force: true })
    cpSync(path.join(opts.packageDir, dir), dest, { recursive: true })
  }

  for (const entry of readdirSync(opts.packageDir, { withFileTypes: true })) {
    if ((CORE_UNPACK_REPLACE_DIRS as readonly string[]).includes(entry.name)) continue
    if (SKIP_PACKAGE_DIRS.has(entry.name)) continue
    if (PRESERVE_ROOT_FILES.has(entry.name)) continue
    const from = path.join(opts.packageDir, entry.name)
    const to = path.join(opts.targetDir, entry.name)
    if (entry.isDirectory()) {
      cpSync(from, to, { recursive: true, force: true })
    } else if (entry.isFile() || entry.isSymbolicLink()) {
      cpSync(from, to)
    }
  }

  writeFileSync(path.join(opts.targetDir, 'starforge.modules.json'), allowlist.raw)
  return { reinstall }
}
