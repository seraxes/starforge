import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'

import {
  CORE_PACKAGE_NAME,
  DEFAULT_PACK_MODULE_IDS,
  OMITTED_MODULE_FOLDER_IDS,
  OMITTED_NPM_PACKAGE_NAMES,
  assertManifestIndexOmitsOptionals,
  assertNoOmittedTrees,
  stripUnpublishedHostFromManifestIndex,
  buildCoreStarforgeModulesJson,
  rewriteNextConfigTranspile,
  missingCorePackageFiles,
  slimPackageJson,
  keepModulesWhosePackIsPresent,
  unresolvedOptionalPackFolders,
  withMissingPackTypecheckExcludes,
  withAllowImportingTsExtensions,
  applyMissingPackTypecheckExcludes,
  applyMissingPackTranspilePackages,
  missingTranspilePackages,
  withMissingTranspilePackages,
  slimTsconfigPaths,
  slimTranspilePackages,
  stripOmittedOptionalRequires,
} from './lib/pack-core-package.mts'

describe('pack-core-package helpers', () => {
  it('default pack includes Consent and keepers, not optional P1–P16 ids', () => {
    assert.ok(DEFAULT_PACK_MODULE_IDS.includes('product:consent'))
    assert.ok(DEFAULT_PACK_MODULE_IDS.includes('product:media'))
    assert.ok(DEFAULT_PACK_MODULE_IDS.includes('product:forms'))
    assert.ok(DEFAULT_PACK_MODULE_IDS.includes('product:pages'))
    assert.ok(DEFAULT_PACK_MODULE_IDS.includes('product:email-manager'))
    assert.ok(DEFAULT_PACK_MODULE_IDS.includes('product:rich-editor'))
    const ids: readonly string[] = DEFAULT_PACK_MODULE_IDS
    assert.ok(!ids.includes('product:social'))
    assert.ok(!ids.includes('product:events'))
    assert.ok(!ids.includes('notice-bar'))
    assert.ok(!ids.includes('product:payments'))
    assert.ok(!ids.includes('product:fleet'))
  })

  it('omitted folder list covers P1–P16 ids', () => {
    for (const id of [
      'audit',
      'lexical-editor',
      'search',
      'redirects',
      'pwa',
      'maps',
      'documents',
      'profiles',
      'payments',
      'subscriptions',
      'onboarding',
      'events',
      'marketplace',
      'social',
      'ads',
      'notice-bar',
    ] as const) {
      assert.ok((OMITTED_MODULE_FOLDER_IDS as readonly string[]).includes(id), id)
    }
  })

  it('skips a moved-out pack when its package is missing and keeps it when present', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-pack-present-'))
    const manifests = [
      { id: 'product:media' },
      { id: 'product:resources' },
      { id: 'product:support', requires: ['product:media'] },
      { id: 'driver-home', requires: ['product:resources'] },
    ]
    try {
      const missing = keepModulesWhosePackIsPresent(
        root,
        ['product:media', 'product:resources', 'product:support', 'driver-home'],
        manifests,
      )
      assert.deepEqual(missing.kept, ['product:media'])
      assert.deepEqual(missing.skipped, ['product:resources', 'product:support', 'driver-home'])

      const packDir = path.join(root, 'node_modules', '@seraxes', 'module-resources')
      mkdirSync(packDir, { recursive: true })
      writeFileSync(path.join(packDir, 'package.json'), '{}')
      const stub = keepModulesWhosePackIsPresent(
        root,
        ['product:media', 'product:resources', 'driver-home'],
        manifests,
      )
      assert.deepEqual(stub.kept, ['product:media'])
      assert.deepEqual(stub.skipped, ['product:resources', 'driver-home'])

      mkdirSync(path.join(packDir, 'src'), { recursive: true })
      writeFileSync(path.join(packDir, 'src', 'index.ts'), 'export {}\n')
      const installed = keepModulesWhosePackIsPresent(
        root,
        ['product:media', 'product:resources', 'driver-home'],
        manifests,
      )
      assert.deepEqual(installed.kept, ['product:media', 'product:resources', 'driver-home'])
      assert.deepEqual(installed.skipped, [])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('excludes missing pack shims and the tests that import them', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-pack-exclude-'))
    try {
      assert.deepEqual(unresolvedOptionalPackFolders(root).includes('resources'), true)
      const next = withMissingPackTypecheckExcludes(
        { exclude: ['node_modules'] },
        ['resources', 'support'],
      )
      const exclude = next.exclude as string[]
      assert.ok(exclude.includes('src/modules/resources/**'))
      assert.ok(exclude.includes('src/modules/support/**'))
      assert.ok(exclude.includes('**/*.test.ts'))
      assert.ok(exclude.includes('scripts/**/*.test.ts'))
      const again = withMissingPackTypecheckExcludes(next, ['resources', 'support'])
      assert.equal(again, next)
      const unchanged = withMissingPackTypecheckExcludes({ exclude: ['node_modules'] }, [])
      assert.deepEqual(unchanged.exclude, ['node_modules'])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('slimPackageJson keeps install.sh so bootstrap can unpack the installer', () => {
    const next = slimPackageJson({ name: 'starforge', version: '0.1.0', private: true }, { version: '0.1.1' })
    const files = Array.isArray(next.files) ? next.files.map(String) : []
    assert.deepEqual(missingCorePackageFiles(files), [])
    assert.ok(files.includes('module-catalog.json'), 'core package ships module-catalog.json')
    assert.equal(next.version, '0.1.1')
  })

  it('missingCorePackageFiles reports a file list that omits install.sh', () => {
    assert.deepEqual(missingCorePackageFiles(['scripts', 'src']), ['install.sh'])
  })

  it('slimPackageJson drops optional module deps and keeps consent file:', () => {
    const next = slimPackageJson(
      {
        name: 'starforge',
        version: '0.1.0',
        private: true,
        dependencies: {
          next: '^16',
          '@seraxes/module-consent': 'file:packages/module-consent',
          '@seraxes/module-social': 'file:packages/module-social',
          '@seraxes/module-ads': 'file:packages/module-ads',
        },
      },
      { version: '0.1.0' },
    )
    assert.equal(next.name, CORE_PACKAGE_NAME)
    assert.equal(next.private, false)
    assert.equal(next.dependencies?.['@seraxes/module-consent'], 'file:packages/module-consent')
    assert.equal(next.dependencies?.['@seraxes/module-social'], undefined)
    assert.equal(next.dependencies?.['@seraxes/module-ads'], undefined)
    assert.equal(
      (next.publishConfig as { registry?: string } | undefined)?.registry,
      'https://npm.pkg.github.com',
    )
  })

  it('slimPackageJson refuses to leave omitted npm names', () => {
    const next = slimPackageJson(
      {
        dependencies: Object.fromEntries(OMITTED_NPM_PACKAGE_NAMES.map((n) => [n, 'file:x'])),
      },
      { version: '1.2.3' },
    )
    for (const name of OMITTED_NPM_PACKAGE_NAMES) {
      assert.equal(next.dependencies?.[name], undefined, name)
    }
  })

  it('slimTsconfigPaths keeps only consent aliases', () => {
    const next = slimTsconfigPaths({
      compilerOptions: {
        paths: {
          '@/*': ['./src/*'],
          '@seraxes/module-consent': ['./packages/module-consent/src/index.ts'],
          '@seraxes/module-consent/*': ['./packages/module-consent/src/*'],
          '@seraxes/module-social': ['./packages/module-social/src/index.ts'],
          '@seraxes/module-social/*': ['./packages/module-social/src/*'],
        },
      },
    })
    const paths = next.compilerOptions?.paths ?? {}
    assert.ok(paths['@/*'])
    assert.ok(paths['@seraxes/module-consent'])
    assert.ok(paths['@seraxes/module-consent/*'])
    assert.equal(paths['@seraxes/module-social'], undefined)
    assert.equal(paths['@seraxes/module-social/*'], undefined)
    assert.equal(next.compilerOptions?.allowImportingTsExtensions, true)
  })

  it('success: turns on allowImportingTsExtensions when the instance tsconfig lacks it', () => {
    const next = withAllowImportingTsExtensions({
      compilerOptions: { strict: true },
    })
    assert.equal(next.compilerOptions?.allowImportingTsExtensions, true)
    assert.equal(next.compilerOptions?.strict, true)
    const already = withAllowImportingTsExtensions(next)
    assert.equal(already, next)
  })

  it('failure: a tsconfig that already allows .mts imports is left unchanged', () => {
    const current = {
      compilerOptions: { allowImportingTsExtensions: true, noEmit: true },
    }
    assert.equal(withAllowImportingTsExtensions(current), current)
  })

  it('success: generate writes allowImportingTsExtensions onto an older instance tsconfig', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-tsconfig-heal-'))
    try {
      writeFileSync(
        path.join(root, 'tsconfig.json'),
        `${JSON.stringify({ compilerOptions: { strict: true, noEmit: true } }, null, 2)}\n`,
      )
      applyMissingPackTypecheckExcludes(root)
      const written = JSON.parse(readFileSync(path.join(root, 'tsconfig.json'), 'utf8')) as {
        compilerOptions?: { allowImportingTsExtensions?: unknown }
      }
      assert.equal(written.compilerOptions?.allowImportingTsExtensions, true)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('slimTranspilePackages keeps only consent', () => {
    assert.deepEqual(
      slimTranspilePackages([
        '@seraxes/module-notice-bar',
        '@seraxes/module-consent',
        '@seraxes/module-social',
      ]),
      ['@seraxes/module-consent'],
    )
  })

  it('buildCoreStarforgeModulesJson is default flavor with consent only in registry', () => {
    const file = buildCoreStarforgeModulesJson('0.1.0')
    assert.equal(file.flavor, 'default')
    const registry = file.registryPackages as Record<string, { name: string }>
    assert.equal(Object.keys(registry).length, 1)
    assert.equal(registry['product:consent']?.name, '@seraxes/module-consent')
    const preset = file.presets as { default: string[] }
    assert.ok(preset.default.includes('product:pages'))
    assert.ok(!preset.default.includes('product:social'))
  })

  it('core manifest-index keeps installer shims and drops unpublished hosts', () => {
    const source = stripUnpublishedHostFromManifestIndex(`
import socialManifest from './social/manifest'
import supportManifest from './support/manifest'
import resourcesManifest from './resources/manifest'
import inspectionManifest from './inspection/manifest'
import adsManifest from './ads/manifest'
export const ALL_MODULE_MANIFESTS = [
  socialManifest,
  supportManifest,
  resourcesManifest,
  inspectionManifest,
  adsManifest,
]
`)
    assert.equal(assertManifestIndexOmitsOptionals(source).length, 0)
    assert.ok(source.includes("./social/manifest"))
    assert.ok(source.includes("./ads/manifest"))
    assert.ok(source.includes("./support/manifest"))
    assert.ok(source.includes("supportManifest"))
    assert.ok(source.includes("./resources/manifest"))
    assert.ok(source.includes("resourcesManifest"))
    assert.ok(source.includes("./inspection/manifest"))
    assert.ok(source.includes("inspectionManifest"))
  })

  it('assertNoOmittedTrees reports optional paths (failure path)', () => {
    const bad = assertNoOmittedTrees([
      'src/modules/media',
      'src/modules/social',
      'src/modules/support',
      'src/modules/resources',
      'src/modules/inspection',
      'packages/module-consent',
      'packages/module-events',
      'packages/module-support',
      'packages/module-resources',
      'packages/module-inspection',
    ])
    assert.deepEqual(bad, [
      'packages/module-events',
      'packages/module-inspection',
      'packages/module-resources',
      'packages/module-support',
    ])
  })

  it('assertNoOmittedTrees accepts default-pack trees (success path)', () => {
    const bad = assertNoOmittedTrees([
      'src/modules/media',
      'src/modules/forms',
      'src/modules/pages',
      'src/modules/consent',
      'packages/module-consent',
    ])
    assert.deepEqual(bad, [])
  })

  it('rewriteNextConfigTranspile collapses transpilePackages to consent', () => {
    const input = `const nextConfig = {
  transpilePackages: [
    '@seraxes/module-notice-bar',
    '@seraxes/module-consent',
    '@seraxes/module-social',
  ],
  agentRules: false,
}
`
    const out = rewriteNextConfigTranspile(input)
    assert.ok(out.includes("'@seraxes/module-consent'"))
    assert.ok(out.includes('module-social'))
    assert.ok(out.includes('module-notice-bar'))
  })

  it('rewriteNextConfigTranspile fails when transpilePackages is missing', () => {
    assert.throws(() => rewriteNextConfigTranspile('export default {}'), /transpilePackages/)
  })

  it('success: adds Support to an older instance transpilePackages list', () => {
    const input = `const nextConfig = {
  transpilePackages: [
    '@seraxes/module-consent',
    '@seraxes/module-social',
  ],
}
`
    assert.deepEqual(missingTranspilePackages(input).includes('@seraxes/module-support'), true)
    const out = withMissingTranspilePackages(input)
    assert.ok(out.includes("'@seraxes/module-support'"))
    assert.ok(out.includes("'@seraxes/module-social'"))
    assert.deepEqual(missingTranspilePackages(out), [])
  })

  it('success: generate writes missing transpilePackages onto an older instance next.config', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-transpile-heal-'))
    try {
      writeFileSync(
        path.join(root, 'next.config.ts'),
        `const nextConfig = {\n  transpilePackages: [\n    '@seraxes/module-consent',\n  ],\n}\n`,
      )
      const added = applyMissingPackTranspilePackages(root)
      assert.ok(added.includes('@seraxes/module-support'))
      const written = readFileSync(path.join(root, 'next.config.ts'), 'utf8')
      assert.ok(written.includes("'@seraxes/module-support'"))
      assert.deepEqual(applyMissingPackTranspilePackages(root), [])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('failure: next.config without transpilePackages is refused', () => {
    assert.throws(() => withMissingTranspilePackages('export default {}'), /transpilePackages/)
  })

  it('failure: generate refuses a tree with no next.config.ts', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-transpile-missing-'))
    try {
      assert.throws(() => applyMissingPackTranspilePackages(root), /next\.config\.ts is missing/)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('stripOmittedOptionalRequires drops Social from Pages (success path)', () => {
    const src = `export default defineStarforgeModule({
  id: 'product:pages',
  requires: ['product:rich-editor', 'product:media'],
  optionalRequires: ['product:social'],
  version: '0.1.0',
})
`
    const out = stripOmittedOptionalRequires(src)
    assert.ok(out.includes('optionalRequires: []'))
    assert.ok(!out.includes('product:social'))
  })

  it('pass: pwa shell points at importPath and does not import the package shim', () => {
    const src = readFileSync(
      path.join(import.meta.dirname, '..', 'src', 'modules', 'pwa', 'manifest.ts'),
      'utf8',
    )
    assert.match(src, /@\/modules\/pwa\/public\/PwaHead/)
    assert.doesNotMatch(src, /import\('\.\/public\/Pwa/)
  })

  it('stripOmittedOptionalRequires keeps in-pack optionals (failure path guard)', () => {
    const src = `optionalRequires: ['product:email-manager', 'product:social'],`
    const out = stripOmittedOptionalRequires(src)
    assert.equal(out, `optionalRequires: ['product:email-manager'],`)
  })
})
