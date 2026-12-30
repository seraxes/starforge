# `@seraxes/module-onboarding`

Optional Onboarding pack for Starforge: recruiting workflow from invite until an active driver, training reports, and the **driver-home** particle.

- **Allowlist id:** `product:onboarding` (particle `driver-home` lives in this package)
- **Install:** listed in `starforge.modules.json` → `npm run modules:sync`
- **Publish:** GitHub Packages (`publishConfig.registry`)

Hard `requires` Forms, Media, Email Manager, and Profiles. Those packs stay behind `@/modules/<id>/api` / `api.server` — this package does not move them. Optional Documents and Fleet edges call only `@/modules/documents/api.server` and `@/modules/fleet/api.server` (via doors). Training PDF already calls `renderDocumentTemplate`. Person-card company-contract send (caller slice 1) calls `sendCompanyContract` through `loadModuleDoor('documents-api-server')` and passes `submissionId`, `address`, `ev_id`, `mediaId`, and signer fields. Documents off or disabled leaves the contract slot unchanged. Driver home (caller slice 2) lists the company-contract link through the same door and shows a `/api/media` download. The courier downloads their own PDF. A stranger gets 404. Documents off or disabled leaves the driver home unchanged. After signed (caller slice 3), the person card reads the signed `mediaId` through `listDocumentLinks` on the same door and stores it on the contract slot. `validUntil` stays on that slot. Documents off or disabled, or a contract that is not signed, leaves the slot `mediaId` unchanged: [onboarding-qes-caller-plan](../../docs/project-context/docs/onboarding-qes-caller-plan.md). Never copy Forms answers into Onboarding tables. Lifecycle mail uses `emitEmailTrigger` on `@/modules/email-manager/api.server` only; never `getMailer()`.

Table schema stays in the host `src/modules/onboarding/schema.ts` (Drizzle glob). This package imports that schema; it does not declare `sf_onboarding_*` tables again. Migrations stay in Core (`src/core/db/migrations`). Message packs stay under `src/modules/onboarding/messages` for codegen when present. Pack CSS stays at `src/modules/onboarding/onboarding.css` (`manifest.styles`).

Local monorepo installs use `file:packages/module-onboarding`.
