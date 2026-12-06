import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  CORE_PACKAGE_NAME,
  DEFAULT_PACK_MODULE_IDS,
  OMITTED_MODULE_FOLDER_IDS,
  OMITTED_NPM_PACKAGE_NAMES,
  assertManifestIndexOmitsOptionals,
  assertNoOmittedTrees,
  buildCoreManifestIndexSource,
  buildCoreStarforgeModulesJson,
  rewriteNextConfigTranspile,
  slimPackageJson,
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

  it('slimPackageJson drops optional module deps and keeps consent file:', () => {
    const next = slimPackageJson(
      {
        name: 'starforge',
        version: '0.1.0',
        private: true,
        dependencies: {
          next: '^16',
          '@starforge/module-consent': 'file:packages/module-consent',
          '@starforge/module-social': 'file:packages/module-social',
          '@starforge/module-ads': 'file:packages/module-ads',
        },
      },
      { version: '0.1.0' },
    )
    assert.equal(next.name, CORE_PACKAGE_NAME)
    assert.equal(next.private, false)
    assert.equal(next.dependencies?.['@starforge/module-consent'], 'file:packages/module-consent')
    assert.equal(next.dependencies?.['@starforge/module-social'], undefined)
    assert.equal(next.dependencies?.['@starforge/module-ads'], undefined)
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
          '@starforge/module-consent': ['./packages/module-consent/src/index.ts'],
          '@starforge/module-consent/*': ['./packages/module-consent/src/*'],
          '@starforge/module-social': ['./packages/module-social/src/index.ts'],
          '@starforge/module-social/*': ['./packages/module-social/src/*'],
        },
      },
    })
    const paths = next.compilerOptions?.paths ?? {}
    assert.ok(paths['@/*'])
    assert.ok(paths['@starforge/module-consent'])
    assert.ok(paths['@starforge/module-consent/*'])
    assert.equal(paths['@starforge/module-social'], undefined)
    assert.equal(paths['@starforge/module-social/*'], undefined)
  })

  it('slimTranspilePackages keeps only consent', () => {
    assert.deepEqual(
      slimTranspilePackages([
        '@starforge/module-notice-bar',
        '@starforge/module-consent',
        '@starforge/module-social',
      ]),
      ['@starforge/module-consent'],
    )
  })

  it('buildCoreStarforgeModulesJson is default flavor with consent only in registry', () => {
    const file = buildCoreStarforgeModulesJson('0.1.0')
    assert.equal(file.flavor, 'default')
    const registry = file.registryPackages as Record<string, { name: string }>
    assert.equal(Object.keys(registry).length, 1)
    assert.equal(registry['product:consent']?.name, '@starforge/module-consent')
    const preset = file.presets as { default: string[] }
    assert.ok(preset.default.includes('product:pages'))
    assert.ok(!preset.default.includes('product:social'))
  })

  it('core manifest-index source does not import omitted folders', () => {
    const source = buildCoreManifestIndexSource()
    assert.equal(assertManifestIndexOmitsOptionals(source).length, 0)
    assert.ok(source.includes("./consent/manifest"))
    assert.ok(source.includes("./forms/manifest"))
    assert.ok(!source.includes("./social/"))
    assert.ok(!source.includes("./events/"))
  })

  it('assertNoOmittedTrees reports optional paths (failure path)', () => {
    const bad = assertNoOmittedTrees([
      'src/modules/media',
      'src/modules/social',
      'packages/module-consent',
      'packages/module-events',
    ])
    assert.deepEqual(bad, ['packages/module-events', 'src/modules/social'])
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
    '@starforge/module-notice-bar',
    '@starforge/module-consent',
    '@starforge/module-social',
  ],
  agentRules: false,
}
`
    const out = rewriteNextConfigTranspile(input)
    assert.ok(out.includes("'@starforge/module-consent'"))
    assert.ok(!out.includes('module-social'))
    assert.ok(!out.includes('module-notice-bar'))
  })

  it('rewriteNextConfigTranspile fails when transpilePackages is missing', () => {
    assert.throws(() => rewriteNextConfigTranspile('export default {}'), /transpilePackages/)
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

  it('stripOmittedOptionalRequires keeps in-pack optionals (failure path guard)', () => {
    const src = `optionalRequires: ['product:email-manager', 'product:social'],`
    const out = stripOmittedOptionalRequires(src)
    assert.equal(out, `optionalRequires: ['product:email-manager'],`)
  })
})
