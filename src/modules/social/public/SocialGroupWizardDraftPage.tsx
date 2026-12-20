/**
 * Host shim — page lives in `@seraxes/module-social`.
 * Loaded by name so Core Update still builds when the pinned Social package
 * does not export this page yet.
 */
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import type { ComponentType } from 'react'
import React from 'react'

import { loadOptionalPackModule } from '@/core/modules/load-optional-pack-export'

const PACK_PAGE = '@seraxes/module-social/public/SocialGroupWizardDraftPage'

type PageProps = {
  params: Promise<{ locale: string; id: string; step: string }>
}

type PackedPage = {
  default?: ComponentType<PageProps>
  generateMetadata?: (props: PageProps) => Promise<Metadata> | Metadata
}

async function loadPackedPage(): Promise<PackedPage | null> {
  return loadOptionalPackModule<PackedPage>(PACK_PAGE)
}

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const mod = await loadPackedPage()
  if (typeof mod?.generateMetadata === 'function') {
    return mod.generateMetadata(props)
  }
  return { title: 'Not found' }
}

export default async function SocialGroupWizardDraftPage(props: PageProps) {
  const mod = await loadPackedPage()
  const Packed = mod?.default
  if (!Packed) notFound()
  return <Packed {...props} />
}
