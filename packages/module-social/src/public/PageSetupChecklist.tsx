'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import React from 'react'

import type { PageSetupChecklistItem } from '../pages'

/**
 * Owner-only setup checklist after publish. Finished items are omitted by the
 * caller — this only renders remaining work.
 */
export function PageSetupChecklist({
  items,
  settingsHref,
  handleHref,
}: {
  items: readonly PageSetupChecklistItem[]
  settingsHref: string
  handleHref: string
}) {
  const t = useTranslations('product:social')
  if (items.length === 0) return null

  const label = (item: PageSetupChecklistItem): string => {
    switch (item) {
      case 'avatar':
        return t('pageSetupChecklistAvatar')
      case 'description':
        return t('pageSetupChecklistDescription')
      case 'handle':
        return t('pageSetupChecklistHandle')
    }
  }

  const hrefFor = (item: PageSetupChecklistItem): string => {
    if (item === 'handle') return handleHref
    return settingsHref
  }

  return (
    <section className="sf-social-page-setup" aria-label={t('pageSetupChecklistAria')}>
      <h2 className="sf-social-section-heading">{t('pageSetupChecklistTitle')}</h2>
      <p className="sf-social-page-setup-lede layout-muted">
        {t('pageSetupChecklistLede')}
      </p>
      <ul className="sf-social-page-setup-list">
        {items.map((item) => (
          <li key={item} className="sf-social-page-setup-item">
            <Link className="sf-social-cta" href={hrefFor(item)}>
              {label(item)}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
