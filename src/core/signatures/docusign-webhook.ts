import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * DocuSign Connect HMAC verify for webhook bodies.
 * Secret: DOCUSIGN_CONNECT_HMAC_KEY in the env overlay.
 */

export function docusignConnectHmacSecret(): string {
  return (process.env.DOCUSIGN_CONNECT_HMAC_KEY || '').trim()
}

/**
 * Connect webhook provider id. Overlay `docusign-eu-qes` stores that id on
 * the link; otherwise keep `docusign` so slice-5 eSign receipts still match.
 */
export function docusignConnectProviderId(
  named = process.env.SF_SIGNATURES_PROVIDER,
): string {
  const id = (named || '').trim().toLowerCase()
  if (id === 'docusign-eu-qes') return 'docusign-eu-qes'
  return 'docusign'
}

function normalizeSignatureHeader(value: string): string {
  const trimmed = value.trim()
  const idx = trimmed.indexOf(',')
  return (idx >= 0 ? trimmed.slice(0, idx) : trimmed).trim()
}

/**
 * Verify `X-Docusign-Signature-1` (base64 HMAC-SHA256 of the raw body).
 */
export function verifyDocusignConnectHmac(
  rawBody: string,
  signatureHeader: string | null | undefined,
  secret = docusignConnectHmacSecret(),
): boolean {
  if (!secret || !signatureHeader) return false
  const provided = normalizeSignatureHeader(signatureHeader)
  if (!provided) return false

  const expected = createHmac('sha256', secret).update(rawBody, 'utf8').digest('base64')

  const a = Buffer.from(provided, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}