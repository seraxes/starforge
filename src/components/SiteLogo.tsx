import React from 'react'

import { Link } from '@/core/i18n/navigation'
import { resolveMediaBind } from '@/core/media/resolve'
import { parseCssColorInput } from '@/core/modules/styles'
import { isExternalHref } from '@/core/settings/nav'
import {
  getSiteChrome,
  type SiteLogoSettings,
} from '@/core/site-chrome'
import { sanitizeSiteLogoSvg } from '@/core/site-chrome/sanitize-logo-svg'

function LogoLink({
  href,
  className,
  children,
}: {
  href: string
  className?: string
  children: React.ReactNode
}) {
  if (isExternalHref(href)) {
    return (
      <a href={href} className={className} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    )
  }
  return (
    <Link href={href || '/'} className={className}>
      {children}
    </Link>
  )
}

export type SiteLogoProps = {
  /** Extra class on the outer mark wrapper (e.g. `brand`, `sf-logo`). */
  className?: string
  /**
   * Link target. `null` = never link. `undefined` = use Chrome `linkUrl` when set.
   * String = that href (empty string still links to `/` via LogoLink).
   */
  href?: string | null
  /** Text fallback when Chrome text is empty (defaults to Chrome siteName). */
  fallbackName?: string
  /** Optional slot id for particle data attributes. */
  slotId?: string
  /** When set, skip the Chrome load and render this logo document. */
  logo?: SiteLogoSettings
  /** When set with `logo`, used as text fallback instead of loading Chrome. */
  siteName?: string
}

async function resolveImageSrc(logo: SiteLogoSettings) {
  const resolved = await resolveMediaBind({
    mediaId: logo.mediaId,
    mediaUrl: logo.mediaUrl,
    alt: logo.alt,
    preferWebp: false,
  })
  if (!resolved) return { src: '', alt: logo.alt || 'Logo' }
  return { src: resolved.src, alt: resolved.alt }
}

/**
 * Render a resolved site logo (Chrome document or Logo particle “use default”).
 */
export async function renderSiteLogoMark(
  logo: SiteLogoSettings,
  options: {
    siteName: string
    className?: string
    href?: string | null
    slotId?: string
    /** When set, marks the root as a Logo particle (`data-sf-particle`). */
    particleId?: string
  },
): Promise<React.ReactNode> {
  const siteName = options.siteName.trim() || 'Starforge'
  const className = options.className ?? 'brand'
  const href =
    options.href === null
      ? ''
      : typeof options.href === 'string'
        ? options.href.trim()
        : (logo.linkUrl ?? '').trim()

  const dataAttrs = {
    'data-sf-site-logo': true as const,
    ...(options.particleId ? { 'data-sf-particle': options.particleId } : {}),
    ...(options.slotId ? { 'data-sf-slot': options.slotId } : {}),
  }

  let mark: React.ReactNode

  if (logo.mode === 'svg') {
    const svg = sanitizeSiteLogoSvg(logo.svgMarkup)
    mark = svg ? (
      <span
        className="sf-site-logo-svg"
        role="img"
        aria-label={logo.alt || siteName}
        // Admin-only Chrome field; sanitized with an SVG allowlist.
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    ) : (
      <span className="sf-logo-text">{siteName}</span>
    )
  } else if (logo.mode === 'text') {
    const label = logo.text.trim() || siteName
    const colorParsed = parseCssColorInput(logo.color)
    const style: React.CSSProperties = {
      fontFamily: logo.fontFamily.trim() || undefined,
      fontSize: logo.fontSize ? `${logo.fontSize}px` : undefined,
      fontWeight: logo.fontWeight ?? 700,
      color: colorParsed.status === 'ok' ? colorParsed.value : undefined,
      lineHeight: 1.15,
      margin: 0,
    }
    mark = (
      <span className="sf-logo-text" style={style}>
        {label}
      </span>
    )
  } else {
    const { src, alt } = await resolveImageSrc(logo)
    const style: React.CSSProperties = {
      maxWidth: logo.maxWidth ? `${logo.maxWidth}px` : undefined,
      maxHeight: logo.maxHeight ? `${logo.maxHeight}px` : undefined,
      width: 'auto',
      height: 'auto',
      display: 'block',
    }
    mark = src ? (
      // eslint-disable-next-line @next/next/no-img-element -- site mark; URL may be static or library
      <img className="sf-logo-img" src={src} alt={alt} style={style} />
    ) : (
      <span className="sf-logo-text">{siteName}</span>
    )
  }

  const body = href ? (
    <LogoLink href={href} className="sf-logo-link">
      {mark}
    </LogoLink>
  ) : (
    mark
  )

  return (
    <div className={className} {...dataAttrs}>
      {body}
    </div>
  )
}

/**
 * Site-wide logo from Chrome — auth brand, Site Header brand, and Logo particle default.
 */
export async function SiteLogo({
  className = 'brand',
  href,
  fallbackName,
  slotId,
  logo: logoOverride,
  siteName: siteNameOverride,
}: SiteLogoProps) {
  if (logoOverride) {
    return renderSiteLogoMark(logoOverride, {
      siteName: (siteNameOverride ?? fallbackName ?? '').trim() || 'Starforge',
      className,
      href,
      slotId,
    })
  }

  const chrome = await getSiteChrome()
  return renderSiteLogoMark(chrome.logo, {
    siteName: (fallbackName ?? chrome.siteName).trim() || chrome.siteName,
    className,
    href,
    slotId,
  })
}
