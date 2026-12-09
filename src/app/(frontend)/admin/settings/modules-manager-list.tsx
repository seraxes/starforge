'use client'

/**
 * Presentational Settings → Modules list (M4).
 * Markup from a ModulesAdminView — no GitHub. Remove / Core Update use AdminConfirmDialog.
 */

import React, { useRef, useState } from 'react'

import { AdminConfirmDialog } from '@/components/admin/AdminConfirmDialog'
import { isVersionNewer } from '@/core/modules/modules-admin/row-plan'
import {
  modulesKindLabel,
  type ModulesAdminCoreView,
  type ModulesAdminPackView,
  type ModulesAdminView,
} from '@/core/modules/modules-admin/view-model'

export type ModulesTaskProgressView = {
  /** `core` or a catalog id. */
  target: string
  label: string
  percent: number
  /** Host refuse / failed apply — shown in the same console slot (no %). */
  error?: string
}

export type ModulesManagerListProps = {
  view: ModulesAdminView
  /** App admin (`userIsAppAdmin`) — buttons render only when true. */
  isAppAdmin: boolean
  /** When set, Check now / row buttons are disabled (pending submit). */
  pending?: boolean
  /** Live Install / Update line for the row that is running. */
  progress?: ModulesTaskProgressView | null
  onTaskStart?: (action: string, moduleId?: string) => void
  checkNowFormAction?: (formData: FormData) => void | Promise<void>
  rowFormAction?: (formData: FormData) => void | Promise<void>
}

function formatCheckedAt(iso: string, hasChecked: boolean): string {
  if (!hasChecked) return 'Never'
  try {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return iso
    return d.toLocaleString()
  } catch {
    return iso
  }
}

/** Human label for check source; empty when null (no claim). */
function formatCheckSource(
  source: ModulesAdminView['checkSource'],
): string {
  if (source === 'stable') return ' from stable'
  if (source === 'local') return ' from the local catalog'
  return ''
}

function coreUpdateAvailable(core: ModulesAdminCoreView): boolean {
  return isVersionNewer(core.stableVersion, core.installedVersion)
}

function packUpdateAvailable(row: ModulesAdminPackView): boolean {
  if (!row.installed || row.locked || row.unpackaged) return false
  const installed = row.installedVersion?.trim() ?? ''
  // Unknown installed version → do not offer a colored Update.
  if (!installed) return false
  return isVersionNewer(row.catalogVersion, installed)
}

function formatCoreVersions(core: ModulesAdminCoreView): string {
  const installed = core.installedVersion || '—'
  if (coreUpdateAvailable(core)) {
    return `Installed ${installed} · available ${core.stableVersion || '—'}`
  }
  return `Installed ${installed}`
}

function formatPackVersions(row: ModulesAdminPackView): string {
  if (!row.installed) {
    return `Not installed · catalog ${row.catalogVersion || '—'}`
  }
  const installed = row.installedVersion || '—'
  if (packUpdateAvailable(row)) {
    return `Installed ${installed} · available ${row.catalogVersion || '—'}`
  }
  return `Installed ${installed}`
}

function RowActionBar({
  children,
  progress,
}: {
  children: React.ReactNode
  progress?: ModulesTaskProgressView | null
}) {
  const error = progress?.error?.trim() || ''
  return (
    <div className="settings-modules-row-actions page-settings-actions">
      <p
        className={
          error
            ? 'settings-modules-progress settings-modules-progress-error'
            : 'settings-modules-progress'
        }
        data-testid="modules-task-progress"
        {...(error ? { role: 'alert' as const } : {})}
      >
        {progress ? (
          error ? (
            <span>{error}</span>
          ) : (
            <>
              <span className="settings-modules-progress-pct">{progress.percent}%</span>
              <span>{progress.label}</span>
            </>
          )
        ) : null}
      </p>
      <div className="settings-modules-row-buttons">{children}</div>
    </div>
  )
}

function RowActionForm({
  action,
  modulesAction,
  moduleId,
  pending,
  label,
  variant,
  disabled,
  onTaskStart,
}: {
  action?: (formData: FormData) => void | Promise<void>
  modulesAction: string
  moduleId?: string
  pending?: boolean
  label: string
  variant?: 'save' | 'muted'
  onTaskStart?: (action: string, moduleId?: string) => void
  /** Greyed out — shown when already latest (no submit). */
  disabled?: boolean
}) {
  const className =
    variant === 'save'
      ? 'gantry-toolbar-btn gantry-toolbar-btn-save'
      : variant === 'muted'
        ? 'gantry-toolbar-btn gantry-toolbar-btn-muted'
        : 'gantry-toolbar-btn'

  if (disabled || !action) {
    // Plain disabled control — not Save orange and not action blue.
    return (
      <button
        type="button"
        className="gantry-toolbar-btn settings-modules-action-disabled"
        disabled
        aria-disabled="true"
        title={disabled ? 'Already the latest version' : undefined}
        data-modules-update="disabled"
      >
        {label}
      </button>
    )
  }

  return (
    <form
      action={action}
      onSubmit={() => onTaskStart?.(modulesAction, moduleId)}
    >
      <input type="hidden" name="modulesAction" value={modulesAction} />
      {moduleId ? <input type="hidden" name="moduleId" value={moduleId} /> : null}
      <button type="submit" className={className} disabled={pending}>
        {label}
      </button>
    </form>
  )
}

