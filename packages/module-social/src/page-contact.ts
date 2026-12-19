/**
 * Social page contact + unique page names.
 * Shared by the wizard Zod schemas and the draft / publish decide functions.
 * Contact lives on `sf_social_pages` columns — not Hero extensions.
 */

export type PageContactFields = {
  email: string
  telephone: string
  website: string
  whatsapp: string
  tiktok: string
  instagram: string
}

export const EMPTY_PAGE_CONTACT: PageContactFields = {
  email: '',
  telephone: '',
  website: '',
  whatsapp: '',
  tiktok: '',
  instagram: '',
}

export type PageContactRefuseReason =
  | 'email_required'
  | 'invalid_email'
  | 'invalid_telephone'
  | 'invalid_website'
  | 'invalid_whatsapp'
  | 'invalid_tiktok'
  | 'invalid_instagram'

const TELEPHONE_RE = /^[0-9+\-() ]+$/
const SOCIAL_HANDLE_RE = /^@[A-Za-z0-9._]+$/

/** Trimmed name key for the application uniqueness check (case-insensitive). */
export function pageNameKey(name: string): string {
  return name.trim().toLowerCase()
}

export function pageNamesMatch(a: string, b: string): boolean {
  return pageNameKey(a) === pageNameKey(b)
}

/**
 * True when another draft or live page already uses this name.
 * Empty names do not collide. `exceptPageId` skips the row being saved.
 */
export function pageNameTaken(
  rows: ReadonlyArray<{ id: string; name: string }>,
  name: string,
  exceptPageId?: string | null,
): boolean {
  const key = pageNameKey(name)
  if (!key) return false
  const except = (exceptPageId ?? '').trim()
  return rows.some(
    (row) => row.id.trim() !== except && pageNameKey(row.name) === key,
  )
}

/**
 * Trimmed address with exactly one `@`, a non-empty local part, and a domain
 * that contains a dot.
 */
export function isPageContactEmail(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed || /\s/.test(trimmed)) return false
  const at = trimmed.indexOf('@')
  if (at <= 0) return false
  if (trimmed.indexOf('@', at + 1) !== -1) return false
  const local = trimmed.slice(0, at)
  const domain = trimmed.slice(at + 1)
  return Boolean(local) && domain.includes('.')
}

/** Digits, spaces, `+`, `-`, `(`, `)`, and at least one digit. */
export function isPageTelephone(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return false
  if (!TELEPHONE_RE.test(trimmed)) return false
  return /[0-9]/.test(trimmed)
}

function parseHttpUrl(value: string): URL | null {
  try {
    const url = new URL(value.trim())
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    if (!url.hostname) return null
    return url
  } catch {
    return null
  }
}

/** Optional website: `http` or `https` URL. */
export function isPageWebsite(value: string): boolean {
  return parseHttpUrl(value) !== null
}

function hostnameIs(url: URL, root: string): boolean {
  const host = url.hostname.toLowerCase()
  return host === root || host.endsWith(`.${root}`)
}

/** Same telephone format, or a `https://wa.me/…` URL. */
export function isPageWhatsapp(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return false
  if (isPageTelephone(trimmed)) return true
  const url = parseHttpUrl(trimmed)
  if (!url || url.protocol !== 'https:') return false
  return hostnameIs(url, 'wa.me')
}

function isNetworkHandleOrHttpsUrl(value: string, root: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return false
  if (SOCIAL_HANDLE_RE.test(trimmed)) return true
  const url = parseHttpUrl(trimmed)
  if (!url || url.protocol !== 'https:') return false
  return hostnameIs(url, root)
}

export function isPageTiktok(value: string): boolean {
  return isNetworkHandleOrHttpsUrl(value, 'tiktok.com')
}

export function isPageInstagram(value: string): boolean {
  return isNetworkHandleOrHttpsUrl(value, 'instagram.com')
}

export function readPageContact(
  input: Partial<PageContactFields> | null | undefined,
): PageContactFields {
  return {
    email: (input?.email ?? '').trim(),
    telephone: (input?.telephone ?? '').trim(),
    website: (input?.website ?? '').trim(),
    whatsapp: (input?.whatsapp ?? '').trim(),
    tiktok: (input?.tiktok ?? '').trim(),
    instagram: (input?.instagram ?? '').trim(),
  }
}

/**
 * Validate contact. Empty optional fields are fine. A blank email is allowed
 * unless `requireEmail` is set (wizard contact step / publish of a new page).
 * A non-empty invalid email is always refused.
 */
