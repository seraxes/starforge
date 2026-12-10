/**
 * Wizard URL helpers. Create flow: `/feed/pages/new/[step]`.
 * Resume after a draft id exists: `/feed/pages/d/[id]/[step]`.
 */

export const PAGE_WIZARD_NEW_BASE = '/feed/pages/new'
export const PAGE_WIZARD_DRAFT_BASE = '/feed/pages/d'

export function pageWizardNewHref(stepId?: string | null): string {
  const id = (stepId ?? '').trim()
  if (!id) return PAGE_WIZARD_NEW_BASE
  return `${PAGE_WIZARD_NEW_BASE}/${encodeURIComponent(id)}`
}

export function pageWizardDraftHref(
  draftId: string,
  stepId?: string | null,
): string {
  const id = draftId.trim()
  const step = (stepId ?? '').trim()
  if (!id) return PAGE_WIZARD_NEW_BASE
  if (!step) return `${PAGE_WIZARD_DRAFT_BASE}/${encodeURIComponent(id)}`
  return `${PAGE_WIZARD_DRAFT_BASE}/${encodeURIComponent(id)}/${encodeURIComponent(step)}`
}

export type PageWizardPath =
  | { kind: 'new'; stepId: string | null }
  | { kind: 'draft'; draftId: string; stepId: string | null }
  | { kind: 'unknown' }

/** Parse a locale-stripped pathname into wizard coordinates. */
export function parsePageWizardPath(pathname: string): PageWizardPath {
  const raw = pathname.trim()
  const path = raw.startsWith('/') ? raw : `/${raw}`
  const newExact = path.match(/^\/feed\/pages\/new\/?$/)
  if (newExact) return { kind: 'new', stepId: null }

  const newStep = path.match(/^\/feed\/pages\/new\/([^/]+)\/?$/)
  if (newStep?.[1]) {
    return {
      kind: 'new',
      stepId: decodeURIComponent(newStep[1]),
    }
  }

  const draftExact = path.match(/^\/feed\/pages\/d\/([^/]+)\/?$/)
  if (draftExact?.[1]) {
    return {
      kind: 'draft',
      draftId: decodeURIComponent(draftExact[1]),
      stepId: null,
    }
  }

  const draftStep = path.match(/^\/feed\/pages\/d\/([^/]+)\/([^/]+)\/?$/)
  if (draftStep?.[1]) {
    return {
      kind: 'draft',
      draftId: decodeURIComponent(draftStep[1]),
      stepId: draftStep[2] ? decodeURIComponent(draftStep[2]) : null,
    }
  }

  return { kind: 'unknown' }
}
