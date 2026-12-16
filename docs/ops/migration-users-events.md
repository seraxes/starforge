---
kind: reference
last_verified: 2026-12-16
---
# Migration — users and events (launch scope)

Accepted decision: [2026-11-22-launch-scope](../project-context/docs/decisions/2026-11-22-launch-scope.md). Live map: [architecture-current](../project-context/docs/architecture-current.md) § Launch scope.

## In scope (cutover requirement)

| Migrate | Do not migrate |
| --- | --- |
| Users | Passwords (person sets a **new password on first login**) |
| Avatars | Past events (stay archived on the old site) |
| Profile settings | Everything else not listed here |
| Upcoming events only | |
| Marketplace **user ratings** | Marketplace **posts** (later examination, not a cutover requirement) |

## Starforge destination tables (from schema)

Named only where a schema exists in-tree:

| Concern | Table(s) | Schema source |
| --- | --- | --- |
| User identity (email, name, role, …) | `sf_users` | `src/core/db/schema.ts` |
| Credential password hash | `sf_accounts.password` | Same file — **do not import old passwords**; leave unset / use first-login reset via Better Auth (`/forgot-password` exists) |
| Public persona / profile settings | `sf_profiles` (handle, displayName, bio, visibility, locale, timezone, links, extensions, …) | `src/modules/profiles/schema.ts` |
| Avatar (and cover) media id on profile | `sf_profiles.avatar_media_id` / `cover_media_id` | Profiles schema; binary + asset row → media store |
| Media asset rows | `sf_media_assets` (+ categories/owners as needed) | `src/modules/media/schema.ts`; bytes via local `/media` or S3 |
| Upcoming events | `sf_events` (and related `sf_venues`, tiers, … only if the export needs them) | `src/modules/events/schema.ts` — filter to upcoming (`starts_at` / status rules = TODO(owner) once export is known) |
| Marketplace user ratings | `sf_marketplace_ratings` | `src/modules/marketplace/schema.ts` (slice 7). Destination table is in tree. Source-column map = TODO(owner) until an export exists — do not invent a legacy column map. |

## Source (old site)

TODO(owner): source table names and field mapping — only after a real export is available. Do not invent Joomla/legacy column maps here.

## Marketplace posts

Allowed in 1.0 only when a real export includes them and the column map is written from that export. No export is in this repo, so the cutover checklist records the waiver and posts stay on the old site. Past events and all other content stay on the old site. Do not invent a Joomla column map. The importer is not written until that export exists.
