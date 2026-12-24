import type { Metadata } from 'next'
import React from 'react'

import {
  generateMemberFeedMetadata,
  renderMemberFeedPage,
} from './SocialMemberFeedPage'

type Args = {
  params: Promise<{ locale: string; handle: string }>
  searchParams?: Promise<{ before?: string; beforeId?: string }>
}

export async function generateMetadata(args: Args): Promise<Metadata> {
  return generateMemberFeedMetadata({ ...args, reservedOnly: true })
}

/** Reserved-handle member wall — `/feed/u/[handle]`. */
export default async function SocialMemberFeedReservedPage(args: Args) {
  return renderMemberFeedPage({ ...args, reservedOnly: true })
}
