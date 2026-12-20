/**
 * Core Update keeps pinned optional packs. Host shims that ship inside
 * `@seraxes/core` must still compile against the pack versions on the
 * compatibility baseline.
 */

import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

import { OMITTED_MODULE_FOLDER_IDS } from './pack-core-package.mts'

export const PINNED_PACK_COMPAT_BASELINE_REF = '19ad2295'
export const PINNED_PACK_COMPAT_BASELINE_CORE = '0.1.68'

export type PackExportSurface = {
  values: string[]
  types: string[]
}

export type PackCompatBaseline = {
  baselineCore: string
  baselineRef: string
  packs: Record<
    string,
    {
      version: string
      exports: Record<string, PackExportSurface>
    }
  >
}

export type PackCompatIssue = {
  file: string
  spec: string
  message: string
}

const PACK_SPEC = /^@seraxes\/(module-[^/'"]+)(?:\/(.+))?$/

export function packSpecifierParts(spec: string): { folder: string; subpath: string } | null {
  const match = PACK_SPEC.exec(spec.trim())
  if (!match) return null
  const folder = match[1]
  if (!(OMITTED_MODULE_FOLDER_IDS as readonly string[]).includes(folder.replace(/^module-/, ''))) {
    return null
  }
  return { folder, subpath: match[2] ? `./${match[2]}` : '.' }
}

export function parseNamedBindings(
  block: string,
  side: 'imported' | 'exported' = 'imported',
): { values: string[]; types: string[] } {
  const values: string[] = []
  const types: string[] = []
  for (const raw of block.split(',')) {
    const part = raw.trim()
    if (!part) continue
    const isType = part.startsWith('type ')
    const cleaned = isType ? part.slice(5).trim() : part
    const alias = cleaned.split(/\s+as\s+/)
    const name = (side === 'exported' ? (alias[1] ?? alias[0]) : alias[0])?.trim() ?? ''
    if (!name) continue
    ;(isType ? types : values).push(name)
  }
  return { values, types }
}

export function collectStaticPackImports(source: string): Array<{
  spec: string
  star: boolean
  values: string[]
  types: string[]
}> {
  const found: Array<{
    spec: string
    star: boolean
    values: string[]
    types: string[]
  }> = []
  const re =
    /(?:import|export)\s+(type\s+)?(?:\*\s+as\s+[\w$]+|\{([^}]*)\}|\*|[\w$]+)\s+from\s+['"](@seraxes\/module-[^'"]+)['"]/g
  for (const match of source.matchAll(re)) {
    const typeOnly = Boolean(match[1])
    const named = match[2]
    const spec = match[3]
    if (named != null) {
      const parsed = parseNamedBindings(named)
      found.push({
        spec,
        star: false,
        values: typeOnly ? [] : parsed.values,
        types: typeOnly ? [...parsed.values, ...parsed.types] : parsed.types,
      })
      continue
    }
    found.push({ spec, star: true, values: [], types: [] })
  }
  return found
}

function gitShow(root: string, ref: string, rel: string): string | null {
  try {
    return execFileSync('git', ['show', `${ref}:${rel.replace(/\\/g, '/')}`], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
  } catch {
    return null
  }
}

function resolvePackFile(
  root: string,
  ref: string,
  folder: string,
  exportTarget: string,
): string | null {
  const rel = exportTarget.replace(/^\.\//, '')
  const candidates = [
    `packages/${folder}/${rel}`,
    `packages/${folder}/${rel}.ts`,
    `packages/${folder}/${rel}.tsx`,
    `packages/${folder}/${rel}.mts`,
  ]
  for (const candidate of candidates) {
    if (gitShow(root, ref, candidate) != null) return candidate
  }
  return null
}

export function collectModuleExports(
  root: string,
  ref: string,
  fileRel: string,
  seen = new Set<string>(),
): PackExportSurface {
  if (seen.has(fileRel)) return { values: [], types: [] }
  seen.add(fileRel)
  const source = gitShow(root, ref, fileRel)
  if (source == null) return { values: [], types: [] }

  const values = new Set<string>()
  const types = new Set<string>()

  for (const match of source.matchAll(
    /export\s+(async\s+)?function\s+([\w$]+)/g,
  )) {
    values.add(match[2])
  }
  for (const match of source.matchAll(/export\s+(?:const|let|var|class|enum)\s+([\w$]+)/g)) {
    values.add(match[1])
  }
  for (const match of source.matchAll(/export\s+type\s+([\w$]+)/g)) {
    types.add(match[1])
  }
  for (const match of source.matchAll(/export\s+interface\s+([\w$]+)/g)) {
    types.add(match[1])
  }
  if (/export\s+default\s+/.test(source)) values.add('default')

  for (const match of source.matchAll(
    /export\s+(type\s+)?\{([^}]*)\}(?:\s+from\s+['"]([^'"]+)['"])?/g,
  )) {
    const parsed = parseNamedBindings(match[2], 'exported')
    for (const name of parsed.values) (match[1] ? types : values).add(name)
    for (const name of parsed.types) types.add(name)
  }

  for (const match of source.matchAll(
    /export\s+(type\s+)?\*\s+from\s+['"](\.[^'"]+)['"]/g,
  )) {
    const nested = collectModuleExports(
      root,
      ref,
      resolveRelative(root, ref, fileRel, match[2]),
      seen,
    )
    if (match[1]) {
      for (const name of nested.types) types.add(name)
      for (const name of nested.values) types.add(name)
    } else {
      for (const name of nested.values) values.add(name)
      for (const name of nested.types) types.add(name)
    }
  }

  return { values: [...values].sort(), types: [...types].sort() }
}

function resolveRelative(
  root: string,
  ref: string,
  fromFile: string,
  spec: string,
): string {
  const dir = path.posix.dirname(fromFile.replace(/\\/g, '/'))
  const joined = path.posix.normalize(`${dir}/${spec}`)
  if (/\.(ts|tsx|mts|js)$/.test(joined)) return joined
  for (const ext of ['.ts', '.tsx', '.mts']) {
    if (gitShow(root, ref, `${joined}${ext}`) != null) return `${joined}${ext}`
  }
  return `${joined}.ts`
}

export function buildPinnedPackCompatBaseline(
  root: string,
  ref = PINNED_PACK_COMPAT_BASELINE_REF,
): PackCompatBaseline {
  const packs: PackCompatBaseline['packs'] = {}
  for (const id of OMITTED_MODULE_FOLDER_IDS) {
    const folder = `module-${id}`
    const raw = gitShow(root, ref, `packages/${folder}/package.json`)
    if (!raw) continue
    const pkg = JSON.parse(raw) as {
      version?: string
      exports?: Record<string, string>
    }
    const exportsMap: Record<string, PackExportSurface> = {}
    for (const [subpath, target] of Object.entries(pkg.exports ?? {})) {
      if (typeof target !== 'string') continue
      const fileRel = resolvePackFile(root, ref, folder, target)
      exportsMap[subpath] = fileRel
        ? collectModuleExports(root, ref, fileRel)
        : { values: target.endsWith('.json') ? [] : ['default'], types: [] }
    }
    packs[folder] = { version: pkg.version ?? '', exports: exportsMap }
  }
  return {
    baselineCore: PINNED_PACK_COMPAT_BASELINE_CORE,
    baselineRef: ref,
    packs,
  }
}

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const abs = path.join(dir, name)
    const st = statSync(abs)
    if (st.isDirectory()) {
      if (name === 'generated' || name === 'node_modules') continue
      walkSourceFiles(abs, out)
      continue
    }
    if (!/\.(ts|tsx)$/.test(name)) continue
    if (name.endsWith('.test.ts') || name.endsWith('.test.tsx')) continue
    out.push(abs)
  }
  return out
}

