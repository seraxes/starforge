'use client'

import React, { useActionState, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

import { useNotifySavedOnOk } from '@/app/(frontend)/admin/admin-toast'
import { MediaPicker, type MediaPickerValue } from '@/modules/media/api'

import {
  sendOnboardingCompanyContractAction,
  type OnboardingAdminActionState,
} from '../actions'
import { ONBOARDING_COMPANY_CONTRACT_DEFAULT_TEMPLATE_ID } from '../company-contract-documents-bridge'

const initial: OnboardingAdminActionState = {}

type Props = {
  userId: string
  personName: string
  personEmail: string
  documentsEnabled: boolean
  contractMediaId: string
  contractValidUntil: string
  initialAddress?: string
}

function Feedback({ state }: { state: OnboardingAdminActionState }) {
  if (state.error) {
    return (
      <p className="admin-inline-error" role="alert">
        {state.error}
      </p>
    )
  }
  if (state.ok) {
    return (
      <p className="admin-inline-ok" role="status">
        {state.message || 'Sent.'}
      </p>
    )
  }
  return null
}

/** Staff pick or upload a PDF and send the company contract through the Documents door. */
export function OnboardingCompanyContractSendPanel(props: Props) {
  const remountKey = [
    props.userId,
    props.personEmail,
    props.personName,
    props.contractMediaId,
    props.initialAddress ?? '',
  ].join('|')
  return <OnboardingCompanyContractSendPanelBody key={remountKey} {...props} />
}

function OnboardingCompanyContractSendPanelBody({
  userId,
  personName,
  personEmail,
  documentsEnabled,
  contractMediaId,
  contractValidUntil,
  initialAddress = '',
}: Props) {
  const router = useRouter()
  const [templateId, setTemplateId] = useState(
    ONBOARDING_COMPANY_CONTRACT_DEFAULT_TEMPLATE_ID,
  )
  const [title, setTitle] = useState('Company contract')
  const [submissionId, setSubmissionId] = useState('')
  const [address, setAddress] = useState(initialAddress)
  const [evId, setEvId] = useState('')
  const [signerEmail, setSignerEmail] = useState(personEmail)
  const [signerName, setSignerName] = useState(personName)
  const [companySignerEmail, setCompanySignerEmail] = useState('')
  const [companySignerName, setCompanySignerName] = useState('')
  const [pdf, setPdf] = useState<MediaPickerValue>({
    mediaId: contractMediaId,
    url: '',
    alt: '',
  })
  const [state, formAction, pending] = useActionState(
    sendOnboardingCompanyContractAction,
    initial,
  )
  useNotifySavedOnOk(state)

  useEffect(() => {
    if (state.ok) router.refresh()
  }, [state.ok, router])

  return (
    <div className="page-settings-panel page-settings-panel-wide">
      <div className="page-settings-panel-head">
        <h3>Send company contract</h3>
      </div>
      <div className="page-settings-panel-body">
        <p className="settings-hint">
          Pick or upload a PDF through Media and send through the Documents door.
          Documents owns the link and status. After signed, the contract slot
          stores the signed Media id
          {contractMediaId ? ` (${contractMediaId})` : ''}. Valid-until stays on
          the contract slot
          {contractValidUntil ? ` (${contractValidUntil})` : ''}. A new send needs
          a QES-capable provider.
          {documentsEnabled
            ? ''
            : ' Documents is off — a send leaves the contract slot unchanged.'}
        </p>
        <form
          id="sf-onboarding-send-contract"
          action={formAction}
          className="sf-events-form-mosaic-form"
        >
          <input type="hidden" name="userId" value={userId} />
          <input type="hidden" name="mediaId" value={pdf.mediaId} />
          <label className="settings-field">
            <span>Template</span>
            <input
              type="text"
              name="templateId"
              value={templateId}
              required
              disabled={pending}
              autoComplete="off"
              onChange={(event) => setTemplateId(event.target.value)}
            />
          </label>
          <label className="settings-field">
            <span>Title</span>
            <input
              type="text"
              name="title"
              value={title}
              disabled={pending}
              autoComplete="off"
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <div className="settings-field">
            <span>Contract PDF</span>
            <MediaPicker
              label="PDF"
              kind="pdf"
              value={pdf}
              defaultFolder="general"
              defaultPurpose="other"
              disabled={pending}
              allowUrlFallback={false}
              includeHiddenInputs={false}
              hint="Media keeps the file. This send stores the Media id on the Documents link."
              onChange={setPdf}
            />
          </div>
          <label className="settings-field">
            <span>Submission id</span>
            <input
              type="text"
              name="submissionId"
              value={submissionId}
              required
              disabled={pending}
              autoComplete="off"
              onChange={(event) => setSubmissionId(event.target.value)}
            />
          </label>
          <label className="settings-field">
            <span>Address</span>
            <input
              type="text"
              name="address"
              value={address}
              disabled={pending}
              autoComplete="off"
              onChange={(event) => setAddress(event.target.value)}
            />
          </label>
          <label className="settings-field">
            <span>EV id</span>
            <input
              type="text"
              name="evId"
              value={evId}
              disabled={pending}
              autoComplete="off"
              onChange={(event) => setEvId(event.target.value)}
            />
          </label>
          <label className="settings-field">
            <span>Courier email</span>
            <input
              type="email"
              name="signerEmail"
              value={signerEmail}
              required
              disabled={pending}
              autoComplete="off"
              onChange={(event) => setSignerEmail(event.target.value)}
            />
          </label>
          <label className="settings-field">
            <span>Courier name</span>
            <input
              type="text"
              name="signerName"
              value={signerName}
              disabled={pending}
              autoComplete="off"
              onChange={(event) => setSignerName(event.target.value)}
            />
          </label>
          <label className="settings-field">
            <span>Company signer email</span>
            <input
              type="email"
              name="companySignerEmail"
              value={companySignerEmail}
              disabled={pending}
              autoComplete="off"
              onChange={(event) => setCompanySignerEmail(event.target.value)}
            />
          </label>
          <label className="settings-field">
            <span>Company signer name</span>
            <input
              type="text"
              name="companySignerName"
              value={companySignerName}
              disabled={pending}
              autoComplete="off"
              onChange={(event) => setCompanySignerName(event.target.value)}
            />
          </label>
          <Feedback state={state} />
        </form>
        <div className="page-settings-actions admin-action-row">
          <button
            type="submit"
            form="sf-onboarding-send-contract"
            className="gantry-toolbar-btn gantry-toolbar-btn-save"
            disabled={pending}
          >
            {pending ? 'Sending…' : 'Send'}
          </button>
        </div>
      </div>
    </div>
  )
}
