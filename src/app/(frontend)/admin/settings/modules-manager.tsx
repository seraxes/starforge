'use client'

import React, { useActionState, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'

import {
  modulesCheckNowAction,
  modulesRowAction,
  readModulesTaskProgress,
  type ModulesAdminActionState,
} from '@/core/modules/modules-admin/actions'
import type { ModulesAdminView } from '@/core/modules/modules-admin/view-model'

import { useNotifySavedOnOk } from '../admin-toast'
import {
  ModulesManagerList,
  type ModulesTaskProgressView,
} from './modules-manager-list'

type Props = {
  view: ModulesAdminView
  isAppAdmin: boolean
}

const initialState: ModulesAdminActionState = {}

/** Survives the service restart so the page can still reach Complete. */
const TASK_STORAGE_KEY = 'sf-modules-task'
const TASK_DONE_KEY = 'sf-modules-task-done'
const TASK_DONE_TTL_MS = 2 * 60 * 1000

type StoredCompletion = {
  target: string
  label: string
  at: number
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
    return { target: parsed.target, label: parsed.label, at: parsed.at }
  } catch {
    return null
  }
}

function writeStoredCompletion(target: string, label: string): void {
  try {
    const record: StoredCompletion = { target, label, at: Date.now() }
    sessionStorage.setItem(TASK_DONE_KEY, JSON.stringify(record))
    sessionStorage.removeItem(TASK_STORAGE_KEY)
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
 */
export function ModulesManager({ view, isAppAdmin }: Props) {
  const router = useRouter()
  const [checkState, checkAction, checkPending] = useActionState(
    modulesCheckNowAction,
    initialState,
  )
  const [rowState, rowAction, rowPending] = useActionState(
    modulesRowAction,
    initialState,
  )
  useNotifySavedOnOk(checkState, { toastErrors: true })
  // Row refuse / progress failure show only in the row console (no toast).
  useNotifySavedOnOk(rowState.ok && !rowState.accepted ? rowState : {}, {
    toastErrors: false,
  })

  const viewKey = `${view.checkedAt}:${view.checkError ?? ''}:${view.core.action}:${view.rows.length}`
  const [propsEpoch, setPropsEpoch] = useState(viewKey)
  const [propView, setPropView] = useState(view)
  if (viewKey !== propsEpoch) {
    setPropsEpoch(viewKey)
    setPropView(view)
  }

  const liveView: ModulesAdminView = checkState.checkedAt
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
  const lastRowErrorRef = useRef<string | null>(null)
  const liveViewRef = useRef(liveView)
  liveViewRef.current = liveView

  const followProgress =
    rowPending ||
    started ||
    (Boolean(rowState.accepted) && !taskDone && !task?.error && !rowState.error)

  // Host refused before accept — keep the row console on the started target.
  useEffect(() => {
    const err = rowState.error?.trim() || ''
    if (!err || err === lastRowErrorRef.current) return
    lastRowErrorRef.current = err
    const target = taskTargetRef.current
    if (!target) return
    setStarted(false)
    setTaskDone(false)
    setTask({
      target,
      label: '',
      percent: 0,
      error: err,
    })
  }, [rowState.error])

  useEffect(() => {
    if (checkPending || rowPending || followProgress || task?.complete) return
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
    const tick = async () => {
      try {
        const next = await readModulesTaskProgress()
        if (cancel || !next) return
        if (next.state === 'done') {
          const label = labelForTaskTarget(next.target, liveViewRef.current)
          writeStoredCompletion(next.target, label)
          setCompletionLabel(label)
          setTaskDone(true)
          setStarted(false)
          setTask({
            target: next.target,
            label: 'Complete',
            percent: 100,
            complete: true,
          })
          taskTargetRef.current = next.target
          return
        }
        if (next.state === 'failed') {
          writeStoredTaskTarget('')
          setTaskDone(false)
          setStarted(false)
          setTask({
            target: next.target,
            label: next.label,
            percent: next.percent,
            error: next.error?.trim() || next.label,
          })
          taskTargetRef.current = next.target
          return
        }
        setTask({
          target: next.target,
          label: next.label,
          percent: next.percent,
        })
        taskTargetRef.current = next.target
      } catch {
        /* The service restarts during Update. Keep the last line. */
      }
    }
    void tick()
    const timer = setInterval(() => void tick(), 1000)
    return () => {
      cancel = true
      clearInterval(timer)
    }
  }, [followProgress])

  // The service restart reloads the page. Remember a fresh success and show it again.
  useEffect(() => {
    const done = readStoredCompletion()
    if (done) {
      taskTargetRef.current = done.target
      setCompletionLabel(done.label)
      setTaskDone(true)
      setStarted(false)
      setTask({
        target: done.target,
        label: 'Complete',
        percent: 100,
        complete: true,
      })
      return
    }
    const saved = readStoredTaskTarget()
    if (!saved) return
    taskTargetRef.current = saved
    setStarted(true)
    setTask((current) => current ?? { target: saved, label: 'Working', percent: 0 })
  }, [])

  const onTaskStart = (action: string, moduleId?: string) => {
    if (
      action !== 'install' &&
      action !== 'update' &&
      action !== 'remove' &&
      action !== 'core-update'
    ) {
      return
    }
    const target = action === 'core-update' ? 'core' : (moduleId ?? '')
    taskTargetRef.current = target
    writeStoredTaskTarget(target)
    try {
      sessionStorage.removeItem(TASK_DONE_KEY)
    } catch {
      /* private mode */
    }
    setCompletionLabel('')
    lastRowErrorRef.current = null
    setTaskDone(false)
    setStarted(true)
    setTask({
      target,
      label: 'Starting',
      percent: 0,
    })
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
        progress={task}
        onTaskStart={onTaskStart}
        checkNowFormAction={isAppAdmin ? checkAction : undefined}
        rowFormAction={isAppAdmin ? rowAction : undefined}
      />
      {checkState.error ? (
        <p className="admin-inline-error" role="alert">
          {checkState.error}
        </p>
      ) : null}
      {pending ? <p className="field-hint">Working…</p> : null}
      {task?.complete && completionLabel ? (
        <p className="admin-inline-ok" role="status">
          {completionLabel} completed successfully.
        </p>
      ) : null}
    </div>
  )
}
