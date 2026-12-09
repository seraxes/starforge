/**
 * Confirm for Settings → Modules Remove.
 * Remove: UI uses AdminConfirmDialog; the form posts `modulesConfirm=id`.
 * Install, pack Update, and Core Update do not require `modulesConfirm`.
 */

export type ModulesRowConfirmAction =
  | 'install'
  | 'update'
  | 'remove'
  | 'core-update'

export type ModulesRowConfirmResult =
  | { ok: true }
  | { ok: false; error: string }

/**
 * Remove: `modulesConfirm` must equal the module id.
 * Install / Update / Core Update: always accepted (field unused).
 */
export function checkModulesRowConfirm(input: {
  action: ModulesRowConfirmAction
  moduleId?: string
  confirm: string
}): ModulesRowConfirmResult {
  const confirm = input.confirm.trim()

  if (
    input.action === 'install' ||
    input.action === 'update' ||
    input.action === 'core-update'
  ) {
    return { ok: true }
  }

  if (input.action === 'remove') {
    const moduleId = input.moduleId?.trim() ?? ''
    if (!moduleId || confirm !== moduleId) {
      return {
        ok: false,
        error: 'Type the module id to confirm Remove.',
      }
    }
    return { ok: true }
  }

  return { ok: false, error: 'Unknown modules action.' }
}
