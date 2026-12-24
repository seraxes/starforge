/**
 * Smoke: wire real data for Forms / Security / Performance / Events Dashboard cards.
 * Marketplace stays a soft stub. Soft-fail OK.
 * Run: npm run verify:core-glance-cards-live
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

mustExist('src/modules/forms/dashboard/forms-stats.ts')
mustExist('src/modules/forms/dashboard/forms-glance.ts')
mustExist('src/modules/forms/dashboard/FormsSubmissionsWidget.tsx')
mustExist('src/modules/forms/dashboard/forms-stats-format.test.ts')
mustExist('src/core/dashboard/widgets/security-stats.ts')
mustExist('src/core/dashboard/widgets/security-posture.ts')
mustExist('src/core/dashboard/widgets/security-posture.test.ts')
mustExist('src/core/dashboard/widgets/SecurityPostureWidget.tsx')
mustExist('src/core/dashboard/widgets/performance-stats.ts')
mustExist('src/core/dashboard/widgets/performance-glance.ts')
mustExist('src/core/dashboard/widgets/performance-glance.test.ts')
mustExist('src/core/dashboard/widgets/PerformanceGlanceWidget.tsx')
mustExist('src/core/dashboard/widgets/SystemHealthWidget.tsx')
mustExist('src/core/dashboard/widgets/system-health.ts')
mustExist('src/core/dashboard/widgets/system-health-stats.ts')
mustExist('src/core/dashboard/widgets/system-health.test.ts')
mustExist('src/core/dashboard/widgets/ChromePostureWidget.tsx')
mustExist('src/core/dashboard/widgets/chrome-posture.ts')
mustExist('src/core/dashboard/widgets/chrome-posture-stats.ts')
mustExist('src/core/dashboard/widgets/chrome-posture.test.ts')
mustExist('src/core/dashboard/widgets/ModulesSummaryWidget.tsx')
mustExist('src/core/dashboard/widgets/modules-summary.ts')
mustExist('src/core/dashboard/widgets/modules-summary-stats.ts')
mustExist('src/core/dashboard/widgets/modules-summary.test.ts')
mustExist('src/core/dashboard/widgets/AttentionRailWidget.tsx')
mustExist('src/core/dashboard/widgets/attention.ts')
mustExist('src/core/dashboard/widgets/attention-stats.ts')
mustExist('src/core/dashboard/widgets/attention.test.ts')

// Forms — real sf_form_submissions path
const formsStats = read('src/modules/forms/dashboard/forms-stats.ts')
assert.match(formsStats, /sfFormSubmissions|sf_form_submissions/)
assert.match(formsStats, /FORMS_NEW_24H_MS/)
assert.match(formsStats, /FORMS_NEW_7D_MS/)
assert.match(formsStats, /status:\s*'error'/)
assert.doesNotMatch(formsStats, /Forms submissions dashboard counts are not wired yet/)

const formsWidget = read('src/modules/forms/dashboard/FormsSubmissionsWidget.tsx')
assert.match(formsWidget, /loadFormsSubmissionsStats/)
assert.doesNotMatch(formsWidget, /Coming soon|coming-soon/)
assert.match(formsWidget, /soft-fail|unavailable/)

// Security — Site Chrome captcha + always-on posture
const securityStats = read('src/core/dashboard/widgets/security-stats.ts')
assert.match(securityStats, /getSiteChrome/)
assert.match(securityStats, /formatCaptchaPosture/)
assert.doesNotMatch(securityStats, /Security posture glance is not wired yet/)

const securityWidget = read('src/core/dashboard/widgets/SecurityPostureWidget.tsx')
assert.doesNotMatch(securityWidget, /Coming soon|coming-soon/)
assert.match(securityWidget, /soft-fail|unavailable/)

// Performance — Site Settings knobs
const performanceStats = read('src/core/dashboard/widgets/performance-stats.ts')
assert.match(performanceStats, /getSiteSettings/)
assert.match(performanceStats, /formatDashboardRefreshGlance|dashboardRefreshIntervalSec/)
assert.doesNotMatch(performanceStats, /Performance glance is not wired yet/)

const performanceWidget = read('src/core/dashboard/widgets/PerformanceGlanceWidget.tsx')
assert.doesNotMatch(performanceWidget, /Coming soon|coming-soon/)
assert.match(performanceWidget, /soft-fail|unavailable/)

// Events — real sf_events upcoming aggregates (PR1)
mustExist('src/modules/events/dashboard/events-stats.ts')
mustExist('src/modules/events/dashboard/EventsUpcomingWidget.tsx')
const eventsStats = read('packages/module-events/src/dashboard/events-stats.ts')
assert.match(eventsStats, /countUpcomingEvents/)
assert.match(eventsStats, /status:\s*'error'/)
assert.doesNotMatch(eventsStats, /Events module is not shipped yet/)
assert.doesNotMatch(eventsStats, /unavailable|not shipped/i)

const eventsWidget = read('packages/module-events/src/dashboard/EventsUpcomingWidget.tsx')
assert.match(eventsWidget, /loadEventsUpcomingStats/)
assert.doesNotMatch(eventsWidget, /Coming soon|coming-soon/)
assert.match(eventsWidget, /soft-fail|unavailable/)

const marketplaceStats = read('packages/module-marketplace/src/dashboard/marketplace-stats.ts')
assert.match(marketplaceStats, /sfMarketplaceListings|sf_marketplace_listings/)
assert.match(marketplaceStats, /loadMarketplaceListingsStats/)
assert.match(marketplaceStats, /status:\s*'unavailable'|status:\s*'error'/)
assert.doesNotMatch(marketplaceStats, /Coming soon|coming-soon/)

const pkg = read('package.json')
assert.match(pkg, /verify:core-glance-cards-live/)
assert.match(pkg, /forms-stats-format\.test\.ts/)
assert.match(pkg, /security-posture\.test\.ts/)
assert.match(pkg, /system-health\.test\.ts/)
assert.match(pkg, /chrome-posture\.test\.ts/)
assert.match(pkg, /modules-summary\.test\.ts/)
assert.match(pkg, /attention\.test\.ts/)
assert.match(pkg, /performance-glance\.test\.ts/)

const healthStats = read('src/core/dashboard/widgets/system-health-stats.ts')
assert.match(healthStats, /assembleSystemHealth/)
assert.match(healthStats, /__drizzle_migrations/)
assert.doesNotMatch(healthStats, /REDIS_URL\}|redis:\/\/\$\{/)

const chromeStats = read('src/core/dashboard/widgets/chrome-posture-stats.ts')
assert.match(chromeStats, /getSiteChrome/)
assert.match(chromeStats, /assembleChromePosture/)

const modulesStats = read('src/core/dashboard/widgets/modules-summary-stats.ts')
assert.match(modulesStats, /listInstalledModuleCatalog/)
assert.match(modulesStats, /isCatalogModuleEnabled/)

const attentionStats = read('src/core/dashboard/widgets/attention-stats.ts')
assert.match(attentionStats, /userIsDeveloperAdmin/)
assert.match(attentionStats, /validateStarforgeEnv/)
assert.match(attentionStats, /emailEnabled/)
assert.doesNotMatch(attentionStats, /Coming soon|coming-soon/)

const placeholders = read('scripts/verify-dashboard-placeholders.mts')
assert.match(placeholders, /forms\.submissions/)
assert.match(placeholders, /security\.posture/)
assert.match(placeholders, /performance\.glance/)

// Optional live probe — Forms table only (Security/Performance are settings, not SQL).
const databaseUrl =
  process.env.DATABASE_URL || 'postgresql://starforge:starforge@127.0.0.1:5432/starforge'

try {
  const pg = await import('pg')
  const client = new pg.default.Client({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 1500,
  })
  await client.connect()
  try {
    const exists = await client.query<{ exists: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name = 'sf_form_submissions'
       ) AS exists`,
    )
    if (exists.rows[0]?.exists) {
      const counts = await client.query(
        `SELECT
           COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours')::int AS new24h,
           COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::int AS new7d
         FROM sf_form_submissions`,
      )
      assert.ok(counts.rows[0], 'expected aggregate row from sf_form_submissions')
      console.log(
        'verify-core-glance-cards-live: live sf_form_submissions probe ok',
        counts.rows[0],
      )
    } else {
      console.log(
        'verify-core-glance-cards-live: sf_form_submissions missing — static asserts only',
      )
    }
  } finally {
    await client.end()
  }
} catch (error) {
  const message = error instanceof Error ? error.message : String(error)
  console.log(
    `verify-core-glance-cards-live: DB unreachable (${message}) — static asserts only`,
  )
}

console.log('verify-core-glance-cards-live: pass')
