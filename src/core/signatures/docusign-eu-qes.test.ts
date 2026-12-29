import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { afterEach, describe, it } from 'node:test'

import { createCompanyContractMemory } from '../../../packages/module-documents/src/company-contract'

import {
  createSignatureProvider,
  getSignatureProvider,
  listQesCapableSignatureProviderIds,
  signatureProviderIsQesCapable,
} from './adapter'
import { createDocusignSignatureProvider } from './docusign'
import {
  buildDocusignEuQesEnvelopeBody,
  DOCUSIGN_EU_QES_PROVIDER_ID,
  DOCUSIGN_EU_QES_SIGNATURE_PROVIDER,
} from './docusign-eu-qes-envelope'
import { createDocusignEuQesSignatureProvider } from './docusign-eu-qes'
import { createNoopSignatureProvider } from './noop'
import './register-online'
import type { CreateSignatureEnvelopeInput } from './types'

const ENV_KEYS = [
  'SF_SIGNATURES_PROVIDER',
  'DOCUSIGN_INTEGRATION_KEY',
  'DOCUSIGN_USER_ID',
  'DOCUSIGN_ACCOUNT_ID',
  'DOCUSIGN_RSA_PRIVATE_KEY',
  'DOCUSIGN_AUTH_BASE',
  'DOCUSIGN_BASE_PATH',
] as const

const savedEnv = new Map<string, string | undefined>()
for (const key of ENV_KEYS) savedEnv.set(key, process.env[key])

const originalFetch = globalThis.fetch

function restoreEnv(): void {
  for (const key of ENV_KEYS) {
    const value = savedEnv.get(key)
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
}

function clearDocusignKeys(): void {
  delete process.env.DOCUSIGN_INTEGRATION_KEY
  delete process.env.DOCUSIGN_USER_ID
  delete process.env.DOCUSIGN_ACCOUNT_ID
  delete process.env.DOCUSIGN_RSA_PRIVATE_KEY
}

function setDocusignKeys(pem: string): void {
  process.env.DOCUSIGN_INTEGRATION_KEY = 'integration-key'
  process.env.DOCUSIGN_USER_ID = 'user-guid'
  process.env.DOCUSIGN_ACCOUNT_ID = 'account-id'
  process.env.DOCUSIGN_RSA_PRIVATE_KEY = pem
}

function testPem(): string {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 })
  return pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
}

const qesCreateInput: CreateSignatureEnvelopeInput = {
  idempotencyKey: 'dlink-1:1',
  emailSubject: 'Company contract',
  signerEmail: 'driver@example.com',
  signerName: 'Courier',
  documentBytes: Buffer.from('%PDF-1.4 qes\n', 'utf8'),
  documentName: 'company-contract-v1.pdf',
  level: 'qes',
  signers: [
    {
      email: 'driver@example.com',
      name: 'Courier',
      role: 'courier',
      routingOrder: 1,
    },
    {
      email: 'company@example.com',
      name: 'Company',
      role: 'company',
      routingOrder: 2,
    },
  ],
}

const sendInput = {
  subjectKind: 'onboarding',
  subjectId: 'person-1',
  templateId: 'company-contract-v1',
  mediaId: 'media-pinned-qes',
  title: 'Company contract',
  submissionId: 'sub-qes-1',
  address: 'Depot Road 1',
  evId: 'ev-99',
  createdBy: 'staff_1',
  signerEmail: 'driver@example.com',
  companySignerEmail: 'company@example.com',
}

afterEach(() => {
  restoreEnv()
  globalThis.fetch = originalFetch
})

