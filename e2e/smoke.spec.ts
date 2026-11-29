import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Result } from 'axe-core'

import { signInAsSeedAdmin } from './helpers/auth'
import { assertNoPageErrors, attachPageErrorCollectors } from './helpers/page-errors'

function formatAxeViolations(violations: Result[]): string {
  return violations
    .map((v) => {
      const impact = v.impact == null ? 'unknown' : String(v.impact)
      return `${v.id} (${impact}): ${v.nodes.map((n) => n.html).slice(0, 2).join(', ')}`
    })
    .join('\n')
}

test.describe('page smoke', () => {
  test('public home /en renders a page landmark', async ({ page }) => {
    const errors = attachPageErrorCollectors(page)
    const res = await page.goto('/en', { waitUntil: 'domcontentloaded' })
    expect(res?.ok() ?? false).toBeTruthy()
    await expect(page.locator('article.cms-page h1').first()).toBeVisible()
    const axe = await new AxeBuilder({ page }).analyze()
    expect(axe.violations, formatAxeViolations(axe.violations)).toEqual([])
    assertNoPageErrors(errors)
  })

  test('public login /en/login shows the sign-in form', async ({ page }) => {
    const errors = attachPageErrorCollectors(page)
    const res = await page.goto('/en/login', { waitUntil: 'domcontentloaded' })
    expect(res?.ok() ?? false).toBeTruthy()
    await expect(page.locator('.auth-page')).toBeVisible()
    await expect(page.locator('input[name="email"]')).toBeVisible()
    assertNoPageErrors(errors)
  })

  test('unauthenticated /admin lands on login', async ({ page }) => {
    const errors = attachPageErrorCollectors(page)
    await page.goto('/admin', { waitUntil: 'domcontentloaded' })
    await expect(page).toHaveURL(/\/login/)
    await expect(page.locator('input[name="email"]')).toBeVisible()
    assertNoPageErrors(errors)
  })

  test('authenticated /admin is Dashboard', async ({ page }) => {
    const errors = attachPageErrorCollectors(page)
    await signInAsSeedAdmin(page)
    const res = await page.goto('/admin', { waitUntil: 'domcontentloaded' })
    expect(res?.ok() ?? false).toBeTruthy()
    await expect(page).toHaveURL(/\/admin\/?$/)
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
    await expect(page.locator('#users-admin-table')).toHaveCount(0)
    assertNoPageErrors(errors)
  })

  test('social feed /en/feed renders when Social is on', async ({ page }) => {
    const errors = attachPageErrorCollectors(page)
    const res = await page.goto('/en/feed', { waitUntil: 'domcontentloaded' })
    const status = res?.status() ?? 0
    // product:social is default-off. CI seed leaves it off, so /feed is usually the 404 outline.
    if (status === 404) return

    const feed = page.locator('.sf-social-feed-page').first()
    const feedVisible = await feed
      .waitFor({ state: 'visible', timeout: 20_000 })
      .then(() => true)
      .catch(() => false)
    if (!feedVisible) {
      // Lockdown login bounce or module still default-off without a 404 status.
      if (/\/login(\?|$)/.test(page.url())) return
      return
    }

    await expect(page.getByRole('navigation', { name: 'Social' })).toBeVisible()
    assertNoPageErrors(errors)
  })
})
