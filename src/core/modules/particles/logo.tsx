import React from 'react'

import { renderSiteLogoMark } from '@/components/SiteLogo'
import { Link } from '@/core/i18n/navigation'
import { buildLayoutSlotKey } from '@/core/i18n/content-locale-keys'
import { pickContentLocaleText } from '@/core/i18n/locale-text.server'
import { resolveMediaBind } from '@/core/media/resolve'
import { isExternalHref } from '@/core/settings/nav'

import { parseCssColorInput } from '../styles'
import type { StarforgeModule } from '../types'
import { readLogoConfig } from './config'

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

async function resolveLogoSrc(mediaId: string, mediaUrl: string, alt: string) {
  const resolved = await resolveMediaBind({
    mediaId,
    mediaUrl,
    alt,
    preferWebp: false,
  })
  if (!resolved) return { src: '', alt }
  return { src: resolved.src, alt: resolved.alt }
}

async function resolveTextLogoFallback(): Promise<string> {
  try {
    const { getSiteChromeForProxy } = await import('@/core/site-chrome')
    const chrome = await getSiteChromeForProxy()
    if (chrome.siteName.trim()) return chrome.siteName.trim()
  } catch {
    // ignore
  }
  return 'Starforge'
}

/**
 * Typed Logo / Image particle — site Chrome default, image (Media/URL), or styled text.
 * Text mode replaces site-header brand when used with the Menu particle.
 */
export const logoModule: StarforgeModule = {
  id: 'logo',
  name: 'Logo / Image',
  description:
    'Site Chrome default logo, image (library Media id / URL), or text logo. Prefer with Menu particle instead of Site Header brand text.',
  builtin: true,
  defaultWidth: 25,
  render: async ({ slot, layoutId }) => {
    const cfg = readLogoConfig(slot.config)
    const href = (cfg.linkUrl ?? '').trim()

    if (cfg.useSiteDefault) {
      try {
        const { getSiteChromeForProxy } = await import('@/core/site-chrome')
        const chrome = await getSiteChromeForProxy()
        return renderSiteLogoMark(chrome.logo, {
          siteName: chrome.siteName,
          className: 'sf-logo sf-logo-mode-site-default',
          href: href || undefined,
          slotId: slot.id,
          particleId: 'logo',
        })
      } catch {
        // Fall through to local image/text if Chrome is unavailable.
      }
    }

    if (cfg.mode === 'text') {
      const picked = await pickContentLocaleText(
        buildLayoutSlotKey({
          layoutId: layoutId || 'default',
          slotId: slot.id,
          field: 'text',
        }),
        cfg.text ?? '',
        cfg.textLocales,
      )
      let label = picked.trim()
      if (!label) label = await resolveTextLogoFallback()
      const colorParsed = parseCssColorInput(cfg.color ?? '')
      const style: React.CSSProperties = {
        fontFamily: (cfg.fontFamily ?? '').trim() || undefined,
        fontSize: cfg.fontSize ? `${cfg.fontSize}px` : undefined,
        fontWeight: cfg.fontWeight ?? 700,
        color: colorParsed.status === 'ok' ? colorParsed.value : undefined,
        lineHeight: 1.15,
        margin: 0,
      }
      const textEl = (
        <span className="sf-logo-text" style={style}>
          {label}
        </span>
      )
      return (
        <div className="sf-logo sf-logo-mode-text" data-sf-particle="logo" data-sf-slot={slot.id}>
          {href ? (
            <LogoLink href={href} className="sf-logo-link">
              {textEl}
            </LogoLink>
          ) : (
            textEl
          )}
        </div>
      )
    }

    const { src, alt } = await resolveLogoSrc(cfg.mediaId ?? '', cfg.mediaUrl ?? '', cfg.alt ?? 'Logo')
    const style: React.CSSProperties = {
      maxWidth: cfg.maxWidth ? `${cfg.maxWidth}px` : undefined,
      maxHeight: cfg.maxHeight ? `${cfg.maxHeight}px` : undefined,
      width: 'auto',
      height: 'auto',
      display: 'block',
    }

    const image = src ? (
      // eslint-disable-next-line @next/next/no-img-element -- layout particle; URL may be external or Payload
      <img className="sf-logo-img" src={src} alt={alt} style={style} />
    ) : (
      <div className="sf-logo-placeholder" role="img" aria-label={alt || 'Logo placeholder'}>
        <span>Logo / Image</span>
        <small>Use site Chrome logo, choose Media, or switch to Text logo mode</small>
      </div>
    )

    return (
      <div className="sf-logo sf-logo-mode-image" data-sf-particle="logo" data-sf-slot={slot.id}>
        {href ? (
          <LogoLink href={href} className="sf-logo-link">
            {image}
          </LogoLink>
        ) : (
          image
        )}
      </div>
    )
  },
}
