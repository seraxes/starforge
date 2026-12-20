import React from 'react'
import Link from 'next/link'

import { ADS_ADVERTISER_FORM_ID } from '../triggers'

/** Deep-links to the owners of mail copy and advertiser intake. */
export function AdsOwnerLinks() {
  return (
    <p className="lede admin-lede">
      Campaign mail copy lives in <Link href="/admin/email">Email Manager</Link>.
      Advertiser intake lives in Forms:{' '}
      <Link href={`/admin/forms/${ADS_ADVERTISER_FORM_ID}`}>
        /admin/forms/{ADS_ADVERTISER_FORM_ID}
      </Link>
      .
    </p>
  )
}
