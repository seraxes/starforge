'use client'

import React, { useActionState, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

import { useNotifySavedOnOk } from '@/app/(frontend)/admin/admin-toast'
import { MediaPicker, type MediaPickerValue } from '@/modules/media/api'

import {
  sendCompanyContractAdminAction,
  type DocumentsAdminActionState,
} from '../actions'
import type { DocumentTemplateRecord } from '../render-rules'

const initial: DocumentsAdminActionState = {}

type Props = {
  templates: DocumentTemplateRecord[]
  initialSubjectId?: string
}

function Feedback({ state }: { state: DocumentsAdminActionState }) {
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

/** Staff pick or upload a PDF, bind it to an onboarding subject, and QES-send. */
export function DocumentsCompanyContractSendPanel({
  templates,
  initialSubjectId = '',
}: Props) {
  const router = useRouter()
  const onboardingTemplates = templates.filter(
    (row) => row.subjectKind === 'onboarding' && row.enabled,
  )
  const [subjectId, setSubjectId] = useState(initialSubjectId)
  const [templateId, setTemplateId] = useState(onboardingTemplates[0]?.id ?? '')
  const [title, setTitle] = useState('Company contract')
  const [submissionId, setSubmissionId] = useState('')
  const [address, setAddress] = useState('')
  const [evId, setEvId] = useState('')
  const [signerEmail, setSignerEmail] = useState('')
  const [signerName, setSignerName] = useState('')
  const [companySignerEmail, setCompanySignerEmail] = useState('')
  const [companySignerName, setCompanySignerName] = useState('')
  const [pdf, setPdf] = useState<MediaPickerValue>({ mediaId: '', url: '', alt: '' })
  const [state, formAction, pending] = useActionState(sendCompanyContractAdminAction, initial)
  useNotifySavedOnOk(state)

  useEffect(() => {
    setSubjectId(initialSubjectId)
  }, [initialSubjectId])

  useEffect(() => {
    if (!state.ok) return
    const nextId = (state.subjectId || subjectId).trim()
    if (nextId) {
      router.push(
        `/admin/documents?subjectKind=onboarding&subjectId=${encodeURIComponent(nextId)}`,
      )
    }
    router.refresh()
  }, [state.ok, state.subjectId, subjectId, router])

  return (
    <section className="page-settings-panel" aria-label="Send company contract">
      <header className="page-settings-panel-head">
        <h3>Send company contract</h3>
      </header>
      <div className="page-settings-panel-body">
        <p className="settings-hint">
          Pick or upload a PDF through Media, bind it to an onboarding subject, and send
          through QES. A new send needs a QES-capable provider.
        </p>
        <form
          id="sf-documents-send-contract"
          action={formAction}
          className="sf-events-form-mosaic-form"
        >
          <input type="hidden" name="subjectKind" value="onboarding" />
          <input type="hidden" name="mediaId" value={pdf.mediaId} />
          <label className="settings-field">
            <span>Onboarding subject id</span>
            <input
              type="text"
              name="subjectId"
              value={subjectId}
              required
              disabled={pending}
              autoComplete="off"
              onChange={(event) => setSubjectId(event.target.value)}
            />
          </label>
          <label className="settings-field">
            <span>Template</span>
            {onboardingTemplates.length > 0 ? (
              <select
                name="templateId"
                value={templateId}
                disabled={pending}
                onChange={(event) => setTemplateId(event.target.value)}
              >
                {onboardingTemplates.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.title || row.id}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                name="templateId"
                value={templateId}
                required
                disabled={pending}
                autoComplete="off"
                placeholder="company-contract-v1"
                onChange={(event) => setTemplateId(event.target.value)}
              />
            )}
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
              hint="Media keeps the file. This send stores the Media id."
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
            form="sf-documents-send-contract"
            className="gantry-toolbar-btn gantry-toolbar-btn-save"
            disabled={pending}
          >
            {pending ? 'Sending…' : 'Send'}
          </button>
        </div>
      </div>
    </section>
  )
}
