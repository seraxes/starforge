import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  driverHomeCompanyContractDownloadHref,
  pickDriverHomeCompanyContract,
  resolveDriverHomeCompanyContract,
  type DriverHomeDocumentLink,
} from './company-contract-driver-home'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '../../..')

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8')
}

const sentLink: DriverHomeDocumentLink = {
  subjectKind: 'onboarding',
  subjectId: 'courier-1',
  mediaId: 'media-sent-1',
  title: 'Company contract',
  status: 'sent',
  submissionId: 'sub-1',
  generation: 1,
  createdAt: '2026-12-29T10:00:00.000Z',
}

const signedLink: DriverHomeDocumentLink = {
  ...sentLink,
  mediaId: 'media-signed-1',
  status: 'signed',
}

describe('onboarding driver-home company contract', () => {
  it('driver home shows the sent contract and a /api/media download link (success path)', async () => {
    let documentsCalls = 0
    const sent = await resolveDriverHomeCompanyContract(
      { documentsEnabled: true },
      {
        listViaDocuments: async () => {
          documentsCalls += 1
          return { ok: true, value: [sentLink] }
        },
      },
    )

    assert.equal(documentsCalls, 1)
    assert.ok(sent)
    assert.equal(sent.title, 'Company contract')
    assert.equal(sent.status, 'sent')
    assert.equal(sent.mediaId, 'media-sent-1')
    assert.equal(sent.signedFile, false)
    assert.equal(sent.downloadHref, '/api/media/media-sent-1?variant=original')
    assert.equal(
      sent.downloadHref,
      driverHomeCompanyContractDownloadHref('media-sent-1'),
    )
    assert.match(sent.downloadHref, /^\/api\/media\//)

    const signed = pickDriverHomeCompanyContract([signedLink])
    assert.ok(signed)
    assert.equal(signed.status, 'signed')
    assert.equal(signed.signedFile, true)
    assert.equal(signed.mediaId, 'media-signed-1')
    assert.equal(signed.downloadHref, '/api/media/media-signed-1?variant=original')

    const viewSource = readFileSync(join(here, 'public/driver-home-view.tsx'), 'utf8')
    const loadSource = readFileSync(join(here, 'public/load-driver-home.ts'), 'utf8')
    const accountSource = readFileSync(
      join(here, 'public/AccountOnboardingPage.tsx'),
      'utf8',
    )
    assert.match(viewSource, /companyContract/)
    assert.match(viewSource, /downloadHref/)
    assert.match(loadSource, /loadDriverHomeCompanyContract/)
    assert.match(accountSource, /companyContract=\{home\.companyContract\}/)
  })

  it('Documents off or disabled leaves the driver home unchanged; a stranger uses the existing /api/media 404 (failure path)', async () => {
    let documentsOffCalls = 0
    const off = await resolveDriverHomeCompanyContract(
      { documentsEnabled: false },
      {
        listViaDocuments: async () => {
          documentsOffCalls += 1
          throw new Error('Documents door must not run when pack is off')
        },
      },
    )
    assert.equal(off, null)
    assert.equal(documentsOffCalls, 0)

    let documentsDisabledCalls = 0
    const disabled = await resolveDriverHomeCompanyContract(
      { documentsEnabled: true },
      {
        listViaDocuments: async () => {
          documentsDisabledCalls += 1
          return { ok: false, reason: 'disabled' }
        },
      },
    )
    assert.equal(disabled, null)
    assert.equal(documentsDisabledCalls, 1)

    assert.equal(
      pickDriverHomeCompanyContract([
        {
          ...sentLink,
          submissionId: '',
          status: 'sent',
        },
      ]),
      null,
    )

    const storeSource = readFileSync(
      join(here, 'company-contract-driver-home-store.ts'),
      'utf8',
    )
    const rulesSource = readFileSync(
      join(here, 'company-contract-driver-home.ts'),
      'utf8',
    )
    const loadSource = readFileSync(join(here, 'public/load-driver-home.ts'), 'utf8')
    const viewSource = readFileSync(join(here, 'public/driver-home-view.tsx'), 'utf8')
    assert.match(storeSource, /loadModuleDoor\('documents-api-server'\)/)
    assert.match(storeSource, /listDocumentLinks/)
    for (const source of [storeSource, rulesSource, loadSource, viewSource]) {
      assert.equal(source.includes('sf_documents'), false)
      assert.equal(source.includes('@/modules/documents/schema'), false)
      assert.equal(source.includes('sfDocuments'), false)
    }
    assert.equal(storeSource.includes('/api/onboarding'), false)
    assert.equal(viewSource.includes('/api/onboarding'), false)
    assert.equal(viewSource.includes('/api/documents'), false)

    const idRoute = read('src/app/api/media/[id]/route.ts')
    const fileRoute = read('src/app/api/media/file/[...key]/route.ts')
    const gate = read('src/app/api/media/documents-serve-gate.ts')
    assert.match(gate, /loadModuleDoor\('documents-api-server'\)/)
    assert.match(gate, /decideDocumentsMediaServeAccess/)
    assert.match(idRoute, /gateDocumentsMediaServe/)
    assert.match(fileRoute, /gateDocumentsMediaServe/)
    assert.match(idRoute, /documentsGate\.kind === 'deny'/)
    assert.match(fileRoute, /documentsGate\.kind === 'deny'/)
    assert.match(idRoute, /mediaNotFoundResponse/)
    assert.match(fileRoute, /mediaNotFoundResponse/)
  })
})
