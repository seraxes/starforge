/**
 * product:resources shared record types (R1–R3).
 */

export type ResourceTracking = 'individual' | 'counted'

export type ResourceItemStatus = 'in_stock' | 'assigned' | 'lost' | 'retired'

/** Empty while in_stock. Issue/return set user | vehicle | depot. */
export type ResourceHolderKind = '' | 'user' | 'vehicle' | 'depot'

/** R2 person movements. receive / adjust arrive with counted stock (R4). */
export type ResourceMovementKind = 'issue' | 'return' | 'lost'

export type ResourceTypeRecord = {
  id: string
  key: string
  label: string
  tracking: ResourceTracking
  enabled: boolean
  handoverDocumentRequired: boolean
  /** Labels only. Empty for individual types. */
  sizeOptions: string[]
  createdAt: Date
  updatedAt: Date
}

export type ResourceItemRecord = {
  id: string
  typeId: string
  label: string
  note: string
  status: ResourceItemStatus
  holderKind: ResourceHolderKind
  holderId: string
  createdAt: Date
  updatedAt: Date
}

export type ResourceDepotRecord = {
  id: string
  key: string
  label: string
  createdAt: Date
  updatedAt: Date
}

/** Append-only movement row (R2–R3). Issue may carry Documents media + link ids. */
export type ResourceMovementRecord = {
  id: string
  itemId: string
  typeId: string
  kind: ResourceMovementKind
  quantity: number
  holderKind: ResourceHolderKind
  holderId: string
  actorUserId: string
  documentLinkId: string
  mediaId: string
  ticketId: string
  createdAt: Date
}

/** Planned movement insert (no id / createdAt until the store writes). */
export type ResourceMovementPlan = {
  itemId: string
  typeId: string
  kind: ResourceMovementKind
  quantity: 1
  holderKind: 'user'
  holderId: string
  actorUserId: string
  documentLinkId: string
  mediaId: string
  ticketId: string
}

/** @deprecated Prefer CompanyHomeRow[] from getHomeSummary. Kept for older stubs. */
export type ResourcesHomeSummary = {
  heldItems: number
  lowStock: number
}

/** Depot list row for pickers (Fleet station or Resources key). */
export type ResourceDepotListRow = {
  id: string
  label: string
}

/** Read-only My items row for /account/items. */
export type ResourcesMyItemsRow = {
  id: string
  label: string
  typeLabel: string
  status: ResourceItemStatus
}
