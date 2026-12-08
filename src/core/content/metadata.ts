import type { Metadata } from 'next'

import { languageAlternateMetadata } from '@/core/i18n/alternates'
import { HOME_PAGE_KEY } from '@/core/page-settings/defaults'
import type { Page } from './page-reads/types'

const DEFAULT_SITE_NAME = 'Starforge'

export type BuildPageMetadataOptions = {
  /**
   * Bare public path for hreflang (`/` or `/about`).
   * Defaults from page slug (`home` → `/`).
   */
  barePath?: string
}

/** Public site origin (no trailing slash) for absolute asset / OG URLs. */
export function appOrigin(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.BETTER_AUTH_URL ||
    'http://localhost:3000'
  ).replace(/\/$/, '')
}

/** Turn a media `url` (or absolute URL) into an absolute public URL. */
export function absoluteMediaUrl(
  media: { url?: string | null } | null | undefined,
): string | undefined {
  if (!media?.url) {
    return undefined
  }

  return absoluteAssetUrl(media.url)
}

/**
 * Absolute URL for a site-relative path or pass-through for http(s).
 * Empty / whitespace → undefined.
 */
export function absoluteAssetUrl(url: string | null | undefined): string | undefined {
  const raw = typeof url === 'string' ? url.trim() : ''
  if (!raw) return undefined
  if (raw.startsWith('http://') || raw.startsWith('https://')) return raw
  return `${appOrigin()}${raw.startsWith('/') ? '' : '/'}${raw}`
}

export type SiteChromeSeoDefaults = {
  siteName?: string | null
  defaultDescription?: string | null
  defaultOgImage?: string | null
  robotsMeta?: string | null
}

/**
 * Site-wide Next.js Metadata from Site Chrome SEO fields.
 * Public locale layout and page builders share this — do not hardcode title/description.
 */
export function buildSiteDefaultMetadata(chrome: SiteChromeSeoDefaults): Metadata {
  const siteName = chrome.siteName?.trim() || DEFAULT_SITE_NAME
  const description = chrome.defaultDescription?.trim() || undefined
  const ogImage = absoluteAssetUrl(chrome.defaultOgImage)
  const robots = chrome.robotsMeta?.trim() || undefined

  return {
    metadataBase: new URL(`${appOrigin()}/`),
    title: {
      default: siteName,
      template: `%s — ${siteName}`,
    },
    description,
    robots,
    openGraph: {
      title: siteName,
      description,
      images: ogImage ? [{ url: ogImage }] : undefined,
      siteName,
      type: 'website',
    },
    twitter: {
      card: ogImage ? 'summary_large_image' : 'summary',
      title: siteName,
      description,
      images: ogImage ? [ogImage] : undefined,
    },
  }
}

async function loadChromeSeoDefaults(): Promise<SiteChromeSeoDefaults> {
  try {
    const { getSiteChrome } = await import('@/core/site-chrome')
    const chrome = await getSiteChrome()
    return {
      siteName: chrome.siteName,
      defaultDescription: chrome.defaultDescription,
      defaultOgImage: chrome.defaultOgImage,
      robotsMeta: chrome.robotsMeta,
    }
  } catch {
    return {}
  }
}

function barePathFromPage(page: Page, override?: string): string {
  if (typeof override === 'string' && override.trim()) {
    const p = override.trim()
    return p.startsWith('/') ? p : `/${p}`
  }
  const slug = typeof page.slug === 'string' ? page.slug.trim() : ''
  if (!slug || slug === HOME_PAGE_KEY) return '/'
  return `/${slug.replace(/^\/+/, '')}`
}

/**
 * Next.js Metadata for a CMS page (title, description, Open Graph, Twitter).
 * Empty page SEO fields fall back to Site Chrome defaults.
 * P2: emits `alternates.languages` (hreflang) from Localization enabled locales.
 */
export async function buildPageMetadata(
  page: Page,
  options?: BuildPageMetadataOptions,
): Promise<Metadata> {
  const chrome = await loadChromeSeoDefaults()
  const siteName = chrome.siteName?.trim() || DEFAULT_SITE_NAME

  const pageMetaTitle = page.meta?.title?.trim()
  const title = pageMetaTitle || `${page.title} — ${siteName}`

  const description =
    page.meta?.description?.trim() || chrome.defaultDescription?.trim() || undefined

  const mediaId = page.meta?.mediaId?.trim() || ''
  let pageOg: string | undefined
  let ogAlt = page.title
  if (mediaId) {
    const { resolveMediaById } = await import('@/core/media/resolve')
    const resolved = await resolveMediaById(mediaId, { size: 'large', preferWebp: true })
    if (resolved?.absoluteUrl) {
      pageOg = resolved.absoluteUrl
      ogAlt = resolved.alt || page.title
    }
  }
  const chromeOg = absoluteAssetUrl(chrome.defaultOgImage)
  const ogImageUrl = pageOg || chromeOg

  const barePath = barePathFromPage(page, options?.barePath)
  // Lazy: `enabled` is server-only; keep this module importable for pure SEO builders/tests.
  const { getEnabledPublicLocales } = await import('@/core/i18n/enabled')
  const locales = await getEnabledPublicLocales()
  const languageAlts = languageAlternateMetadata(barePath, locales, appOrigin())

  return {
    title,
    description,
    ...languageAlts,
    openGraph: {
      title,
      description,
      type: 'website',
      siteName,
      ...(ogImageUrl
        ? {
            images: [
              {
                url: ogImageUrl,
                alt: ogAlt,
              },
            ],
          }
        : {}),
    },
    twitter: {
      card: ogImageUrl ? 'summary_large_image' : 'summary',
      title,
      description,
      ...(ogImageUrl ? { images: [ogImageUrl] } : {}),
    },
  }
}
