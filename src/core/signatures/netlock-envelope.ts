/**
 * NetLock QES signature body. Pure: no network, no db.
 * Two ordered signers for a company-contract QES create: courier, then company.
 */

import type {
  CreateSignatureEnvelopeInput,
  SignatureEnvelopeSigner,
  SignatureEnvelopeStatus,
} from './types'

export const NETLOCK_PROVIDER_ID = 'netlock'
export const NETLOCK_PROVIDER_LABEL = 'NetLock'
/** Default NetLock API base. Overlay `NETLOCK_API_BASE` overrides it. */
export const NETLOCK_DEFAULT_API_BASE = 'https://api.netlock.com'

export function netlockOverlayKeysReady(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(
    (env.NETLOCK_API_KEY || '').trim() && (env.NETLOCK_HMAC_KEY || '').trim(),
  )
}

export function mapNetlockStatus(raw: string | undefined): SignatureEnvelopeStatus {
  const s = (raw || '').toLowerCase()
  if (s === 'completed' || s === 'signed' || s === 'done') return 'signed'
  if (s === 'declined' || s === 'rejected') return 'declined'
  if (s === 'voided' || s === 'void' || s === 'cancelled' || s === 'canceled') {
    return 'void'
  }
  if (s === 'sent' || s === 'pending' || s === 'waiting') return 'sent'
  if (s === 'delivered' || s === 'viewed') return 'delivered'
  if (s === 'created' || s === 'draft') return 'created'
  return 'unknown'
}

function signerName(signer: SignatureEnvelopeSigner): string {
  return (signer.name || signer.email).trim() || signer.email
}

function netlockSigner(
  signer: SignatureEnvelopeSigner,
  routingOrder: number,
): Record<string, unknown> {
  return {
    email: signer.email.trim(),
    name: signerName(signer),
    role: signer.role || undefined,
    routing_order: routingOrder,
  }
}

export type NetlockSignatureBodyResult =
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; error: string }

/**
 * Build a NetLock signature request. `level: 'qes'` requires two ordered
 * signers: courier (routing 1), then company (routing 2).
 */
export function buildNetlockSignatureBody(
  input: CreateSignatureEnvelopeInput,
  documentId: string,
): NetlockSignatureBodyResult {
  const id = documentId.trim()
  if (!id) return { ok: false, error: 'Document id is required.' }

  let signers: Record<string, unknown>[]
  const qes = input.level === 'qes'

  if (qes) {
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
    signers = [netlockSigner(courier, 1), netlockSigner(company, 2)]
  } else if (input.signers && input.signers.length > 0) {
    const ordered = [...input.signers].sort(
      (a, b) => (a.routingOrder || 0) - (b.routingOrder || 0),
    )
    signers = ordered.map((signer, index) =>
      netlockSigner(signer, signer.routingOrder || index + 1),
    )
  } else {
    const email = input.signerEmail.trim()
    if (!email) return { ok: false, error: 'Signer email is required.' }
    signers = [
      netlockSigner(
        { email, name: input.signerName, routingOrder: 1 },
        1,
      ),
    ]
  }

  const body: Record<string, unknown> = {
    document_id: id,
    level: qes ? 'QES' : 'AES',
    idempotency_key: input.idempotencyKey,
    email_subject: input.emailSubject.slice(0, 100),
    signers,
  }
  if (input.webhookUrl?.trim()) body.webhook_url = input.webhookUrl.trim()
  if (input.returnUrl?.trim()) body.return_url = input.returnUrl.trim()
  if (input.metadata && Object.keys(input.metadata).length > 0) {
    body.metadata = input.metadata
  }
  return { ok: true, body }
}
