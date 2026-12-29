/**
 * DocuSign EU QES envelope body. Pure: no network, no db.
 * Two ordered signers for a company-contract QES create: courier, then company.
 */

import type {
  CreateSignatureEnvelopeInput,
  SignatureEnvelopeSigner,
} from './types'

export const DOCUSIGN_EU_QES_PROVIDER_ID = 'docusign-eu-qes'
export const DOCUSIGN_EU_QES_PROVIDER_LABEL = 'DocuSign EU QES'
/** DocuSign EU qualified signature provider (IDnow QTSP). */
export const DOCUSIGN_EU_QES_SIGNATURE_PROVIDER = 'docusign_eu_qualified_idnow_tsp'

export function docusignEuQesOverlayKeysReady(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(
    (env.DOCUSIGN_INTEGRATION_KEY || '').trim() &&
      (env.DOCUSIGN_USER_ID || '').trim() &&
      (env.DOCUSIGN_ACCOUNT_ID || '').trim() &&
      (env.DOCUSIGN_RSA_PRIVATE_KEY || '').trim(),
  )
}

function signerName(signer: SignatureEnvelopeSigner): string {
  return (signer.name || signer.email).trim() || signer.email
}

function qesSigner(
  signer: SignatureEnvelopeSigner,
  recipientId: string,
  routingOrder: string,
  yPosition: string,
): Record<string, unknown> {
  return {
    email: signer.email.trim(),
    name: signerName(signer),
    recipientId,
    routingOrder,
    roleName: signer.role || undefined,
    recipientSignatureProviders: [
      { signatureProviderName: DOCUSIGN_EU_QES_SIGNATURE_PROVIDER },
    ],
    tabs: {
      signHereTabs: [
        {
          documentId: '1',
          pageNumber: '1',
          xPosition: '100',
          yPosition,
        },
      ],
    },
  }
}

export type DocusignEuQesEnvelopeBodyResult =
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; error: string }

/**
 * Build a DocuSign EU QES envelope. `level: 'qes'` requires two ordered
 * signers: courier (routing 1), then company (routing 2).
 */
export function buildDocusignEuQesEnvelopeBody(
  input: CreateSignatureEnvelopeInput,
): DocusignEuQesEnvelopeBodyResult {
  const documentBase64 = input.documentBytes.toString('base64')
  let signers: Record<string, unknown>[]

  if (input.level === 'qes') {
    const ordered = [...(input.signers || [])].sort(
      (a, b) => (a.routingOrder || 0) - (b.routingOrder || 0),
    )
    const courier = ordered[0]
    const company = ordered[1]
    if (!courier || !company || ordered.length < 2) {
      return {
        ok: false,
        error: 'QES create requires two ordered signers: courier, then company.',
      }
    }
    if ((courier.role || '').trim() !== 'courier' || (company.role || '').trim() !== 'company') {
      return {
        ok: false,
        error: 'QES create requires two ordered signers: courier, then company.',
      }
    }
    if (!courier.email.trim() || !company.email.trim()) {
      return { ok: false, error: 'QES signer email is required.' }
    }
    signers = [
      qesSigner(courier, '1', '1', '100'),
      qesSigner(company, '2', '2', '160'),
    ]
  } else if (input.signers && input.signers.length > 0) {
    const ordered = [...input.signers].sort(
      (a, b) => (a.routingOrder || 0) - (b.routingOrder || 0),
    )
    signers = ordered.map((signer, index) =>
      qesSigner(signer, String(index + 1), String(signer.routingOrder || index + 1), String(100 + index * 60)),
    )
  } else {
    const email = input.signerEmail.trim()
    if (!email) return { ok: false, error: 'Signer email is required.' }
    signers = [
      qesSigner(
        { email, name: input.signerName, routingOrder: 1 },
        '1',
        '1',
        '100',
      ),
    ]
  }

  const body: Record<string, unknown> = {
    emailSubject: input.emailSubject.slice(0, 100),
    status: 'sent',
    documents: [
      {
        documentBase64,
        name: input.documentName.slice(0, 100) || 'document.pdf',
        fileExtension: 'pdf',
        documentId: '1',
      },
    ],
    recipients: { signers },
  }
  if (input.webhookUrl?.trim()) {
    body.eventNotification = {
      url: input.webhookUrl.trim(),
      loggingEnabled: 'true',
      requireAcknowledgment: 'true',
      deliveryMode: 'SIM',
      events: ['envelope-completed', 'envelope-declined', 'envelope-voided'],
      eventData: { version: 'restv2.1', format: 'json', includeData: ['envelopeSummary'] },
    }
  }
  return { ok: true, body }
}
