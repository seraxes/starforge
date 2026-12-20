# product:subscriptions

Layer: advanced

Status: shipped

Plans, periods, and entitlements. Implementation lives in **`@seraxes/module-subscriptions`**. Host keeps thin manifests, schema, messages, and public-door / page / particle shims. Payments charges and snapshots; this pack grants access. Email Manager sends mail. Forms owns optional intake. Core ACL owns groups — this pack syncs membership for plan groups.

The **subscription-plans** particle ships inside the same package (not a second `@seraxes` pack).

## Owns

- Plan catalog (`sf_sub_plans`). Type is `subject`; subtype is `audience`.
  - `membership` — players: `premium` (blank counts as this), `premium_plus`
  - `organizer` — organizers: `organizer` (blank counts as this), `brand` (owns a managed page that operates as their website)
  - `advertisement` — `organizer`, `marketplace`, `brand`, `shop`
  - `other` — catch-all, including unknown subject strings
- Billing length: `billingPeriod` (day / week / month / year / lifetime) × `billingIntervalCount`. Snapshotted on periods.
- Periods (`sf_sub_periods`) — active / expired / refunded windows with entitlement + group snapshots. Admin may change the end date or expire a period. Refunds stay with Payments.
- Seats (`sf_sub_seats`) — group membership pool on a parent period.
- Lifecycle rules: free activate, trial (once), manual renew, upgrade paths + proration credit, grace hours, cancel-at-period-end, capacity `maxActive`.
- Plan changes (`sf_sub_upgrade_paths`) — Admin **Changes** at `/admin/subscriptions/changes`. Higher price starts now (`prorate` or `full`). Lower price applies on next renewal, no refund.
- Same-plan repeat stays closed while time remains, unless `earlyRenewDays` opens a window.
- Resolve API: `hasEntitlement`, `resolveAudience`, `hasActiveSubject`.
- Core **group membership sync** for plan/period `groupIds` (add on activate, remove on expire when unused).
- Admin `/admin/subscriptions` (plans + subscribers + changes + settings + CSV export).
- Pack settings in `sf_module_settings` (reminder days, default Forms id, default grace).
- Email Manager triggers `product:subscriptions/*` + starter seed (activated, renewed, upgraded, expiring_soon, trial_ending, expired).
- Public catalog `/plans` + **`subscription-plans`** layout particle. Nav views: Plans (`/plans`), My subscriptions (`/account/subscriptions`).

**Access model (hybrid):** Pages/nav/modules use plan access groups → Core membership → ACL. Ticket price, `payments.collect`, `events.manage` use `hasEntitlement` / `resolveAudience`.

**Built-in entitlement keys:** `events.member`, `events.manage`, `payments.collect`, `social.challenge.multi`.

**Frozen Payments stub:** `sf_pay_collect_entitlements` stays a boolean stub. When this pack is enabled, `hasCollectCapability` reads `payments.collect`.

**Locked money / mail:** Free plans (`price = 0`) activate without a cart. Paid / charged trials always go through Payments. Coupons and invoices stay in Payments. Never call `getMailer()` from this pack. Do not put cart, checkout, coupons, or gateway code in this package.

## Consumes

- **`product:payments`** (`@seraxes/module-payments` via `@/modules/payments/api`) — `createCart` / `addCartLine` (`plan`) / `startCheckout` with hook `subscriptions.activate`. Coupons forwarded only. Recurring intents via `createRecurring` / `cancelRecurring`. No second cart.
- **`product:email-manager`** — `emitEmailTrigger` only (payload includes `buyerEmail`). Starters under Email Manager. Stays in the core tree.
- **`product:forms`** — optional plan `formDefinitionId`; preset `subscription-registration`. `ensureSubscriptionRegistrationFormSeeded` stays here (settings, admin actions, `bootSubscriptions`). Forms admin does not seed it. Forms stays in the core tree.
- **`product:profiles`** — subscriber labels via `getPersonas`. Store `userId` only.
- **`form`** (`optionalRequires`) — Form particle for brochure placement when used
- **`product:media`** (`optionalRequires`) — plan thumbnail via `MediaPicker` (`imageMediaId`); editor keeps stored id when Media is off
- **Content locales** — plan title/description via `LocaleInput` → `data/content-locales/{locale}/subscriptions/{planId}.json` (planned parity with Events categories)
- **Core ACL** — `addUserToGroup` / `removeUserFromGroup` / `listUserGroupOptions`. Does **not** write ACL permission rows

