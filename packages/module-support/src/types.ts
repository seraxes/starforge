import type { FormFieldDef } from '@/modules/forms/api'

import type { SupportStatusLabels, SupportWhoMayOpen } from './kind-rules'
import type {
  SupportSubjectKind,
  SupportTicketPriority,
  SupportTicketStatus,
} from './ticket-rules'

export type SupportKindRecord = {
  id: string
  key: string
  label: string
  enabled: boolean
  formDefinitionId: string
  whoMayOpen: SupportWhoMayOpen
  dueHours: number
  statusLabels: SupportStatusLabels
  templateReceivedId: string
  templateAnsweredId: string
  templateClosedId: string
  sortOrder: number
  createdAt: Date
  updatedAt: Date
}

export type SupportTicketRecord = {
  id: string
  kindKey: string
  requesterUserId: string
  openedByUserId: string
  subjectKind: SupportSubjectKind
  subjectId: string
  subjectLabel: string
  title: string
  formSubmissionId: string
  status: SupportTicketStatus
  assigneeUserId: string
  priority: SupportTicketPriority
  dueAt: Date | null
  resolvedAt: Date | null
  resolutionNote: string
  sourceKey: string
  createdAt: Date
}

/** My-requests list row (kind labels joined for display). */
export type SupportMyRequestRow = SupportTicketRecord & {
  kindLabel: string
  statusLabel: string
}

/** Kind a member may open on My requests (fields from Forms). */
export type SupportOpenableKind = {
  key: string
  label: string
  formDefinitionId: string
  whoMayOpen: string
  fields: FormFieldDef[]
}

export type SupportEntryRecord = {
  id: string
  ticketId: string
  authorUserId: string
  type: 'reply' | 'note' | 'status' | 'assign'
  body: string
  mediaIds: string[]
  createdAt: Date
}

/** My-requests ticket with public entries only (reply + status). */
export type SupportMyRequestDetail = SupportMyRequestRow & {
  entries: SupportEntryRecord[]
  canWithdraw: boolean
}
