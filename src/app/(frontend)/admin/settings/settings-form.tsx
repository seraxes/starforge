'use client'

import React, { useActionState } from 'react'
import Link from 'next/link'

import {
  updateSiteSettingsAction,
  type SettingsActionState,
} from '@/core/settings/actions'

import { useNotifySavedOnOk } from '../admin-toast'
import { useAutosaveForm } from '../use-autosave-form'

type NavMenuOption = {
  id: string
  label: string
  itemCount: number
}

type Props = {
  siteName: string
  primaryNavMenuId: string
  navMenus: NavMenuOption[]
}

const initialState: SettingsActionState = {}

/** Site Settings → primary nav assignment (Modules install list is separate). */
export function SettingsForm({
  siteName,
  primaryNavMenuId,
  navMenus,
}: Props) {
  const [state, formAction, pending] = useActionState(
    updateSiteSettingsAction,
    initialState,
  )
  useNotifySavedOnOk(state, { toastErrors: true })
  const { formRef, discreteAutosaveProps } = useAutosaveForm()

  return (
    <form
      ref={formRef}
      action={formAction}
      className="settings-form settings-form-wide"
    >
      {/* Keep siteName in the form so save does not wipe Payload site name. */}
      <input type="hidden" name="siteName" value={siteName} />

      <div className="admin-settings-mosaic">
        <article className="page-settings-panel">
          <header className="page-settings-panel-head">
            <h3>Primary nav assignment</h3>
          </header>
          <div className="page-settings-panel-body">
            <p className="settings-hint">
              Assignment only — pick which menu set the public header uses.
              Create and edit menus under the top-level{' '}
              <Link href="/admin/nav">Navigation</Link> admin item. Site name /
              offline / robots / cookies / email:{' '}
              <Link href="/admin/site-chrome">Chrome</Link>.
            </p>
            <label className="settings-field">
              <span>Primary nav menu</span>
              <select
                key={primaryNavMenuId}
                name="primaryNavMenuId"
                defaultValue={primaryNavMenuId}
                disabled={pending}
                {...discreteAutosaveProps}
              >
                {navMenus.length === 0 ? (
                  <option value="main">Main (create under Navigation)</option>
                ) : (
                  navMenus.map((menu) => (
                    <option key={menu.id} value={menu.id}>
                      {menu.label} ({menu.id}) · {menu.itemCount} item
                      {menu.itemCount === 1 ? '' : 's'}
                    </option>
                  ))
                )}
              </select>
            </label>
          </div>
        </article>
      </div>

      {state.error ? (
        <p className="admin-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
      {pending ? <p className="field-hint">Saving…</p> : null}
    </form>
  )
}
