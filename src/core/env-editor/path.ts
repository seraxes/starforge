import path from 'node:path'

/**
 * File Chrome → Environment reads and writes.
 * Live unit sets STARFORGE_ENV_FILE to `<install>/.env`.
 * Local `next dev` keeps the `.env.local` overlay.
 */
export function getEnvEditorFilePath(
  env: NodeJS.ProcessEnv = process.env,
  cwd: string = process.cwd(),
): string {
  const explicit = env.STARFORGE_ENV_FILE?.trim()
  if (explicit) return explicit
  if ((env.NODE_ENV ?? '').trim() === 'production') {
    return path.join(cwd, '.env')
  }
  return path.join(cwd, '.env.local')
}