## Public door

`@/modules/subscriptions/api` (server-only door). Host shim re-exports `@seraxes/module-subscriptions/api`. Other packs must not import the package store or schema. Exports include `hasEntitlement`, `resolveAudience`, `hasActiveSubject`, `startSubscriptionCheckout`, `ENTITLEMENT_KEYS`, plan/period/seat CRUD, checkout price resolve, expiry sweep helpers, email seed helpers, `ensureSubscriptionsPaymentHook`, `ensureSubscriptionsExpiryJob`, settings load/save, CSV export helpers, and related constants (`CHECKOUT_MODES`, `PLAN_BILLING_PERIODS`, `SUBSCRIPTIONS_EXPIRY_JOB`, …). Door id: `subscriptions-api`.

Account doors (via `loadModuleDoor('subscriptions-api-server')`): `exportOwnSubscriptionsRecord` for download; `hideOwnedSubscriptionsContent` keeps rows (staff accounts refused); `purgeOwnSubscriptionsRecord` deletes rows when Core asks after retention. The host shim loads `@seraxes/module-subscriptions/api.server` by name so Core Update can build while Subscriptions stays on 0.1.0, which has no `./api.server` export. A missing door returns null / `disabled`. The member hide path never calls purge. The registry lists every `sf_sub_*` table. Site catalogs (`sf_sub_plans`, `sf_sub_upgrade_paths`) stay. Pack off → export is null and hide / purge return `disabled`.

```ts
import {
  hasEntitlement,
  resolveAudience,
  startSubscriptionCheckout,
  ENTITLEMENT_KEYS,
} from '@/modules/subscriptions/api'
```

Schema stays in `src/modules/subscriptions/schema.ts` (Drizzle glob). Migrations stay in Core. Message packs stay under `src/modules/subscriptions/messages` for codegen.

## Admin surfaces

- `/admin/subscriptions`, `/admin/subscriptions/subscribers`, `/admin/subscriptions/changes`, `/admin/subscriptions/settings`
- ACL area: `subscriptions`
- Public: `/plans`, `/account/subscriptions`

## Boot and jobs

`bootSubscriptions` when on: form seed, Payments collect resolver registration, expiry job — **skipped when module off**. Job: subscriptions expiry sweep (`SUBSCRIPTIONS_EXPIRY_JOB` / `ensureSubscriptionsExpiryJob`). Payment hook `subscriptions.activate` registered from boot.

## Known gaps

- Phase 5 parked: membership cards/QR, drip content, downloads, members directory, newsletter list sync, affiliate, forced registration redirect
- Plan title/description still on row columns; LocaleInput + content-locale files pending full wire-up
- Out of scope: ASN currency, ad inventory, listing ranking, writing ACL permission rows from purchase, gateway secrets, invoice PDF generation

## Package

- npm: `@seraxes/module-subscriptions` (`file:packages/module-subscriptions` locally; GitHub Packages when published)
- Allowlist id: `product:subscriptions` in `starforge.modules.json` → `registryPackages`
- Particle: `subscription-plans` (same package)

## Tests

`packages/module-subscriptions/src/catalog.test.ts`
`packages/module-subscriptions/src/lifecycle.test.ts`
`packages/module-subscriptions/src/account.test.ts`
`src/modules/subscriptions/messages-parity.test.ts`
