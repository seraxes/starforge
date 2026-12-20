# product:ads

Layer: advanced

Status: shipped as **`@seraxes/module-ads`**. Host keeps thin manifest, schema, and public-door / admin page shims. Email Manager and Forms stay in the core tree. Social, Subscriptions, and Payments are packages reached only through `@/modules/social/api`, `@/modules/subscriptions/api`, and `@/modules/payments/api`. Never call `getMailer()`. Catalog, admin, and slices 3–7 (`defaultEnabled: false` — [ads-pack-plan](../../../docs/project-context/docs/ads-pack-plan.md)).

Ad packages, credit balances, placements, and campaigns. Payments moves money. Social owns the feed surface the ad appears on. Forms owns intake schemas. Email Manager owns mail. Media owns creative files. Subscriptions gates who may buy (`advertisement` subjects).

Hard `requires`: `product:social`, `product:email-manager`, `product:forms`, `product:subscriptions`, `product:payments`. `optionalRequires`: `product:media` (creatives via MediaPicker / `mediaId`).

## Owns

- Ad packages (`sf_ads_packages`) — sellable SKUs / credit bundles; price major units for later Payments snapshot
- Credit balances stub (`sf_ads_credits`) — per-buyer balance (grant on paid comes later)
- Placements (`sf_ads_placements`) — where a creative may appear (`key`, e.g. `social_feed`)
- Campaigns (`sf_ads_campaigns`) — buyer, package, placement(s), schedule, creative `mediaId` + copy, status (`draft` | `pending` | `live` | `offline`); `socialPostId` null until Social publish
- Admin `/admin/ads` (packages, placements, campaigns)
- ACL area `admin.ads` (view / edit / manage)

Schema stays in this host folder for the Drizzle glob; the package imports it and does not declare the tables again. Migrations stay in Core. No cart, checkout, or coupon tables here — Payments charges.

## Consumes

- **`product:payments`** — cart, coupons, invoices; line `sourceModule=ads` + paid / expire / refund hooks; call only `@/modules/payments/api`
- **`product:social`** — publish / take-down of the member-visible ad card via `@/modules/social/api.server`; no parallel Ads feed
- **`product:email-manager`** — `emitEmailTrigger` + starters `product:ads/campaign.live` and `product:ads/campaign.offline`; never `getMailer()`. Deep-link `/admin/email`. A send failure does not roll back campaign status.
- **`product:forms`** — advertiser intake definition id `ads-advertiser`; Forms owns field schemas. Deep-link `/admin/forms/ads-advertiser`.
- **`product:subscriptions`** — `hasEntitlement` / `resolveAudience` for advertisement subjects via `@/modules/subscriptions/api`
- **`product:media`** (`optionalRequires`) — creatives via MediaPicker / `mediaId`; bytes stay in Media
- **Core ACL** — `admin.ads`; staff bypass additive per `sf-staff-bypass`

## Public door

Door ids: `ads-api` → `@/modules/ads/api`, `ads-api-server` → `@/modules/ads/api.server` (host shims re-export `@seraxes/module-ads`).

```ts
import { ADS_MODULE_ID } from '@/modules/ads/api'
// server catalog reads:
import { listPackages, findPackageById } from '@/modules/ads/api.server'
```

Server door exports package / placement / campaign / credit reads. Cross-pack callers use this door only; private `store` / `schema` / `actions` stay inside the pack (do not import the package store or schema from another pack).

Account doors (via `loadModuleDoor('ads-api-server')`): `exportOwnAdsRecord` for download; `hideOwnedAdsContent` keeps rows (staff accounts refused); `purgeOwnAdsRecord` deletes rows when Core asks after retention. The member hide path never calls purge. The registry lists every `sf_ads_*` table. Site catalogs `sf_ads_packages` and `sf_ads_placements` stay. Pack off → export is null and hide / purge return `disabled`.

## Admin

| Surface | Path |
| --- | --- |
| Packages | `/admin/ads` |
| Placements | `/admin/ads/placements` |
| Campaigns | `/admin/ads/campaigns` |

ACL: `admin.ads` (view / edit / manage). App admin bypasses. Nav from the Ads manifest. Creative field uses MediaPicker when Media is enabled; otherwise a text `mediaId` with a note.

Deep-links: coupons → `/admin/payments/coupons`, mail → `/admin/email`, forms → `/admin/forms/ads-advertiser`.

## Boot

`bootAds` when the pack is on: registers `ads.packagePaid`, seeds Email Manager starters, and seeds the Forms definition `ads-advertiser`. Off → returns immediately.

## Known gaps

- Payments bridge, Social publish / take-down on refund or expire, Email Manager starters, advertiser form `ads-advertiser`, and the advertisement-period gate are in tree (`ads.packagePaid`). A pending campaign stays put on expire. A second expire or refund is a no-op. Email Manager off sends nothing and leaves campaign status unchanged. Repo `defaultEnabled` stays false until the ASN install turns the pack on. Layout banner particle stays out.
- Out of scope: Shop SKUs, Marketplace listings, Stream, parallel Ads feed, cart/gateway inside Ads

## Tests

Registered in `test:unit`: `catalog.test.ts`, `fulfillment.test.ts` (entitled go-live; refund and expire take-down; pending stays put; a second expire or refund is a no-op; unentitled and Social-off refuse), `email.test.ts` (live campaign emits `product:ads/campaign.live`; Email Manager off sends nothing and leaves the campaign live), `asn-catalog.test.ts`, `account.test.ts` (export returns that user’s rows; hide keeps rows; purge removes them; a Social table is untouched).
