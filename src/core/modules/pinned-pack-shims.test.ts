import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')

const PINNED_PACK_PAGE_SHIMS = [
  'src/modules/events/public/AccountEventsManagePage.tsx',
  'src/modules/events/public/AccountEventsNewPage.tsx',
  'src/modules/events/public/AccountEventsManageEditPage.tsx',
  'src/modules/events/public/AccountEventsManageTeamPage.tsx',
  'src/modules/events/public/AccountEventsVenuesPage.tsx',
  'src/modules/events/public/AccountEventsVenuesNewPage.tsx',
  'src/modules/events/public/AccountEventsVenuesEditPage.tsx',
  'src/modules/events/public/AccountEventsBooksPage.tsx',
  'src/modules/events/public/AccountEventsBooksEditPage.tsx',
  'src/modules/social/public/SocialGroupWizardNewPage.tsx',
  'src/modules/social/public/SocialGroupWizardDraftPage.tsx',
] as const

const PINNED_PACK_SERVER_DOORS = [
  {
    rel: 'src/modules/events/api.server.ts',
    star: /export \* from '@seraxes\/module-events\/api.server'/,
    namedNewer: /export \{[\s\S]*exportOwnEventsRecord/,
  },
  {
    rel: 'src/modules/documents/api.server.ts',
    star: /export \* from '@seraxes\/module-documents\/api.server'/,
    namedNewer: /purgeOwnDocumentsRecordPure/,
  },
  {
    rel: 'src/modules/onboarding/api.server.ts',
    star: /export \* from '@seraxes\/module-onboarding\/api.server'/,
    namedNewer: /purgeOwnOnboardingRecordPure/,
  },
  {
    rel: 'src/modules/chat/api.server.ts',
    star: /export \* from '@seraxes\/module-chat\/api.server'/,
    namedNewer: /openOrCreateDm/,
  },
  {
    rel: 'src/modules/chat/api.ts',
    star: /export \* from '@seraxes\/module-chat\/api'/,
    namedNewer: /sendAttemptKey/,
  },
] as const

describe('pinned pack page shims', () => {
  it('loads newer pack pages by name so Core Update can build on older pins', async () => {
    for (const rel of PINNED_PACK_PAGE_SHIMS) {
      const source = await readFile(path.join(ROOT, rel), 'utf8')
      assert.match(source, /loadOptionalPackModule/, rel)
      assert.doesNotMatch(
        source,
        /from '@seraxes\/module-(events|social)\/public\//,
        rel,
      )
    }
  })

  it('re-exports the installed pack door instead of newer named exports', async () => {
    for (const door of PINNED_PACK_SERVER_DOORS) {
      const source = await readFile(path.join(ROOT, door.rel), 'utf8')
      assert.match(source, door.star, door.rel)
      assert.doesNotMatch(source, door.namedNewer, door.rel)
    }
  })

  it('loads Chat boot by name so a pin without ./boot still builds', async () => {
    const boot = await readFile(path.join(ROOT, 'src/modules/chat/boot.ts'), 'utf8')
    assert.match(boot, /loadOptionalPackModule/)
    assert.doesNotMatch(boot, /from '@seraxes\/module-chat\/boot'/)
  })

  it('loads the Subscriptions server door by name so a pin without ./api.server still builds', async () => {
    const source = await readFile(
      path.join(ROOT, 'src/modules/subscriptions/api.server.ts'),
      'utf8',
    )
    assert.match(source, /loadOptionalPackModule/)
    assert.doesNotMatch(
      source,
      /from '@seraxes\/module-subscriptions\/api.server'/,
    )
  })

  it('fails when a host door still names a newer pack export', async () => {
    const source = await readFile(
      path.join(ROOT, 'src/modules/documents/api.server.ts'),
      'utf8',
    )
    assert.equal(source.includes('export {\n  DOCUMENTS_MODULE_ID'), false)
  })

  it('wraps the Social member feed page so Next never sees reservedOnly', async () => {
    const source = await readFile(
      path.join(ROOT, 'src/modules/social/public/SocialMemberFeedPage.tsx'),
      'utf8',
    )
    assert.equal(socialMemberFeedShimLeaksPackPage(source), false)
    assert.match(source, /type PageProps/)
    assert.match(source, /params: Promise<\{ locale: string; handle: string \}>/)
    assert.match(source, /searchParams\?: Promise<\{ before\?: string; beforeId\?: string \}>/)
  })

  it('fails when the Social member feed shim re-exports the pack page', () => {
    const leaked =
      "export { default, generateMetadata } from '@seraxes/module-social/public/SocialMemberFeedPage'\n"
    assert.equal(socialMemberFeedShimLeaksPackPage(leaked), true)
  })
})

function socialMemberFeedShimLeaksPackPage(source: string): boolean {
  return /export \{ default, generateMetadata \} from '@seraxes\/module-social\/public\/SocialMemberFeedPage'/.test(
    source,
  )
}
