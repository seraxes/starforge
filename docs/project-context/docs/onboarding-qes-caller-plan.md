---
kind: plan
last_verified: 2026-12-30
---
# product:onboarding — Documents QES company-contract caller plan

**Status:** Closed. Documents QES D1–D10 are closed on [documents-qes-plan](./documents-qes-plan.md). Caller slice 1 is in tree: the person card calls `sendCompanyContract` through `loadModuleDoor('documents-api-server')` and passes `submissionId`, `address`, `ev_id`, `mediaId`, and signer fields. Documents off or disabled leaves the contract slot unchanged. Onboarding does not read Documents tables. The person card still stores contract valid-until and `mediaId` on the slot. Caller slice 2 is in tree: driver home (`driver-home` and `/account/onboarding`) shows the sent contract and the signed-file download through `/api/media`, reading the link with `listDocumentLinks` on `loadModuleDoor('documents-api-server')`. The courier downloads their own PDF. A stranger gets 404. Documents off or disabled leaves the driver home unchanged. Caller slice 3 is in tree: after signed, the person card reads the signed `mediaId` through `listDocumentLinks` on that same door and stores it on the contract slot. `validUntil` stays on that slot. Documents off or disabled, or a contract that is not signed, leaves the slot `mediaId` unchanged. Live map: [architecture-current](./architecture-current.md).  
**Decision:** [2026-12-29-documents-qes-company-contract](./decisions/2026-12-29-documents-qes-company-contract.md). Signing ownership: [2026-11-27-documents-signing](./decisions/2026-11-27-documents-signing.md).  
**Onboarding remaining:** [onboarding-remaining-plan](./onboarding-remaining-plan.md). **Build spec:** [onboarding-build-spec](./onboarding-build-spec.md).

**Queue:** This file does not move the ASN 1.0 queue. Documents stays `defaultEnabled: false`. Onboarding stays `defaultEnabled: false`. PrimeOne packs stay off on that site.

One slice is one chat. The chat ends when that slice’s checks pass: `npm run lint`, the named `test:unit` files, `npm run check:atomic` when a manifest, schema, or public door changes, and a browser check when admin or public UI changes.

## Already standing

| Topic | Standing |
| --- | --- |
| Documents QES | D1–D10 are in tree and closed. `sendCompanyContract` pins the caller `mediaId`, stores `submissionId` / `address` / `evId` and signer fields, requires a QES-capable provider, and sets status `sent`. Courier QES complete sets `review` and stores the signed `mediaId`. Company QES countersign stores the signed `mediaId` and sets status `signed`. `/api/media/[id]` and `/api/media/file/[...key]` run `decideDocumentsMediaServeAccess`. The courier downloads their own PDF. A stranger gets 404. |
| Onboarding Documents call | Training PDF calls `renderDocumentTemplate` through `loadModuleDoor('documents-api-server')`. Documents off → pack-local PDF. Authz-disabled door leaves the report `mediaId` unchanged. Caller slice 1: the person card calls `sendCompanyContract` through that same door and passes `submissionId`, `address`, `ev_id`, `mediaId`, and signer fields. Documents off or disabled leaves the contract slot unchanged. Caller slice 2: driver home shows the sent contract and a `/api/media` download. Caller slice 3: after signed, the contract slot stores the returned signed `mediaId` and keeps `validUntil`. |
| Person card | `/admin/onboarding/people/[userId]` stores licence, health booklet, and contract on `sf_onboarding_document_slots`. The contract slot keeps `mediaId` and `validUntil`. Empty valid-until is missing, not expired. After signed, the slot `mediaId` is the returned signed `mediaId`. `validUntil` stays on that slot. |
| Driver home | `driver-home` and `/account/onboarding` show the status label, action chip, next-step text, tiles, required icons, and the status form. Caller slice 2: they also show the sent company contract and a `/api/media` download of the current Documents `mediaId`. Documents off or disabled leaves that home unchanged. |
| Owner | Documents owns the link, status, and signed `mediaId`. Media owns bytes. Onboarding keeps valid-until on the contract slot. Forms keeps answers. There is no `product:signatures` and no `product:contracts`. |
| Door | Cross-pack calls go through `loadModuleDoor('documents-api-server')` and `@/modules/documents/api.server`. Onboarding does not read Documents tables. Documents does not read Onboarding tables. The caller still passes `submissionId`, `address`, and `ev_id`. |
| Joomla | Joomla stays the system of record until that record type’s reconcile passes. |
| Enablement | Do not change Documents `defaultEnabled`. Do not change Onboarding `defaultEnabled`. |

## Standing choices

These stay unless a later accepted decision changes them.

