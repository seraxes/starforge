/**
 * When Modules progress reaches done for the signed-in app admin, append one
 * sf_admin_audit row and mark the file audited. Failed progress writes none.
 * A second read of an audited done file writes none.
 */

import {
  moduleCoreUpdateAudit,
  moduleInstallAudit,
  moduleRemoveAudit,
  moduleUpdateAudit,
  type AdminAuditTarget,
} from '@/core/audit/entries'

import type { ModulesTaskProgress } from './task-progress'

export type ModulesTaskAuditEntry = {
  action: string
  target: AdminAuditTarget
}

export function shouldRecordModulesTaskAudit(
  progress: ModulesTaskProgress,
  userId: string,
): boolean {
  if (progress.state !== 'done') return false
  if (progress.audited) return false
  const actorId = progress.actorId?.trim() ?? ''
  const viewer = userId.trim()
  if (!actorId || !viewer || actorId !== viewer) return false
  return true
}

export function resolveModulesTaskAuditEntry(
  progress: ModulesTaskProgress,
): ModulesTaskAuditEntry | null {
  if (progress.action === 'core-update') {
    return moduleCoreUpdateAudit()
  }
  if (progress.action === 'install') {
    return moduleInstallAudit(progress.target)
  }
  if (progress.action === 'update') {
    return moduleUpdateAudit(progress.target)
  }
  if (progress.action === 'remove') {
    return moduleRemoveAudit(progress.target)
  }
  return null
}

/**
 * Pure decide + record hook used by readModulesTaskProgress and tests.
 * `markAudited` runs only after a successful record call.
 */
export async function applyModulesTaskProgressAudit(opts: {
  progress: ModulesTaskProgress
  userId: string
  record: (input: {
    actorId: string
    action: string
    target: AdminAuditTarget
  }) => Promise<void>
  markAudited: (progress: ModulesTaskProgress) => void | Promise<void>
}): Promise<{ recorded: boolean; progress: ModulesTaskProgress }> {
  const { progress, userId, record, markAudited } = opts
  if (!shouldRecordModulesTaskAudit(progress, userId)) {
    return { recorded: false, progress }
  }
  const entry = resolveModulesTaskAuditEntry(progress)
  if (!entry) return { recorded: false, progress }

  await record({
    actorId: userId,
    action: entry.action,
    target: entry.target,
  })
  await markAudited(progress)
  return {
    recorded: true,
    progress: { ...progress, audited: true },
  }
}
