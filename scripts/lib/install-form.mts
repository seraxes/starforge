/**
 * Shared install form field model (B1).
 *
 * Terminal prompts and the later browser form both take labels and ids from here.
 * Optional module checkboxes come from INSTALLER_OPTIONAL_MODULE_IDS.
 * Default-pack ids (including Consent) are locked — never checkboxes.
 * Do not paste a second module list into HTML or this file.
 */

import {
  DEFAULT_NPM_AUTH_FILE_PATH,
  normalizeSiteUrl,
  type InstallResult,
} from './install-core.mts'
import {
  DEFAULT_PACK_MODULE_IDS,
  INSTALLER_OPTIONAL_MODULE_IDS,
  MIN_OWNER_PASSWORD_LENGTH,
  assertOwnerPassword,
} from './install-configure.mts'

export { DEFAULT_NPM_AUTH_FILE_PATH, MIN_OWNER_PASSWORD_LENGTH }

export type InstallFormFieldKind = 'text' | 'password' | 'checkbox' | 'locked'

export type InstallFormField = {
  /** Stable form / prompt id. */
  id: string
  /** Display label (module id for checkbox / locked rows). */
  label: string
  kind: InstallFormFieldKind
  /** Full terminal question string, including trailing punctuation. */
  terminalPrompt: string
  /** Hide typed input (password / token). */
  secret?: boolean
  /** Blank value is allowed (owner password → generate later). */
  allowBlank?: boolean
  /** Minimum length when a value is typed. */
  minLength?: number
  /** Module id for checkbox / locked rows. */
  moduleId?: string
  /** Token must never be an argv flag. */
  neverArgv?: boolean
  /** Token must never be a starforge.env key. */
  neverStarforgeEnv?: boolean
}

/** Stable ids for non-module fields (order matches buildInstallFormFields). */
export const INSTALL_FORM_FIELD_ID = {
  siteUrl: 'site-url',
  databaseUrl: 'database-url',
  redisUrl: 'redis-url',
  ownerEmail: 'owner-email',
  ownerName: 'owner-name',
  ownerPassword: 'owner-password',
  confirmPassword: 'confirm-password',
  githubToken: 'github-packages-token',
} as const

export type InstallFormFieldId =
  (typeof INSTALL_FORM_FIELD_ID)[keyof typeof INSTALL_FORM_FIELD_ID]

function moduleFieldId(moduleId: string): string {
  return `module:${moduleId}`
}

/**
 * Site URL rule — same as normalizeSiteUrl in install-core (https only).
 * Named assertSiteUrl for the form / browser validators.
 */
export function assertSiteUrl(raw: string): InstallResult & { url?: string } {
  return normalizeSiteUrl(raw)
}

/**
 * Owner password rule for typed values.
 * Blank is allowed (generate later); when typed, min length + confirm match.
 */
export function assertInstallFormOwnerPassword(
  password: string,
  confirmPassword: string,
): InstallResult {
  if (!password.trim()) {
    return { ok: true, detail: 'Blank password — generate later' }
  }
  return assertOwnerPassword(password, confirmPassword)
}

export function findInstallFormField(
  fields: readonly InstallFormField[],
  id: string,
): InstallFormField | undefined {
  return fields.find((field) => field.id === id)
}

export function requireInstallFormField(
  fields: readonly InstallFormField[],
  id: string,
): InstallFormField {
  const field = findInstallFormField(fields, id)
  if (!field) {
    throw new Error(`Install form field missing: ${id}`)
  }
  return field
}

export function listInstallFormCheckboxModuleIds(
  fields: readonly InstallFormField[],
): string[] {
  return fields
    .filter((field) => field.kind === 'checkbox')
    .map((field) => field.moduleId)
    .filter((id): id is string => Boolean(id))
}

export function listInstallFormLockedModuleIds(
  fields: readonly InstallFormField[],
): string[] {
  return fields
    .filter((field) => field.kind === 'locked')
    .map((field) => field.moduleId)
    .filter((id): id is string => Boolean(id))
}

/**
 * One field list for the terminal installer and the later browser form.
 * GitHub Packages token is included only when the npm-token file is missing.
 */
export function buildInstallFormFields(opts: {
  npmAuthFileExists: boolean
}): InstallFormField[] {
  const fields: InstallFormField[] = [
    {
      id: INSTALL_FORM_FIELD_ID.siteUrl,
      label: 'Site URL (https://…)',
      kind: 'text',
      terminalPrompt: 'Site URL (https://…): ',
    },
    {
      id: INSTALL_FORM_FIELD_ID.databaseUrl,
      label: 'DATABASE_URL',
      kind: 'text',
      terminalPrompt: 'DATABASE_URL: ',
    },
    {
      id: INSTALL_FORM_FIELD_ID.redisUrl,
      label: 'REDIS_URL',
      kind: 'text',
      terminalPrompt: 'REDIS_URL: ',
    },
    {
      id: INSTALL_FORM_FIELD_ID.ownerEmail,
      label: 'Owner email',
      kind: 'text',
      terminalPrompt: 'Owner email: ',
    },
    {
      id: INSTALL_FORM_FIELD_ID.ownerName,
      label: 'Owner name',
      kind: 'text',
      terminalPrompt: 'Owner name: ',
    },
    {
      id: INSTALL_FORM_FIELD_ID.ownerPassword,
      label: 'Owner password (blank = generate)',
      kind: 'password',
      terminalPrompt: 'Owner password (blank = generate): ',
      secret: true,
      allowBlank: true,
      minLength: MIN_OWNER_PASSWORD_LENGTH,
    },
    {
      id: INSTALL_FORM_FIELD_ID.confirmPassword,
      label: 'Confirm password',
      kind: 'password',
      terminalPrompt: 'Confirm password: ',
      secret: true,
      minLength: MIN_OWNER_PASSWORD_LENGTH,
    },
  ]

  if (!opts.npmAuthFileExists) {
    fields.push({
      id: INSTALL_FORM_FIELD_ID.githubToken,
      label: 'GitHub Packages token (NODE_AUTH_TOKEN)',
      kind: 'password',
      terminalPrompt: 'GitHub Packages token (NODE_AUTH_TOKEN): ',
      secret: true,
      neverArgv: true,
      neverStarforgeEnv: true,
    })
  }

  for (const moduleId of DEFAULT_PACK_MODULE_IDS) {
    fields.push({
      id: moduleFieldId(moduleId),
      label: moduleId,
      kind: 'locked',
      terminalPrompt: '',
      moduleId,
    })
  }

  for (const moduleId of INSTALLER_OPTIONAL_MODULE_IDS) {
    fields.push({
      id: moduleFieldId(moduleId),
      label: moduleId,
      kind: 'checkbox',
      terminalPrompt: `${moduleId}: `,
      moduleId,
    })
  }

  return fields
}
