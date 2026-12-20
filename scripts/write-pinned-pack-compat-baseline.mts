/**
 * Write scripts/pinned-pack-compat-baseline.json from the Core 0.1.68 tree.
 * Advance that baseline only after the live host has updated the pinned packs.
 */

import { writeFileSync } from 'node:fs'
import path from 'node:path'

import { ROOT } from './lib/module-allowlist.mts'
import { buildPinnedPackCompatBaseline } from './lib/pinned-pack-compat.mts'

const baseline = buildPinnedPackCompatBaseline(ROOT)
const out = path.join(ROOT, 'scripts/pinned-pack-compat-baseline.json')
writeFileSync(out, `${JSON.stringify(baseline, null, 2)}\n`)
console.log(
  `wrote ${path.relative(ROOT, out)} (${Object.keys(baseline.packs).length} packs from ${baseline.baselineRef})`,
)
