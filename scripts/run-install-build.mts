/**
 * `npm run build` entry: write install build id, then `next build --webpack`
 * with a heap sized from free RAM (floor 2048 MB; leave reserve + headroom).
 * Webpack is required so `@serwist/next` can emit `public/sw.js`. Turbopack
 * skips that plugin and `/sw.js` 404s when PWA is on.
 */

import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { resolveBuildHeapMbFromHost } from './lib/build-memory.mts'

const root = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.join(root, '..')

function fail(message: string): never {
  console.error(`FAIL  run-install-build: ${message}`)
  process.exit(1)
}

const writeId = spawnSync(
  process.execPath,
  [
    path.join(repoRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs'),
    path.join(root, 'write-install-build-id.mts'),
  ],
  { cwd: repoRoot, stdio: 'inherit', env: process.env },
)
if (writeId.status !== 0) {
  process.exit(writeId.status ?? 1)
}

const heapMb = resolveBuildHeapMbFromHost()
const prior = process.env.NODE_OPTIONS?.trim() ?? ''
const heapFlag = `--max-old-space-size=${heapMb}`
const withoutOldHeap = prior
  .split(/\s+/)
  .filter((part) => part && !part.startsWith('--max-old-space-size='))
  .join(' ')
const nodeOptions = [withoutOldHeap, '--no-deprecation', heapFlag].filter(Boolean).join(' ')
console.log(`run-install-build: ${heapFlag}`)

const nextCli = path.join(repoRoot, 'node_modules', 'next', 'dist', 'bin', 'next')
const build = spawnSync(process.execPath, [nextCli, 'build', '--webpack'], {
  cwd: repoRoot,
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_OPTIONS: nodeOptions,
  },
})
if (build.error) {
  fail(build.error.message)
}
process.exit(build.status ?? 1)
