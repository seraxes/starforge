/**
 * Build the published Starforge core package (C1).
 *
 * Stages a default-pack-only tree (Consent bundled as file:packages/module-consent),
 * omits optional P1–P16 (+ unpackaged PrimeOne) source, regenerates the module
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

import { ROOT } from './lib/module-allowlist.mts'
import {
  CORE_PACKAGE_NAME,
  KEPT_MODULE_FOLDER_IDS,
  OMITTED_MODULE_FOLDER_IDS,
  assertManifestIndexOmitsOptionals,
  assertNoOmittedTrees,
  buildCoreManifestIndexSource,
  buildCoreStarforgeModulesJson,
  rewriteNextConfigTranspile,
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
  if (parts[0] === 'modules' && parts[1] && (OMITTED_MODULE_FOLDER_IDS as readonly string[]).includes(parts[1])) {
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
}

function rewriteStaging(stagingRoot: string, version: string): void {
  const pkgPath = path.join(stagingRoot, 'package.json')
  const pkg = slimPackageJson(readJson<PackageJsonLike>(pkgPath), { version })
  writeJson(pkgPath, pkg)

  const tsPath = path.join(stagingRoot, 'tsconfig.json')
  writeJson(tsPath, slimTsconfigPaths(readJson<TsconfigLike>(tsPath)))

  const nextPath = path.join(stagingRoot, 'next.config.ts')
  writeFileSync(nextPath, rewriteNextConfigTranspile(readFileSync(nextPath, 'utf8')), 'utf8')

  writeJson(path.join(stagingRoot, 'starforge.modules.json'), buildCoreStarforgeModulesJson(version))

  const manifestPath = path.join(stagingRoot, 'src', 'modules', 'manifest-index.ts')
  const manifestSource = buildCoreManifestIndexSource()
  const badImports = assertManifestIndexOmitsOptionals(manifestSource)
  if (badImports.length) {
    fail(`core manifest-index still references omitted modules: ${badImports.join(', ')}`)
  }
  writeFileSync(manifestPath, manifestSource, 'utf8')

  // Pages (and any other keeper) may declare optionalRequires of packs that are
  // not on disk in the core package. Strip those so modules:generate can run.
  for (const folder of KEPT_MODULE_FOLDER_IDS) {
    const packManifest = path.join(stagingRoot, 'src', 'modules', folder, 'manifest.ts')
    if (!existsSync(packManifest)) continue
    const before = readFileSync(packManifest, 'utf8')
    const after = stripOmittedOptionalRequires(before)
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
  return stable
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

function main(): void {
  const { verify, skipInstall } = parseArgs(process.argv.slice(2))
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

  const tarball = npmPack(stagingRoot, version)
  const publishState = tryPublish(stagingRoot)

  if (verify) {
    if (skipInstall) fail('--verify requires install (omit --skip-install)')
    verifyUnpack(tarball)
  }

  log(`done name=${CORE_PACKAGE_NAME} version=${version} publish=${publishState} tarball=${tarball}`)
}

main()
