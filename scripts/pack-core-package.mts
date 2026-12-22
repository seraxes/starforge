/**
 * Build the published Starforge core package (C1).
 *
 * Stages a default-pack-only tree (Consent bundled as file:packages/module-consent),
 * omits optional pack packages, regenerates the module
 * registry, packs a versioned tarball, and optionally publishes to GitHub Packages
 * when NODE_AUTH_TOKEN is set.
 *
 * Usage:
 *   npm run pack:core
 *   npm run pack:core -- --verify   # also npm ci + build in a clean unpack
 *   npm run pack:core -- --skip-install  # staging rewrite only (dev)
 */

import { spawnSync } from 'node:child_process'

import { isAlreadyPublished } from './lib/publish-module-packages.mts'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { normalizeMigrationSqlTree } from './lib/migration-optional-alter.mts'
import { ROOT } from './lib/module-allowlist.mts'
import {
  CORE_PACKAGE_NAME,
  assertManifestIndexOmitsOptionals,
  assertNoOmittedTrees,
  stripUnpublishedHostFromManifestIndex,
  UNPUBLISHED_ALLOWLIST_IDS,
  UNPUBLISHED_HOST_FOLDERS,
  buildCoreStarforgeModulesJson,
  rewriteNextConfigTranspile,
  CORE_PACKAGE_INSTALLER_PATHS,
  missingCorePackageFiles,
  slimPackageJson,
  slimTsconfigPaths,
  stripOmittedOptionalRequires,
  type PackageJsonLike,
  type TsconfigLike,
} from './lib/pack-core-package.mts'

const OUT_DIR = path.join(ROOT, 'dist', 'core-package')
const STAGING_NAME = 'starforge-core-stage'

const COPY_ROOT_FILES = [
  '.npmrc',
  'AGENTS.md',
  'README.md',
  'components.json',
  'drizzle.config.ts',
  'bootstrap.sh',
  'eslint.config.mjs',
  'INSTALL.md',
  'install.sh',
  'module-catalog.json',
  'next.config.ts',
  'package-lock.json',
  'package.json',
  'postcss.config.mjs',
  'starforge.modules.json',
  'tsconfig.json',
  '.env.example',
] as const

const COPY_DIRS = ['public', 'scripts', 'src'] as const

function log(msg: string): void {
  console.log(`[pack:core] ${msg}`)
}

function fail(msg: string): never {
  console.error(`[pack:core] ${msg}`)
  process.exit(1)
}

function parseArgs(argv: string[]): { verify: boolean; skipInstall: boolean } {
  return {
    verify: argv.includes('--verify'),
    skipInstall: argv.includes('--skip-install'),
  }
}

function run(
  command: string,
  args: string[],
  cwd: string,
  env?: NodeJS.ProcessEnv,
): void {
  const result = spawnSync(command, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: env ?? process.env,
  })
  if (result.status !== 0) {
    fail(`${command} ${args.join(' ')} failed (exit ${result.status})`)
  }
}

function readJson<T>(filePath: string): T {
  return JSON.parse(readFileSync(filePath, 'utf8')) as T
}

function writeJson(filePath: string, value: unknown): void {
  writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

function copyFilteredDir(src: string, dest: string, shouldSkip: (relPosix: string) => boolean): void {
  mkdirSync(dest, { recursive: true })
  for (const entry of readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name)
    const to = path.join(dest, entry.name)
    const rel = entry.name.replace(/\\/g, '/')
    if (shouldSkip(rel)) continue
    if (entry.isDirectory()) {
      copyFilteredDir(from, to, (child) => shouldSkip(`${rel}/${child}`))
      continue
    }
    if (entry.isFile() || entry.isSymbolicLink()) {
      cpSync(from, to)
    }
  }
}

function omitSrcModulesFilter(relPosix: string): boolean {
  const parts = relPosix.split('/')
  // scripts/src copy uses different roots; for src/modules/<id>/…
  if (parts[0] === 'modules' && parts[1] && (UNPUBLISHED_HOST_FOLDERS as readonly string[]).includes(parts[1])) {
    return true
  }
  return false
}

