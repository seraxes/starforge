/**
 * Signature infrastructure port — envelope create / status / signed PDF.
 *
 * product:documents owns the subject link, envelope id, and status.
 * This port only talks to providers; secrets stay in the env overlay.
 */

export type SignatureEnvelopeStatus =
  | 'created'
  | 'sent'
  | 'delivered'
  | 'signed'
  | 'declined'
  | 'void'
  | 'unknown'

export type SignatureEnvelopeLevel = 'esign' | 'qes'

export type SignatureEnvelopeSigner = {
  email: string
  name?: string
  /** courier | company for a two-signer company contract. */
  role?: string
  routingOrder?: number
}

export type CreateSignatureEnvelopeInput = {
  /** Stable idempotency / client id for the provider. */
  idempotencyKey: string
  emailSubject: string
  signerEmail: string
  signerName?: string
  /** Unsigned PDF bytes. */
  documentBytes: Buffer
  documentName: string
  returnUrl?: string
  webhookUrl?: string
  metadata?: Record<string, string>
  /** `qes` for a company-contract send. Omitted stays the slice-5 eSign path. */
  level?: SignatureEnvelopeLevel
  /** Ordered signers. Company-contract QES sends two: courier, then company. */
  signers?: SignatureEnvelopeSigner[]
}

export type CreateSignatureEnvelopeResult = {
  ok: boolean
  provider: string
  envelopeId?: string
  status?: SignatureEnvelopeStatus
  error?: string
}

export type SignatureStatusResult = {
  ok: boolean
  provider: string
  envelopeId: string
  status: SignatureEnvelopeStatus
  error?: string
}

export type DownloadSignedPdfResult = {
  ok: boolean
  provider: string
  envelopeId: string
  bytes?: Buffer
  filename?: string
  error?: string
}

export type SignatureProviderInfo = {
  provider: string
  label: string
  enabled: boolean
  ready: boolean
  /** True only when this adapter can create a QES envelope. Missing is not capable. */
  qesCapable: boolean
  detail?: string
}

export interface SignatureProvider {
  createEnvelope(input: CreateSignatureEnvelopeInput): Promise<CreateSignatureEnvelopeResult>
  getStatus(envelopeId: string): Promise<SignatureStatusResult>
  downloadSignedPdf(envelopeId: string): Promise<DownloadSignedPdfResult>
  info(): SignatureProviderInfo
}

export type SignatureFactoryOptions = {
  provider: string
  enabled: boolean
}
