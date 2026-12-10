/**
 * Modules Manager progress across Core Update / pack apply restarts.
 * The Next server action id dies with the exchange; hydrate from the
 * progress file on reload, and force one reload when polls go dark.
 */

import type { ModulesTaskProgress } from '@/core/modules/modules-admin/task-progress'
import type { ModulesAdminView } from '@/core/modules/modules-admin/view-model'

/**
 * Cache key for the Modules list props. Must change when a pack Install
 * flips the row from Install → Update/Remove, not only when Check now runs.
 */
export function modulesAdminViewKey(view: ModulesAdminView): string {
  const packs = view.rows
    .map(
      (row) =>
        `${row.id}:${row.action}:${row.installed ? '1' : '0'}:${row.installedVersion ?? ''}:${row.remove ? '1' : '0'}`,
    )
    .join(',')
  return [
    view.checkedAt,
    view.checkError ?? '',
    view.core.action,
    view.core.installedVersion,
    String(view.rows.length),
    packs,
  ].join('|')
}

export type HydratedModulesTask =
  | {
      kind: 'complete'
      target: string
    }
  | {
      kind: 'failed'
      target: string
      label: string
      percent: number
      error: string
    }
  | {
      kind: 'follow'
      target: string
      label: string
      percent: number
    }
  | { kind: 'idle' }

/**
 * After a hard reload, prefer the on-disk progress file over a stale
 * "99% Building" client line. Stored done still wins when fresh.
 */
export function hydrateModulesTask(opts: {
  storedDoneTarget: string
  storedTarget: string
  initial: ModulesTaskProgress | null
}): HydratedModulesTask {
  const doneTarget = opts.storedDoneTarget.trim()
  if (doneTarget) {
    return { kind: 'complete', target: doneTarget }
  }

  const saved = opts.storedTarget.trim()
  const initial = opts.initial
  if (initial && saved && initial.target === saved) {
    // Disk done only counts when this tab was following that target — a stale
    // done file must not paint Complete on every later Modules visit.
    if (
      initial.state === 'done' ||
      (initial.percent >= 100 && !initial.error?.trim())
    ) {
      return { kind: 'complete', target: initial.target }
    }
    if (initial.state === 'failed') {
      return {
        kind: 'failed',
        target: initial.target,
        label: initial.label,
        percent: initial.percent,
        error: initial.error?.trim() || initial.label,
      }
    }
    return {
      kind: 'follow',
      target: saved,
      label: initial.label,
      percent: initial.percent,
    }
  }

  if (saved) {
    return {
      kind: 'follow',
      target: saved,
      label: 'Working',
      percent: 0,
    }
  }

  return { kind: 'idle' }
}

/** True when in-flight polls have gone dark long enough to need a fresh document. */
export function shouldReloadAfterPollMisses(opts: {
  misses: number
  seenLiveProgress: boolean
  alreadyReloadedForTarget: boolean
  threshold?: number
}): boolean {
  if (!opts.seenLiveProgress) return false
  if (opts.alreadyReloadedForTarget) return false
  const threshold = opts.threshold ?? 4
  return opts.misses >= threshold
}

/** Progress that means the task finished successfully. */
export function modulesTaskIsComplete(progress: {
  state?: string
  percent: number
  error?: string
}): boolean {
  if (progress.error?.trim()) return false
  if (progress.state === 'done') return true
  return progress.percent >= 100
}
