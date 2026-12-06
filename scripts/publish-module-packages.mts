/**
 * Publish each optional @seraxes/module-* package to GitHub Packages.
 * Skips module-consent (it ships inside @seraxes/core).
 * Skips entirely when NODE_AUTH_TOKEN is unset.
 * A version that is already published is success, not a failure.
 *
 * Usage: npm run publish:modules
 */
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { isAlreadyPublished, isOptionalModulePackage } from './lib/publish-module-packages.mts'

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const PACKAGES = join(ROOT, 'packages')

function fail(message: string): never {
  console.error(`[publish:modules] ${message}`)
  process.exit(1)
}

function publishOne(dir: string, name: string): 'published' | 'already' {
  const npmrcPath = join(dir, '.npmrc')
  const npmrc = [
    'legacy-peer-deps=true',
    '@seraxes:registry=https://npm.pkg.github.com',
    '//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}',
    '',
  ].join('\n')
  writeFileSync(npmrcPath, npmrc, 'utf8')
  try {
    const result = spawnSync('npm', ['publish', '--access', 'restricted'], {
      cwd: dir,
      encoding: 'utf8',
      shell: process.platform === 'win32',
      env: process.env,
    })
    const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`
    if (result.status === 0) {
      console.log(`[publish:modules] published ${name}`)
      return 'published'
    }
    if (isAlreadyPublished(output)) {
      console.log(`[publish:modules] already published ${name}`)
      return 'already'
    }
    fail(`${name} failed: ${output.trim()}`)
  } finally {
    rmSync(npmrcPath, { force: true })
  }
}

function main(): void {
  const token = (process.env.NODE_AUTH_TOKEN ?? '').trim()
  if (!token) {
    console.log('[publish:modules] NODE_AUTH_TOKEN not set — publish skipped')
    return
  }

  const dirs = readdirSync(PACKAGES, { withFileTypes: true }).filter((entry) => entry.isDirectory())
  let count = 0
  for (const entry of dirs) {
    const dir = join(PACKAGES, entry.name)
    let pkg: { name?: string }
    try {
      pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { name?: string }
    } catch {
      continue
    }
    const name = typeof pkg.name === 'string' ? pkg.name : ''
    if (!isOptionalModulePackage(entry.name, name)) continue
    publishOne(dir, name)
    count += 1
  }
  if (count === 0) fail('no optional module packages found')
  console.log(`[publish:modules] done count=${count}`)
}

main()
