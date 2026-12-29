# `@seraxes/module-documents`

Optional Documents pack for Starforge: fail-closed door, subject links, templates, render, Core signature send/webhook, company-contract flows, and account export / hide / purge.

Slice 6 company contract is in tree on the drawn-image path. QES company-contract D1–D10 are in tree. Decision: [2026-12-29-documents-qes-company-contract](../../docs/project-context/docs/decisions/2026-12-29-documents-qes-company-contract.md). A new company-contract send requires a QES-capable Core signature provider. Documents still owns the link, status, and signed `mediaId`. There is no `product:signatures`. The drawn-image path stays only for rows already on that path. `defaultEnabled` stays false. D8: `/admin/documents` picks or uploads a PDF through Media, binds it to an onboarding subject, and sends through the existing QES door. D9: the signed PDF downloads through `/api/media` behind a Documents serve gate. D10: NetLock is the second QTSP on the same Core port. Documents QES work is closed. The Onboarding caller stays.

- **Allowlist id:** `product:documents`
- **Install:** listed in `starforge.modules.json` → `npm run modules:sync`
- **Publish:** GitHub Packages (`publishConfig.registry`)

Hard `requires` `product:media` (bytes stay in Media). Media stays in the core tree — this package does not move it. The Core signature port stays in `src/core/signatures` (DocuSign first for other documents; `docusign-eu-qes` is the first QES adapter; `netlock` is the second QTSP); the port reports QES capability, and `noop` plus DocuSign as registered today are not QES-capable. This package calls that port and does not own DocuSign, NetLock, or that port. New company-contract sends call that same port for QES. D8 admin PDF send is in tree. D9 signed PDF download is in tree. D10 NetLock is in tree on [documents-qes-plan](../../docs/project-context/docs/documents-qes-plan.md).

Table schema stays in the host `src/modules/documents/schema.ts` (Drizzle glob). This package imports that schema; it does not declare the tables again. Migrations stay in Core (`src/core/db/migrations`).

Local monorepo installs use `file:packages/module-documents`.
