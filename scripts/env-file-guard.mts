/**
 * Restore `<install>/.env` from its backup when needed, then refresh the copy.
 * If that file is missing, copy `/etc/starforge/starforge.env` first.
 * Does not print file contents.
 *
 * Usage:
 *   node scripts/env-file-guard.mts
 *   node scripts/env-file-guard.mts --env /var/www/starforge/.env
 */

import { defaultEnvFilePath } from './lib/install-core.mts'
import { guardEnvFile } from './lib/env-file-guard.mts'

function parseEnvPath(argv: string[]): string {
  const idx = argv.indexOf('--env')
  if (idx >= 0 && argv[idx + 1]) return argv[idx + 1]
  return process.env.STARFORGE_ENV_FILE?.trim() || defaultEnvFilePath()
}

const result = guardEnvFile({ envFilePath: parseEnvPath(process.argv.slice(2)) })
if (!result.ok) {
  console.error(result.detail)
  process.exit(1)
}
console.log(result.detail)
