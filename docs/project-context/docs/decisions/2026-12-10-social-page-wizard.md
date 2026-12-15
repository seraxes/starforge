---
kind: decision
last_verified: 2026-12-10
---
# Decision: Social page wizard (draft, handles, discovery)

**Date:** 2026-12-10

**Decision:** Extend the existing Social page (`sf_social_pages`, `/feed/p/…`, `/admin/social/pages`) with a draft-then-publish wizard and a Social-owned handle service. Do not add a spaces table, a page-members table, a settings table, or root `/p` / `/g` routes. CMS Pages stay optional via `sitePageId` only.

**Status:** accepted

**Supersedes:** —

**Constraint (one sentence an agent can follow):** Social pages use draft|active on `sf_social_pages`, handles in `sf_social_handles` (retired stays reserved), a rolling 7×24h publish ledger in `sf_social_page_publish_events`, grandfathered `discoveryExempt` listing, and public URLs that stay under `/feed/p/`.

**Consequences:**

- Draft is a status on the page row (`slug` = id until a handle is claimed). Seed the owner admin when the draft is created.
- Handles are Social (`kind` page|group), not Profiles usernames. Exact match, reserved feed words, retired rows, and admin review — no similar-name heuristic.
- Status `retired` never returns to `available`. Rejected/cancelled release the hold.
- Existing pages migrate as `active` with `discoveryExempt=true` and one backfilled `active` handle from the current slug (skip empty / id-shaped).
- Directory and `social-pages` particle list a page when it is exempt, or when it is `active` with both an avatar and a description. On `/feed/pages` the owner also sees their own active pages before that gate. Other viewers and the particle stay on the gate.
- Publish inserts one ledger row in the same transaction; deleting the page does not delete the ledger row.
- `recordAdminAudit` is staff-only (member publish / draft create / member handle request do not write it).
- Staff bypass edits/deletes someone else’s page; it does not skip creation caps.
- Categories are Social config (seven platform types); not CMS or group categories. Field/Arena is not an eighth type.

**Verification:** `packages/module-social/src/handles.test.ts`, `page-categories.test.ts`, `page-drafts.test.ts`, `page-handles.test.ts`, `page-admin.test.ts`, and `wizard/wizard.test.ts` on `test:unit`. Migration `0108_social_page_wizard_slice1`. `npm run check:atomic` after schema / door changes.

**Files to update:**

- Rule: (none new — staff bypass / module ownership / extend-existing already cover)
- Live map: [architecture-current](../architecture-current.md)
- Owner README: `src/modules/social/README.md`