/** Remove / Core Update — AdminConfirmDialog; hidden modulesConfirm satisfies the server check. */
function ModulesConfirmAction({
  action,
  modulesAction,
  moduleId,
  confirmValue,
  buttonLabel,
  dialogTitle,
  dialogMessage,
  confirmLabel,
  variant,
  pending,
  onTaskStart,
}: {
  action: (formData: FormData) => void | Promise<void>
  modulesAction: 'remove' | 'core-update'
  moduleId?: string
  confirmValue: string
  buttonLabel: string
  dialogTitle: string
  dialogMessage: string
  confirmLabel: string
  variant?: 'save' | 'muted'
  pending?: boolean
  onTaskStart?: (action: string, moduleId?: string) => void
}) {
  const [open, setOpen] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const className =
    variant === 'save'
      ? 'gantry-toolbar-btn gantry-toolbar-btn-save'
      : 'gantry-toolbar-btn gantry-toolbar-btn-muted'

  return (
    <>
      <form ref={formRef} action={action}>
        <input type="hidden" name="modulesAction" value={modulesAction} />
        {moduleId ? <input type="hidden" name="moduleId" value={moduleId} /> : null}
        <input type="hidden" name="modulesConfirm" value={confirmValue} />
        <button
          type="button"
          className={className}
          disabled={pending}
          onClick={() => setOpen(true)}
        >
          {buttonLabel}
        </button>
      </form>
      <AdminConfirmDialog
        open={open}
        title={dialogTitle}
        message={dialogMessage}
        confirmLabel={confirmLabel}
        cancelLabel="Cancel"
        danger
        onCancel={() => setOpen(false)}
        onConfirm={() => {
          setOpen(false)
          onTaskStart?.(modulesAction, moduleId)
          formRef.current?.requestSubmit()
        }}
      />
    </>
  )
}

function PackRowMeta({ row }: { row: ModulesAdminPackView }) {
  return (
    <span className="settings-modules-copy">
      <span className="settings-modules-copy-line">
        <strong>{row.label}</strong>
        <span
          className={`settings-modules-badge${
            row.locked || row.unpackaged ? ' settings-modules-badge-muted' : ''
          }`}
        >
          {modulesKindLabel(row.catalogKind)}
        </span>
        {row.locked ? (
          <span className="settings-modules-badge settings-modules-badge-muted">
            Locked
          </span>
        ) : null}
        {row.unpackaged ? (
          <span className="settings-modules-badge settings-modules-badge-muted">
            Built-in
          </span>
        ) : null}
        <code className="settings-modules-id">{row.id}</code>
      </span>
      {row.description ? (
        <span className="settings-modules-desc">{row.description}</span>
      ) : null}
      <span className="settings-flag-desc">{formatPackVersions(row)}</span>
    </span>
  )
}

function OptionalPackRow({
  row,
  isAppAdmin,
  pending,
  progress,
  onTaskStart,
  rowFormAction,
}: {
  row: ModulesAdminPackView
  isAppAdmin: boolean
  pending?: boolean
  progress?: ModulesTaskProgressView | null
  onTaskStart?: (action: string, moduleId?: string) => void
  rowFormAction?: (formData: FormData) => void | Promise<void>
}) {
  const showInstall = row.action === 'install'
  const updateAvailable = packUpdateAvailable(row)
  const showUpdate = updateAvailable
  const showUpdateDisabled =
    row.installed && !row.locked && !row.unpackaged && !showInstall && !updateAvailable
  const showRemove = Boolean(row.remove)
  const showActions =
    showInstall || showUpdate || showUpdateDisabled || showRemove

  return (
    <li
      className="settings-modules-row"
      data-module-id={row.id}
      data-action={row.action}
      data-locked={row.locked ? '1' : '0'}
    >
      <div className="settings-modules-row-main">
        <div className="settings-modules-toggle">
          <PackRowMeta row={row} />
        </div>
        {isAppAdmin && showActions ? (
          <RowActionBar progress={progress?.target === row.id ? progress : null}>
            {showInstall ? (
              <RowActionForm
                action={rowFormAction}
                modulesAction="install"
                moduleId={row.id}
                pending={pending}
                label="Install"
                variant="save"
                onTaskStart={onTaskStart}
              />
            ) : null}
            {showUpdate || showUpdateDisabled ? (
              <RowActionForm
                action={rowFormAction}
                modulesAction="update"
                moduleId={row.id}
                pending={pending}
                label="Update"
                variant="save"
                disabled={showUpdateDisabled}
                onTaskStart={onTaskStart}
              />
            ) : null}
            {showRemove && rowFormAction ? (
              <ModulesConfirmAction
                action={rowFormAction}
                modulesAction="remove"
                moduleId={row.id}
                confirmValue={row.id}
                buttonLabel="Remove"
                dialogTitle="Remove"
                dialogMessage={`Remove ${row.label} (${row.id}) from this instance?`}
                confirmLabel="Remove"
                variant="muted"
                pending={pending}
                onTaskStart={onTaskStart}
              />
            ) : null}
          </RowActionBar>
        ) : null}
      </div>
    </li>
  )
}