| Choice | Standing |
| --- | --- |
| Caller | The Onboarding person card and driver home call the Documents door. |
| Send | Slice 1 person-card send calls `sendCompanyContract` and passes `submissionId`, `address`, `ev_id`, `mediaId`, and signer fields. |
| Off / disabled | Documents off or disabled leaves the contract slot unchanged. |
| Tables | Onboarding does not read Documents tables. |
| Download | Slice 2 driver home shows the sent contract and the signed-file download link through `/api/media`. The courier downloads their own PDF. A stranger gets 404. |
| Signed slot | Slice 3 stores the returned signed `mediaId` on the contract slot. `validUntil` stays on that slot. |
| Pack | There is no `product:signatures`. |
| Enablement | Do not change Documents `defaultEnabled`. |
| Joomla | Joomla stays the system of record until that record type’s reconcile passes. |
| Out | A second signature pack, a second download route, reading Documents tables from Onboarding, turning Documents on, Joomla import before reconcile. |

## How to run a slice

Paste the start prompt for that slice. Stay on that slice. Do not start the next slice in the same chat.

Every slice:

1. Copy the nearest finished Onboarding Documents path: `training-documents-bridge.ts` and `loadModuleDoor('documents-api-server')` in `training-store.ts`. Do not invent a second door, webhook, download route, or signature pack.
2. Cross-pack calls go through `loadModuleDoor('documents-api-server')`. Onboarding does not read Documents tables. Documents does not read Onboarding tables.
3. Pure rules live in files that do not import `db`. Register each new test file on `test:unit`.
4. Manifest, schema, or public-door edits: `npm run modules:generate` if the manifest changed, then `npm run check:atomic`. Do not hand-edit `src/generated`.
5. Schema edits: owner-module `ADD COLUMN` on `sf_onboarding_*` only. Reuse the contract slot `mediaId` and `validUntil`. `npm run db:migrate` on a schema slice.
6. `npm run lint` must pass. Stop if a check fails. Do not weaken a check to pass it.
7. Do not change Documents `defaultEnabled`. Do not scaffold `product:signatures`. Do not import Joomla rows.
8. A UI slice is not done until the changed admin or public flow has been used in the browser.

Shared start prompt (N is the slice number):

```
Build only slice N of docs/project-context/docs/onboarding-qes-caller-plan.md.
Do not start the next slice.
Stay on product:onboarding as the Documents caller.
Call Documents through loadModuleDoor('documents-api-server').
Onboarding does not read Documents tables.
Do not scaffold product:signatures.
Do not change Documents defaultEnabled.
Joomla stays the system of record until that record type’s reconcile passes.
Documents still owns the link, status, and signed mediaId.
Onboarding keeps validUntil on the contract slot.
Add the success-path and failure-path tests named in the slice, and register them in test:unit.
Run npm run lint and the checks the slice names.
Stop if a check fails. Do not weaken a check to pass it.
```

## Slices

```mermaid
flowchart LR
  C1[1 person card send]
  C2[2 driver home download]
  C3[3 signed mediaId on slot]
  C1 --> C2 --> C3
```

### 1 — Person card calls `sendCompanyContract`

The person card calls `sendCompanyContract` through `loadModuleDoor('documents-api-server')`. Pass `submissionId`, `address`, `ev_id`, `mediaId`, and signer fields. Staff check stays `viewer.isAppAdmin` or `viewerMayAccessAdminResource(viewer, 'admin.onboarding', 'edit')`. Chrome matches Events / Page Settings. Use the shared Media picker when a PDF is picked or uploaded. Documents off or disabled leaves the slot unchanged. Onboarding does not read Documents tables. A new send still requires a QES-capable provider; that refuse stays in Documents and writes nothing. Do not start driver-home download in this slice. Do not change Documents `defaultEnabled`.

- Success: a staff send from the person card calls `sendCompanyContract` through `loadModuleDoor('documents-api-server')` and passes `submissionId`, `address`, `ev_id`, `mediaId`, and signer fields.
- Failure: Documents off or disabled leaves the contract slot unchanged. Onboarding does not read Documents tables.

Checks: `npm run lint`, the new person-card send tests on `test:unit`, `npm run check:atomic` if a public door or manifest changed. Use the person-card send flow in the browser and confirm a saved control still shows the saved value.

Start prompt:

```
Build only slice 1 of docs/project-context/docs/onboarding-qes-caller-plan.md.
Do not start the next slice.
Person card calls sendCompanyContract through loadModuleDoor('documents-api-server').
Pass submissionId, address, ev_id, mediaId, and signer fields.
Documents off or disabled leaves the slot unchanged. Onboarding does not read Documents tables.
Do not change Documents defaultEnabled. Do not scaffold product:signatures. Do not start slice 2.
Joomla stays the system of record until that record type’s reconcile passes.
Success: a staff send from the person card calls sendCompanyContract through the Documents door and passes those fields.
Failure: Documents off or disabled leaves the contract slot unchanged. Onboarding does not read Documents tables.
Register the new tests in test:unit. Run npm run lint and the checks this slice names.
Use the person-card send flow in the browser. Stop if a check fails. Do not weaken a check to pass it.
```