function stageTree(stagingRoot: string): void {
  if (existsSync(stagingRoot)) {
    rmSync(stagingRoot, { recursive: true, force: true })
  }
  mkdirSync(stagingRoot, { recursive: true })

  for (const file of COPY_ROOT_FILES) {
    const from = path.join(ROOT, file)
    if (!existsSync(from)) {
      log(`skip missing root file ${file}`)
      continue
    }
    cpSync(from, path.join(stagingRoot, file))
  }

  for (const dir of COPY_DIRS) {
    const from = path.join(ROOT, dir)
    const to = path.join(stagingRoot, dir)
    if (dir === 'src') {
      copyFilteredDir(from, to, omitSrcModulesFilter)
      continue
    }
    if (dir === 'scripts') {
      // Keep pack helpers; omit nothing essential.
      cpSync(from, to, { recursive: true })
      continue
    }
    cpSync(from, to, { recursive: true })
  }

  // Consent only under packages/
  const consentFrom = path.join(ROOT, 'packages', 'module-consent')
  const consentTo = path.join(stagingRoot, 'packages', 'module-consent')
  if (!existsSync(consentFrom)) {
    fail('packages/module-consent is required in the core package')
  }
  mkdirSync(path.join(stagingRoot, 'packages'), { recursive: true })
  cpSync(consentFrom, consentTo, { recursive: true })

  // Empty media dir placeholder (uploads live here at runtime; do not ship blobs).
  mkdirSync(path.join(stagingRoot, 'media'), { recursive: true })
  writeFileSync(path.join(stagingRoot, 'media', '.gitkeep'), '', 'utf8')

  const rewritten = normalizeMigrationSqlTree(
    path.join(stagingRoot, 'src', 'core', 'db', 'migrations'),
  )
  if (rewritten.length) {
    log(`normalized ${rewritten.length} migration file(s) to LF`)
  }
}

function rewriteStaging(stagingRoot: string, version: string): void {
  const pkgPath = path.join(stagingRoot, 'package.json')
  const pkg = slimPackageJson(readJson<PackageJsonLike>(pkgPath), { version })
  writeJson(pkgPath, pkg)
  const missingInstaller = missingCorePackageFiles(
    Array.isArray(pkg.files) ? pkg.files.filter((entry): entry is string => typeof entry === 'string') : [],
  )
  if (missingInstaller.length) {
    fail(`core package files omit installer paths: ${missingInstaller.join(', ')}`)
  }

  const tsPath = path.join(stagingRoot, 'tsconfig.json')
  writeJson(tsPath, slimTsconfigPaths(readJson<TsconfigLike>(tsPath)))

  const nextPath = path.join(stagingRoot, 'next.config.ts')
  writeFileSync(nextPath, rewriteNextConfigTranspile(readFileSync(nextPath, 'utf8')), 'utf8')

  writeJson(path.join(stagingRoot, 'starforge.modules.json'), buildCoreStarforgeModulesJson(version))

  const manifestPath = path.join(stagingRoot, 'src', 'modules', 'manifest-index.ts')
  const manifestSource = stripUnpublishedHostFromManifestIndex(readFileSync(manifestPath, 'utf8'))
  const badImports = assertManifestIndexOmitsOptionals(manifestSource)
  if (badImports.length) {
    fail(`core manifest-index still references unpublished modules: ${badImports.join(', ')}`)
  }
  if (!manifestSource.includes('./social/manifest') || !manifestSource.includes('./ads/manifest')) {
    fail('core manifest-index is missing optional host shims')
  }
  writeFileSync(manifestPath, manifestSource, 'utf8')

  // Unpublished host packs are not on disk. Strip only those
  // optionalRequires so modules:generate can run. Installer packs stay.
  for (const folder of readdirSync(path.join(stagingRoot, 'src', 'modules'))) {
    const packManifest = path.join(stagingRoot, 'src', 'modules', folder, 'manifest.ts')
    if (!existsSync(packManifest)) continue
    const before = readFileSync(packManifest, 'utf8')
    const after = stripOmittedOptionalRequires(before, UNPUBLISHED_ALLOWLIST_IDS)
    if (after !== before) writeFileSync(packManifest, after, 'utf8')
  }
}

function listModuleTrees(stagingRoot: string): string[] {
  const out: string[] = []
  const modulesRoot = path.join(stagingRoot, 'src', 'modules')
  if (existsSync(modulesRoot)) {
    for (const name of readdirSync(modulesRoot)) {
      out.push(`src/modules/${name}`)
    }
  }
  const packagesRoot = path.join(stagingRoot, 'packages')
  if (existsSync(packagesRoot)) {
    for (const name of readdirSync(packagesRoot)) {
      out.push(`packages/${name}`)
    }
  }
  return out
}

