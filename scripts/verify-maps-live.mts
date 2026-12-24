/**
 * Smoke: product:maps live tactical rooms + Realtime map ACL hooks + Capacitor shell.
 * Run: npm run verify:maps-live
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

mustExist('src/modules/maps/schema.ts')
mustExist('src/core/db/migrations/0012_map_live_tactical.sql')
mustExist('packages/module-maps/src/store.ts')
mustExist('packages/module-maps/src/actions.ts')
mustExist('src/modules/maps/admin/MapsLiveRoomsPage.tsx')
mustExist('src/modules/maps/admin/MapsLiveRoomEditPage.tsx')
mustExist('src/modules/maps/live-map-module.ts')
mustExist('src/modules/maps/live-map-particle-manifest.ts')
mustExist('packages/module-maps/src/public/LiveMapPanel.tsx')
mustExist('packages/module-maps/src/public/EventLiveMap.tsx')
mustExist('packages/module-maps/src/realtime-acl.ts')
mustExist('src/app/api/(modules)/maps/live/[roomId]/join/route.ts')
mustExist('src/app/api/(modules)/maps/live/[roomId]/ingest/route.ts')
mustExist('src/modules/maps/routes/join-route.ts')
mustExist('src/modules/maps/routes/ingest-route.ts')
mustExist('src/core/realtime/redis-fanout.ts')
mustExist('apps/asn-capacitor/README.md')
mustExist('docs/project-context/docs/maps-live-tactical.md')

const headers = read('src/core/security/headers.ts')
assert.match(headers, /geolocation=\(self\)/)

const allowlist = read('starforge.modules.json')
assert.match(allowlist, /"live-map"/)

const journal = read('src/core/db/migrations/meta/_journal.json')
assert.match(journal, /0012_map_live_tactical/)

const index = read('src/modules/manifest-index.ts')
assert.match(index, /live-map-particle-manifest/)

const realtimeRoute = read('src/app/api/realtime/route.ts')
assert.match(realtimeRoute, /loadRealtimeChannelAclCheckers/)
assert.match(realtimeRoute, /filterSubscribableChannelsAsync/)
assert.doesNotMatch(realtimeRoute, /@\/modules\/maps/)
const mapsManifest = read('src/modules/maps/manifest.ts')
assert.match(mapsManifest, /canSubscribeMapChannel/)

const eventPage = read('packages/module-events/src/public/EventDetailPage.tsx')
assert.match(eventPage, /EventLiveMap/)

const acl = read('src/core/acl/types.ts')
assert.match(acl, /admin\.maps/)

const sw = read('src/sw.ts')
assert.match(sw, /sf-pwa-map-tiles/)

console.log('verify-maps-live: ok')
