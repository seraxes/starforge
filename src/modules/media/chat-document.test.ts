import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..')

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8')
}

describe('chat document ingest door', () => {
  it('sniffs on the Media door and records chat-draft without widening member image MIME', () => {
    const ingest = read('src/modules/media/chat-document-ingest.ts')
    const api = read('src/modules/media/api.server.ts')
    const member = read('src/modules/media/member.ts')
    const sniff = read('src/core/media/chat-document.ts')
    assert.match(ingest, /decideChatDocumentUpload/)
    assert.match(ingest, /ingestDocumentUpload/)
    assert.match(ingest, /recordMemberMedia/)
    assert.match(ingest, /chat-draft/)
    assert.match(api, /ingestChatDraftDocument/)
    assert.equal(api.includes('chat/schema'), false)
    assert.equal(ingest.includes('@/modules/chat'), false)
    assert.match(member, /MEMBER_UPLOAD_MIME/)
    assert.match(member, /image\/png/)
    assert.equal(member.includes('application/pdf'), false)
    assert.match(sniff, /%PDF|PDF_MAGIC/)
    const decideAt = ingest.indexOf('decideChatDocumentUpload')
    const writeAt = ingest.indexOf('ingestDocumentUpload')
    assert.ok(decideAt >= 0 && writeAt > decideAt)
    assert.match(ingest, /if \(!decided\.ok\) return \{ ok: false \}/)
  })

  it('refuses before write when the sniff fails', () => {
    const ingest = read('src/modules/media/chat-document-ingest.ts')
    const refuse = ingest.indexOf('if (!decided.ok) return { ok: false }')
    const write = ingest.indexOf('await ingestDocumentUpload')
    assert.ok(refuse >= 0 && write > refuse)
    assert.equal(ingest.includes('MEMBER_UPLOAD_MIME'), false)
  })
})
