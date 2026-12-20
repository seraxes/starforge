import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  auditPinnedPackCompat,
  collectStaticPackImports,
  readPinnedPackCompatBaseline,
} from './lib/pinned-pack-compat.mts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

describe('pinned pack compatibility', () => {
  it('accepts the current host shims against the Core 0.1.68 pack pins', () => {
    const baseline = readPinnedPackCompatBaseline(ROOT)
    assert.equal(baseline.baselineCore, '0.1.68')
    assert.equal(baseline.packs['module-subscriptions']?.exports['./api.server'], undefined)
    assert.deepEqual(auditPinnedPackCompat(ROOT, baseline), [])
  })

  it('fails when a host shim statically imports a pack path the baseline pin lacks', () => {
    const baseline = readPinnedPackCompatBaseline(ROOT)
    const broken = collectStaticPackImports(
      "export * from '@seraxes/module-subscriptions/api.server'\n",
    )
    assert.equal(broken[0]?.spec, '@seraxes/module-subscriptions/api.server')
    assert.equal(
      baseline.packs['module-subscriptions']?.exports['./api.server'],
      undefined,
    )
    const current = readFileSync(
      path.join(ROOT, 'src/modules/subscriptions/api.server.ts'),
      'utf8',
    )
    assert.equal(
      collectStaticPackImports(current).some(
        (row) => row.spec === '@seraxes/module-subscriptions/api.server',
      ),
      false,
    )
  })
})
