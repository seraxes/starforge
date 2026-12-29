'use server'

import { revalidatePath } from '@/core/content/defer-revalidate'

import { requireAdminArea } from '@/core/acl/access'
import { MODULE_IDS, getSiteSettingsLive, isCatalogModuleEnabled } from '@/core/settings'

import { sendCompanyContract } from './api.server'
import { createDocumentTemplate, updateDocumentTemplate } from './templates-store'

export type DocumentsAdminActionState = {
  error?: string
  ok?: boolean
  message?: string
  subjectId?: string
}

async function requireDocumentsStaff(): Promise<DocumentsAdminActionState | null> {
  const session = await requireAdminArea('admin.documents', 'edit')
  if (!session) {
    return {
      error:
        'Sign in with Documents admin access (app admin or ACL → Documents edit) to manage templates.',
    }
  }
  const settings = await getSiteSettingsLive()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.documents)) {
    return { error: 'Documents is disabled. Enable it under Settings → Modules.' }
  }
  return null
}

function revalidateDocumentsAdmin() {
  revalidatePath('/admin/documents')
}

function readTemplateForm(formData: FormData) {
  return {
    id: String(formData.get('id') ?? ''),
    title: String(formData.get('title') ?? ''),
    subjectKind: String(formData.get('subjectKind') ?? ''),
    renderSource: String(formData.get('renderSource') ?? ''),
    enabled: formData.get('enabled') === '1',
  }
}

export async function createDocumentTemplateAction(
  _prev: DocumentsAdminActionState,
  formData: FormData,
): Promise<DocumentsAdminActionState> {
  const denied = await requireDocumentsStaff()
  if (denied) return denied

  const result = await createDocumentTemplate(readTemplateForm(formData))
  if (!result.ok) return { error: result.error }
  revalidateDocumentsAdmin()
  return { ok: true, message: 'Template created.' }
}

export async function updateDocumentTemplateAction(
  _prev: DocumentsAdminActionState,
  formData: FormData,
): Promise<DocumentsAdminActionState> {
  const denied = await requireDocumentsStaff()
  if (denied) return denied

  const result = await updateDocumentTemplate(readTemplateForm(formData))
  if (!result.ok) return { error: result.error }
  revalidateDocumentsAdmin()
  return { ok: true, message: 'Template saved.' }
}

function readCompanyContractSendForm(formData: FormData) {
  return {
    subjectKind: String(formData.get('subjectKind') ?? 'onboarding'),
    subjectId: String(formData.get('subjectId') ?? ''),
    templateId: String(formData.get('templateId') ?? ''),
    mediaId: String(formData.get('mediaId') ?? ''),
    title: String(formData.get('title') ?? ''),
    submissionId: String(formData.get('submissionId') ?? ''),
    address: String(formData.get('address') ?? ''),
    evId: String(formData.get('evId') ?? ''),
    signerEmail: String(formData.get('signerEmail') ?? ''),
    signerName: String(formData.get('signerName') ?? ''),
    companySignerEmail: String(formData.get('companySignerEmail') ?? ''),
    companySignerName: String(formData.get('companySignerName') ?? ''),
  }
}

/** Staff bind a Media PDF to an onboarding subject and send through the QES door. */
export async function sendCompanyContractAdminAction(
  _prev: DocumentsAdminActionState,
  formData: FormData,
): Promise<DocumentsAdminActionState> {
  const session = await requireAdminArea('admin.documents', 'edit')
  if (!session) {
    return {
      error:
        'Sign in with Documents admin access (app admin or ACL → Documents edit) to send a contract.',
    }
  }
  const settings = await getSiteSettingsLive()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.documents)) {
    return { error: 'Documents is disabled. Enable it under Settings → Modules.' }
  }

  const fields = readCompanyContractSendForm(formData)
  if (fields.subjectKind.trim() !== 'onboarding') {
    return { error: 'Admin send binds an onboarding subject.' }
  }
  if (!fields.mediaId.trim()) {
    return { error: 'Pick or upload a PDF through Media.' }
  }

  const sent = await sendCompanyContract({
    ...fields,
    createdBy: session.user.id,
    authorized: true,
  })
  if (!sent.ok) {
    return { error: 'Documents is disabled, or this send is not allowed.' }
  }
  if (!sent.value.ok) return { error: sent.value.error }

  revalidateDocumentsAdmin()
  return {
    ok: true,
    message: `Sent. Envelope ${sent.value.link.envelopeId}. Status ${sent.value.link.status}.`,
    subjectId: sent.value.link.subjectId,
  }
}
