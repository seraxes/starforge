'use client'

import React from 'react'
import { useTranslations } from 'next-intl'

import {
  PAGE_CONTACT_LINK_REL,
  pageAboutContactRows,
  type PageContactFields,
} from '../page-contact'

const LABEL_KEY = {
  email: 'pageWizardEmailLabel',
  telephone: 'pageWizardTelephoneLabel',
  website: 'pageWizardWebsiteLabel',
  whatsapp: 'pageWizardWhatsappLabel',
  tiktok: 'pageWizardTiktokLabel',
  instagram: 'pageWizardInstagramLabel',
} as const

/** About lists set contact fields. Anyone who can open About sees them. */
export function PageAboutContact({
  contact,
}: {
  contact: Partial<PageContactFields>
}) {
  const t = useTranslations('product:social')
  const rows = pageAboutContactRows(contact)
  if (rows.length === 0) return null

  return (
    <section
      className="sf-social-page-contact"
      aria-label={t('pageAboutContactAria')}
    >
      <h2 className="sf-social-section-heading">{t('pageAboutContactTitle')}</h2>
      <ul className="sf-social-page-contact-list">
        {rows.map((row) => (
          <li key={row.key}>
            <span className="sf-social-page-contact-label">
              {t(LABEL_KEY[row.key])}
            </span>
            {row.href ? (
              <a
                className="sf-social-page-contact-link"
                href={row.href}
                rel={PAGE_CONTACT_LINK_REL}
                {...(row.href.startsWith('http')
                  ? { target: '_blank' }
                  : {})}
              >
                {row.value}
              </a>
            ) : (
              <span>{row.value}</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
