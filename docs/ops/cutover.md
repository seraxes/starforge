---
kind: reference
last_verified: 2026-12-16
---
# Cutover checklist

First production site: **Airsoft Nexus 1.0** ([2026-12-16-asn-1-0-release](../project-context/docs/decisions/2026-12-16-asn-1-0-release.md)). **InspecTra** may ship earlier. PrimeOne packs stay off on this site.

Dates, DNS TTL, and how long the old site stays read-only: TODO(owner).

## Checklist (headings only)

### Pre-cutover

- [ ] Production env filled per [production-env-checklist](./production-env-checklist.md)
- [ ] Migrations applied (`npm run db:migrate`) and [deploy](./deploy.md) build/start verified
- [ ] `GET /api/health` returns `ok: true`
- [ ] [Backup](./backup-restore.md) taken (schedule/target = TODO(owner))
- [ ] User / avatar / profile / upcoming-event / ratings migration per [migration-users-events](./migration-users-events.md). No importer until a real export exists. Do not invent a Joomla column map.
- [ ] Marketplace posts: migrate only when that export includes them. No export is in the repo, so this line is waived and posts stay on the old site.
- [ ] ASN catalog: `STARFORGE_ASN_CATALOG=1` then `npx tsx scripts/asn-1-0-catalog.mts` (plans, feed package, Social placement). Idempotent.
- [ ] Redirects CSV imported per [redirects-and-archive](./redirects-and-archive.md)
- [ ] Airsoft Nexus module enablement matches the 1.0 list (Lexical off, PrimeOne off, Ads and Notifications and Chat on only after their paths work)
- [ ] Mailer / Turnstile / payments credentials smoke (non-placeholder secrets)

### DNS / traffic

- [ ] TODO(owner): DNS cutover date and TTL
- [ ] TODO(owner): old site read-only window length
- [ ] Health check after DNS points at Starforge

### Post-cutover

- [ ] First-week signals per [post-launch-first-week](./post-launch-first-week.md)
- [ ] Confirm past events and non-migrated content remain on the old archive (TODO(owner): location)
