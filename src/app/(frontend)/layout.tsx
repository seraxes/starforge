import React from 'react'

import { FormChoiceResetGuard } from './form-choice-reset-guard'
import './styles.css'
/* Core builtin particle chrome — once per type family, not per placement. */
import '@/core/modules/particles/particles.css'
/* Public Skin port — brand extras (tokens injected per-request via SkinRootStyles). */
import '@/core/skin/active.css'
/* Pack stylesheets — present only when that pack is allowlisted. */
import '@/generated/module-styles'

/**
 * Minimal root fallback only. Public SEO (title, description, OG, robots) comes
 * from Site Chrome via `[locale]/layout.tsx` → `buildSiteDefaultMetadata`.
 * Do not put a hardcoded site description here — it overrides empty Chrome values.
 */
export const metadata = {
  title: 'Starforge',
}

export default async function RootLayout(props: { children: React.ReactNode }) {
  const { children } = props

  return (
    <html lang="en">
      {/* BodyAttributesClientImpl stamps skin/outline classes before hydration. */}
      <body suppressHydrationWarning>
        <FormChoiceResetGuard />
        <main>{children}</main>
      </body>
    </html>
  )
}
