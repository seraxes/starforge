/**
 * Modules Manager progress across Core Update / pack apply restarts.
 * The Next server action id dies with the exchange; hydrate from the
 * progress file on reload, and force one reload when polls go dark.
 */

import {
  parseModulesTaskProgress,
  type ModulesTaskProgress,
} from '@/core/modules/modules-admin/task-progress'
import type { ModulesAdminView } from '@/core/modules/modules-admin/view-model'

/**
 * Cache key for the Modules list props. Must change when a pack Install
 * flips the row from Install → Update/Remove, not only when Check now runs.
 */
export function modulesAdminViewKey(view: ModulesAdminView): string {
  const packs = view.rows
    .map(
      (row) =>
        `${row.id}:${row.action}:${row.installed ? '1' : '0'}:${row.installedVersion ?? ''}:${row.remove ? '1' : '0'}:${row.catalogVersion}`,
    )
    .join(',')
  return [
    view.checkedAt,
    view.checkError ?? '',
    view.core.action,
    view.core.installedVersion,
    view.core.stableVersion,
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

/**
 * True when in-flight polls have gone dark long enough to need a fresh document.
 * The first reload often hits while Core Update is still exchanging — allow a
 * second try at 2× threshold so Complete is not stuck until a manual refresh.
 */
export function shouldReloadAfterPollMisses(opts: {
  misses: number
  seenLiveProgress: boolean
  alreadyReloadedForTarget: boolean
  threshold?: number
}): boolean {
  if (!opts.seenLiveProgress) return false
  const threshold = opts.threshold ?? 4
  if (opts.misses < threshold) return false
  if (!opts.alreadyReloadedForTarget) return true
  return opts.misses >= threshold * 2 && opts.misses % threshold === 0
}

/**
 * Read Modules progress over a plain GET so Core Update can finish Complete
 * after exchange without a living Server Action id on the old document.
 */
export async function fetchModulesTaskProgress(): Promise<ModulesTaskProgress | null> {
  try {
    const res = await fetch('/api/admin/modules-progress', {
      cache: 'no-store',
      credentials: 'same-origin',
    })
    if (res.status === 204) return null
    if (!res.ok) return null
    const body = (await res.json()) as unknown
    return parseModulesTaskProgress(JSON.stringify(body))
  } catch {
    return null
  }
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

/**
 * Sync claim so Install / Install all / Apply selected cannot double-submit
 * before React re-renders `pending` onto the buttons.
 * Returns false when a task is already claimed.
 */
export function claimModulesTaskSlot(busy: { current: boolean }): boolean {
  if (busy.current) return false
  busy.current = true
  return true
}

/** Release after Complete, host refuse, or failed progress. */
export function releaseModulesTaskSlot(busy: { current: boolean }): void {
  busy.current = false
}

/**
 * Form `onSubmit` gate: block when already pending or the sync claim fails.
 * Returns true when the browser should continue submitting the form.
 */
export function allowModulesTaskSubmit(opts: {
  pending?: boolean
  claim: () => boolean
}): boolean {
  if (opts.pending) return false
  return opts.claim()
}

/**
 * Poll must ignore a previous apply’s progress file (e.g. failed batch still
 * on disk) or Core Update’s first click adopts that failure and unlocks
 * before the new host job is written.
 */
export function modulesProgressBelongsToTask(
  expectedTarget: string,
  progressTarget: string,
): boolean {
  const expected = expectedTarget.trim()
  const got = progressTarget.trim()
  if (!expected || !got) return false
  return expected === got
}

/**
 * Progress written before this click is stale — adopting it shows a flash of
 * the old error or instant 100% Complete without starting the host job.
 * Allow 2s of clock skew between browser and host.
 */
export function modulesProgressIsFreshForTask(opts: {
  progressAt: string
  taskStartedAt: string
}): boolean {
  const progressMs = Date.parse(opts.progressAt)
  const startedMs = Date.parse(opts.taskStartedAt)
  if (!Number.isFinite(progressMs) || !Number.isFinite(startedMs)) return false
  return progressMs >= startedMs - 2000
}
