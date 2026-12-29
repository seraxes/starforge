import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { createCompanyContractMemory } from '../../../packages/module-documents/src/company-contract'

import {
  createSignatureProvider,
  getSignatureProvider,
  listQesCapableSignatureProviderIds,
  signatureProviderIsQesCapable,
} from './adapter'
import { createDocusignSignatureProvider } from './docusign'
import {
  buildNetlockSignatureBody,
  NETLOCK_PROVIDER_ID,
} from './netlock-envelope'
import { createNetlockSignatureProvider } from './netlock'
import { createNoopSignatureProvider } from './noop'
import './register-online'
import type { CreateSignatureEnvelopeInput } from './types'

const ENV_KEYS = [
  'SF_SIGNATURES_PROVIDER',
  'NETLOCK_API_KEY',
  'NETLOCK_HMAC_KEY',
  'NETLOCK_API_BASE',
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

function clearNetlockKeys(): void {
  delete process.env.NETLOCK_API_KEY
  delete process.env.NETLOCK_HMAC_KEY
}

function setNetlockKeys(): void {
  process.env.NETLOCK_API_KEY = 'netlock-api-key'
  process.env.NETLOCK_HMAC_KEY = 'netlock-hmac-key'
  process.env.NETLOCK_API_BASE = 'https://netlock.test'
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

function mockNetlockFetch(opts?: {
  onCreate?: (body: Record<string, unknown>) => void
}): void {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.includes('/v1/documents') && init?.method === 'POST') {
      return new Response(JSON.stringify({ id: 'doc_netlock_1' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    if (url.includes('/v1/signatures') && init?.method === 'POST') {
      const posted = JSON.parse(String(init.body)) as Record<string, unknown>
      opts?.onCreate?.(posted)
      return new Response(
        JSON.stringify({ id: 'sig_netlock_1', status: 'sent' }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      )
    }
    return new Response('not mocked', { status: 500 })
  }) as typeof fetch
}

afterEach(() => {
  restoreEnv()
  globalThis.fetch = originalFetch
})

describe('NetLock QTSP adapter', () => {
  it('reports QES-capable and ready when overlay keys are set; the port lists it; overlay name selects it (success path)', () => {
    setNetlockKeys()
    process.env.SF_SIGNATURES_PROVIDER = NETLOCK_PROVIDER_ID

    const qes = createNetlockSignatureProvider()
    assert.equal(qes.info().provider, NETLOCK_PROVIDER_ID)
    assert.equal(qes.info().qesCapable, true)
    assert.equal(qes.info().ready, true)
    assert.equal(signatureProviderIsQesCapable(NETLOCK_PROVIDER_ID), true)
    assert.equal(
      listQesCapableSignatureProviderIds().includes(NETLOCK_PROVIDER_ID),
      true,
    )

    const selected = getSignatureProvider()
    assert.equal(selected.info().provider, NETLOCK_PROVIDER_ID)
    assert.equal(selected.info().qesCapable, true)
    assert.equal(
      createSignatureProvider({
        provider: NETLOCK_PROVIDER_ID,
        enabled: true,
      }).info().provider,
      NETLOCK_PROVIDER_ID,
    )
  })

  it('builds two ordered QES signers: courier, then company (success path)', () => {
    const built = buildNetlockSignatureBody(qesCreateInput, 'doc_netlock_1')
    assert.equal(built.ok, true)
    if (!built.ok) return
    assert.equal(built.body.level, 'QES')
    assert.equal(built.body.document_id, 'doc_netlock_1')
    const signers = built.body.signers as Array<Record<string, unknown>>
    assert.equal(signers.length, 2)
    assert.equal(signers[0]?.email, 'driver@example.com')
    assert.equal(signers[0]?.routing_order, 1)
    assert.equal(signers[0]?.role, 'courier')
    assert.equal(signers[1]?.email, 'company@example.com')
    assert.equal(signers[1]?.routing_order, 2)
    assert.equal(signers[1]?.role, 'company')
  })

  it('a QES create sends courier then company without a live NetLock account (success path)', async () => {
    setNetlockKeys()
    let posted: Record<string, unknown> | null = null
    mockNetlockFetch({
      onCreate: (body) => {
        posted = body
      },
    })

    const created = await createNetlockSignatureProvider().createEnvelope(
      qesCreateInput,
    )
    assert.equal(created.ok, true)
    assert.equal(created.provider, NETLOCK_PROVIDER_ID)
    assert.equal(created.envelopeId, 'sig_netlock_1')
    assert.ok(posted)
    assert.equal(posted!.level, 'QES')
    const signers = posted!.signers as Array<Record<string, unknown>>
    assert.equal(signers[0]?.role, 'courier')
    assert.equal(signers[0]?.routing_order, 1)
    assert.equal(signers[1]?.role, 'company')
    assert.equal(signers[1]?.routing_order, 2)
  })

  it('switching the overlay to NetLock stores that provider id and envelope id on a new send (success path)', async () => {
    setNetlockKeys()
    process.env.SF_SIGNATURES_PROVIDER = NETLOCK_PROVIDER_ID
    mockNetlockFetch()

    const selected = getSignatureProvider()
    assert.equal(selected.info().provider, NETLOCK_PROVIDER_ID)

    const mem = createCompanyContractMemory({ provider: selected })
    mem.seedMedia('media-pinned-qes')
    const sent = await mem.sendThroughDoor(true, true, sendInput)
    assert.equal(sent.ok, true)
    if (!sent.ok) return
    assert.equal(sent.value.ok, true)
    if (!sent.value.ok) return
    assert.equal(sent.value.link.status, 'sent')
    assert.equal(sent.value.link.providerId, NETLOCK_PROVIDER_ID)
    assert.equal(sent.value.link.envelopeId, 'sig_netlock_1')
    assert.equal(sent.value.link.mediaId, 'media-pinned-qes')
    assert.equal(mem.linkCount(), 1)
  })

  it('missing overlay keys leave the NetLock adapter not ready (failure path)', () => {
    clearNetlockKeys()
    const unready = createNetlockSignatureProvider()
    assert.equal(unready.info().qesCapable, true)
    assert.equal(unready.info().ready, false)
  })

  it('an unready or non-QES adapter writes nothing (failure path)', async () => {
    setNetlockKeys()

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

    clearNetlockKeys()
    const unreadyMem = createCompanyContractMemory({
      provider: createNetlockSignatureProvider(),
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
  })

  it('Documents stores provider id only and calls the QTSP through the Core port (failure path stays on that door)', () => {
    const here = dirname(fileURLToPath(import.meta.url))
    const store = readFileSync(
      join(here, '../../../packages/module-documents/src/company-contract-store.ts'),
      'utf8',
    )
    const signing = readFileSync(
      join(here, '../../../packages/module-documents/src/signing-store.ts'),
      'utf8',
    )
    assert.equal(store.includes("from '@/core/signatures'"), true)
    assert.equal(store.includes('getSignatureProvider'), true)
    assert.equal(store.toLowerCase().includes('netlock'), false)
    assert.equal(store.includes('/v1/signatures'), false)
    assert.equal(signing.includes("from '@/core/signatures'"), true)
    assert.equal(signing.toLowerCase().includes('netlock'), false)
    assert.equal(signing.includes('/v1/signatures'), false)
  })
})
