import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

describe('Social P3 gap close', () => {
  it('shows member-report errors from the profile form (success path)', () => {
    const form = readFileSync(
      new URL('./public/MemberReportForm.tsx', import.meta.url),
      'utf8',
    )
    const block = readFileSync(
      new URL('./public/SocialMemberProfileBlock.tsx', import.meta.url),
      'utf8',
    )
    assert.match(form, /useActionState\(reportMemberAction/)
    assert.match(form, /state\.error/)
    assert.match(block, /MemberReportForm/)
    assert.doesNotMatch(block, /fileMemberReport/)
  })

  it('does not drop a refused member report (failure path)', () => {
    const block = readFileSync(
      new URL('./public/SocialMemberProfileBlock.tsx', import.meta.url),
      'utf8',
    )
    assert.doesNotMatch(block, /await reportMemberAction\(\{\},\s*formData\)/)
  })

  it('moves named member copy onto message packs (success path)', () => {
    const album = readFileSync(
      new URL('./public/AlbumActions.tsx', import.meta.url),
      'utf8',
    )
    const poll = readFileSync(
      new URL('./public/PollPostActions.tsx', import.meta.url),
      'utf8',
    )
    const menu = readFileSync(
      new URL('./public/SocialOptionsMenu.tsx', import.meta.url),
      'utf8',
    )
    assert.match(album, /t\('albumTitle'\)/)
    assert.match(poll, /t\('pollClose'\)/)
    assert.match(menu, /t\('editPost'\)/)
    assert.match(menu, /hideGroupCommentAction/)
    assert.match(menu, /t\('hideThisPost'\)/)
  })

  it('keeps unused create actions and hardcoded English copy gone (failure path)', () => {
    const album = readFileSync(
      new URL('./public/AlbumActions.tsx', import.meta.url),
      'utf8',
    )
    const poll = readFileSync(
      new URL('./public/PollPostActions.tsx', import.meta.url),
      'utf8',
    )
    const menu = readFileSync(
      new URL('./public/SocialOptionsMenu.tsx', import.meta.url),
      'utf8',
    )
    const actions = readFileSync(new URL('./actions.ts', import.meta.url), 'utf8')
    assert.doesNotMatch(album, /Album title/)
    assert.doesNotMatch(poll, /Close poll/)
    assert.doesNotMatch(menu, />\s*Hide this post\s*</)
    assert.doesNotMatch(actions, /export async function createGroupAction/)
    assert.doesNotMatch(actions, /export async function createPageAction/)
    assert.doesNotMatch(actions, /export async function editPollAction/)
  })
})

