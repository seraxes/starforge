/**
 * Catalog Core floor for pack Install and Update.
 * A missing `core` does not refuse. A present range that the installed
 * `@seraxes/core` does not satisfy does refuse. Remove does not call this.
 */

type CoreVer = {
  major: number
  minor: number
  patch: number
}

type BoundOp = '>=' | '>' | '<=' | '<' | '='

type Bound = {
  op: BoundOp
  ver: CoreVer
}

const EXACT_CORE = /^(\d+)\.(\d+)\.(\d+)$/

function parseCoreVer(raw: string): CoreVer | null {
  const match = EXACT_CORE.exec(raw.trim())
  if (!match) return null
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  }
}

function cmpVer(a: CoreVer, b: CoreVer): number {
  if (a.major !== b.major) return a.major > b.major ? 1 : -1
  if (a.minor !== b.minor) return a.minor > b.minor ? 1 : -1
  if (a.patch !== b.patch) return a.patch > b.patch ? 1 : -1
  return 0
}

function holds(version: CoreVer, bound: Bound): boolean {
  const cmp = cmpVer(version, bound.ver)
  if (bound.op === '>=') return cmp >= 0
  if (bound.op === '>') return cmp > 0
  if (bound.op === '<=') return cmp <= 0
  if (bound.op === '<') return cmp < 0
  return cmp === 0
}

/** npm caret: ^1.2.3 := >=1.2.3 <2.0.0; ^0.2.3 := >=0.2.3 <0.3.0; ^0.0.3 := >=0.0.3 <0.0.4. */
function caretBounds(ver: CoreVer): Bound[] {
  const upper: CoreVer =
    ver.major > 0
      ? { major: ver.major + 1, minor: 0, patch: 0 }
      : ver.minor > 0
        ? { major: 0, minor: ver.minor + 1, patch: 0 }
        : { major: 0, minor: 0, patch: ver.patch + 1 }
  return [
    { op: '>=', ver },
    { op: '<', ver: upper },
  ]
}

/** npm tilde: ~1.2.3 := >=1.2.3 <1.3.0. */
function tildeBounds(ver: CoreVer): Bound[] {
  return [
    { op: '>=', ver },
    { op: '<', ver: { major: ver.major, minor: ver.minor + 1, patch: 0 } },
  ]
}

/**
 * Parse one npm range into OR-of-AND comparator sets.
 * null means the text is not a supported semver range.
 */
function parseRange(range: string): Bound[][] | null {
  const parts = range.trim().split(/\s*\|\|\s*/)
  if (!parts.length || parts.some((part) => !part.trim())) return null
  const alternatives: Bound[][] = []
  for (const part of parts) {
    const bounds = parseComparatorSet(part.trim())
    if (!bounds) return null
    alternatives.push(bounds)
  }
  return alternatives
}

function parseComparatorSet(input: string): Bound[] | null {
  const tokens = input.split(/\s+/).filter(Boolean)
  if (!tokens.length) return null
  const bounds: Bound[] = []
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i] ?? ''
    const next = tokens[i + 1]
    if (next === '-') {
      const hi = tokens[i + 2]
      const lo = parseCoreVer(token)
      const high = hi ? parseCoreVer(hi) : null
      if (!lo || !high) return null
      bounds.push({ op: '>=', ver: lo }, { op: '<=', ver: high })
      i += 2
      continue
    }
    if (token === '^' || token === '~') {
      const ver = next ? parseCoreVer(next) : null
      if (!ver) return null
      bounds.push(...(token === '^' ? caretBounds(ver) : tildeBounds(ver)))
      i += 1
      continue
    }
    const opOnly = /^(>=|<=|>|<|=)$/.exec(token)
    if (opOnly) {
      const ver = next ? parseCoreVer(next) : null
      if (!ver) return null
      bounds.push({ op: opOnly[1] as BoundOp, ver })
      i += 1
      continue
    }
    const parsed = parsePrimitive(token)
    if (!parsed) return null
    bounds.push(...parsed)
  }
  return bounds
}

function parsePrimitive(token: string): Bound[] | null {
  if (token === '*' || token === 'x' || token === 'X') return []
  const caret = /^\^(\d+\.\d+\.\d+)$/.exec(token)
  if (caret?.[1]) {
    const ver = parseCoreVer(caret[1])
    return ver ? caretBounds(ver) : null
  }
  const tilde = /^~(\d+\.\d+\.\d+)$/.exec(token)
  if (tilde?.[1]) {
    const ver = parseCoreVer(tilde[1])
    return ver ? tildeBounds(ver) : null
  }
  const cmp = /^(>=|<=|>|<|=)(\d+\.\d+\.\d+)$/.exec(token)
  if (cmp?.[1] && cmp[2]) {
    const ver = parseCoreVer(cmp[2])
    if (!ver) return null
    return [{ op: cmp[1] as BoundOp, ver }]
  }
  const exact = parseCoreVer(token)
  if (!exact) return null
  return [{ op: '=', ver: exact }]
}

/**
 * true when `version` satisfies `range`.
 * false when the version is outside the range or is not exact core semver.
 * null when `range` is not a supported semver range.
 */
export function installedCoreSatisfiesRange(
  version: string,
  range: string,
): boolean | null {
  const alternatives = parseRange(range)
  if (!alternatives) return null
  const ver = parseCoreVer(version)
  if (!ver) return false
  return alternatives.some((bounds) => bounds.every((bound) => holds(ver, bound)))
}

/**
 * Detail string when Install or Update must refuse, or null when the row
 * has no core range or the installed Core satisfies it.
 */
export function coreFloorRefusalDetail(input: {
  action: 'install' | 'update'
  label: string
  core: unknown
  installedCoreVersion: string
}): string | null {
  if (input.core == null) return null
  if (typeof input.core !== 'string') {
    return `Refusing ${input.action}: ${input.label} core is not a semver range. Update Core first.`
  }
  const range = input.core.trim()
  if (!range) return null
  const satisfied = installedCoreSatisfiesRange(input.installedCoreVersion, range)
  if (satisfied === true) return null
  const label = input.label.trim() || 'module'
  if (satisfied === null) {
    return `Refusing ${input.action}: ${label} core ${JSON.stringify(range)} is not a semver range. Update Core first.`
  }
  const installed = input.installedCoreVersion.trim() || '(none)'
  return `Refusing ${input.action}: installed Core ${installed} does not satisfy ${label} core ${range}. Update Core first.`
}
