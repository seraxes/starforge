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
  const taskTargetRef = useRef<string>('')
  const lastRowErrorRef = useRef<string | null>(null)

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
    if (checkPending || rowPending || followProgress) return
    if (checkState.ok || checkState.error || taskDone || task?.error) {
      router.refresh()
    }
  }, [
    checkPending,
    rowPending,
    followProgress,
    checkState,
    taskDone,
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
          setTaskDone(true)
          setStarted(false)
          setTask(null)
          taskTargetRef.current = ''
          return
        }
        if (next.state === 'failed') {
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
      {taskDone && !task?.error ? (
        <p className="admin-inline-ok" role="status">
          Apply requested. The host helper runs sync / Core update and may
          restart the service.
        </p>
      ) : null}
    </div>
  )
}
