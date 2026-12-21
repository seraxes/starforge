import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { isPrivateMemberMediaContext } from '../../core/media/privacy'

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..')

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8')
}

describe('product:chat media serve routes', () => {
  it('asks Chat through loadModuleDoor and keeps Media free of Chat imports', () => {
    const idRoute = read('src/app/api/media/[id]/route.ts')
    const fileRoute = read('src/app/api/media/file/[...key]/route.ts')
    const fileBytes = read('src/core/media/file-bytes.ts')
    const gate = read('src/app/api/media/chat-serve-gate.ts')
    const mediaApi = read('src/modules/media/api.server.ts')
    assert.match(gate, /loadModuleDoor\('chat-api-server'\)/)
    assert.match(gate, /decideChatMediaServeAccess/)
    assert.match(idRoute, /gateChatMediaServe/)
    assert.match(fileRoute, /gateChatMediaServe/)
    assert.match(fileBytes, /'private'/)
    assert.equal(mediaApi.includes('@/modules/chat'), false)
    assert.equal(mediaApi.includes('@seraxes/module-chat'), false)
    assert.equal(idRoute.includes('@/modules/chat'), false)
    assert.equal(fileRoute.includes('@/modules/chat'), false)
    assert.match(mediaApi, /findMediaOwnerByMediaId/)
  })

  it('continues to the Social gate when Chat reports unbound', () => {
    const idRoute = read('src/app/api/media/[id]/route.ts')
    const fileRoute = read('src/app/api/media/file/[...key]/route.ts')
    assert.match(idRoute, /chatGate\.kind === 'unbound'/)
    assert.match(idRoute, /gateSocialMediaServe/)
    assert.match(fileRoute, /chatGate\.kind === 'unbound'/)
    assert.match(fileRoute, /gateSocialMediaServe/)
    assert.match(idRoute, /chatGate\.kind === 'deny'/)
    assert.match(fileRoute, /chatGate\.kind === 'deny'/)
  })

  it('404s a chat-draft when the Chat door or checker is missing', () => {
    const gate = read('src/app/api/media/chat-serve-gate.ts')
    const store = read('packages/module-chat/src/media-serve-store.ts')
    const sweep = read('packages/module-chat/src/sweep.ts')
    const engine = read('packages/module-chat/src/engine.ts')
    const chatStore = read('packages/module-chat/src/store.ts')
    assert.match(gate, /loadModuleDoor\('media-api-server'\)/)
    assert.match(gate, /findMediaOwnerByMediaId/)
    assert.match(gate, /chat-draft/)
    assert.match(gate, /chat-bound/)
    assert.match(gate, /if \(!decide\) return denyWhenChatDraft/)
    assert.equal(gate.includes('@/modules/media'), false)
    assert.equal(gate.includes("if (!decide) return { kind: 'unbound' }"), false)
    assert.match(store, /findMediaOwnerByMediaId/)
    assert.match(store, /CHAT_DRAFT_CONTEXT/)
    assert.match(store, /decideChatDraftMediaServe/)
    assert.match(sweep, /sweepChatDrafts\(/)
    const sweepFn = engine.slice(engine.indexOf('export async function sweepChatDraftsWith'))
    const lockAt = sweepFn.indexOf('tx.lockMediaBind(mediaId)')
    const recheckAt = sweepFn.indexOf('tx.listBoundMediaIds([mediaId])')
    const stillAt = sweepFn.indexOf('chatDraftIdsStillUnbound([mediaId]')
    const removeAt = sweepFn.indexOf('input.removeMedia(mediaId)')
    assert.ok(lockAt > 0 && recheckAt > lockAt && stillAt > recheckAt && removeAt > stillAt)
    assert.match(chatStore, /pg_advisory_xact_lock/)
  })

  it('stores chat drafts as private objects and serves them only after the Chat gate', () => {
    assert.equal(isPrivateMemberMediaContext('chat-draft'), true)
    assert.equal(isPrivateMemberMediaContext('chat-bound'), true)
    assert.equal(isPrivateMemberMediaContext(' Chat-Draft '), true)
    const ingest = read('src/core/media/ingest.ts')
    const memberActions = read('src/modules/media/member-actions.ts')
    const docIngest = read('src/modules/media/chat-document-ingest.ts')
    assert.match(ingest, /input\.formAttachment \|\| input\.privateObject \? 'private' : 'public'/)
    assert.match(ingest, /visibility: input\.privateObject \? 'private' : 'public'/)
    assert.match(memberActions, /privateObject: isPrivateMemberMediaContext\(context\)/)
    assert.match(docIngest, /privateObject: true/)

    const idRoute = read('src/app/api/media/[id]/route.ts')
    const fileRoute = read('src/app/api/media/file/[...key]/route.ts')
    for (const route of [idRoute, fileRoute]) {
      const gateAt = route.indexOf('await gateChatMediaServe(')
      const privateAt = route.indexOf('isPrivateFormMedia(', gateAt)
      assert.ok(gateAt > 0 && privateAt > gateAt)
      assert.match(route, /chatGate\.kind === 'unbound' &&\s+isPrivateFormMedia/)
    }
    assert.equal(fileRoute.includes('redirect'), false)
    assert.match(idRoute, /opts\?\.restricted && isAbsoluteHttpUrl\(raw\)/)
  })

  it('keeps other uploads public and keeps chat files out of staff and avatar libraries', () => {
    assert.equal(isPrivateMemberMediaContext('profile-avatar'), false)
    assert.equal(isPrivateMemberMediaContext(''), false)
    assert.equal(isPrivateMemberMediaContext(null), false)
    const store = read('src/core/media/document-store.ts')
    const member = read('src/modules/media/member.ts')
    const formAttach = read('src/app/api/admin/form-attachments/[id]/route.ts')
    assert.match(store, /sql`TRUE`, notPrivateMemberMedia\(\)/)
    assert.match(formAttach, /isPrivateMemberMediaAsset\(doc\.id\)/)
    assert.equal(
      (member.match(/notInArray\(sfMediaOwners\.context, \[\.\.\.PRIVATE_MEMBER_MEDIA_CONTEXTS\]\)/g) ?? [])
        .length,
      2,
    )
    assert.equal(member.includes('application/pdf'), false)
    assert.equal(read('src/modules/media/api.server.ts').includes('@/modules/chat'), false)
    assert.match(member, /isPrivateMemberMediaContext\(owner\.context\)/)
    const actions = read('src/core/media/actions.ts')
    assert.match(actions, /isPrivateMemberMediaAsset\(id\)/)
    const privatize = read('src/core/media/privatize-member-media.ts')
    assert.match(privatize, /setVisibility\(safe, 'private'\)/)
    assert.match(privatize, /mediaPublicFileUrl/)
  })

  it('downloads a bound or draft chat document as an attachment and keeps images inline', () => {
    const fileRoute = read('src/app/api/media/file/[...key]/route.ts')
    const fileBytes = read('src/core/media/file-bytes.ts')
    const idRoute = read('src/app/api/media/[id]/route.ts')
    assert.match(fileBytes, /Content-Disposition/)
    assert.match(fileBytes, /chatDocumentContentDisposition/)
    assert.match(fileBytes, /isChatDocumentMime/)
    assert.match(fileBytes, /X-Content-Type-Options/)
    assert.match(fileBytes, /nosniff/)
    assert.match(fileBytes, /'private'/)
    assert.match(fileRoute, /chatAllow: chatGate.kind === 'allow'/)
    assert.match(idRoute, /restricted/)
    assert.equal(fileRoute.includes('redirect'), false)
  })
})
