'use client'

import React, { useActionState, useEffect, useState } from 'react'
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
  // Accepted is not success yet — only toast host refusals / missing socket.
  useNotifySavedOnOk(
    rowState.accepted ? { error: rowState.error } : rowState,
    { toastErrors: true },
  )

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
  const [taskError, setTaskError] = useState<string | null>(null)

  const followProgress =
    rowPending ||
    started ||
    (Boolean(rowState.accepted) &&
      !taskDone &&
      !taskError &&
      !rowState.error)

  useEffect(() => {
    if (checkPending || rowPending || followProgress) return
    if (checkState.ok || checkState.error || rowState.error || taskDone || taskError) {
      router.refresh()
    }
  }, [
    checkPending,
    rowPending,
    followProgress,
    checkState,
    rowState,
    taskDone,
    taskError,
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
          setTaskError(null)
          setStarted(false)
          setTask(null)
          return
        }
        if (next.state === 'failed') {
          setTaskDone(false)
          setTaskError(next.error?.trim() || next.label)
          setStarted(false)
          setTask(null)
          return
        }
        setTask({
          target: next.target,
          label: next.label,
          percent: next.percent,
        })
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
    setTaskDone(false)
    setTaskError(null)
    setStarted(true)
    setTask({
      target: action === 'core-update' ? 'core' : (moduleId ?? ''),
      label: 'Starting',
      percent: 0,
    })
  }

  const pending = checkPending || followProgress
  const error = checkState.error || rowState.error || taskError

  return (
    <div
      className="settings-modules-manager page-settings-panel-wide"
      key={propsEpoch}
    >
      <ModulesManagerList
        view={liveView}
        isAppAdmin={isAppAdmin}
        pending={pending}
        progress={followProgress ? task : null}
        onTaskStart={onTaskStart}
        checkNowFormAction={isAppAdmin ? checkAction : undefined}
        rowFormAction={isAppAdmin ? rowAction : undefined}
      />
      {error ? (
        <p className="admin-inline-error" role="alert">
          {error}
        </p>
      ) : null}
      {pending ? <p className="field-hint">Working…</p> : null}
      {taskDone && !taskError ? (
        <p className="admin-inline-ok" role="status">
          Apply requested. The host helper runs sync / Core update and may
          restart the service.
        </p>
      ) : null}
    </div>
  )
}
