'use client'

import React from 'react'

import type { ResourcesMyItemsRow } from '../types'

function statusLabel(status: ResourcesMyItemsRow['status']): string {
  switch (status) {
    case 'in_stock':
      return 'In stock'
    case 'assigned':
      return 'Assigned'
    case 'lost':
      return 'Lost'
    case 'retired':
      return 'Retired'
    default:
      return status
  }
}

/** Read-only My items list. No issue button. Color from active skin. */
export function MyItemsView({ items }: { items: ResourcesMyItemsRow[] }) {
  return (
    <section className="sf-resources-my-items" aria-labelledby="sf-resources-items-heading">
      <h2 id="sf-resources-items-heading">My items</h2>
      {items.length === 0 ? (
        <p>You hold no items.</p>
      ) : (
        <ul className="sf-resources-item-list">
          {items.map((row) => (
            <li key={row.id} className="sf-resources-item-row">
              <div className="sf-resources-item-label">{row.label}</div>
              <div className="sf-resources-item-type">{row.typeLabel}</div>
              <div className="sf-resources-item-status">{statusLabel(row.status)}</div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