describe('DocuSign EU QES adapter', () => {
  it('reports QES-capable and ready when overlay keys are set; the port lists it; overlay name selects it (success path)', () => {
    setDocusignKeys(testPem())
    process.env.SF_SIGNATURES_PROVIDER = DOCUSIGN_EU_QES_PROVIDER_ID

    const qes = createDocusignEuQesSignatureProvider()
    assert.equal(qes.info().provider, DOCUSIGN_EU_QES_PROVIDER_ID)
    assert.equal(qes.info().qesCapable, true)
    assert.equal(qes.info().ready, true)
    assert.equal(signatureProviderIsQesCapable(DOCUSIGN_EU_QES_PROVIDER_ID), true)
    assert.equal(
      listQesCapableSignatureProviderIds().includes(DOCUSIGN_EU_QES_PROVIDER_ID),
      true,
    )

    const selected = getSignatureProvider()
    assert.equal(selected.info().provider, DOCUSIGN_EU_QES_PROVIDER_ID)
    assert.equal(selected.info().qesCapable, true)
    assert.equal(
      createSignatureProvider({
        provider: DOCUSIGN_EU_QES_PROVIDER_ID,
        enabled: true,
      }).info().provider,
      DOCUSIGN_EU_QES_PROVIDER_ID,
    )
  })

  it('builds two ordered QES signers: courier, then company (success path)', () => {
    const built = buildDocusignEuQesEnvelopeBody(qesCreateInput)
    assert.equal(built.ok, true)
    if (!built.ok) return
    const signers = (
      built.body.recipients as { signers: Array<Record<string, unknown>> }
    ).signers
    assert.equal(signers.length, 2)
    assert.equal(signers[0]?.email, 'driver@example.com')
    assert.equal(signers[0]?.routingOrder, '1')
    assert.equal(signers[0]?.roleName, 'courier')
    assert.equal(signers[1]?.email, 'company@example.com')
    assert.equal(signers[1]?.routingOrder, '2')
    assert.equal(signers[1]?.roleName, 'company')
    const firstProviders = signers[0]?.recipientSignatureProviders as Array<{
      signatureProviderName: string
    }>
    const secondProviders = signers[1]?.recipientSignatureProviders as Array<{
      signatureProviderName: string
    }>
    assert.equal(
      firstProviders[0]?.signatureProviderName,
      DOCUSIGN_EU_QES_SIGNATURE_PROVIDER,
    )
    assert.equal(
      secondProviders[0]?.signatureProviderName,
      DOCUSIGN_EU_QES_SIGNATURE_PROVIDER,
    )
  })

  it('a QES create sends courier then company without a live DocuSign account (success path)', async () => {
    setDocusignKeys(testPem())
    let posted: Record<string, unknown> | null = null
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('/oauth/token')) {
        return new Response(JSON.stringify({ access_token: 'tok' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (url.includes('/envelopes') && init?.method === 'POST') {
        posted = JSON.parse(String(init.body)) as Record<string, unknown>
        return new Response(
          JSON.stringify({ envelopeId: 'env-qes-1', status: 'sent' }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response('not mocked', { status: 500 })
    }) as typeof fetch

    const created = await createDocusignEuQesSignatureProvider().createEnvelope(
      qesCreateInput,
    )
    assert.equal(created.ok, true)
    assert.equal(created.provider, DOCUSIGN_EU_QES_PROVIDER_ID)
    assert.equal(created.envelopeId, 'env-qes-1')
    assert.ok(posted)
    const signers = (
      posted!.recipients as { signers: Array<Record<string, unknown>> }
    ).signers
    assert.equal(signers[0]?.roleName, 'courier')
    assert.equal(signers[0]?.routingOrder, '1')
    assert.equal(signers[1]?.roleName, 'company')
    assert.equal(signers[1]?.routingOrder, '2')
  })

  it('DocuSign as registered today is not QES-capable; missing overlay keys leave the QES adapter not ready (failure path)', () => {
    setDocusignKeys(testPem())
    const esign = createDocusignSignatureProvider()
    assert.equal(esign.info().provider, 'docusign')
    assert.equal(esign.info().qesCapable, false)
    assert.equal(signatureProviderIsQesCapable('docusign'), false)
    assert.equal(listQesCapableSignatureProviderIds().includes('docusign'), false)

    clearDocusignKeys()
    const unready = createDocusignEuQesSignatureProvider()
    assert.equal(unready.info().qesCapable, true)
    assert.equal(unready.info().ready, false)
  })

  it('a new company-contract send with no QES-capable provider ready writes nothing (failure path)', async () => {
    setDocusignKeys(testPem())

    const esignMem = createCompanyContractMemory({
      provider: createDocusignSignatureProvider(),
    })
    esignMem.seedMedia('media-pinned-qes')
    const esignSend = await esignMem.sendThroughDoor(true, true, sendInput)
    assert.equal(esignSend.ok, true)
    if (!esignSend.ok) return
    assert.equal(esignSend.value.ok, false)
    if (esignSend.value.ok) return
    assert.match(esignSend.value.error, /QES-capable/i)
    assert.equal(esignMem.linkCount(), 0)

    clearDocusignKeys()
    const unreadyMem = createCompanyContractMemory({
      provider: createDocusignEuQesSignatureProvider(),
    })
    unreadyMem.seedMedia('media-pinned-qes')
    const unreadySend = await unreadyMem.sendThroughDoor(true, true, sendInput)
    assert.equal(unreadySend.ok, true)
    if (!unreadySend.ok) return
    assert.equal(unreadySend.value.ok, false)
    assert.equal(unreadyMem.linkCount(), 0)

    const noopMem = createCompanyContractMemory({
      provider: createNoopSignatureProvider(),
    })
    noopMem.seedMedia('media-pinned-qes')
    const noopSend = await noopMem.sendThroughDoor(true, true, sendInput)
    assert.equal(noopSend.ok, true)
    if (!noopSend.ok) return
    assert.equal(noopSend.value.ok, false)
    assert.equal(noopMem.linkCount(), 0)

    process.env.SF_SIGNATURES_PROVIDER = 'missing-qes-provider'
    const missing = getSignatureProvider()
    assert.equal(missing.info().provider, 'noop')
    const missingMem = createCompanyContractMemory({ provider: missing })
    missingMem.seedMedia('media-pinned-qes')
    const missingSend = await missingMem.sendThroughDoor(true, true, sendInput)
    assert.equal(missingSend.ok, true)
    if (!missingSend.ok) return
    assert.equal(missingSend.value.ok, false)
    assert.equal(missingMem.linkCount(), 0)
  })
})
