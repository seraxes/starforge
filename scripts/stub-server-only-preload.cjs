/**
 * Preload for installer CLI (tsx compiles imports to require).
 * The ESM --import hook does not intercept that require, so sign-up throws
 * "server-only" and the browser page restarts the install.
 *
 *   node --require ./scripts/stub-server-only-preload.cjs …
 */
const { registerHooks } = require('node:module')

function isServerOnlyUrl(url) {
  return String(url).replace(/\\/g, '/').includes('/node_modules/server-only/')
}

// tsx resolves `server-only` to the real file, then Node loads that file.
// registerHooks runs on that URL before the package's throw executes.
if (typeof registerHooks === 'function') {
  registerHooks({
    load(url, context, nextLoad) {
      if (isServerOnlyUrl(url)) {
        return {
          format: 'commonjs',
          source: 'module.exports = {}\n',
          shortCircuit: true,
        }
      }
      return nextLoad(url, context)
    },
  })
}
