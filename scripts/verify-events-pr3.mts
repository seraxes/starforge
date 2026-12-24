/**
 * Smoke: product:events PR3 — registration + email trigger + public form bind.
 * Run: npm run verify:events-pr3
 */
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function read(rel: string): string {
  return readFileSync(path.join(ROOT, rel), 'utf8')
}

function mustExist(rel: string) {
  assert.ok(existsSync(path.join(ROOT, rel)), `missing ${rel}`)
}

mustExist('packages/module-events/src/registrations.ts')
mustExist('packages/module-events/src/form-hooks.ts')
mustExist('packages/module-events/src/registration-form.ts')
mustExist('packages/module-events/src/public/EventRegistrationForm.tsx')
mustExist('src/core/db/migrations/0005_event_registrations.sql')

const schema = read('src/modules/events/schema.ts')
assert.match(schema, /sfEventRegistrations|sf_event_registrations/)

const hooks = read('packages/module-events/src/form-hooks.ts')
assert.match(hooks, /event-registration/)
assert.match(hooks, /EVENTS_REGISTERED_TRIGGER/)
assert.match(hooks, /ensureEventsFormHooks/)

const eventTriggers = read('packages/module-events/src/triggers.ts')
assert.match(eventTriggers, /product:events\/registered/)

const triggers = read('src/modules/email-manager/triggers.ts')
assert.match(triggers, /product:events\/registered/)

const detail = read('packages/module-events/src/public/EventDetailPage.tsx')
assert.match(detail, /EventRegistrationForm/)
assert.match(detail, /ensureEventsFormHooks/)

const actions = read('packages/module-events/src/actions.ts')
assert.match(actions, /seedEventsEmailStartersAction/)

const settings = read('packages/module-events/src/admin/events-settings-form.tsx')
assert.match(settings, /seedEventsEmailStartersAction/)

const formActions = read('src/modules/forms/actions.ts')
assert.doesNotMatch(formActions, /ensureEventsFormHooks|modules\/events/)

const instrumentation = read('src/instrumentation.ts')
assert.match(instrumentation, /runModuleBoot/)
assert.doesNotMatch(instrumentation, /modules\/events/)
const eventsBoot = read('packages/module-events/src/boot.ts')
assert.match(eventsBoot, /ensureEventsFormHooks/)

const journal = read('src/core/db/migrations/meta/_journal.json')
assert.match(journal, /0005_event_registrations/)

console.log('verify-events-pr3: ok')
