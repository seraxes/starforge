/**
 * Node ESM loader: resolve `server-only` to an empty shim for CLI runs.
 *
 * Use the sync registerHooks API when Node has it. The async register()
 * hook deadlocks on Node 26 when this file is loaded via NODE_OPTIONS and
 * tsx registers its own loader as well. The resolve result is the same.
 *
 * Usage: node --import ./scripts/stub-server-only-loader.mjs …
 */
import { existsSync, statSync } from 'node:fs'
import * as nodeModule from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const shim = pathToFileURL(
  join(dirname(fileURLToPath(import.meta.url)), 'server-only-shim.mjs'),
).href

function aliasFile(specifier) {
  let base = ''
  if (specifier.startsWith('@/')) {
    base = join(root, 'src', specifier.slice(2))
  } else if (specifier.startsWith('@seraxes/module-')) {
    const rest = specifier.slice('@seraxes/'.length)
    const slash = rest.indexOf('/')
    const pkg = slash === -1 ? rest : rest.slice(0, slash)
    const sub = slash === -1 ? 'index' : rest.slice(slash + 1)
    base = join(root, 'packages', pkg, 'src', sub)
  } else {
    return ''
  }
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.mts`,
    `${base}.js`,
    join(base, 'index.ts'),
  ]
  return candidates.find((file) => existsSync(file) && statSync(file).isFile()) ?? ''
}

if (typeof nodeModule.registerHooks === 'function') {
  nodeModule.registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === 'server-only') {
        return { shortCircuit: true, url: shim }
      }
      const aliased = aliasFile(specifier)
      if (aliased) {
        return { shortCircuit: true, url: pathToFileURL(aliased).href }
      }
      return nextResolve(specifier, context)
    },
  })
} else {
  nodeModule.register('./stub-server-only-hook.mjs', import.meta.url)
}
