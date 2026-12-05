/**
 * product:inspection shared record types (I2–I3).
 */

export const INSPECTION_ITEM_RESPONSES = ['pass_fail', 'measure', 'text', 'photo'] as const

export type InspectionItemResponse = (typeof INSPECTION_ITEM_RESPONSES)[number]

export const INSPECTION_RUN_RESULTS = ['incomplete', 'pass', 'fail'] as const

export type InspectionRunResult = (typeof INSPECTION_RUN_RESULTS)[number]

export const INSPECTION_PASS_FAIL_VALUES = ['pass', 'fail', 'na'] as const

export type InspectionPassFailValue = (typeof INSPECTION_PASS_FAIL_VALUES)[number]

export type InspectionTemplateRecord = {
  id: string
  key: string
  label: string
  /** Free-text subject kind. Site-declared; not an enum in this pack. */
  subjectKind: string
  enabled: boolean
  createdAt: Date
  updatedAt: Date
}

export type InspectionItemRecord = {
  id: string
  templateId: string
  sortOrder: number
  label: string
  response: InspectionItemResponse
  required: boolean
  createdAt: Date
  updatedAt: Date
}

export type InspectionRunRecord = {
  id: string
  templateKey: string
  subjectKind: string
  subjectId: string
  /** Snapshot taken at start. Later template edits do not change this. */
  subjectLabel: string
  inspectorUserId: string
  startedAt: Date
  finishedAt: Date | null
  result: InspectionRunResult
  createdAt: Date
  updatedAt: Date
}

export type InspectionResultRecord = {
  id: string
  runId: string
  itemId: string
  value: string
  mediaIds: string[]
  /** Plain text. Inspection never opens the ticket. */
  ticketId: string
  createdAt: Date
  updatedAt: Date
}