/**
 * Core row (with bundled defaults nested) + optional pack rows.
 * Install / Update / Remove only when `isAppAdmin`.
 */
export function ModulesManagerList({
  view,
  isAppAdmin,
  pending,
  progress,
  onTaskStart,
  checkNowFormAction,
  rowFormAction,
}: ModulesManagerListProps) {
  return (
    <article className="page-settings-panel" data-section="modules-install">
      <header className="page-settings-panel-head">
        <h3>Module Manager</h3>
      </header>
      <div className="page-settings-panel-body">
        <p className="settings-hint">
          Installable software for this instance. The first row is Core (
          <code>@seraxes/core</code>), with default modules and built-in
          particles nested under it. Other rows come from the last git{' '}
          <code>stable</code> check. One click is one row. Install, Update, and
          Remove ask the host helper on{' '}
          <code>/run/starforge/host.sock</code> (app admin only).
        </p>

        <div className="admin-control-row settings-modules-check-row">
          <span className="settings-hint" data-testid="modules-last-checked">
            {view.checkError ? (
              <>
                Last check error: <strong>{view.checkError}</strong>
                {view.hasChecked ? (
                  <>
                    {' '}
                    (previous list from{' '}
                    {formatCheckedAt(view.checkedAt, view.hasChecked)})
                    {formatCheckSource(view.checkSource)}
                  </>
                ) : null}
              </>
            ) : (
              <>
                Last checked:{' '}
                <strong>
                  {formatCheckedAt(view.checkedAt, view.hasChecked)}
                </strong>
                {formatCheckSource(view.checkSource)}
              </>
            )}
          </span>
          {isAppAdmin && checkNowFormAction ? (
            <form action={checkNowFormAction}>
              <button
                type="submit"
                className="gantry-toolbar-btn"
                disabled={pending}
                data-testid="modules-check-now"
              >
                Check now
              </button>
            </form>
          ) : null}
        </div>

        <ul className="settings-modules-list" data-testid="modules-install-list">
          <li
            className="settings-modules-row settings-modules-row-core"
            data-module-id="core"
            data-action={view.core.action}
          >
            <div className="settings-modules-row-main">
              <div className="settings-modules-toggle">
                <span className="settings-modules-copy">
                  <span className="settings-modules-copy-line">
                    <strong>{view.core.label}</strong>
                    <span className="settings-modules-badge">Core</span>
                    <code className="settings-modules-id">
                      {view.core.packageName}
                    </code>
                  </span>
                  {view.core.description ? (
                    <span className="settings-modules-desc">
                      {view.core.description}
                    </span>
                  ) : null}
                  <span className="settings-flag-desc">
                    {formatCoreVersions(view.core)}
                  </span>
                </span>
              </div>
              {isAppAdmin ? (
                <RowActionBar
                  progress={progress?.target === 'core' ? progress : null}
                >
                  {!coreUpdateAvailable(view.core) || !rowFormAction ? (
                    <RowActionForm
                      modulesAction="core-update"
                      label="Update"
                      variant="save"
                      disabled
                    />
                  ) : (
                    <ModulesConfirmAction
                      action={rowFormAction}
                      modulesAction="core-update"
                      confirmValue="core"
                      buttonLabel="Update"
                      dialogTitle="Update Core"
                      dialogMessage={`Update ${view.core.packageName} on this instance?`}
                      confirmLabel="Update"
                      variant="save"
                      pending={pending}
                      onTaskStart={onTaskStart}
                    />
                  )}
                </RowActionBar>
              ) : null}
            </div>

            {view.coreBundled.length > 0 ? (
              <details
                className="settings-modules-core-disclosure"
                data-testid="modules-core-bundled"
              >
                <summary className="settings-modules-core-disclosure-summary">
                  Show core modules / particles ({view.coreBundled.length})
                </summary>
                <ul className="settings-modules-core-children">
                  {view.coreBundled.map((row) => (
                    <li
                      key={row.id}
                      className="settings-modules-row settings-modules-row-bundled"
                      data-module-id={row.id}
                      data-action={row.action}
                      data-locked={row.locked ? '1' : '0'}
                      data-core-bundled="1"
                    >
                      <div className="settings-modules-toggle">
                        <PackRowMeta row={row} />
                      </div>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </li>

          {view.rows.map((row) => (
            <OptionalPackRow
              key={row.id}
              row={row}
              isAppAdmin={isAppAdmin}
              pending={pending}
              progress={progress}
              onTaskStart={onTaskStart}
              rowFormAction={rowFormAction}
            />
          ))}
        </ul>
      </div>
    </article>
  )
}
