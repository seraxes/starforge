/**
 * Confirm for Settings → Modules Remove and Core Update.
 * Remove: UI uses AdminConfirmDialog; the form still posts `modulesConfirm=id`.
 * Core Update: typed `modulesConfirm` must equal `core`.
 * Install and Update do not require `modulesConfirm`.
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
 * Core Update: `modulesConfirm` must equal `core`.
 * Install / Update: always accepted (field unused).
 */
export function checkModulesRowConfirm(input: {
  action: ModulesRowConfirmAction
  moduleId?: string
  confirm: string
}): ModulesRowConfirmResult {
  const confirm = input.confirm.trim()

  if (input.action === 'install' || input.action === 'update') {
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

  if (input.action === 'core-update') {
    if (confirm !== 'core') {
      return {
        ok: false,
        error: 'Type core to confirm Core Update.',
      }
    }
    return { ok: true }
  }

  return { ok: false, error: 'Unknown modules action.' }
}
