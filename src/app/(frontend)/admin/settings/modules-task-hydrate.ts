/**
 * Modules Manager progress across Core Update / pack apply restarts.
 * The Next server action id dies with the exchange; hydrate from the
 * progress file on reload. A 502 HTML body stays on this document and retries.
 */

import {
  parseModulesTaskProgress,
  type ModulesTaskAction,
  type ModulesTaskProgress,
} from '@/core/modules/modules-admin/task-progress'
import type {
  ModulesAdminPackView,
  ModulesAdminView,
} from '@/core/modules/modules-admin/view-model'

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
 * After live progress goes dark (Core Update exchange / Next restart), keep
 * polling — never hard-reload. A reload while nginx still has no upstream
 * paints Bad Gateway and kills the Modules document before Complete.
 * Show "Waiting for host…" once misses pass the threshold.
 */
export function shouldShowWaitingForHost(opts: {
  misses: number
  seenLiveProgress: boolean
  threshold?: number
}): boolean {
  if (!opts.seenLiveProgress) return false
  const threshold = opts.threshold ?? 2
  return opts.misses >= threshold
}

/**
 * Read Modules progress over a plain GET so Core Update can finish Complete
 * after exchange without a living Server Action id on the old document.
 */
export async function fetchModulesTaskProgress(
  fetchImpl: typeof fetch = fetch,
): Promise<ModulesTaskProgress | null> {
  try {
    const res = await fetchImpl('/api/admin/modules-progress', {
      cache: 'no-store',
      credentials: 'same-origin',
    })
    const body = await res.text()
    const decision = decideModulesPoll({ status: res.status, body })
    if (decision !== 'json') return null
    return parseModulesTaskProgress(body)
  } catch {
    return null
  }
}

/**
 * HTML from nginx while Node is down. A normal Modules document can contain
 * digits; only a gateway title or the static retry page counts.
 */
export function isGatewayHtmlBody(body: string): boolean {
  const trimmed = body.trim().toLowerCase()
  if (!trimmed.startsWith('<')) return false
  return (
    trimmed.includes('bad gateway') ||
    trimmed.includes('service unavailable') ||
    trimmed.includes('starforge-unavailable')
  )
}

/**
 * False for a 502/503 or gateway HTML body. The Modules document must stay
 * put and retry; assigning location would paint that HTML over the page.
 */
export function modulesResponseNavigates(opts: {
  status: number
  body: string
}): boolean {
  if (opts.status === 502 || opts.status === 503) return false
  if (isGatewayHtmlBody(opts.body)) return false
  return true
}

export function decideModulesPoll(opts: {
  status: number
  body: string
}): 'stay-retry' | 'empty' | 'json' {
  if (!modulesResponseNavigates(opts)) return 'stay-retry'
  if (opts.status === 204 || !opts.body.trim()) return 'empty'
  if (opts.status >= 200 && opts.status < 300) return 'json'
  return 'stay-retry'
}

/** router.refresh only after GET /api/health returns `{ ok: true }`. */
export function decideModulesRefresh(opts: {
  status: number
  body: string
}): 'refresh' | 'stay-retry' {
  if (!modulesResponseNavigates(opts)) return 'stay-retry'
  if (opts.status !== 200) return 'stay-retry'
  try {
    const parsed = JSON.parse(opts.body) as { ok?: unknown }
    return parsed.ok === true ? 'refresh' : 'stay-retry'
  } catch {
    return 'stay-retry'
  }
}

/**
 * Probe health, then the current document. A 502 HTML body on either
 * does not call refresh.
 */
export async function refreshModulesDocumentWhenHealthy(opts: {
  fetchImpl?: typeof fetch
  refresh: () => void
  healthUrl?: string
  documentUrl?: string
}): Promise<'refreshed' | 'stay-retry'> {
  const fetchImpl = opts.fetchImpl ?? fetch
  try {
    const health = await fetchImpl(opts.healthUrl ?? '/api/health', {
      cache: 'no-store',
      credentials: 'same-origin',
    })
    const healthBody = await health.text()
    if (decideModulesRefresh({ status: health.status, body: healthBody }) !== 'refresh') {
      return 'stay-retry'
    }
    if (opts.documentUrl) {
      const doc = await fetchImpl(opts.documentUrl, {
        cache: 'no-store',
        credentials: 'same-origin',
      })
      const docBody = await doc.text()
      if (!modulesResponseNavigates({ status: doc.status, body: docBody })) {
        return 'stay-retry'
      }
    }
  } catch {
    return 'stay-retry'
  }
  opts.refresh()
  return 'refreshed'
}

/**
 * Flip the finished row in client state (Install → Remove, Core version
 * caught up) before the post-health refresh replaces props.
 */
export function patchModulesAdminViewAfterTask(
  view: ModulesAdminView,
  task: {
    target: string
    action: ModulesTaskAction
    ids?: readonly string[]
  },
): ModulesAdminView {
  if (task.action === 'core-update' || task.target === 'core') {
    const stable = view.core.stableVersion.trim()
    if (!stable) return view
    return {
      ...view,
      core: {
        ...view.core,
        installedVersion: stable,
        action: 'none',
      },
    }
  }

  const ids = new Set(
    (task.target === 'batch' ? (task.ids ?? []) : [task.target])
      .map((id) => id.trim())
      .filter((id) => id && id !== 'batch' && id !== 'core'),
  )
  if (ids.size === 0) return view

  const patchRow = (row: ModulesAdminPackView): ModulesAdminPackView => {
    if (!ids.has(row.id)) return row
    if (task.action === 'remove' && task.target !== 'batch') {
      return {
        ...row,
        installed: false,
        installedVersion: null,
        action: 'install',
        remove: null,
        install: row.missingRequires.length ? null : { ids: [row.id] },
      }
    }
    const remove =
      row.remove ??
      (row.locked || row.unpackaged
        ? null
        : { id: row.id, packageToRemove: row.package.trim() || null })
    return {
      ...row,
      installed: true,
      installedVersion: row.catalogVersion || row.installedVersion,
      action: remove ? 'remove' : 'none',
      install: null,
      remove,
      missingRequires: [],
      missingRequireLabels: [],
    }
  }

  return {
    ...view,
    rows: view.rows.map(patchRow),
    coreBundled: view.coreBundled.map(patchRow),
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
