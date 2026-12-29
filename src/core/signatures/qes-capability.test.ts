import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  createSignatureProvider,
  listQesCapableSignatureProviderIds,
  registerSignatureAdapter,
  signatureProviderIsQesCapable,
} from './adapter'
import { createNoopSignatureProvider } from './noop'
import type { SignatureProvider, SignatureProviderInfo } from './types'

function stubProvider(id: string, qesCapable: boolean): SignatureProvider {
  return {
    async createEnvelope() {
      return { ok: true, provider: id, envelopeId: `${id}_env`, status: 'sent' }
    },
    async getStatus(envelopeId: string) {
      return { ok: true, provider: id, envelopeId, status: 'sent' }
    },
    async downloadSignedPdf(envelopeId: string) {
      return {
        ok: true,
        provider: id,
        envelopeId,
        bytes: Buffer.from('%PDF'),
        filename: `${envelopeId}.pdf`,
      }
    },
    info(): SignatureProviderInfo {
      return {
        provider: id,
        label: id,
        enabled: true,
        ready: true,
        qesCapable,
      }
    },
  }
}

describe('signature QES capability', () => {
  it('reports a registered QES-capable provider and lists it', () => {
    registerSignatureAdapter({
      id: 'qes_probe',
      label: 'QES probe',
      qesCapable: true,
      createProvider: () => stubProvider('qes_probe', true),
    })

    assert.equal(signatureProviderIsQesCapable('qes_probe'), true)
    assert.equal(stubProvider('qes_probe', true).info().qesCapable, true)
    assert.equal(listQesCapableSignatureProviderIds().includes('qes_probe'), true)
  })

  it('reports noop and a non-QES adapter as not capable', () => {
    registerSignatureAdapter({
      id: 'esign_probe',
      label: 'eSign probe',
      qesCapable: false,
      createProvider: () => stubProvider('esign_probe', false),
    })
    registerSignatureAdapter({
      id: 'silent_probe',
      label: 'Silent probe',
      createProvider: () => stubProvider('silent_probe', false),
    })

    const noop = createNoopSignatureProvider()
    assert.equal(noop.info().qesCapable, false)
    assert.equal(signatureProviderIsQesCapable('noop'), false)
    assert.equal(createSignatureProvider({ provider: 'noop', enabled: true }).info().qesCapable, false)

    assert.equal(signatureProviderIsQesCapable('esign_probe'), false)
    assert.equal(signatureProviderIsQesCapable('silent_probe'), false)
    assert.equal(signatureProviderIsQesCapable('missing_probe'), false)
    assert.equal(listQesCapableSignatureProviderIds().includes('noop'), false)
    assert.equal(listQesCapableSignatureProviderIds().includes('esign_probe'), false)
    assert.equal(listQesCapableSignatureProviderIds().includes('silent_probe'), false)
  })
})
