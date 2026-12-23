/**
 * Write vs read-only policy for the Environment editor.
 * Unset STARFORGE_ENV_EDITOR allows writes after the developer-admin unlock.
 * `off` or `readonly` forces read-only.
 */

export type EnvEditorWriteMode = 'write' | 'readonly'

export function getEnvEditorWriteMode(): EnvEditorWriteMode {
  const override = (process.env.STARFORGE_ENV_EDITOR ?? '').trim().toLowerCase()
  if (override === 'off' || override === 'readonly') return 'readonly'
  return 'write'
}

export function envEditorIsWritable(): boolean {
  return getEnvEditorWriteMode() === 'write'
}