### 2 — Driver home shows the sent contract and the signed-file download

Driver home (`driver-home` and `/account/onboarding`) shows the sent contract and the signed-file download link through `/api/media`. Read the company-contract link through `loadModuleDoor('documents-api-server')` (`listDocumentLinks` or the same door). Onboarding does not read Documents tables. The courier downloads their own PDF. A stranger gets 404. Documents D9 already decides that file; this slice adds the Onboarding home link and does not add a second download route. Documents off or disabled leaves the home as it is today. Public color stays on the active skin tokens. Do not start storing the signed `mediaId` on the slot in this slice. Do not change Documents `defaultEnabled`.

- Success: the driver home shows the sent contract and a `/api/media` download link. The courier downloads their own PDF.
- Failure: a stranger gets 404. Documents off or disabled leaves the driver home unchanged.

Checks: `npm run lint`, the new driver-home contract tests on `test:unit`, `npm run check:atomic` if a public door changed. Use the courier download in the browser and confirm a stranger URL 404s.

Start prompt:

```
Build only slice 2 of docs/project-context/docs/onboarding-qes-caller-plan.md.
Do not start the next slice.
Driver home shows the sent contract and the signed-file download link through /api/media.
The courier downloads their own PDF. A stranger gets 404.
Read the link through loadModuleDoor('documents-api-server'). Onboarding does not read Documents tables.
Do not add a second download route. Do not change Documents defaultEnabled. Do not start slice 3.
Joomla stays the system of record until that record type’s reconcile passes.
Success: the driver home shows the sent contract; the courier downloads their own PDF through /api/media.
Failure: a stranger gets 404. Documents off or disabled leaves the driver home unchanged.
Register the new tests in test:unit. Run npm run lint and the checks this slice names.
Use the download flow in the browser. Stop if a check fails. Do not weaken a check to pass it.
```

### 3 — After signed, store the returned `mediaId` on the contract slot

After Documents status is `signed`, Onboarding stores the returned `mediaId` on the contract slot. Read that `mediaId` through `loadModuleDoor('documents-api-server')`. `validUntil` stays on that slot. Documents still owns the link, status, and signed `mediaId`. Onboarding does not read Documents tables. Documents off or disabled, or a contract that is not signed, leaves the slot `mediaId` unchanged and leaves `validUntil` on that slot. Do not change Documents `defaultEnabled`. Do not import Joomla rows.

- Success: after signed, the contract slot `mediaId` is the returned signed `mediaId`, and `validUntil` stays on that slot.
- Failure: Documents off or disabled, or a contract that is not signed, leaves the slot `mediaId` unchanged. `validUntil` stays on that slot.

Checks: `npm run lint`, the new signed-slot tests on `test:unit`, `npm run check:atomic` if a public door or schema changed, `npm run db:migrate` on a schema slice. Use the person card after signed in the browser and confirm the slot still shows valid-until.

Start prompt:

```
Build only slice 3 of docs/project-context/docs/onboarding-qes-caller-plan.md.
Do not start the next slice.
After signed, Onboarding stores the returned mediaId on the contract slot.
validUntil stays on that slot.
Read the signed mediaId through loadModuleDoor('documents-api-server'). Onboarding does not read Documents tables.
Do not change Documents defaultEnabled. Do not scaffold product:signatures.
Joomla stays the system of record until that record type’s reconcile passes.
Success: after signed, the contract slot mediaId is the returned signed mediaId, and validUntil stays on that slot.
Failure: Documents off or disabled, or a contract that is not signed, leaves the slot mediaId unchanged. validUntil stays on that slot.
Register the new tests in test:unit. Run npm run lint and the checks this slice names.
Use the person card after signed in the browser. Stop if a check fails. Do not weaken a check to pass it.
```

## Related

- QES plan: [documents-qes-plan](./documents-qes-plan.md)
- Decision: [2026-12-29-documents-qes-company-contract](./decisions/2026-12-29-documents-qes-company-contract.md)
- Signing ownership: [2026-11-27-documents-signing](./decisions/2026-11-27-documents-signing.md)
- Remaining Onboarding: [onboarding-remaining-plan](./onboarding-remaining-plan.md)
- Build spec: [onboarding-build-spec](./onboarding-build-spec.md)
- Live map: [architecture-current](./architecture-current.md)
- Owner README: `src/modules/onboarding/README.md`, `packages/module-onboarding/README.md`
