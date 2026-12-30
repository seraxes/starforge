import Link from 'next/link'
import React from 'react'

import type { FormFieldDef } from '@/modules/forms/api'

import {
  driverHomeCompanyContractDownloadLabel,
  driverHomeCompanyContractStatusLabel,
  type DriverHomeCompanyContractView,
} from '../company-contract-driver-home'
import type { RequiredIconRow, RequiredIconState } from '../required-icons'
import { OnboardingStatusFormEditor } from './status-form-editor'

export type DriverHomeTile = {
  id: string
  title: string
  icon: string
  url: string
}

export type DriverHomeStatusFormView = {
  definitionId: string
  fields: FormFieldDef[]
  initialValues: Record<string, string>
}

function iconStateLabel(state: RequiredIconState): string {
  switch (state) {
    case 'empty':
      return 'Empty'
    case 'submitted':
      return 'Submitted'
    case 'approved':
      return 'Approved'
    default:
      return state
  }
}

export function DriverHomeView({
  label,
  stepColor,
  actionChip,
  nextStep,
  tiles,
  statusForm,
  requiredIcons,
  requiredIconsApproved,
  requiredIconsTotal,
  companyContract,
}: {
  label: string
  stepColor?: string
  actionChip: string
  nextStep: string
  tiles: DriverHomeTile[]
  statusForm?: DriverHomeStatusFormView | null
  requiredIcons?: RequiredIconRow[]
  requiredIconsApproved?: number
  requiredIconsTotal?: number
  companyContract?: DriverHomeCompanyContractView | null
}) {
  const color = (stepColor ?? '').trim()
  const icons = requiredIcons ?? []
  const approved = requiredIconsApproved ?? 0
  const total = requiredIconsTotal ?? 0

  return (
    <section className="sf-driver-home-particle" aria-label={label || 'Onboarding'}>
      {label ? (
        <h2 className="sf-driver-home-heading">
          {color ? (
            <span
              className="sf-driver-home-step-color"
              aria-hidden
              style={{ background: color }}
            />
          ) : null}
          {label}
        </h2>
      ) : null}
      {actionChip ? (
        <p className="sf-driver-home-chip">
          <span className="sf-driver-home-chip-label">{actionChip}</span>
        </p>
      ) : null}
      {nextStep ? <p className="sf-driver-home-message">{nextStep}</p> : null}
      {companyContract?.downloadHref ? (
        <div className="sf-driver-home-contract" aria-label="Company contract">
          <p className="sf-driver-home-contract-title">{companyContract.title}</p>
          <p className="sf-driver-home-contract-status">
            {driverHomeCompanyContractStatusLabel(companyContract.status)}
          </p>
          <a
            href={companyContract.downloadHref}
            className="sf-driver-home-contract-download"
          >
            {driverHomeCompanyContractDownloadLabel(companyContract.signedFile)}
          </a>
        </div>
      ) : null}
      {icons.length > 0 ? (
        <div className="sf-driver-home-required-icons" aria-label="Required icons">
          <p className="sf-driver-home-required-progress">
            Required: {approved} of {total} approved
          </p>
          <ul className="sf-driver-home-required-list">
            {icons.map((icon) => (
              <li
                key={icon.fieldKey}
                className={`sf-driver-home-required-item is-${icon.state}`}
                data-state={icon.state}
              >
                <span className="sf-driver-home-required-key">{icon.fieldKey}</span>
                <span className="sf-driver-home-required-state">{iconStateLabel(icon.state)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {statusForm ? (
        <div className="sf-driver-home-form">
          <OnboardingStatusFormEditor
            definitionId={statusForm.definitionId}
            fields={statusForm.fields}
            initialValues={statusForm.initialValues}
            submitLabel="Save"
            submitClassName="sf-public-btn sf-public-btn-primary"
          />
        </div>
      ) : null}
      {tiles.length > 0 ? (
        <ul className="sf-driver-home-tiles">
          {tiles.map((tile) => (
            <li key={tile.id} className="sf-driver-home-tile">
              {tile.url.trim() ? (
                <Link href={tile.url.trim()} className="sf-driver-home-tile-link">
                  {tile.icon.trim() ? (
                    <span className="sf-driver-home-tile-icon" aria-hidden data-icon={tile.icon.trim()}>
                      {tile.icon.trim()}
                    </span>
                  ) : null}
                  <span className="sf-driver-home-tile-title">{tile.title}</span>
                </Link>
              ) : (
                <span className="sf-driver-home-tile-link">
                  {tile.icon.trim() ? (
                    <span className="sf-driver-home-tile-icon" aria-hidden data-icon={tile.icon.trim()}>
                      {tile.icon.trim()}
                    </span>
                  ) : null}
                  <span className="sf-driver-home-tile-title">{tile.title}</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
