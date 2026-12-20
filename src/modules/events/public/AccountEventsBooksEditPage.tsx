/**
 * Host shim — page lives in `@seraxes/module-events`.
 * Loaded by name so Core Update still builds when the pinned Events package
 * does not export this page yet.
 */
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import type { ComponentType } from 'react'
import React from 'react'

import { loadOptionalPackModule } from '@/core/modules/load-optional-pack-export'

const PACK_PAGE = '@seraxes/module-events/public/AccountEventsBooksEditPage'

export const metadata: Metadata = {
  title: 'Edit membership book',
  robots: { index: false, follow: false },
}

type PageProps = { params: Promise<{ locale: string; bookId: string }> }

export default async function AccountEventsBooksEditPage(props: PageProps) {
  const mod = await loadOptionalPackModule<{
    default?: ComponentType<PageProps>
  }>(PACK_PAGE)
  const Packed = mod?.default
  if (!Packed) notFound()
  return <Packed {...props} />
}
