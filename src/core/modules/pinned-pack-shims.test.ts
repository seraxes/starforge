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

  it('re-exports the installed Events server door instead of newer named exports', async () => {
    const source = await readFile(
      path.join(ROOT, 'src/modules/events/api.server.ts'),
      'utf8',
    )
    assert.match(source, /export \* from '@seraxes\/module-events\/api.server'/)
    assert.doesNotMatch(source, /export \{[\s\S]*exportOwnEventsRecord/)
  })
})
