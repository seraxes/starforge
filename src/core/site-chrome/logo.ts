/**
 * Site-wide logo settings — stored on Site Chrome JSON.
 * Used by auth / brand chrome and by the Logo particle when “use site default” is on.
 */

import { parseCssColorInput } from '@/core/modules/styles'

import { sanitizeSiteLogoSvg } from './sanitize-logo-svg'

/** Default static mark (same path as base-install starter). */
export const DEFAULT_SITE_LOGO_IMAGE_URL = '/brand/starforge-logo.svg'

export type SiteLogoMode = 'text' | 'image' | 'svg'

export type SiteLogoSettings = {
  mode: SiteLogoMode
  /** Text logo label (empty → fall back to site name at render). */
  text: string
  fontFamily: string
  fontSize: number
  fontWeight: number | string
  color: string
  mediaId: string
  mediaUrl: string
  alt: string
  maxWidth?: number
  maxHeight?: number
  /** Inline SVG markup (sanitized on normalize / render). */
  svgMarkup: string
  /** Optional wrap link (e.g. home). Empty = no link unless a consumer overrides. */
  linkUrl: string
}

export function defaultSiteLogoSettings(): SiteLogoSettings {
  return {
    mode: 'image',
    text: '',
    fontFamily: '',
    fontSize: 28,
    fontWeight: 700,
    color: '',
    mediaId: '',
    mediaUrl: DEFAULT_SITE_LOGO_IMAGE_URL,
    alt: 'Logo',
    maxWidth: 180,
    maxHeight: 64,
    svgMarkup: '',
    linkUrl: '/',
  }
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function asPositiveInt(value: unknown): number | undefined {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return undefined
  return Math.round(n)
}

function normalizeFontWeight(raw: unknown, fallback: number | string): number | string {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw)
  }
  if (typeof raw === 'string' && raw.trim()) {
    const n = Number(raw.trim())
    if (Number.isFinite(n) && n > 0) return Math.round(n)
    return raw.trim()
  }
  return fallback
}

function normalizeMode(raw: unknown): SiteLogoMode {
  if (raw === 'text' || raw === 'svg' || raw === 'image') return raw
  return 'image'
}

/** Normalize unknown JSON into SiteLogoSettings (fail-closed on bad color / SVG). */
export function normalizeSiteLogo(raw: unknown): SiteLogoSettings {
  const defaults = defaultSiteLogoSettings()
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...defaults }
  }
  const src = raw as Record<string, unknown>

  const mode = normalizeMode(src.mode)
  const colorRaw = asString(src.color).trim()
  const colorParsed = parseCssColorInput(colorRaw)
  const color = colorParsed.status === 'ok' ? colorParsed.value : ''

  const maxWidth = asPositiveInt(src.maxWidth)
  const maxHeight = asPositiveInt(src.maxHeight)
  const fontSize = asPositiveInt(src.fontSize) ?? defaults.fontSize

  return {
    mode,
    text: asString(src.text).trim(),
    fontFamily: asString(src.fontFamily).trim(),
    fontSize,
    fontWeight: normalizeFontWeight(src.fontWeight, defaults.fontWeight),
    color,
    mediaId: asString(src.mediaId).trim(),
    mediaUrl: asString(src.mediaUrl).trim(),
    alt: asString(src.alt).trim() || 'Logo',
    ...(maxWidth ? { maxWidth } : {}),
    ...(maxHeight ? { maxHeight } : {}),
    svgMarkup: sanitizeSiteLogoSvg(asString(src.svgMarkup)),
    linkUrl: asString(src.linkUrl).trim(),
  }
}