function assertStagingClean(stagingRoot: string): void {
  const present = listModuleTrees(stagingRoot)
  const bad = assertNoOmittedTrees(present)
  if (bad.length) {
    fail(`staging still contains omitted trees:\n${bad.join('\n')}`)
  }
  for (const id of ['consent', 'media', 'forms', 'pages', 'email-manager', 'rich-editor', 'form'] as const) {
    const p = path.join(stagingRoot, 'src', 'modules', id)
    if (!existsSync(p)) fail(`staging missing kept module tree src/modules/${id}`)
  }
  if (!existsSync(path.join(stagingRoot, 'packages', 'module-consent'))) {
    fail('staging missing packages/module-consent')
  }
  const manifest = readFileSync(path.join(stagingRoot, 'src', 'modules', 'manifest-index.ts'), 'utf8')
  const badManifest = assertManifestIndexOmitsOptionals(manifest)
  if (badManifest.length) {
    fail(`manifest-index imports omitted modules: ${badManifest.join(', ')}`)
  }
}

function npmPack(stagingRoot: string, version: string): string {
  mkdirSync(OUT_DIR, { recursive: true })
  const result = spawnSync('npm', ['pack', '--pack-destination', OUT_DIR], {
    cwd: stagingRoot,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    env: process.env,
  })
  if (result.status !== 0) {
    fail(`npm pack failed: ${result.stderr || result.stdout}`)
  }
  const lines = (result.stdout || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  const tarballName = lines[lines.length - 1]
  if (!tarballName?.endsWith('.tgz')) {
    fail(`npm pack did not report a tarball (got: ${JSON.stringify(lines)})`)
  }
  const tarballPath = path.join(OUT_DIR, tarballName)
  if (!existsSync(tarballPath)) {
    fail(`expected tarball missing: ${tarballPath}`)
  }
  // Stable copy name for CI / docs (npm pack already uses starforge-core-<ver>.tgz).
  const stable = path.join(OUT_DIR, `starforge-core-${version}.tgz`)
  if (path.resolve(tarballPath) !== path.resolve(stable)) {
    cpSync(tarballPath, stable)
  }
  log(`artifact ${stable} (${statSync(stable).size} bytes)`)
  assertTarballHasInstaller(stable)
  return stable
}

function assertTarballHasInstaller(tarballPath: string): void {
  const result = spawnSync('tar', ['-tzf', tarballPath], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  })
  if (result.status !== 0) {
    fail(`tar -tzf failed: ${result.stderr || result.stdout}`)
  }
  const names = new Set(
    (result.stdout || '')
      .split(/\r?\n/)
      .map((line) => line.trim().replace(/\\/g, '/').replace(/^\.\//, ''))
      .filter(Boolean),
  )
  const missing = CORE_PACKAGE_INSTALLER_PATHS.filter((rel) => !names.has(`package/${rel}`))
  if (missing.length) {
    fail(`tarball missing installer paths: ${missing.join(', ')}`)
  }
}

function tryPublish(stagingRoot: string): 'published' | 'skipped' {
  const token = (process.env.NODE_AUTH_TOKEN ?? '').trim()
  if (!token) {
    log('NODE_AUTH_TOKEN not set — publish skipped (artifact is local only)')
    return 'skipped'
  }
  const npmrc = [
    'legacy-peer-deps=true',
    '@seraxes:registry=https://npm.pkg.github.com',
    '//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}',
    '',
  ].join('\n')
  writeFileSync(path.join(stagingRoot, '.npmrc'), npmrc, 'utf8')
  const result = spawnSync('npm', ['publish', '--access', 'restricted'], {
    cwd: stagingRoot,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    env: { ...process.env, NODE_AUTH_TOKEN: token },
  })
  const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`
  if (output.trim()) console.log(output.trim())
  if (result.status === 0) {
    log(`published ${CORE_PACKAGE_NAME}`)
    return 'published'
  }
  if (isAlreadyPublished(output)) {
    log(`${CORE_PACKAGE_NAME} already published — continuing`)
    return 'published'
  }
  fail(`npm publish --access restricted failed (exit ${result.status})`)
}

function verifyUnpack(tarballPath: string): void {
  const unpackRoot = mkdtempSync(path.join(tmpdir(), 'starforge-core-unpack-'))
  log(`verify unpack → ${unpackRoot}`)
  try {
    run('tar', ['-xzf', tarballPath, '-C', unpackRoot])
    const pkgDir = path.join(unpackRoot, 'package')
    if (!existsSync(pkgDir)) {
      fail('npm pack layout missing package/ after extract')
    }
    assertStagingClean(pkgDir)

    // Fresh install + generate + build (same path the server will use).
    run('npm', ['ci'], pkgDir)
    run('npm', ['run', 'modules:generate'], pkgDir)
    assertStagingClean(pkgDir)
    run('npm', ['run', 'build'], pkgDir, {
      ...process.env,
      // Avoid nested-cache stalls similar to CI smoke.
      STARFORGE_CONTENT_CACHE: 'off',
      // Build-time auth init (same floor as CI) — unpack has no .env.
      BETTER_AUTH_SECRET:
        process.env.BETTER_AUTH_SECRET?.trim() || 'ci-only-better-auth-secret-32chars',
      PAYLOAD_SECRET:
        process.env.PAYLOAD_SECRET?.trim() || 'ci-only-payload-secret-32chars-min',
      SF_PAY_CREDENTIALS_KEY:
        process.env.SF_PAY_CREDENTIALS_KEY?.trim() || 'ci-only-pay-credentials-key-32chars-min',
      BETTER_AUTH_URL: process.env.BETTER_AUTH_URL?.trim() || 'http://127.0.0.1:3000',
      NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL?.trim() || 'http://127.0.0.1:3000',
      DATABASE_URL:
        process.env.DATABASE_URL?.trim() ||
        'postgresql://starforge:starforge@127.0.0.1:5432/starforge',
    })
    log('verify unpack build OK')
  } finally {
    rmSync(unpackRoot, { recursive: true, force: true })
  }
}

/** Bash treats `pipefail\r` as an invalid option. Packs made on Windows must ship LF. */
function normalizeShellScripts(root: string): void {
  function walk(dir: string): void {
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules' || name === '.git') continue
      const filePath = path.join(dir, name)
      if (statSync(filePath).isDirectory()) {
        walk(filePath)
        continue
      }
      if (!name.endsWith('.sh')) continue
      const text = readFileSync(filePath, 'utf8')
      if (!text.includes('\r')) continue
      writeFileSync(filePath, text.replace(/\r\n/g, '\n').replace(/\r/g, '\n'))
    }
  }
  walk(root)
}

function main(): void {
  const { verify, skipInstall } = parseArgs(process.argv.slice(2))
  run('npm', ['run', 'check:pack-compat'], ROOT)
  const rootPkg = readJson<PackageJsonLike>(path.join(ROOT, 'package.json'))
  const version = typeof rootPkg.version === 'string' && rootPkg.version.trim() ? rootPkg.version.trim() : '0.0.0'

  const stagingRoot = path.join(OUT_DIR, STAGING_NAME)
  log(`version ${version}`)
  log(`staging ${stagingRoot}`)

  stageTree(stagingRoot)
  rewriteStaging(stagingRoot, version)
  assertStagingClean(stagingRoot)

  if (!skipInstall) {
    log('npm install (refresh lockfile for default-pack deps)')
    run('npm', ['install'], stagingRoot)
    log('modules:generate')
    run('npm', ['run', 'modules:generate'], stagingRoot)
    assertStagingClean(stagingRoot)
    // npm pack / publish omit package-lock.json. Shrinkwrap is included and
    // lets `npm ci` work after unpack (installer I2).
    const lockPath = path.join(stagingRoot, 'package-lock.json')
    const shrinkPath = path.join(stagingRoot, 'npm-shrinkwrap.json')
    if (!existsSync(lockPath)) {
      fail('package-lock.json missing after npm install')
    }
    cpSync(lockPath, shrinkPath)
    log('wrote npm-shrinkwrap.json for pack')
  } else {
    log('skip-install: not refreshing lockfile or generating registries')
  }

  normalizeShellScripts(stagingRoot)
  const tarball = npmPack(stagingRoot, version)

  if (verify) {
    if (skipInstall) fail('--verify requires install (omit --skip-install)')
    verifyUnpack(tarball)
  }

  // Publish only after the unpack build passes. A failed verify must not
  // leave a broken version on the registry that a later fix cannot replace.
  const publishState = tryPublish(stagingRoot)

  log(`done name=${CORE_PACKAGE_NAME} version=${version} publish=${publishState} tarball=${tarball}`)
}

main()
