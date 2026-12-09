import React from 'react'
import Link from 'next/link'

export type DashboardCardFooterProps = {
  href: string
  /** Link label, e.g. "Open Users" / "View all". */
  label: string
}

/** Shared Dashboard card deep-link footer — mosaic chrome only. */
export function DashboardCardFooter({ href, label }: DashboardCardFooterProps) {
  if (!href.trim() || !label.trim()) return null
  return (
    <p className="sf-dashboard-card-foot">
      <Link href={href}>{label}</Link>
    </p>
  )
}
