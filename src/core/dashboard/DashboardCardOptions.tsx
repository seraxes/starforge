'use client'

import React, { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'

import { ParticleSettingsPopover } from '@/app/(frontend)/admin/layouts/particle-settings-popover'
import { updateDashboardLayoutCardAction } from '@/core/settings/actions'
import type { DashboardWidgetSize } from '@/core/dashboard/types'

type Props = {
  widgetId: string
  title: string
  size: DashboardWidgetSize
  pinned: boolean
  canMoveUp: boolean
  canMoveDown: boolean
}

/**
 * Per-card cog on `/admin` — size, move, hide (Settings manage only; host gates mount).
 */
export function DashboardCardOptions({
  widgetId,
  title,
  size,
  pinned,
  canMoveUp,
  canMoveDown,
}: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function run(op: 'setSize' | 'moveUp' | 'moveDown' | 'hide', nextSize?: DashboardWidgetSize) {
    setError(null)
    startTransition(async () => {
      const result = await updateDashboardLayoutCardAction({
        widgetId,
        op,
        ...(op === 'setSize' && nextSize ? { size: nextSize } : {}),
      })
      if (result.error) {
        setError(result.error)
        return
      }
      router.refresh()
    })
  }

  return (
    <div className="sf-dashboard-card-options">
      <ParticleSettingsPopover title={`${title} options`}>
        <div className="sf-dashboard-card-options-body">
          <label className="settings-field">
            <span>Size</span>
            <select
              className="admin-control-row"
              value={size}
              disabled={pending}
              onChange={(e) => run('setSize', e.target.value as DashboardWidgetSize)}
              aria-label={`Size for ${title}`}
            >
              <option value="sm">sm</option>
              <option value="md">md</option>
              <option value="lg">lg</option>
            </select>
          </label>
          <div className="admin-control-row sf-dashboard-card-options-actions">
            <button
              type="button"
              className="gantry-toolbar-btn"
              disabled={pending || !canMoveUp}
              onClick={() => run('moveUp')}
            >
              Move up
            </button>
            <button
              type="button"
              className="gantry-toolbar-btn"
              disabled={pending || !canMoveDown}
              onClick={() => run('moveDown')}
            >
              Move down
            </button>
            <button
              type="button"
              className="gantry-toolbar-btn"
              disabled={pending || pinned}
              title={pinned ? 'Pinned — cannot hide' : 'Hide from Dashboard'}
              onClick={() => run('hide')}
            >
              Hide
            </button>
          </div>
          {error ? (
            <p className="admin-inline-error" role="alert">
              {error}
            </p>
          ) : null}
          {pending ? <p className="settings-hint">Saving…</p> : null}
        </div>
      </ParticleSettingsPopover>
    </div>
  )
}
