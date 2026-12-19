/**
 * Wizard URL helpers. Create flow: `/feed/{pages|groups}/new/[step]`.
 * Resume after a draft id exists: `/feed/{pages|groups}/d/[id]/[step]`.
 */

export type WizardKind = 'page' | 'group'

export const PAGE_WIZARD_NEW_BASE = '/feed/pages/new'
export const PAGE_WIZARD_DRAFT_BASE = '/feed/pages/d'
export const GROUP_WIZARD_NEW_BASE = '/feed/groups/new'
export const GROUP_WIZARD_DRAFT_BASE = '/feed/groups/d'

const WIZARD_BASES: Record<
  WizardKind,
  { newBase: string; draftBase: string }
> = {
  page: { newBase: PAGE_WIZARD_NEW_BASE, draftBase: PAGE_WIZARD_DRAFT_BASE },
  group: { newBase: GROUP_WIZARD_NEW_BASE, draftBase: GROUP_WIZARD_DRAFT_BASE },
}

export function wizardNewHref(
  kind: WizardKind,
  stepId?: string | null,
): string {
  const { newBase } = WIZARD_BASES[kind]
  const id = (stepId ?? '').trim()
  if (!id) return newBase
  return `${newBase}/${encodeURIComponent(id)}`
}

export function wizardDraftHref(
  kind: WizardKind,
  draftId: string,
  stepId?: string | null,
): string {
  const { newBase, draftBase } = WIZARD_BASES[kind]
  const id = draftId.trim()
  const step = (stepId ?? '').trim()
  if (!id) return newBase
  if (!step) return `${draftBase}/${encodeURIComponent(id)}`
  return `${draftBase}/${encodeURIComponent(id)}/${encodeURIComponent(step)}`
}

export function pageWizardNewHref(stepId?: string | null): string {
  return wizardNewHref('page', stepId)
}

export function pageWizardDraftHref(
  draftId: string,
  stepId?: string | null,
): string {
  return wizardDraftHref('page', draftId, stepId)
}

export function groupWizardNewHref(stepId?: string | null): string {
  return wizardNewHref('group', stepId)
}

export function groupWizardDraftHref(
  draftId: string,
  stepId?: string | null,
): string {
  return wizardDraftHref('group', draftId, stepId)
}

export type WizardPath =
  | { kind: 'new'; stepId: string | null }
  | { kind: 'draft'; draftId: string; stepId: string | null }
  | { kind: 'unknown' }

export type PageWizardPath = WizardPath
export type GroupWizardPath = WizardPath

function parseWizardPath(kind: WizardKind, pathname: string): WizardPath {
  const raw = pathname.trim()
  const path = raw.startsWith('/') ? raw : `/${raw}`
  const { newBase, draftBase } = WIZARD_BASES[kind]
  const escapedNew = newBase.replace(/\//g, '\\/')
  const escapedDraft = draftBase.replace(/\//g, '\\/')

  const newExact = path.match(new RegExp(`^${escapedNew}\\/?$`))
  if (newExact) return { kind: 'new', stepId: null }

  const newStep = path.match(new RegExp(`^${escapedNew}\\/([^/]+)\\/?$`))
  if (newStep?.[1]) {
    return {
      kind: 'new',
      stepId: decodeURIComponent(newStep[1]),
    }
  }

  const draftExact = path.match(new RegExp(`^${escapedDraft}\\/([^/]+)\\/?$`))
  if (draftExact?.[1]) {
    return {
      kind: 'draft',
      draftId: decodeURIComponent(draftExact[1]),
      stepId: null,
    }
  }

  const draftStep = path.match(
    new RegExp(`^${escapedDraft}\\/([^/]+)\\/([^/]+)\\/?$`),
  )
  if (draftStep?.[1]) {
    return {
      kind: 'draft',
      draftId: decodeURIComponent(draftStep[1]),
      stepId: draftStep[2] ? decodeURIComponent(draftStep[2]) : null,
    }
  }

  return { kind: 'unknown' }
}

/** Parse a locale-stripped pathname into page wizard coordinates. */
export function parsePageWizardPath(pathname: string): PageWizardPath {
  return parseWizardPath('page', pathname)
}

/** Parse a locale-stripped pathname into group wizard coordinates. */
export function parseGroupWizardPath(pathname: string): GroupWizardPath {
  return parseWizardPath('group', pathname)
}