export function decidePageContact(
  input: Partial<PageContactFields>,
  opts?: {
    requireEmail?: boolean
    current?: Partial<PageContactFields> | null
  },
):
  | { ok: true; contact: PageContactFields }
  | { ok: false; reason: PageContactRefuseReason } {
  const current = readPageContact(opts?.current)
  const next: PageContactFields = {
    email: input.email !== undefined ? input.email.trim() : current.email,
    telephone:
      input.telephone !== undefined ? input.telephone.trim() : current.telephone,
    website: input.website !== undefined ? input.website.trim() : current.website,
    whatsapp:
      input.whatsapp !== undefined ? input.whatsapp.trim() : current.whatsapp,
    tiktok: input.tiktok !== undefined ? input.tiktok.trim() : current.tiktok,
    instagram:
      input.instagram !== undefined ? input.instagram.trim() : current.instagram,
  }

  if (!next.email) {
    if (opts?.requireEmail) return { ok: false, reason: 'email_required' }
  } else if (!isPageContactEmail(next.email)) {
    return { ok: false, reason: 'invalid_email' }
  }

  if (next.telephone && !isPageTelephone(next.telephone)) {
    return { ok: false, reason: 'invalid_telephone' }
  }
  if (next.website && !isPageWebsite(next.website)) {
    return { ok: false, reason: 'invalid_website' }
  }
  if (next.whatsapp && !isPageWhatsapp(next.whatsapp)) {
    return { ok: false, reason: 'invalid_whatsapp' }
  }
  if (next.tiktok && !isPageTiktok(next.tiktok)) {
    return { ok: false, reason: 'invalid_tiktok' }
  }
  if (next.instagram && !isPageInstagram(next.instagram)) {
    return { ok: false, reason: 'invalid_instagram' }
  }

  return { ok: true, contact: next }
}

export function pageHasContactValues(
  contact: Partial<PageContactFields> | null | undefined,
): boolean {
  const row = readPageContact(contact)
  return Boolean(
    row.email ||
      row.telephone ||
      row.website ||
      row.whatsapp ||
      row.tiktok ||
      row.instagram,
  )
}

/** About contact links. Anyone who can open About sees set fields. */
export const PAGE_CONTACT_LINK_REL = 'nofollow ugc noopener'

export const PAGE_CONTACT_FIELD_KEYS = [
  'email',
  'telephone',
  'website',
  'whatsapp',
  'tiktok',
  'instagram',
] as const

export type PageContactFieldKey = (typeof PAGE_CONTACT_FIELD_KEYS)[number]

export type PageAboutContactRow = {
  key: PageContactFieldKey
  value: string
  href: string | null
}

function digitsOnly(value: string): string {
  return value.replace(/\D/g, '')
}

function telHref(value: string): string | null {
  const compact = value.replace(/[^\d+]/g, '')
  return compact ? `tel:${compact}` : null
}

/**
 * Href for a stored contact value. Invalid or empty values have no link.
 * Handles become https URLs on that network.
 */
export function pageContactHref(
  key: PageContactFieldKey,
  value: string,
): string | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  switch (key) {
    case 'email':
      return isPageContactEmail(trimmed) ? `mailto:${trimmed}` : null
    case 'telephone':
      return isPageTelephone(trimmed) ? telHref(trimmed) : null
    case 'website':
      return isPageWebsite(trimmed) ? trimmed : null
    case 'whatsapp': {
      if (!isPageWhatsapp(trimmed)) return null
      if (isPageTelephone(trimmed)) {
        const digits = digitsOnly(trimmed)
        return digits ? `https://wa.me/${digits}` : null
      }
      return trimmed
    }
    case 'tiktok': {
      if (!isPageTiktok(trimmed)) return null
      if (trimmed.startsWith('@')) return `https://www.tiktok.com/${trimmed}`
      return trimmed
    }
    case 'instagram': {
      if (!isPageInstagram(trimmed)) return null
      if (trimmed.startsWith('@')) {
        return `https://www.instagram.com/${trimmed.slice(1)}`
      }
      return trimmed
    }
  }
}

/** Set contact fields for About. Empty fields are omitted. */
export function pageAboutContactRows(
  contact: Partial<PageContactFields> | null | undefined,
): PageAboutContactRow[] {
  const row = readPageContact(contact)
  return PAGE_CONTACT_FIELD_KEYS.filter((key) => row[key]).map((key) => ({
    key,
    value: row[key],
    href: pageContactHref(key, row[key]),
  }))
}
