import React from 'react'

import { coreAdminPath } from '@/core/admin-paths'

import { SalesBySourceCard } from '../admin/SalesBySourceCard'

/** Dashboard card — same body as Payments → Overview. */
export async function SalesBySourceWidget() {
  return (
    <SalesBySourceCard
      footerHref={coreAdminPath('/payments')}
      footerLabel="Open Payments"
    />
  )
}

export default SalesBySourceWidget
