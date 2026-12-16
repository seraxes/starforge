'use client'

/**
 * Presentational Settings → Modules list (M4).
 * Markup from a ModulesAdminView — no GitHub. Remove uses AdminConfirmDialog.
 */

import React, { useEffect, useRef, useState } from 'react'

import { AdminConfirmDialog } from '@/components/admin/AdminConfirmDialog'
import type { ModuleCatalogRow } from '@/core/modules/modules-admin/catalog-row'
import {
  expandModulesInstallAllIds,
  isVersionNewer,
  packRowJoinsPass,
} from '@/core/modules/modules-admin/row-plan'
import {
  modulesKindLabel,
  type ModulesAdminCoreView,
  type ModulesAdminPackView,
  type ModulesAdminView,
} from '@/core/modules/modules-admin/view-model'

import { allowModulesTaskSubmit } from './modules-task-hydrate'

/** Catalog stubs for Install all expansion (server re-orders via real requires). */
function catalogStubsForInstallAll(
  rows: readonly ModulesAdminPackView[],
): ModuleCatalogRow[] {
  return rows.map((row) => ({
    id: row.id,
    kind: row.catalogKind || 'product',
    label: row.label,
    package: row.package,
    parentPackage: row.parentPackage,
    version: row.catalogVersion,
    requires: [],
    locked: row.locked,
  }))
}

export type ModulesTaskProgressView = {
  /** `core` or a catalog id. */
  target: string
  label: string
  percent: number
  /** Host refuse / failed apply — shown in the same console slot (no %). */
  error?: string
  /** Update finished. Stays on screen at 100%. */
  complete?: boolean
  /** Finished stages (chat log above the live line). */
  steps?: Array<{ key: string; label: string }>
  /** ISO when the Install / Update click started — drives the elapsed timer. */
  startedAt?: string
  /** ISO when the task finished — freezes the elapsed timer. */
  endedAt?: string
}

/** Elapsed Install / Update time for the progress console (`m:ss` / `h:mm:ss`). */
export function formatModulesTaskElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(totalSec / 3600)
  const mins = Math.floor((totalSec % 3600) / 60)
  const secs = totalSec % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  if (hours > 0) return `${hours}:${pad(mins)}:${pad(secs)}`
  return `${mins}:${pad(secs)}`
}

function ModulesTaskElapsed({
  startedAt,
  endedAt,
}: {
  startedAt?: string
  endedAt?: string
}) {
  const startMs = startedAt ? Date.parse(startedAt) : Number.NaN
  const endMs = endedAt ? Date.parse(endedAt) : Number.NaN
  const frozen = Number.isFinite(endMs)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (frozen || !Number.isFinite(startMs)) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [frozen, startMs])
  if (!Number.isFinite(startMs)) return null
  const stop = frozen ? endMs : now
  return (
    <span
      className="settings-modules-progress-elapsed"
      data-testid="modules-task-elapsed"
    >
      {formatModulesTaskElapsed(Math.max(0, stop - startMs))}
    </span>
  )
}

