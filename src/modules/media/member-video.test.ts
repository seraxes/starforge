import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { decideVideoUpload } from '../../core/media/video-sniff'
import { DEFAULT_VIDEO_PIPELINE_RULES } from '../../core/media/video-pipeline'

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..')

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8')
}

function mp4FtypBytes(): Uint8Array {
  const compatible = ['isom', 'iso2', 'mp41']
  const size = 16 + compatible.length * 4
  const bytes = new Uint8Array(size)
  bytes[0] = (size >>> 24) & 0xff
  bytes[1] = (size >>> 16) & 0xff
  bytes[2] = (size >>> 8) & 0xff
  bytes[3] = size & 0xff
  bytes[4] = 0x66
  bytes[5] = 0x74
  bytes[6] = 0x79
  bytes[7] = 0x70
  bytes[8] = 0x69
  bytes[9] = 0x73
  bytes[10] = 0x6f
  bytes[11] = 0x6d
  for (let b = 0; b < compatible.length; b += 1) {
    for (let i = 0; i < 4; i += 1) {
      bytes[16 + b * 4 + i] = compatible[b]!.charCodeAt(i)
    }
  }
  return bytes
}

describe('member video upload door', () => {
  it('success: a signed-in member stores one owned video/mp4 row on the V3 path', () => {
    const door = read('src/modules/media/member-video-ingest.ts')
    const route = read('src/app/api/media/video/route.ts')
    const store = read('src/core/media/video-ingest.ts')
    const api = read('src/modules/media/api.server.ts')
    const picker = read('src/modules/media/admin/MemberMediaPicker.tsx')
    assert.match(route, /getAppSession/)
    assert.match(route, /loadModuleDoor\('media-api-server'\)/)
    assert.match(api, /ingestMemberVideoUpload/)
    assert.match(door, /getRateLimiter\(\)\.consume\(`member-media:\$\{userId\}`/)
    assert.match(door, /audience: 'member'/)
    assert.match(door, /decideVideoUpload/)
    assert.match(door, /ingestMemberVideoFile/)
    assert.match(door, /recordMemberMedia/)
    assert.match(store, /audience: input\.audience/)
    assert.match(store, /ingestMemberVideoFile/)
    assert.match(picker, /acceptVideo/)
    assert.match(picker, /\/api\/media\/video/)
    const sniffAt = door.indexOf('decideVideoUpload({')
    const writeAt = door.indexOf('await ingestMemberVideoFile')
    const ownAt = door.indexOf('await recordMemberMedia')
    assert.ok(sniffAt >= 0 && writeAt > sniffAt && ownAt > writeAt)
  })

  it('failure: over-cap, MIME mismatch, and guest upload write nothing', () => {
    const clip = mp4FtypBytes()
    assert.deepEqual(
      decideVideoUpload({
        mime: 'video/mp4',
        name: 'clip.mp4',
        bytes: clip,
        size: DEFAULT_VIDEO_PIPELINE_RULES.memberMaxUploadBytes + 1,
        audience: 'member',
      }),
      { ok: false },
    )
    assert.deepEqual(
      decideVideoUpload({
        mime: 'video/webm',
        name: 'clip.mp4',
        bytes: clip,
        audience: 'member',
      }),
      { ok: false },
    )
    const route = read('src/app/api/media/video/route.ts')
    const door = read('src/modules/media/member-video-ingest.ts')
    const guestAt = route.indexOf('if (!user?.id)')
    const ingestAt = route.indexOf('await ingest(')
    assert.ok(guestAt >= 0 && ingestAt > guestAt)
    assert.match(route, /status: 401/)
    assert.match(door, /if \(!userId\)/)
    assert.match(door, /memberMaxUploadBytes/)
    const refuseAt = door.indexOf('if (!decided.ok)')
    const writeAt = door.indexOf('await ingestMemberVideoFile')
    assert.ok(refuseAt >= 0 && writeAt > refuseAt)
  })

  it('keeps MEMBER_UPLOAD_MIME as the image list and the 5 MB image path', () => {
    const member = read('src/modules/media/member.ts')
    const actions = read('src/modules/media/member-actions.ts')
    const picker = read('src/modules/media/admin/MemberMediaPicker.tsx')
    assert.match(member, /MEMBER_UPLOAD_MIME = \[\s*'image\/png'/)
    assert.equal(member.includes("'video/mp4'"), false)
    assert.match(member, /MEMBER_UPLOAD_MAX_BYTES = 5 \* 1024 \* 1024/)
    assert.match(actions, /file.size > MEMBER_UPLOAD_MAX_BYTES/)
    assert.match(actions, /isMemberUploadMimeAllowed\(file.type\)/)
    assert.match(actions, /Use a PNG, JPEG, GIF, or WebP image/)
    assert.match(picker, /acceptVideo = false/)
    assert.match(picker, /uploadMemberMediaAction/)
  })

  it('stores private member contexts as privateObject and keeps Chat image binds closed', () => {
    const door = read('src/modules/media/member-video-ingest.ts')
    const store = read('src/core/media/video-ingest.ts')
    const member = read('src/modules/media/member.ts')
    const actions = read('src/modules/media/member-actions.ts')
    assert.match(door, /privateObject: isPrivateMemberMediaContext\(context\)/)
    assert.match(store, /visibility: privateObject \? 'private' : 'public'/)
    assert.match(store, /isPrivate: privateObject/)
    assert.match(actions, /privateObject: isPrivateMemberMediaContext\(context\)/)
    assert.match(member, /return !isPrivateMemberMediaContext\(owner.context\)/)
  })
})
