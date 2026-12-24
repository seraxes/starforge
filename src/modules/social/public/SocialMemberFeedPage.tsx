/**
 * Host shim — page lives in `@seraxes/module-social`.
 * Next page modules may only take `params` and `searchParams`. Older Social
 * pins still type an extra field on the pack page, so this wrapper keeps the
 * route export to those Next props.
 */
import type { Metadata } from 'next'
import type { ComponentType } from 'react'
import React from 'react'

import PackPage, {
  generateMetadata as packGenerateMetadata,
} from '@seraxes/module-social/public/SocialMemberFeedPage'

type PageProps = {
  params: Promise<{ locale: string; handle: string }>
  searchParams?: Promise<{ before?: string; beforeId?: string }>
}

const PackedPage = PackPage as ComponentType<PageProps>
const packedGenerateMetadata = packGenerateMetadata as (
  props: PageProps,
) => Promise<Metadata>

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  return packedGenerateMetadata(props)
}

export default async function SocialMemberFeedPage(props: PageProps) {
  return <PackedPage {...props} />
}