export type ModulesManagerListProps = {
  view: ModulesAdminView
  /** App admin (`userIsAppAdmin`) — buttons render only when true. */
  isAppAdmin: boolean
  /** When set, Check now / row buttons are disabled (pending submit). */
  pending?: boolean
  /** Check now is in flight. The status line says so instead of Never. */
  checking?: boolean
  /** Live Install / Update line for the row that is running. */
  progress?: ModulesTaskProgressView | null
  /** Return false to block the form submit (already busy). */
  onTaskStart?: (
    action: string,
    moduleId?: string,
    ids?: readonly string[],
  ) => boolean | void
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

/** Every pack whose row Update button is enabled. Core stays on the Core row. */
export function modulesUpdateAllIds(
  rows: readonly ModulesAdminPackView[],
): string[] {
  return rows
    .filter((row) => packUpdateAvailable(row) && row.missingRequireLabels.length === 0)
    .map((row) => row.id)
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
  const complete = Boolean(progress?.complete) && !error
  const live = Boolean(progress && !error && !complete)
  const finished = progress?.steps?.filter((row) => row.label.trim()) ?? []
  const chatRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const el = chatRef.current
    if (!el) return
    el.scrollTop = el.scrollHeight
  }, [finished.length, progress?.label, progress?.percent, complete])
  return (
    <div className="settings-modules-row-actions page-settings-actions">
      <div
        className={[
          'settings-modules-progress',
          error ? 'settings-modules-progress-error' : '',
          live ? 'settings-modules-progress-live' : '',
          finished.length > 0 ? 'settings-modules-progress-stack' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        // Only the active console — Install scroll targets this, not every empty slot.
        {...(progress
          ? { 'data-testid': 'modules-task-progress' as const }
          : {})}
        {...(error ? { role: 'alert' as const } : {})}
        {...(live ? { 'aria-live': 'polite' as const } : {})}
      >
        {progress ? (
          error ? (
            <span className="settings-modules-progress-log">{error}</span>
          ) : (
            <div className="settings-modules-progress-chat" ref={chatRef}>
              {finished.map((row) => (
                <span
                  key={row.key}
                  className="settings-modules-progress-done-line"
                >
                  {row.label}
                </span>
              ))}
              {complete ? (
                <span className="settings-modules-progress-active-line">
                  <span className="settings-modules-progress-complete">
                    <span className="settings-modules-progress-pct">100%</span>
                    <span>Complete</span>
                  </span>
                  <ModulesTaskElapsed
                    startedAt={progress.startedAt}
                    endedAt={progress.endedAt}
                  />
                </span>
              ) : (
                <span className="settings-modules-progress-active-line">
                  <span className="settings-modules-progress-shimmer">
                    <span className="settings-modules-progress-pct">
                      {progress.percent}%
                    </span>
                    <span>{progress.label}</span>
                  </span>
                  <ModulesTaskElapsed startedAt={progress.startedAt} />
                </span>
              )}
            </div>
          )
        ) : null}
      </div>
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
  disabledTitle,
  onTaskStart,
}: {
  action?: (formData: FormData) => void | Promise<void>
  modulesAction: string
  moduleId?: string
  pending?: boolean
  label: string
  variant?: 'save' | 'muted'
  onTaskStart?: (
    action: string,
    moduleId?: string,
    ids?: readonly string[],
  ) => boolean | void
  /** Greyed out — already latest, or a hard dependency is not installed. */
  disabled?: boolean
  disabledTitle?: string
}) {
  const className =
    variant === 'save'
      ? 'gantry-toolbar-btn gantry-toolbar-btn-save'
      : variant === 'muted'
        ? 'gantry-toolbar-btn gantry-toolbar-btn-muted'
        : 'gantry-toolbar-btn'
  const gestureStartedRef = useRef(false)

  if (disabled || !action) {
    // Plain disabled control — not Save orange and not action blue.
    return (
      <button
        type="button"
        className="gantry-toolbar-btn settings-modules-action-disabled"
        disabled
        aria-disabled="true"
        title={
          disabledTitle ??
          (disabled ? 'Already the latest version' : undefined)
        }
        data-modules-update="disabled"
      >
        {label}
      </button>
    )
  }

  return (
    <form
      action={action}
      onSubmit={(event) => {
        if (pending) {
          event.preventDefault()
          return
        }
        // Duplicate onSubmit in the same gesture must not preventDefault —
        // that cancels the Server Action from the first call (Core Update).
        if (gestureStartedRef.current) return
        const ok = allowModulesTaskSubmit({
          pending: false,
          claim: () => onTaskStart?.(modulesAction, moduleId) !== false,
        })
        if (!ok) {
          event.preventDefault()
          return
        }
        gestureStartedRef.current = true
        Promise.resolve().then(() => {
          gestureStartedRef.current = false
        })
      }}
    >
      <input type="hidden" name="modulesAction" value={modulesAction} />
      {moduleId ? <input type="hidden" name="moduleId" value={moduleId} /> : null}
      <button type="submit" className={className} disabled={pending}>
        {label}
      </button>
    </form>
  )
}

/** Remove — AdminConfirmDialog; hidden modulesConfirm=id satisfies the server check. */
function ModulesRemoveAction({
  action,
  moduleId,
  rowLabel,
  pending,
  onTaskStart,
}: {
  action: (formData: FormData) => void | Promise<void>
  moduleId: string
  rowLabel: string
  pending?: boolean
  onTaskStart?: (
    action: string,
    moduleId?: string,
    ids?: readonly string[],
  ) => boolean | void
}) {
  const [open, setOpen] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)

  return (
    <>
      <form ref={formRef} action={action}>
        <input type="hidden" name="modulesAction" value="remove" />
        <input type="hidden" name="moduleId" value={moduleId} />
        <input type="hidden" name="modulesConfirm" value={moduleId} />
        <button
          type="button"
          className="gantry-toolbar-btn gantry-toolbar-btn-muted"
          disabled={pending}
          onClick={() => setOpen(true)}
        >
          Remove
        </button>
      </form>
      <AdminConfirmDialog
        open={open}
        title="Remove"
        message={`Remove ${rowLabel} (${moduleId}) from this instance?`}
        confirmLabel="Remove"
        cancelLabel="Cancel"
        danger
        onCancel={() => setOpen(false)}
        onConfirm={() => {
          setOpen(false)
          if (pending || onTaskStart?.('remove', moduleId) === false) return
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
            {row.locked ? 'Built-in' : 'Not packaged'}
          </span>
        ) : null}
        <code className="settings-modules-id">{row.id}</code>
      </span>
      {row.description ? (
        <span className="settings-modules-desc">{row.description}</span>
      ) : null}
      <span className="settings-flag-desc">{formatPackVersions(row)}</span>
      {row.missingRequireLabels.length ? (
        <span className="settings-hint" data-modules-needs="1">
          Needs {row.missingRequireLabels.join(', ')}
        </span>
      ) : null}
    </span>
  )
}

