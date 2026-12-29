import 'server-only'

import { createHmac } from 'node:crypto'

import { registerSignatureAdapter } from './adapter'
import {
  buildNetlockSignatureBody,
  mapNetlockStatus,
  NETLOCK_DEFAULT_API_BASE,
  NETLOCK_PROVIDER_ID,
  NETLOCK_PROVIDER_LABEL,
  netlockOverlayKeysReady,
} from './netlock-envelope'
import type {
  CreateSignatureEnvelopeInput,
  CreateSignatureEnvelopeResult,
  DownloadSignedPdfResult,
  SignatureProvider,
  SignatureProviderInfo,
  SignatureStatusResult,
} from './types'

/**
 * NetLock QTSP adapter — QES envelope with ordered signers, status, signed PDF.
 *
 * Overlay secrets: NETLOCK_API_KEY, NETLOCK_HMAC_KEY.
 * Optional: NETLOCK_API_BASE (default https://api.netlock.com).
 * SF_SIGNATURES_PROVIDER names this adapter (`netlock`).
 *
 * Requests send X-API-Key and an HMAC of timestamp + body.
 * An admin does not upload a provider. Secrets stay in the env overlay.
 */

function apiBase(): string {
  return (
    process.env.NETLOCK_API_BASE?.trim() || NETLOCK_DEFAULT_API_BASE
  ).replace(/\/$/, '')
}

function apiKey(): string {
  return (process.env.NETLOCK_API_KEY || '').trim()
}

function hmacKey(): string {
  return (process.env.NETLOCK_HMAC_KEY || '').trim()
}

function signedHeaders(body: string): Record<string, string> {
  const timestamp = String(Math.floor(Date.now() / 1000))
  const signature = createHmac('sha256', hmacKey())
    .update(`${timestamp}.${body}`, 'utf8')
    .digest('hex')
  return {
    'X-API-Key': apiKey(),
    'X-Netlock-Timestamp': timestamp,
    'X-Netlock-Signature': signature,
  }
}

function envelopeIdFrom(json: Record<string, unknown>): string {
  const raw =
    json.id ?? json.signature_id ?? json.envelope_id ?? json.envelopeId ?? ''
  return String(raw).trim()
}

async function netlockFetch(
  path: string,
  init: { method: string; body?: string; accept?: string },
): Promise<Response> {
  const body = init.body ?? ''
  return fetch(`${apiBase()}${path}`, {
    method: init.method,
    headers: {
      ...signedHeaders(body),
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.accept ? { Accept: init.accept } : {}),
    },
    body: init.body,
  })
}

export function createNetlockSignatureProvider(): SignatureProvider {
  const ready = netlockOverlayKeysReady()

  return {
    async createEnvelope(
      input: CreateSignatureEnvelopeInput,
    ): Promise<CreateSignatureEnvelopeResult> {
      if (!ready) {
        return {
          ok: false,
          provider: NETLOCK_PROVIDER_ID,
          error: 'NetLock env keys are not configured',
        }
      }

      const uploadBody = JSON.stringify({
        name: input.documentName.slice(0, 100) || 'document.pdf',
        content_base64: input.documentBytes.toString('base64'),
      })
      const uploadRes = await netlockFetch('/v1/documents', {
        method: 'POST',
        body: uploadBody,
      })
      const uploadJson = (await uploadRes.json().catch(() => ({}))) as Record<
        string,
        unknown
      >
      const documentId = String(
        uploadJson.id ?? uploadJson.document_id ?? '',
      ).trim()
      if (!uploadRes.ok || !documentId) {
        return {
          ok: false,
          provider: NETLOCK_PROVIDER_ID,
          error:
            String(uploadJson.message || uploadJson.error || '') ||
            `NetLock upload HTTP ${uploadRes.status}`,
        }
      }

      const built = buildNetlockSignatureBody(input, documentId)
      if (!built.ok) {
        return {
          ok: false,
          provider: NETLOCK_PROVIDER_ID,
          error: built.error,
        }
      }
      const createBody = JSON.stringify(built.body)
      const res = await netlockFetch('/v1/signatures', {
        method: 'POST',
        body: createBody,
      })
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>
      const envelopeId = envelopeIdFrom(json)
      if (!res.ok || !envelopeId) {
        return {
          ok: false,
          provider: NETLOCK_PROVIDER_ID,
          error:
            String(json.message || json.error || '') ||
            `NetLock create HTTP ${res.status}`,
        }
      }
      const status = mapNetlockStatus(
        typeof json.status === 'string' ? json.status : undefined,
      )
      return {
        ok: true,
        provider: NETLOCK_PROVIDER_ID,
        envelopeId,
        status: status === 'unknown' ? 'sent' : status,
      }
    },

    async getStatus(envelopeId: string): Promise<SignatureStatusResult> {
      const id = envelopeId.trim()
      if (!id) {
        return {
          ok: false,
          provider: NETLOCK_PROVIDER_ID,
          envelopeId: '',
          status: 'unknown',
          error: 'Envelope id is required',
        }
      }
      if (!ready) {
        return {
          ok: false,
          provider: NETLOCK_PROVIDER_ID,
          envelopeId: id,
          status: 'unknown',
          error: 'NetLock env keys are not configured',
        }
      }
      const res = await netlockFetch(`/v1/signatures/${encodeURIComponent(id)}`, {
        method: 'GET',
      })
      const json = (await res.json().catch(() => ({}))) as {
        status?: string
        message?: string
      }
      if (!res.ok) {
        return {
          ok: false,
          provider: NETLOCK_PROVIDER_ID,
          envelopeId: id,
          status: 'unknown',
          error: json.message || `NetLock status HTTP ${res.status}`,
        }
      }
      return {
        ok: true,
        provider: NETLOCK_PROVIDER_ID,
        envelopeId: id,
        status: mapNetlockStatus(json.status),
      }
    },

    async downloadSignedPdf(envelopeId: string): Promise<DownloadSignedPdfResult> {
      const id = envelopeId.trim()
      if (!id) {
        return {
          ok: false,
          provider: NETLOCK_PROVIDER_ID,
          envelopeId: '',
          error: 'Envelope id is required',
        }
      }
      if (!ready) {
        return {
          ok: false,
          provider: NETLOCK_PROVIDER_ID,
          envelopeId: id,
          error: 'NetLock env keys are not configured',
        }
      }
      const res = await netlockFetch(
        `/v1/signatures/${encodeURIComponent(id)}/document`,
        { method: 'GET', accept: 'application/pdf' },
      )
      if (!res.ok) {
        const text = await res.text().catch(() => '')
        return {
          ok: false,
          provider: NETLOCK_PROVIDER_ID,
          envelopeId: id,
          error: text.slice(0, 200) || `NetLock download HTTP ${res.status}`,
        }
      }
      const ab = await res.arrayBuffer()
      return {
        ok: true,
        provider: NETLOCK_PROVIDER_ID,
        envelopeId: id,
        bytes: Buffer.from(ab),
        filename: `${id}-signed.pdf`,
      }
    },

    info(): SignatureProviderInfo {
      return {
        provider: NETLOCK_PROVIDER_ID,
        label: NETLOCK_PROVIDER_LABEL,
        enabled: true,
        ready,
        qesCapable: true,
        detail: ready ? undefined : 'Set NetLock env keys in the overlay.',
      }
    },
  }
}

registerSignatureAdapter({
  id: NETLOCK_PROVIDER_ID,
  label: NETLOCK_PROVIDER_LABEL,
  qesCapable: true,
  createProvider: () => createNetlockSignatureProvider(),
})
