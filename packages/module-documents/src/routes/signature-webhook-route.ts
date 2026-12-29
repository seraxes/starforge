import { NextResponse } from 'next/server'

import {
  docusignConnectProviderId,
  verifyDocusignConnectHmac,
} from '@/core/signatures/docusign-webhook'

import { applyDocumentSignatureWebhookVerified } from '../api.server'

export const runtime = 'nodejs'

type ConnectPayload = {
  event?: string
  data?: {
    envelopeId?: string
    envelopeSummary?: { status?: string }
  }
}

function mapEnvelopeStatus(raw: string | undefined): string {
  const s = (raw || '').toLowerCase()
  if (s === 'completed' || s === 'signed') return 'signed'
  if (s === 'declined') return 'declined'
  if (s === 'voided' || s === 'void') return 'void'
  if (s === 'sent' || s === 'delivered') return 'sent'
  if (s === 'created' || s === 'draft') return 'draft'
  return 'draft'
}

/**
 * DocuSign Connect webhook. Verifies HMAC before applyDocumentSignatureWebhook.
 * Request body must not set `authorized` — verification implies authorization.
 */
export async function POST(request: Request) {
  const rawBody = await request.text()
  const signature =
    request.headers.get('x-docusign-signature-1') ||
    request.headers.get('X-Docusign-Signature-1')

  if (!verifyDocusignConnectHmac(rawBody, signature)) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
  }

  let json: ConnectPayload
  try {
    json = JSON.parse(rawBody) as ConnectPayload
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const envelopeId = (json.data?.envelopeId || '').trim()
  if (!envelopeId) {
    return NextResponse.json({ error: 'Missing envelope id' }, { status: 422 })
  }

  const providerEventId = (
    request.headers.get('x-request-id') ||
    request.headers.get('X-Request-Id') ||
    `${json.event || 'connect'}:${envelopeId}:${json.data?.envelopeSummary?.status || ''}`
  ).trim()

  const status = mapEnvelopeStatus(json.data?.envelopeSummary?.status)

  const result = await applyDocumentSignatureWebhookVerified({
    providerId: docusignConnectProviderId(),
    providerEventId,
    envelopeId,
    status,
  })

  if (!result.ok) {
    const statusCode = result.reason === 'disabled' ? 503 : 422
    return NextResponse.json({ error: result.reason }, { status: statusCode })
  }
  if (!result.value.ok) {
    return NextResponse.json({ error: result.value.error }, { status: 422 })
  }

  return NextResponse.json({
    ok: true,
    replay: result.value.replay,
    linkId: result.value.link.id,
  })
}