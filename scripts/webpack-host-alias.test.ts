import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  applyWebpackHostSrcAlias,
  hostSrcAliasPath,
} from './lib/webpack-host-alias.mts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)

type EnhancedResolve = {
  ResolverFactory: {
    createResolver: (options: Record<string, unknown>) => {
      resolve: (
        context: object,
        path: string,
        request: string,
        resolveContext: object,
        callback: (err: Error | null | undefined, result?: string) => void,
      ) => void
    }
  }
  CachedInputFileSystem: new (fs: typeof import('node:fs'), duration: number) => unknown
}

function loadEnhancedResolve(): EnhancedResolve {
  try {
    return require('enhanced-resolve') as EnhancedResolve
  } catch {
    return require('next/dist/compiled/enhanced-resolve') as EnhancedResolve
  }
}

function resolveRequest(
  issuerFile: string,
  request: string,
  alias?: Record<string, string>,
): Promise<string> {
  const fs = require('node:fs') as typeof import('node:fs')
  const enhanced = loadEnhancedResolve()
  const resolver = enhanced.ResolverFactory.createResolver({
    fileSystem: new enhanced.CachedInputFileSystem(fs, 4000),
    extensions: ['.tsx', '.ts', '.js', '.jsx'],
    alias: alias ?? {},
    modules: ['node_modules'],
  })
  return new Promise((resolve, reject) => {
    resolver.resolve({}, path.dirname(issuerFile), request, {}, (err, result) => {
      if (err || !result) {
        reject(err ?? new Error(`unresolved ${request}`))
        return
      }
      resolve(result)
    })
  })
}

describe('webpack host @ alias', () => {
  it('success: maps @ to src on an object alias', () => {
    const config = applyWebpackHostSrcAlias(
      { resolve: { alias: { react: 'react' } as Record<string, string> } },
      ROOT,
    )
    const alias = config.resolve?.alias
    assert.ok(alias && !Array.isArray(alias))
    assert.equal(alias['@'], hostSrcAliasPath(ROOT))
    assert.equal(alias.react, 'react')
  })

  it('success: resolves host @/ imports from a registry pack under node_modules', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'sf-webpack-alias-'))
    try {
      const issuer = path.join(dir, 'node_modules', '@seraxes', 'module-ads', 'src', 'admin', 'campaigns-manager.tsx')
      mkdirSync(path.dirname(issuer), { recursive: true })
      writeFileSync(issuer, "import '@/components/admin/AdminConfirmDialog'\n")
      const resolved = await resolveRequest(issuer, '@/components/admin/AdminConfirmDialog', {
        '@': hostSrcAliasPath(ROOT),
      })
      assert.equal(
        path.normalize(resolved),
        path.normalize(path.join(ROOT, 'src', 'components', 'admin', 'AdminConfirmDialog.tsx')),
      )
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('failure: a node_modules pack cannot resolve @/ without the host alias', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'sf-webpack-alias-miss-'))
    try {
      const issuer = path.join(dir, 'node_modules', '@seraxes', 'module-ads', 'src', 'admin', 'campaigns-manager.tsx')
      mkdirSync(path.dirname(issuer), { recursive: true })
      writeFileSync(issuer, "import '@/components/admin/AdminConfirmDialog'\n")
      await assert.rejects(
        () => resolveRequest(issuer, '@/components/admin/AdminConfirmDialog'),
        /Can't resolve|Cannot resolve|Module not found|ENOENT|not found/i,
      )
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
