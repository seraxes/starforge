import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

import { cloneDefaultLayoutDocument } from '@/core/modules/document'

import {
  BASE_STARTER_LOGO_URL,
  BASE_STARTER_MENU_ITEM_ID,
  BASE_STARTER_PAGE_SLUG,
  baseStarterWelcomePage,
  planBaseStarter,
} from './plan'

describe('base starter plan', () => {
  it('pass: an empty site gets a welcome page and a primary menu, not the demo seed', () => {
    const plan = planBaseStarter({
      alreadyApplied: false,
      pageCount: 0,
      menuItemCount: 0,
      homeExists: false,
      rootIsSet: false,
    })
    assert.equal(plan.action, 'apply')
    assert.equal(plan.writesPage, true)
    assert.equal(plan.writesMenu, true)
    assert.equal(plan.setsRoot, true)
    assert.equal(plan.writesMarker, true)
    assert.equal(plan.runsDemoSeed, false)
    assert.equal(plan.setsAllowProductionSeed, false)

    const page = baseStarterWelcomePage()
    assert.equal(page.slug, BASE_STARTER_PAGE_SLUG)
    assert.equal(page.status, 'published')
    assert.equal(page.title, 'Welcome')
    assert.equal(page.body.includes('starforge-admin'), false)
    assert.equal(page.body.includes('npm run seed'), false)
  })

  it('fail: an applied marker writes nothing', () => {
    const plan = planBaseStarter({
      alreadyApplied: true,
      pageCount: 0,
      menuItemCount: 0,
      homeExists: false,
      rootIsSet: false,
    })
    assert.equal(plan.action, 'skip')
    assert.equal(plan.writesPage, false)
    assert.equal(plan.writesMenu, false)
    assert.equal(plan.setsRoot, false)
    assert.equal(plan.writesMarker, false)
    assert.equal(plan.runsDemoSeed, false)
    assert.equal(plan.setsAllowProductionSeed, false)
  })

  it('fail: existing pages or menu items are not replaced', () => {
    const withPages = planBaseStarter({
      alreadyApplied: false,
      pageCount: 2,
      menuItemCount: 0,
      homeExists: false,
      rootIsSet: false,
    })
    assert.equal(withPages.writesPage, false)
    assert.equal(withPages.writesMenu, false)
    assert.equal(withPages.writesMarker, true)

    const withMenu = planBaseStarter({
      alreadyApplied: false,
      pageCount: 0,
      menuItemCount: 3,
      homeExists: false,
      rootIsSet: true,
    })
    assert.equal(withMenu.writesPage, false)
    assert.equal(withMenu.writesMenu, false)
    assert.equal(withMenu.setsRoot, false)
  })

  it('pass: a welcome page with an empty menu can still receive the menu item', () => {
    const plan = planBaseStarter({
      alreadyApplied: false,
      pageCount: 1,
      menuItemCount: 0,
      homeExists: true,
      rootIsSet: false,
    })
    assert.equal(plan.writesPage, false)
    assert.equal(plan.writesMenu, true)
    assert.equal(plan.setsRoot, true)
  })

  it('pass: the default layout shows the starter logo and the primary menu', () => {
    const doc = cloneDefaultLayoutDocument()
    const navigation = doc.sections.find((section) => section.id === 'navigation')
    const slots = navigation?.rows.find((row) => row.id === 'navigation-row-1')?.slots ?? []
    const logo = slots.find((slot) => slot.moduleId === 'logo')
    const menu = slots.find((slot) => slot.moduleId === 'menu')
    const header = slots.find((slot) => slot.moduleId === 'site-header')
    assert.equal(logo?.config?.mediaUrl, BASE_STARTER_LOGO_URL)
    assert.equal(logo?.config?.linkUrl, '/')
    assert.equal(menu?.config?.ariaLabel, 'Primary')
    assert.equal(header?.config?.showBrand, false)
    assert.equal(BASE_STARTER_MENU_ITEM_ID, 'starter-welcome')

    const svg = readFileSync(new URL('../../../public/brand/starforge-logo.svg', import.meta.url), 'utf8')
    assert.match(svg, /<svg\b/)
    assert.match(svg, /Starforge/)
  })
})
