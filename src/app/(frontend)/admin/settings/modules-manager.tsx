'use client'

import React, { startTransition, useActionState, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'

import {
  modulesCheckNowAction,
  modulesRowAction,
  type ModulesAdminActionState,
} from '@/core/modules/modules-admin/actions'
import type { ModulesTaskProgress } from '@/core/modules/modules-admin/task-progress'
import {
  shouldAutoCheckModules,
  type ModulesAdminView,
} from '@/core/modules/modules-admin/view-model'

import { useNotifySavedOnOk } from '../admin-toast'
import {
  ModulesManagerList,
  type ModulesTaskProgressView,
} from './modules-manager-list'
import {
  claimModulesTaskSlot,
  fetchModulesTaskProgress,
  hydrateModulesTask,
  modulesAdminViewKey,
  modulesProgressBelongsToTask,
  modulesProgressIsFreshForTask,
  modulesTaskIsComplete,
  patchModulesAdminViewAfterTask,
  refreshModulesDocumentWhenHealthy,
  releaseModulesTaskSlot,
  shouldShowWaitingForHost,
} from './modules-task-hydrate'

type Props = {
  view: ModulesAdminView
  isAppAdmin: boolean
  /** Disk progress from the server render (survives Core Update exchange). */
  initialProgress?: ModulesTaskProgress | null
}

const initialState: ModulesAdminActionState = {}

/** Survives the service restart so the page can still reach Complete. */
const TASK_STORAGE_KEY = 'sf-modules-task'
const TASK_STARTED_KEY = 'sf-modules-task-started'
const TASK_DONE_KEY = 'sf-modules-task-done'
const TASK_DONE_TTL_MS = 2 * 60 * 1000
const WAITING_FOR_HOST_LABEL = 'Waiting for host…'

type StoredCompletion = {
  target: string
  label: string
  at: number
  ids?: string[]
  /** ISO click time — keeps the elapsed timer after exchange / refresh. */
  startedAt?: string
}

function readStoredTaskTarget(): string {
  try {
    return sessionStorage.getItem(TASK_STORAGE_KEY)?.trim() ?? ''
  } catch {
    return ''
  }
}

function writeStoredTaskTarget(target: string): void {
  try {
    if (target) sessionStorage.setItem(TASK_STORAGE_KEY, target)
    else sessionStorage.removeItem(TASK_STORAGE_KEY)
  } catch {
    /* private mode */
  }
}

function readStoredTaskStartedAt(): string {
  try {
    return sessionStorage.getItem(TASK_STARTED_KEY)?.trim() ?? ''
  } catch {
    return ''
  }
}

function writeStoredTaskStartedAt(iso: string): void {
  try {
    if (iso) sessionStorage.setItem(TASK_STARTED_KEY, iso)
    else sessionStorage.removeItem(TASK_STARTED_KEY)
  } catch {
    /* private mode */
  }
}

function clearStoredTaskStartedAt(): void {
  try {
    sessionStorage.removeItem(TASK_STARTED_KEY)
  } catch {
    /* private mode */
  }
}

function readStoredCompletion(): StoredCompletion | null {
  try {
    const raw = sessionStorage.getItem(TASK_DONE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredCompletion>
    if (
      typeof parsed.target !== 'string' ||
      typeof parsed.label !== 'string' ||
      typeof parsed.at !== 'number' ||
      Date.now() - parsed.at > TASK_DONE_TTL_MS
    ) {
      sessionStorage.removeItem(TASK_DONE_KEY)
      return null
    }
    const ids = Array.isArray(parsed.ids)
      ? parsed.ids.filter((id): id is string => typeof id === 'string' && Boolean(id.trim()))
      : undefined
    const startedAt =
      typeof parsed.startedAt === 'string' && parsed.startedAt.trim()
        ? parsed.startedAt.trim()
        : undefined
    return {
      target: parsed.target,
      label: parsed.label,
      at: parsed.at,
      ...(ids?.length ? { ids } : {}),
      ...(startedAt ? { startedAt } : {}),
    }
  } catch {
    return null
  }
}

function writeStoredCompletion(
  target: string,
  label: string,
  ids?: readonly string[],
  startedAt?: string,
): void {
  try {
    const record: StoredCompletion = {
      target,
      label,
      at: Date.now(),
      ...(ids?.length ? { ids: [...ids] } : {}),
      ...(startedAt?.trim() ? { startedAt: startedAt.trim() } : {}),
    }
    sessionStorage.setItem(TASK_DONE_KEY, JSON.stringify(record))
    sessionStorage.removeItem(TASK_STORAGE_KEY)
    sessionStorage.removeItem(TASK_STARTED_KEY)
  } catch {
    /* private mode */
  }
}

function labelForTaskTarget(target: string, view: ModulesAdminView): string {
  if (target === 'core') return 'Core'
  if (target === 'batch') return 'Selected modules'
  const row =
    view.rows.find((entry) => entry.id === target) ??
    view.coreBundled.find((entry) => entry.id === target)
  return row?.label?.trim() || target
}

/**
 * Client shell for Check now + row actions.
 * Check time after submit comes from the action state so the control keeps
 * showing the new value without a hard reload.
 * After the host accepts, polling continues until progress is done or failed.
 * Row errors stay in the per-row progress console (same slot as %).
 * Across Core Update the Server Action id dies with the exchange — hydrate
 * from the progress file on reload. Poll dark during exchange shows
 * Waiting for host… — never hard-reload (that paints Bad Gateway).
 */
export function ModulesManager({ view, isAppAdmin, initialProgress = null }: Props) {
  const router = useRouter()
  const [checkState, checkAction, checkPending] = useActionState(
    modulesCheckNowAction,
    initialState,
  )
  const [rowState, rowAction, rowPending] = useActionState(
    modulesRowAction,
    initialState,
  )
  // Check result stays on the last-checked line. A toast would also say Saved
  // or repeat "exited with code 1" over the real stable error.
  // Row refuse / progress failure show only in the row console (no toast).
  useNotifySavedOnOk(rowState.ok && !rowState.accepted ? rowState : {}, {
    toastErrors: false,
  })

  const autoCheckStarted = useRef(false)
  useEffect(() => {
    if (autoCheckStarted.current) return
    if (!shouldAutoCheckModules({ isAppAdmin, hasChecked: view.hasChecked })) return
    autoCheckStarted.current = true
    startTransition(() => {
      checkAction(new FormData())
    })
  }, [isAppAdmin, view.hasChecked, checkAction])

  const viewKey = modulesAdminViewKey(view)
  const [propsEpoch, setPropsEpoch] = useState(viewKey)
  const [propView, setPropView] = useState(view)
  if (viewKey !== propsEpoch) {
    setPropsEpoch(viewKey)
    setPropView(view)
  }
  const refreshedAfterCompleteRef = useRef(false)
  const refreshInFlightRef = useRef(false)
  const taskIdsRef = useRef<readonly string[]>([])

  const liveView: ModulesAdminView = checkState.view
    ? checkState.view
    : checkState.checkedAt
      ? {
          ...propView,
          checkedAt: checkState.checkedAt,
          checkError: checkState.checkError ?? null,
          hasChecked: true,
        }
      : propView

  const [task, setTask] = useState<ModulesTaskProgressView | null>(null)
  const [started, setStarted] = useState(false)
  const [taskDone, setTaskDone] = useState(false)
  const [completionLabel, setCompletionLabel] = useState('')
  const taskTargetRef = useRef<string>('')
  /** ISO when the current click started — ignore older progress files. */
  const taskStartedAtRef = useRef<string>('')
  /** Sync lock — Install all must not start a second host job before `pending` paints. */
  const taskBusyRef = useRef(false)
  const lastRowErrorRef = useRef<string | null>(null)
  const liveViewRef = useRef(liveView)
  liveViewRef.current = liveView
  const seenLiveProgressRef = useRef(false)
  const pollMissesRef = useRef(0)

  const taskClock = (): Pick<ModulesTaskProgressView, 'startedAt'> => {
    const startedAt = taskStartedAtRef.current.trim()
    return startedAt ? { startedAt } : {}
  }

  const clearCompletionUi = () => {
    try {
      sessionStorage.removeItem(TASK_DONE_KEY)
    } catch {
      /* private mode */
    }
    setCompletionLabel('')
    setTaskDone(false)
    setTask((current) => (current?.complete ? null : current))
  }

  // Check now returns a full view — apply it immediately; drop bogus Complete.
  useEffect(() => {
    if (!checkState.view) return
    setPropView(checkState.view)
    setPropsEpoch(modulesAdminViewKey(checkState.view))
    clearCompletionUi()
  }, [checkState.view])

  // While Check now runs, do not keep a stale Complete / 100% line.
  useEffect(() => {
    if (!checkPending) return
    clearCompletionUi()
  }, [checkPending])

  const followProgress =
    rowPending ||
    started ||
    (Boolean(rowState.accepted) && !taskDone && !task?.error && !rowState.error)

  const markComplete = (
    progress: { target: string; action: 'install' | 'update' | 'remove' | 'core-update' },
    finishedSteps?: Array<{ key: string; label: string }>,
  ) => {
    const target = progress.target
    const ids = taskIdsRef.current
    const label = labelForTaskTarget(target, liveViewRef.current)
    const startedAt = taskStartedAtRef.current.trim()
    const endedAt = new Date().toISOString()
    // Session storage keeps Complete across the health retry and the refresh.
    writeStoredCompletion(target, label, ids, startedAt)
    setPropView((current) =>
      patchModulesAdminViewAfterTask(current, {
        target,
        action: progress.action,
        ids,
      }),
    )
    setCompletionLabel(label)
    setTaskDone(true)
    setStarted(false)
    releaseModulesTaskSlot(taskBusyRef)
    setTask((current) => {
      const steps = finishedSteps?.length
        ? finishedSteps
        : current?.steps
      return {
        target,
        label: 'Complete',
        percent: 100,
        complete: true,
        endedAt,
        ...(startedAt ? { startedAt } : {}),
        ...(steps?.length ? { steps } : {}),
      }
    })
    taskTargetRef.current = target
  }

  // Host refused before accept — keep the row console on the started target.
  useEffect(() => {
    const err = rowState.error?.trim() || ''
    if (!err || err === lastRowErrorRef.current) return
    lastRowErrorRef.current = err
    const target = taskTargetRef.current
    if (!target) return
    setStarted(false)
    setTaskDone(false)
    releaseModulesTaskSlot(taskBusyRef)
    setTask({
      target,
      label: '',
      percent: 0,
      error: err,
      endedAt: new Date().toISOString(),
      ...taskClock(),
    })
  }, [rowState.error])

  useEffect(() => {
    if (checkPending || rowPending || followProgress) return
    // Refresh once, only after GET /api/health is ok. A 502 HTML body on that
    // probe or the document stays here and retries. Complete stays in session.
    if (task?.complete) {
      if (refreshedAfterCompleteRef.current) return
      let cancel = false
      const tick = async () => {
        if (cancel || refreshInFlightRef.current || refreshedAfterCompleteRef.current) return
        refreshInFlightRef.current = true
        try {
          const outcome = await refreshModulesDocumentWhenHealthy({
            documentUrl: `${window.location.pathname}${window.location.search}`,
            refresh: () => router.refresh(),
          })
          if (!cancel && outcome === 'refreshed') {
            refreshedAfterCompleteRef.current = true
          }
        } catch {
          /* stay and retry */
        } finally {
          refreshInFlightRef.current = false
        }
      }
      void tick()
      const timer = setInterval(() => void tick(), 1000)
      return () => {
        cancel = true
        clearInterval(timer)
      }
    }
    refreshedAfterCompleteRef.current = false
    if (checkState.ok || checkState.error || task?.error) {
      router.refresh()
    }
  }, [
    checkPending,
    rowPending,
    followProgress,
    checkState,
    task?.complete,
    task?.error,
    router,
  ])

  useEffect(() => {
    if (!followProgress) return
    let cancel = false
    const noteWaitingForHost = () => {
      pollMissesRef.current += 1
      const target = taskTargetRef.current
      if (
        !target ||
        !shouldShowWaitingForHost({
          misses: pollMissesRef.current,
          seenLiveProgress: seenLiveProgressRef.current,
        })
      ) {
        return
      }
      // Stay on this document — reload during exchange paints Bad Gateway.
      setTask((current) => {
        if (!current || current.complete || current.error) return current
        if (current.label === WAITING_FOR_HOST_LABEL) return current
        return {
          ...current,
          target,
          label: WAITING_FOR_HOST_LABEL,
        }
      })
    }
    const tick = async () => {
      try {
        // Plain GET survives Core Update; Server Action ids die with exchange.
        const next = await fetchModulesTaskProgress()
        if (cancel) return
        if (!next) {
          noteWaitingForHost()
          return
        }
        // Stale failed/done from a prior apply must not abort this click.
        if (
          !modulesProgressBelongsToTask(taskTargetRef.current, next.target)
        ) {
          return
        }
        if (
          !modulesProgressIsFreshForTask({
            progressAt: next.at,
            taskStartedAt: taskStartedAtRef.current,
          })
        ) {
          return
        }
        pollMissesRef.current = 0
        seenLiveProgressRef.current = true
        if (modulesTaskIsComplete(next)) {
          const doneSteps = [
            ...(next.steps ?? []),
            ...(next.stageKey &&
            next.label &&
            next.stageKey !== 'done' &&
            !(next.steps ?? []).some((row) => row.key === next.stageKey)
              ? [{ key: next.stageKey, label: next.label }]
              : []),
          ]
          markComplete(next, doneSteps)
          return
        }
        if (next.state === 'failed') {
          writeStoredTaskTarget('')
          clearStoredTaskStartedAt()
          setTaskDone(false)
          setStarted(false)
          releaseModulesTaskSlot(taskBusyRef)
          setTask({
            target: next.target,
            label: next.label,
            percent: next.percent,
            error: next.error?.trim() || next.label,
            endedAt: new Date().toISOString(),
            ...taskClock(),
            ...(next.steps?.length ? { steps: next.steps } : {}),
          })
          taskTargetRef.current = next.target
          return
        }
        setTask({
          target: next.target,
          label: next.label,
          percent: next.percent,
          ...taskClock(),
          ...(next.steps?.length ? { steps: next.steps } : {}),
        })
        taskTargetRef.current = next.target
      } catch {
        if (cancel) return
        noteWaitingForHost()
      }
    }
    void tick()
    const timer = setInterval(() => void tick(), 1000)
    return () => {
      cancel = true
      clearInterval(timer)
    }
  }, [followProgress])

  // After a manual refresh mid-task, prefer disk progress + stored keys.
  useEffect(() => {
    const done = readStoredCompletion()
    const hydrated = hydrateModulesTask({
      storedDoneTarget: done?.target ?? '',
      storedTarget: readStoredTaskTarget(),
      initial: initialProgress,
    })

    if (hydrated.kind === 'complete') {
      const label =
        done?.label || labelForTaskTarget(hydrated.target, liveViewRef.current)
      const ids = done?.ids ?? []
      const startedAt = done?.startedAt?.trim() || ''
      if (ids.length) taskIdsRef.current = ids
      if (startedAt) taskStartedAtRef.current = startedAt
      writeStoredCompletion(hydrated.target, label, ids, startedAt)
      if (initialProgress) {
        setPropView((current) =>
          patchModulesAdminViewAfterTask(current, {
            target: hydrated.target,
            action: initialProgress.action,
            ids,
          }),
        )
      }
      taskTargetRef.current = hydrated.target
      setCompletionLabel(label)
      setTaskDone(true)
      setStarted(false)
      releaseModulesTaskSlot(taskBusyRef)
      setTask({
        target: hydrated.target,
        label: 'Complete',
        percent: 100,
        complete: true,
        endedAt: done ? new Date(done.at).toISOString() : new Date().toISOString(),
        ...(startedAt ? { startedAt } : {}),
      })
      return
    }

    if (hydrated.kind === 'failed') {
      writeStoredTaskTarget('')
      clearStoredTaskStartedAt()
      taskTargetRef.current = hydrated.target
      setTaskDone(false)
      setStarted(false)
      releaseModulesTaskSlot(taskBusyRef)
      setTask({
        target: hydrated.target,
        label: hydrated.label,
        percent: hydrated.percent,
        error: hydrated.error,
        endedAt: new Date().toISOString(),
        ...taskClock(),
      })
      return
    }

    if (hydrated.kind === 'follow') {
      taskTargetRef.current = hydrated.target
      const startedAt =
        readStoredTaskStartedAt() ||
        taskStartedAtRef.current.trim() ||
        new Date().toISOString()
      taskStartedAtRef.current = startedAt
      writeStoredTaskTarget(hydrated.target)
      writeStoredTaskStartedAt(startedAt)
      seenLiveProgressRef.current = hydrated.percent > 0 || hydrated.label !== 'Working'
      taskBusyRef.current = true
      setStarted(true)
      setTask({
        target: hydrated.target,
        label: hydrated.label,
        percent: hydrated.percent,
        startedAt,
      })
    }
  }, [initialProgress])

  const onTaskStart = (
    action: string,
    moduleId?: string,
    ids?: readonly string[],
  ): boolean => {
    if (
      action !== 'install' &&
      action !== 'update' &&
      action !== 'remove' &&
      action !== 'core-update' &&
      action !== 'batch'
    ) {
      return false
    }
    if (!claimModulesTaskSlot(taskBusyRef)) return false
    const target =
      action === 'core-update'
        ? 'core'
        : action === 'batch'
          ? 'batch'
          : (moduleId ?? '')
    taskTargetRef.current = target
    taskIdsRef.current = ids?.length
      ? ids
      : moduleId && moduleId !== 'batch' && moduleId !== 'core'
        ? [moduleId]
        : []
    const startedAt = new Date().toISOString()
    taskStartedAtRef.current = startedAt
    writeStoredTaskTarget(target)
    writeStoredTaskStartedAt(startedAt)
    clearCompletionUi()
    // Swallow prior action errors without null (null re-shows the last flash).
    // Sentinel so a same-string refuse on the next click still paints.
    lastRowErrorRef.current = '\0swallowed'
    seenLiveProgressRef.current = false
    pollMissesRef.current = 0
    refreshedAfterCompleteRef.current = false
    setStarted(true)
    setTask({
      target,
      label: 'Starting',
      percent: 0,
      steps: [],
      startedAt,
    })
    // After React paints the active console (testid only on that row), scroll to it.
    // Double rAF: first runs before paint can still see the prior row's slot.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        document
          .querySelector('[data-testid="modules-task-progress"]')
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      })
    })
    return true
  }

  const pending = checkPending || followProgress

  return (
    <div
      className="settings-modules-manager page-settings-panel-wide"
      key={propsEpoch}
    >
      <ModulesManagerList
        view={liveView}
        isAppAdmin={isAppAdmin}
        pending={pending}
        checking={checkPending}
        progress={task}
        onTaskStart={onTaskStart}
        checkNowFormAction={isAppAdmin ? checkAction : undefined}
        rowFormAction={isAppAdmin ? rowAction : undefined}
      />
      {pending && !checkPending ? <p className="field-hint">Working…</p> : null}
      {task?.complete && completionLabel ? (
        <p className="admin-inline-ok" role="status">
          {completionLabel} completed successfully.
        </p>
      ) : null}
    </div>
  )
}
