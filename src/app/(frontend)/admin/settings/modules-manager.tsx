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
  useNotifySavedOnOk(rowState, { toastErrors: true })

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

  useEffect(() => {
    if (checkPending || rowPending) return
    if (checkState.ok || checkState.error || rowState.ok || rowState.error) {
      router.refresh()
    }
  }, [checkPending, rowPending, checkState, rowState, router])

  const pending = checkPending || rowPending
  const error = checkState.error || rowState.error
  const [task, setTask] = useState<ModulesTaskProgressView | null>(null)

  useEffect(() => {
    if (!rowPending) {
      setTask(null)
      return
    }
    let cancel = false
    const tick = async () => {
      try {
        const next = await readModulesTaskProgress()
        if (cancel || !next) return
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
  }, [rowPending])

  const onTaskStart = (action: string, moduleId?: string) => {
    if (action !== 'install' && action !== 'update' && action !== 'core-update') {
      return
    }
    setTask({
      target: action === 'core-update' ? 'core' : (moduleId ?? ''),
      label: 'Starting',
      percent: 0,
    })
  }

  return (
    <div
      className="settings-modules-manager page-settings-panel-wide"
      key={propsEpoch}
    >
      <ModulesManagerList
        view={liveView}
        isAppAdmin={isAppAdmin}
        pending={pending}
        progress={rowPending ? task : null}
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
      {rowState.ok && !rowState.error ? (
        <p className="admin-inline-ok" role="status">
          Apply requested. The host helper runs sync / Core update and may
          restart the service.
        </p>
      ) : null}
    </div>
  )
}
