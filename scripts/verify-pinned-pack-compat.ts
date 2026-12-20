/**
 * Fail when a Core host shim statically needs a pack export the compatibility
 * baseline does not have. Core Update keeps those older pins.
 *
 * Usage: npm run check:pack-compat
 */

import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  auditPinnedPackCompat,
  readPinnedPackCompatBaseline,
} from './lib/pinned-pack-compat.mts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const baseline = readPinnedPackCompatBaseline(ROOT)
const issues = auditPinnedPackCompat(ROOT, baseline)
if (issues.length > 0) {
  for (const issue of issues) {
    console.error(issue.message)
  }
  console.error(
    `check:pack-compat failed with ${issues.length} issue(s) against Core ${baseline.baselineCore} pack pins`,
  )
  process.exit(1)
}
console.log(
  `check:pack-compat ok (${Object.keys(baseline.packs).length} packs from Core ${baseline.baselineCore})`,
)