function OptionalPackRow({
  row,
  allRows,
  isAppAdmin,
  pending,
  progress,
  onTaskStart,
  rowFormAction,
  canJoinPass,
  checked,
  onToggle,
}: {
  row: ModulesAdminPackView
  allRows: readonly ModulesAdminPackView[]
  isAppAdmin: boolean
  pending?: boolean
  progress?: ModulesTaskProgressView | null
  onTaskStart?: (
    action: string,
    moduleId?: string,
    ids?: readonly string[],
  ) => boolean | void
  rowFormAction?: (formData: FormData) => void | Promise<void>
  canJoinPass?: boolean
  checked?: boolean
  onToggle?: (id: string, on: boolean) => void
}) {
  const showInstall = row.action === 'install'
  const needsHint = row.missingRequireLabels.length
    ? `Needs ${row.missingRequireLabels.join(', ')}`
    : ''
  const updateAvailable = packUpdateAvailable(row) && !needsHint
  const showUpdate = updateAvailable
  const showUpdateDisabled =
    row.installed &&
    !row.locked &&
    !row.unpackaged &&
    !showInstall &&
    !updateAvailable
  const showRemove = Boolean(row.remove)
  // Install all is on the package owner row only (own `package`), not particles.
  const isPackageOwner = Boolean(row.package.trim())
  const familyPackage = row.package.trim()
  const hasPackageFamily = Boolean(
    isPackageOwner &&
      familyPackage &&
      allRows.some(
        (other) =>
          other.id !== row.id &&
          !other.locked &&
          !other.unpackaged &&
          (other.package === familyPackage ||
            other.parentPackage === familyPackage),
      ),
  )
  const installAll = isPackageOwner
    ? expandModulesInstallAllIds({
        rootId: row.id,
        catalog: catalogStubsForInstallAll(allRows),
        rows: allRows,
      })
    : { ids: [] as string[] }
  const showInstallAllEnabled =
    Boolean(rowFormAction) &&
    isPackageOwner &&
    installAll.ids.length >= 2 &&
    !installAll.refusedDetail
  const showInstallAllDisabled =
    Boolean(rowFormAction) &&
    isPackageOwner &&
    Boolean(installAll.refusedDetail) &&
    hasPackageFamily
  const showInstallAll = showInstallAllEnabled || showInstallAllDisabled
  const showActions =
    showInstall ||
    showInstallAll ||
    showUpdate ||
    showUpdateDisabled ||
    showRemove

  return (
    <li
      className="settings-modules-row"
      data-module-id={row.id}
      data-action={row.action}
      data-locked={row.locked ? '1' : '0'}
    >
      <div className="settings-modules-row-main">
        <div className="settings-modules-toggle">
          {isAppAdmin && canJoinPass ? (
            <label className="settings-modules-pass-check">
              <input
                type="checkbox"
                checked={Boolean(checked)}
                disabled={pending}
                data-testid="modules-pack-pass"
                onChange={(event) => onToggle?.(row.id, event.target.checked)}
              />
            </label>
          ) : null}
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
                disabled={Boolean(needsHint)}
                disabledTitle={needsHint || undefined}
                onTaskStart={onTaskStart}
              />
            ) : null}
            {showInstallAllEnabled && rowFormAction ? (
              <form
                action={rowFormAction}
                onSubmit={(event) => {
                  if (pending) {
                    event.preventDefault()
                    return
                  }
                  const ok = allowModulesTaskSubmit({
                    pending: false,
                    claim: () => onTaskStart?.('batch', 'batch', installAll.ids) !== false,
                  })
                  if (!ok) event.preventDefault()
                }}
              >
                <input type="hidden" name="modulesAction" value="batch" />
                {installAll.ids.map((id) => (
                  <input key={id} type="hidden" name="moduleIds" value={id} />
                ))}
                <button
                  type="submit"
                  className="gantry-toolbar-btn gantry-toolbar-btn-save"
                  disabled={pending}
                  data-testid="modules-install-all"
                  data-modules-install-all={row.id}
                >
                  Install all ({installAll.ids.length})
                </button>
              </form>
            ) : null}
            {showInstallAllDisabled ? (
              <button
                type="button"
                className="gantry-toolbar-btn gantry-toolbar-btn-save"
                disabled
                title={installAll.refusedDetail}
                data-testid="modules-install-all"
                data-modules-install-all={row.id}
              >
                Install all
              </button>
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
                disabledTitle={needsHint || undefined}
                onTaskStart={onTaskStart}
              />
            ) : null}
            {showRemove && rowFormAction ? (
              <ModulesRemoveAction
                action={rowFormAction}
                moduleId={row.id}
                rowLabel={row.label}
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
  checking = false,
  progress,
  onTaskStart,
  checkNowFormAction,
  rowFormAction,
}: ModulesManagerListProps) {
  const [selected, setSelected] = useState<string[]>([])
  const selectable = new Set(
    view.rows
      .filter((row) => packRowJoinsPass(row, view.rows))
      .map((row) => row.id),
  )
  const chosen = selected.filter((id) => selectable.has(id))
  const updateAllIds = modulesUpdateAllIds(view.rows)
  const toggle = (id: string, on: boolean) => {
    setSelected((current) => {
      const next = new Set(current)
      if (on) next.add(id)
      else next.delete(id)
      return [...next]
    })
  }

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
          <code>stable</code> check. Check the packs to install or update
          together, then apply them in one pass. Update all updates every
          installed pack that already has a newer version. Install all on a
          pack pulls its hard dependencies and related particles in that same
          pass. Core Update stays its own button. Remove stays on the row. Install,
          Update, and Remove ask the host helper on{' '}
          <code>/run/starforge/host.sock</code> (app admin only).
        </p>

        <div className="admin-control-row settings-modules-check-row">
          <span
            className="settings-hint"
            data-testid="modules-last-checked"
            role={view.checkError && !checking ? 'alert' : undefined}
          >
            {checking ? (
              <>Checking for updates…</>
            ) : view.checkError ? (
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
                disabled={pending || checking}
                data-testid="modules-check-now"
              >
                {checking ? 'Checking…' : 'Check now'}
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
                  <RowActionForm
                    action={rowFormAction}
                    modulesAction="core-update"
                    pending={pending}
                    label="Update"
                    variant="save"
                    disabled={!coreUpdateAvailable(view.core)}
                    onTaskStart={onTaskStart}
                  />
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
              allRows={view.rows}
              isAppAdmin={isAppAdmin}
              pending={pending}
              progress={progress}
              onTaskStart={onTaskStart}
              rowFormAction={rowFormAction}
              canJoinPass={selectable.has(row.id)}
              checked={chosen.includes(row.id)}
              onToggle={toggle}
            />
          ))}
        </ul>
        {isAppAdmin && rowFormAction ? (
          <div className="admin-control-row settings-modules-pass-row">
            <RowActionBar progress={progress?.target === 'batch' ? progress : null}>
              <form
                action={rowFormAction}
                onSubmit={(event) => {
                  if (pending) {
                    event.preventDefault()
                    return
                  }
                  const ok = allowModulesTaskSubmit({
                    pending: false,
                    claim: () => onTaskStart?.('batch', 'batch', chosen) !== false,
                  })
                  if (!ok) event.preventDefault()
                }}
              >
                <input type="hidden" name="modulesAction" value="batch" />
                {chosen.map((id) => (
                  <input key={id} type="hidden" name="moduleIds" value={id} />
                ))}
                <button
                  type="submit"
                  className="gantry-toolbar-btn gantry-toolbar-btn-save"
                  disabled={pending || chosen.length === 0}
                  data-testid="modules-apply-selected"
                >
                  Apply selected{chosen.length ? ` (${chosen.length})` : ''}
                </button>
              </form>
              <form
                action={rowFormAction}
                onSubmit={(event) => {
                  if (pending || updateAllIds.length === 0) {
                    event.preventDefault()
                    return
                  }
                  const ok = allowModulesTaskSubmit({
                    pending: false,
                    claim: () => onTaskStart?.('batch', 'batch', updateAllIds) !== false,
                  })
                  if (!ok) event.preventDefault()
                }}
              >
                <input type="hidden" name="modulesAction" value="batch" />
                {updateAllIds.map((id) => (
                  <input key={id} type="hidden" name="moduleIds" value={id} />
                ))}
                <button
                  type="submit"
                  className="gantry-toolbar-btn gantry-toolbar-btn-save"
                  disabled={pending || updateAllIds.length === 0}
                  data-testid="modules-update-all"
                  title={
                    updateAllIds.length === 0
                      ? 'Nothing to update'
                      : 'Update every installed pack that has a newer version'
                  }
                >
                  Update all{updateAllIds.length ? ` (${updateAllIds.length})` : ''}
                </button>
              </form>
            </RowActionBar>
          </div>
        ) : null}
      </div>
    </article>
  )
}
