import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  decideDocumentsMediaServe,
  documentsStaffMayServe,
  isMissingDocumentsTableError,
  linkIsDocumentsContract,
  viewerIsDocumentsContractCourier,
} from './media-serve-rules'

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..')

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8')
}

const courierLink = {
  subjectKind: 'onboarding' as const,
  subjectId: 'courier-1',
  submissionId: 'sub-1',
  signerUserId: '',
  mediaId: 'media-signed-1',
}

describe('documents media serve rules', () => {
  it('lets the courier download their own signed contract (success path)', () => {
    assert.equal(linkIsDocumentsContract(courierLink), true)
    assert.equal(viewerIsDocumentsContractCourier(courierLink, 'courier-1'), true)
    assert.deepEqual(
      decideDocumentsMediaServe({
        bound: true,
        documentsEnabled: true,
        viewerUserId: 'courier-1',
        isCourier: true,
        isStaff: false,
      }),
      { bound: true, allow: true },
    )
  })

  it('lets Documents staff download that same file (success path)', () => {
    assert.equal(
      documentsStaffMayServe({ isAppAdmin: true, hasDocumentsEditGrant: false }),
      true,
    )
    assert.equal(
      documentsStaffMayServe({ isAppAdmin: false, hasDocumentsEditGrant: true }),
      true,
    )
    assert.deepEqual(
      decideDocumentsMediaServe({
        bound: true,
        documentsEnabled: true,
        viewerUserId: 'staff-1',
        isCourier: false,
        isStaff: true,
      }),
      { bound: true, allow: true },
    )
  })

  it('refuses a stranger and a guest (failure path)', () => {
    assert.equal(viewerIsDocumentsContractCourier(courierLink, 'stranger-9'), false)
    assert.deepEqual(
      decideDocumentsMediaServe({
        bound: true,
        documentsEnabled: true,
        viewerUserId: 'stranger-9',
        isCourier: false,
        isStaff: false,
      }),
      { bound: true, allow: false },
    )
    assert.deepEqual(
      decideDocumentsMediaServe({
        bound: true,
        documentsEnabled: true,
        viewerUserId: null,
        isCourier: false,
        isStaff: false,
      }),
      { bound: true, allow: false },
    )
    assert.equal(
      documentsStaffMayServe({ isAppAdmin: false, hasDocumentsEditGrant: false }),
      false,
    )
  })

  it('leaves a file that is not a Documents contract unbound, and 404s a bound file when Documents is off', () => {
    assert.equal(
      linkIsDocumentsContract({ submissionId: '', mediaId: 'media-lib-1' }),
      false,
    )
    assert.deepEqual(
      decideDocumentsMediaServe({
        bound: false,
        documentsEnabled: true,
        viewerUserId: 'stranger-9',
        isCourier: false,
        isStaff: false,
      }),
      { bound: false },
    )
    assert.deepEqual(
      decideDocumentsMediaServe({
        bound: true,
        documentsEnabled: false,
        viewerUserId: 'courier-1',
        isCourier: true,
        isStaff: true,
      }),
      { bound: true, allow: false },
    )
    assert.equal(
      isMissingDocumentsTableError(
        new Error('relation "sf_documents_links" does not exist'),
      ),
      true,
    )
    assert.equal(
      isMissingDocumentsTableError(
        new Error('relation "sf_media_assets" does not exist'),
      ),
      false,
    )
  })
})

describe('product:documents media serve routes', () => {
  it('asks Documents through loadModuleDoor and keeps Media free of Documents imports', () => {
    const idRoute = read('src/app/api/media/[id]/route.ts')
    const fileRoute = read('src/app/api/media/file/[...key]/route.ts')
    const gate = read('src/app/api/media/documents-serve-gate.ts')
    const mediaApi = read('src/modules/media/api.server.ts')
    const door = read('packages/module-documents/src/api.server.ts')
    assert.match(gate, /loadModuleDoor\('documents-api-server'\)/)
    assert.match(gate, /decideDocumentsMediaServeAccess/)
    assert.match(idRoute, /gateDocumentsMediaServe/)
    assert.match(fileRoute, /gateDocumentsMediaServe/)
    assert.match(door, /decideDocumentsMediaServeAccess/)
    assert.equal(mediaApi.includes('@/modules/documents'), false)
    assert.equal(mediaApi.includes('@seraxes/module-documents'), false)
    assert.equal(idRoute.includes('@/modules/documents'), false)
    assert.equal(fileRoute.includes('@/modules/documents'), false)
    assert.equal(idRoute.includes('@seraxes/module-documents'), false)
    assert.equal(fileRoute.includes('@seraxes/module-documents'), false)
  })

  it('continues to the Chat and Social gates when Documents reports unbound', () => {
    const idRoute = read('src/app/api/media/[id]/route.ts')
    const fileRoute = read('src/app/api/media/file/[...key]/route.ts')
    for (const route of [idRoute, fileRoute]) {
      const documentsAt = route.indexOf('await gateDocumentsMediaServe(')
      const chatAt = route.indexOf('await gateChatMediaServe(')
      const socialAt = route.indexOf('await gateSocialMediaServe(')
      assert.ok(documentsAt > 0 && chatAt > documentsAt && socialAt > chatAt)
      assert.match(route, /documentsGate\.kind === 'unbound'/)
      assert.match(route, /documentsGate\.kind === 'deny'/)
      assert.match(route, /gateChatMediaServe/)
      assert.match(route, /gateSocialMediaServe/)
    }
  })

  it('404s a thrown Documents gate and a missing door on a Documents-bound file', () => {
    const gate = read('src/app/api/media/documents-serve-gate.ts')
    const store = read('packages/module-documents/src/media-serve-store.ts')
    assert.match(gate, /if \(!decide\) return denyWhenDocumentsContract/)
    assert.match(gate, /documentsContractMediaIsBound/)
    assert.match(gate, /loadModuleDoor\('documents-api-server'\)/)
    assert.match(gate, /catch \(error\) \{[\s\S]*return \{ kind: 'deny' \}/)
    assert.equal(gate.includes("if (!decide) return { kind: 'unbound' }"), false)
    assert.equal(gate.includes('@/modules/documents/schema'), false)
    assert.equal(gate.includes('@/modules/documents/api.server'), false)
    assert.match(gate, /if \(!boundCheck\) return \{ kind: 'deny' \}/)
    assert.match(store, /linkIsDocumentsContract/)
    assert.match(store, /viewerIsDocumentsContractCourier/)
    assert.match(store, /admin\.documents/)
  })

  it('runs the Documents gate before the private-row 404 so an allowed signed PDF can load', () => {
    const idRoute = read('src/app/api/media/[id]/route.ts')
    const fileRoute = read('src/app/api/media/file/[...key]/route.ts')
    for (const route of [idRoute, fileRoute]) {
      const documentsAt = route.indexOf('await gateDocumentsMediaServe(')
      const privateAt = route.indexOf('isPrivateFormMedia(', documentsAt)
      assert.ok(documentsAt > 0 && privateAt > documentsAt)
    }
    assert.match(idRoute, /restricted/)
    assert.match(fileRoute, /restricted/)
  })
})
