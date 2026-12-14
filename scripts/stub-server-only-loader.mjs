/**
 * Node ESM loader: resolve `server-only` to an empty shim for CLI runs.
 *
 * Use the sync registerHooks API when Node has it. The async register()
 * hook deadlocks on Node 26 when this file is loaded via NODE_OPTIONS and
 * tsx registers its own loader as well. The resolve result is the same.
 *
 * Usage: node --import ./scripts/stub-server-only-loader.mjs …
 */
import * as nodeModule from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const shim = pathToFileURL(
  join(dirname(fileURLToPath(import.meta.url)), 'server-only-shim.mjs'),
).href

if (typeof nodeModule.registerHooks === 'function') {
  nodeModule.registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === 'server-only') {
        return { shortCircuit: true, url: shim }
      }
      return nextResolve(specifier, context)
    },
  })
} else {
  nodeModule.register('./stub-server-only-hook.mjs', import.meta.url)
}