export function auditPinnedPackCompat(
  root: string,
  baseline: PackCompatBaseline,
): PackCompatIssue[] {
  const issues: PackCompatIssue[] = []
  const roots = ['src/modules', 'src/core', 'src/app'].map((rel) => path.join(root, rel))
  for (const dir of roots) {
    for (const abs of walkSourceFiles(dir)) {
      const rel = path.relative(root, abs).replace(/\\/g, '/')
      const source = readFileSync(abs, 'utf8')
      for (const entry of collectStaticPackImports(source)) {
        const parts = packSpecifierParts(entry.spec)
        if (!parts) continue
        const pack = baseline.packs[parts.folder]
        if (!pack) {
          issues.push({
            file: rel,
            spec: entry.spec,
            message: `${rel} imports ${entry.spec}, but ${parts.folder} is not on the ${baseline.baselineCore} compatibility baseline`,
          })
          continue
        }
        const surface = pack.exports[parts.subpath]
        if (!surface) {
          issues.push({
            file: rel,
            spec: entry.spec,
            message: `${rel} statically imports ${entry.spec}, which ${parts.folder}@${pack.version} does not export. Load that path by name so Core Update can build on the pin.`,
          })
          continue
        }
        if (entry.star) continue
        for (const name of entry.values) {
          if (!surface.values.includes(name) && !surface.types.includes(name)) {
            issues.push({
              file: rel,
              spec: entry.spec,
              message: `${rel} imports ${name} from ${entry.spec}, which ${parts.folder}@${pack.version} does not export. Re-export the installed package or load the newer door by name.`,
            })
          }
        }
        for (const name of entry.types) {
          if (!surface.types.includes(name) && !surface.values.includes(name)) {
            issues.push({
              file: rel,
              spec: entry.spec,
              message: `${rel} imports type ${name} from ${entry.spec}, which ${parts.folder}@${pack.version} does not export. Re-export the installed package or load the newer door by name.`,
            })
          }
        }
      }
    }
  }
  return issues
}

export function readPinnedPackCompatBaseline(root: string): PackCompatBaseline {
  const raw = readFileSync(path.join(root, 'scripts/pinned-pack-compat-baseline.json'), 'utf8')
  return JSON.parse(raw) as PackCompatBaseline
}
