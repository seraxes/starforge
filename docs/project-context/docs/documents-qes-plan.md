---
kind: plan
last_verified: 2026-12-29
---
# product:documents — QES company-contract plan

**Status:** Closed. Slices 1–6 are in tree (`defaultEnabled: false`). D1, D2, D3, D4, D5, D6, D7, D8, D9, and D10 are in tree. Documents QES work is closed. The Onboarding caller stays after this close. Live map: [architecture-current](./architecture-current.md).  
**Decision:** [2026-12-29-documents-qes-company-contract](./decisions/2026-12-29-documents-qes-company-contract.md). Signing ownership: [2026-11-27-documents-signing](./decisions/2026-11-27-documents-signing.md).  
**Pack plan:** [documents-pack-plan](./documents-pack-plan.md). **Build spec (slices 1–6):** [documents-build-spec](./documents-build-spec.md).

**Queue:** This file does not move the ASN 1.0 queue. Documents stays `defaultEnabled: false`. PrimeOne packs stay off on that site.

One slice is one chat. The chat ends when that slice’s checks pass: `npm run lint`, the named `test:unit` files, `npm run check:atomic` when a manifest, schema, or public door changes, and `npm run db:migrate` on a schema slice. A UI slice is not done until the changed admin or public flow has been used in the browser.

## Already standing

| Topic | Standing |
| --- | --- |
| Pack | `@seraxes/module-documents`. Hard `requires`: Media. `defaultEnabled: false`. Door `runDocumentsDoor` / `documents-api` / `documents-api-server`. |
| Slice 5 | `sendDocumentForSignature` and `applyDocumentSignatureWebhook` call the Core signature port. DocuSign is the first adapter. Other documents use that path. |
| Slice 6 | Company contract is in tree. `sendCompanyContract` pins the caller `mediaId`, stores `submissionId` / `address` / `evId`, status `sent`. D2: a new send calls the Core signature port, requires a QES-capable provider, and stores provider id and envelope id. `signCompanyContract` needs a signature Media id and accept, then status `review`. A different user with the documents grant countersigns. Void keeps the row. D3: courier QES complete sets status `review` and stores the signed `mediaId`. D4: company QES countersign by a different manager stores the signed `mediaId` and sets status `signed`. D5: the drawn-image path stays only for rows already on that path; a new send cannot start it; a QES row refuses a drawn image. |
| Port | `src/core/signatures/<id>.ts`. Operations today: create envelope, read status, download signed PDF. Secrets stay in the env overlay. An admin does not upload a provider. `SF_SIGNATURES_PROVIDER` names the site provider. DocuSign as registered today is the slice-5 eSign adapter and reports `qesCapable: false`. D7 registers `docusign-eu-qes` from `register-online.ts`; that adapter reports QES. D10 registers `netlock` the same way; that adapter reports QES. |
| Admin | `/admin/documents` lists templates and subject links. D8: staff pick or upload a PDF through Media, bind it to an onboarding subject, and send through the existing QES door. |
| Serve | `/api/media/[id]` and `/api/media/file/[...key]` run Documents, Chat, and Social serve gates. D9: Documents decides a company-contract file; Media keeps the bytes; a thrown or missing Documents gate 404s. |
| Owner | Documents owns the link, status, and signed `mediaId`. Media owns bytes. Onboarding keeps valid-until. Forms keeps answers. There is no `product:signatures` and no `product:contracts`. |
| Joomla | Joomla stays the system of record until a caller’s reconcile passes. This pack does not import a parallel file library. |

## Standing choices

These stay unless a later accepted decision changes them.

| Choice | Standing |
| --- | --- |
| QES | Company-contract signing for a courier and the company uses QES through the Core signature port. |
| New send | A new company-contract send requires a QES-capable provider. Missing, `noop`, or a provider that is not QES-capable refuses and writes nothing. |
| Drawn image | The slice-6 drawn-image path stays only for rows already on that path. A company-contract row with no envelope id is already on that path. A QES row does not accept a drawn image. A new send does not start that path. |
| Owner | Documents still owns the link, status, and signed `mediaId`. |
| Pack | There is no `product:signatures`. |
| Other documents | Slice 5 send and webhook stay for documents other than the company contract. |
| Countersign | A different user with `admin.documents` edit (or app admin) countersigns. The signing user is refused. |
| Waiting row | A newer active template still waits until the courier signs. The sent PDF stays pinned. |
| Joomla | Joomla stays the system of record until that record type’s reconcile passes. The comparer writes nothing. |
| Enablement | Do not change `defaultEnabled`. |
| Out | A second signature pack, a second webhook, drawn-image send for new rows, turning the pack on, Joomla import before reconcile. |

A QES-capable provider is a Core adapter that reports QES. DocuSign as registered today is the slice-5 eSign adapter; D1 does not treat it as QES-capable unless that adapter reports QES. A later QES adapter is another `src/core/signatures/<id>.ts` file, registered the same way.

## Original goal still open

D1–D10 put QES capability, a refused new send without a QES-capable provider, courier and company QES complete, the drawn-image gate, the comparer, the first real QES adapter, admin PDF send, signed PDF download, and a second portable QTSP in tree. The original goal still open is the Onboarding caller:

| Goal | Slice |
| --- | --- |
| The Onboarding caller | Documents QES work is closed. Person card and driver home call the Documents door. Do not start that in a Documents chat. |

Joomla stays the system of record until that record type’s reconcile passes. Do not change `defaultEnabled`. Do not scaffold `product:signatures`.

## How to run a slice

Paste the start prompt for that slice. Stay on that slice. Do not start the next slice in the same chat.

Every slice:

1. Copy the nearest finished Documents or Core signature path named in the slice. Do not invent a second door, webhook, or signature pack.
2. Cross-pack calls go through `@/modules/<id>/api` or `api.server`. Documents does not read Forms, Onboarding, or Fleet tables. The caller still passes `submissionId`, `address`, and `ev_id`.
3. Pure rules live in files that do not import `db`. Register each new test file on `test:unit`.
4. Manifest, schema, or public-door edits: `npm run modules:generate` if the manifest changed, then `npm run check:atomic`. Do not hand-edit `src/generated`.
5. Schema edits: owner-module `ADD COLUMN` on `sf_documents_*` only. `npm run db:migrate`. Reuse provider id and envelope id when they already mark a QES row.
6. `npm run lint` must pass. Stop if a check fails. Do not weaken a check to pass it.
7. Do not change `defaultEnabled`. Do not import Joomla rows.

Shared start prompt (N is the slice number):

```
Build only slice DN of docs/project-context/docs/documents-qes-plan.md.
Do not start the next slice.
Stay on product:documents and the Core signature port.
Do not scaffold product:signatures or product:contracts.
Do not change defaultEnabled.
A new company-contract send requires a QES-capable provider.
The slice-6 drawn-image path stays only for rows already on that path.
Joomla stays the system of record until that record type’s reconcile passes.
Documents still owns the link, status, and signed mediaId.
Add the success-path and failure-path tests named in the slice, and register them in test:unit.
Run npm run lint and the checks the slice names.
Stop if a check fails. Do not weaken a check to pass it.
```

## Slices

```mermaid
flowchart LR
  D1[D1 QES capability]
  D2[D2 new send]
  D3[D3 courier QES]
  D4[D4 company QES]
  D5[D5 drawn-image rows]
  D6[D6 reconcile]
  D7[D7 DocuSign EU QES]
  D8[D8 admin PDF send]
  D9[D9 signed PDF download]
  D10[D10 second QTSP]
  D1 --> D2 --> D3 --> D4 --> D5 --> D6 --> D7 --> D8 --> D9 --> D10
```

### D1 — QES capability on the Core signature port

The Core signature port reports whether a provider is QES-capable. `noop` is not QES-capable. A registered adapter that does not report QES is not QES-capable. A QES adapter is `src/core/signatures/<id>.ts` and registers the way DocuSign registers. Do not change company-contract send in this slice. Do not scaffold `product:signatures`. Do not change `defaultEnabled`.

- Success: a registered QES-capable provider reports capable, and the port can list it.
- Failure: `noop` and a non-QES adapter report not capable.

Checks: `npm run lint`, the new port tests on `test:unit`. `npm run check:atomic` if a public Core export changed.

Start prompt:

```
Build only slice D1 of docs/project-context/docs/documents-qes-plan.md.
Do not start the next slice.
Add QES capability on the Core signature port. noop and a non-QES adapter are not capable.
Do not change company-contract send. Do not scaffold product:signatures. Do not change defaultEnabled.
Success: a registered QES-capable provider reports capable.
Failure: noop and a non-QES adapter report not capable.
Register the new tests in test:unit. Run npm run lint and those tests.
Stop if a check fails. Do not weaken a check to pass it.
```

### D2 — New company-contract send requires QES

`sendCompanyContract` for a new row calls the Core signature port. It requires a QES-capable provider. It pins the caller `mediaId`, stores `submissionId` / `address` / `evId`, provider id, envelope id, and status `sent`. No submission id still writes nothing. Pack off, or authz failure, returns `disabled` and does not write. A missing QES-capable provider refuses and writes nothing. Do not start courier sign in this slice.

- Success: a new send with a QES-capable provider stores the envelope id and status `sent` on the link, and pins that `mediaId`.
- Failure: no QES-capable provider, or a provider that is not QES-capable, writes nothing. Pack off returns `disabled` and does not write.

Checks: `npm run lint`, the new send tests on `test:unit`, `npm run check:atomic` if the door or schema changed, `npm run db:migrate` on a schema slice.

Start prompt:

```
Build only slice D2 of docs/project-context/docs/documents-qes-plan.md.
Do not start the next slice.
Make a new sendCompanyContract require a QES-capable Core signature provider.
Store provider id, envelope id, and status sent. Pin the caller mediaId.
Do not change defaultEnabled. Do not start courier sign.
Success: a new send with a QES-capable provider stores the envelope id and status sent.
Failure: no QES-capable provider writes nothing. Pack off returns disabled and does not write.
Register the new tests in test:unit. Run npm run lint and the checks this slice names.
Stop if a check fails. Do not weaken a check to pass it.
```

### D3 — Courier QES sign

On a QES company-contract row, the courier signs through the Core signature port. The webhook stays the existing Documents signature webhook: HMAC in Core, then `applyDocumentSignatureWebhook` (or the same receipt key on that path). Courier complete sets status `review`. When the provider returns the signed PDF, Media stores the bytes and Documents stores that `mediaId` on the same link. A replay of the same event id does not insert a second file. Drawn-image sign on a QES row is refused. Rows already on the drawn-image path are not rewritten in this slice.

- Success: courier QES complete sets status `review` on that link; a signed webhook stores the new `mediaId`; the same event id does not insert a second file.
- Failure: drawn-image sign on a QES row is refused and does not write. Pack off returns `disabled` and does not write.

Checks: `npm run lint`, the new courier-sign tests on `test:unit`, `npm run check:atomic` if the door or schema changed, `npm run db:migrate` on a schema slice.

Start prompt:

```
Build only slice D3 of docs/project-context/docs/documents-qes-plan.md.
Do not start the next slice.
Courier sign on a QES company-contract row goes through the Core signature port and the existing Documents webhook.
Status becomes review. Store the signed mediaId on that same link. A replay does not insert a second file.
Refuse drawn-image sign on a QES row. Do not rewrite rows already on the drawn-image path.
Do not change defaultEnabled. Do not start company countersign.
Success: courier QES complete sets review; the same event id does not insert a second file.
Failure: drawn-image sign on a QES row is refused and does not write.
Register the new tests in test:unit. Run npm run lint and the checks this slice names.
Stop if a check fails. Do not weaken a check to pass it.
```

### D4 — Company QES countersign

On a QES company-contract row in `review`, the company countersigns through the Core signature port. The countersigner is a different user with `admin.documents` edit, or an app admin. The signing user is refused. After company QES complete, Documents stores the signed `mediaId` on that same link. Drawn-image countersign on a QES row is refused. Void still keeps the row.

- Success: company QES countersign by a different manager stores the signed `mediaId` on that link.
- Failure: the signing user is refused as the countersigner. Drawn-image countersign on a QES row is refused and does not write.

Checks: `npm run lint`, the new countersign tests on `test:unit`, `npm run check:atomic` if the door or schema changed, `npm run db:migrate` on a schema slice. If admin or member UI changed, use that flow in the browser.

Start prompt:

```
Build only slice D4 of docs/project-context/docs/documents-qes-plan.md.
Do not start the next slice.
Company countersign on a QES company-contract row goes through the Core signature port.
A different user with the documents grant countersigns. The signing user is refused.
Store the signed mediaId on that same link. Refuse drawn-image countersign on a QES row.
Do not change defaultEnabled. Do not start D5.
Success: company QES countersign by a different manager stores the signed mediaId.
Failure: the signing user is refused as the countersigner.
Register the new tests in test:unit. Run npm run lint and the checks this slice names.
Stop if a check fails. Do not weaken a check to pass it.
```

### D5 — Drawn-image path only for rows already on that path

A company-contract row already on the slice-6 drawn-image path (no envelope id) still signs and countersigns with a signature Media id and accept. A new send cannot start that path. A QES row cannot fall back to a drawn image. Existing slice-6 tests for those rows stay green.

- Success: a row already on the drawn-image path still signs with a signature Media id and accept, then a different manager countersigns with a signature Media id.
- Failure: a new send cannot start the drawn-image path. A QES row refuses drawn-image sign and does not write.

Checks: `npm run lint`, the drawn-image gate tests on `test:unit`, the existing company-contract tests, `npm run check:atomic` if the door changed.

Start prompt:

```
Build only slice D5 of docs/project-context/docs/documents-qes-plan.md.
Do not start the next slice.
Keep the slice-6 drawn-image path only for rows already on that path.
A new send cannot start that path. A QES row cannot fall back to a drawn image.
Do not change defaultEnabled. Do not start D6. Do not import Joomla rows.
Success: a row already on the drawn-image path still signs with a signature Media id and accept.
Failure: a new send cannot start the drawn-image path. A QES row refuses drawn-image sign.
Register the new tests in test:unit. Run npm run lint and those tests.
Stop if a check fails. Do not weaken a check to pass it.
```

### D6 — Company-contract reconcile; Joomla stays the system of record

Add a company-contract comparer that compares already-normalized rows and writes nothing. Joomla stays the system of record until that record type’s reconcile passes. Import stays after that pass. Documents does not import a parallel file library. Do not change `defaultEnabled`.

- Success: the comparer reports match or mismatch on already-normalized company-contract rows and writes nothing.
- Failure: an import or write is refused while that record type’s reconcile has not passed. Joomla remains the system of record.

Checks: `npm run lint`, the comparer tests on `test:unit`.

Start prompt:

```
Build only slice D6 of docs/project-context/docs/documents-qes-plan.md.
Do not start the next slice.
Add a company-contract comparer that writes nothing.
Joomla stays the system of record until that record type’s reconcile passes.
Do not import Joomla rows. Do not change defaultEnabled.
Success: the comparer reports match or mismatch and writes nothing.
Failure: import or write is refused while reconcile has not passed.
Register the new tests in test:unit. Run npm run lint and those tests.
Stop if a check fails. Do not weaken a check to pass it.
```

### D7 — First real QES adapter (DocuSign EU QES)

Add the first real QES adapter on the Core signature port: DocuSign EU QES. Register it the way DocuSign registers today (`src/core/signatures/<id>.ts`, `registerSignatureAdapter`, import from `register-online.ts`). The adapter creates a QES envelope with two ordered signers: courier first, then company. The QES provider name comes from the env overlay (`SF_SIGNATURES_PROVIDER`). Secrets stay in that overlay. An admin does not upload a provider.

DocuSign as registered today stays not QES-capable until this adapter reports QES. Keep the slice-5 eSign path for documents other than the company contract. A new company-contract send still refuses when no QES-capable provider is ready, and writes nothing. `noop` and a provider that is not QES-capable stay refused. Do not start the admin send UI in this slice. Do not scaffold `product:signatures`. Do not change `defaultEnabled`.

Unit tests do not call a live DocuSign account. They prove the adapter reports QES, builds two ordered signers, and that send still refuses when the named provider is missing, not ready, or not QES-capable.

- Success: the DocuSign EU QES adapter reports QES-capable and ready when its overlay keys are set; the port lists it; a create with `level: 'qes'` sends two ordered signers (courier, then company); the overlay name selects that adapter.
- Failure: DocuSign as registered today still reports not QES-capable. A new company-contract send with no QES-capable provider ready writes nothing. Missing overlay keys leave the QES adapter not ready.

Checks: `npm run lint`, the new adapter tests on `test:unit`, `npm run check:atomic` if a public Core export changed.

Start prompt:

```
Build only slice D7 of docs/project-context/docs/documents-qes-plan.md.
Do not start the next slice.
Add the first real QES adapter: DocuSign EU QES, two ordered signers, QES provider name from the env overlay.
DocuSign as registered today stays not QES-capable until this adapter reports QES.
A new company-contract send still refuses when no QES-capable provider is ready.
Do not scaffold product:signatures. Do not change defaultEnabled. Do not start D8.
Success: the DocuSign EU QES adapter reports QES-capable; a QES create sends courier then company.
Failure: DocuSign as registered today is not QES-capable. No QES-capable provider ready writes nothing.
Register the new tests in test:unit. Run npm run lint and the checks this slice names.
Stop if a check fails. Do not weaken a check to pass it.
```

### D8 — Admin PDF pick, bind, and QES send

On `/admin/documents`, staff pick or upload a PDF through Media, bind it to an onboarding subject, and send through the existing QES door (`sendCompanyContract`). Chrome matches Events / Page Settings. Use the shared Media picker. Do not add a second file library. Documents still does not read Onboarding, Forms, or Fleet tables: the form passes `submissionId`, `address`, `ev_id`, and the signer fields the door already requires. Staff check stays `viewer.isAppAdmin` or `viewerMayAccessAdminResource(viewer, 'admin.documents', 'edit')`. Post-save stays on `/admin/documents`. Selects on a `useActionState` form stay controlled or remounted.

A new send still requires a QES-capable provider. Missing, `noop`, or DocuSign as registered today (not QES-capable) refuses and writes nothing. Pack off, or authz failure, returns `disabled` and does not write. Do not start signed-PDF download in this slice. Do not start the Onboarding caller. Do not change `defaultEnabled`.

- Success: an app admin, or a viewer with `admin.documents` edit, picks or uploads a PDF through Media, binds it to an onboarding subject, and a QES send stores provider id, envelope id, and status `sent` on that link.
- Failure: a viewer who is neither staff is refused. Pack off, or no QES-capable provider ready, writes nothing. A send with no submission id writes nothing.

Checks: `npm run lint`, the new admin-send tests on `test:unit`, `npm run check:atomic` if the door or manifest changed. Use the `/admin/documents` send flow in the browser and confirm a saved control still shows the saved value.

Start prompt:

```
Build only slice D8 of docs/project-context/docs/documents-qes-plan.md.
Do not start the next slice.
On /admin/documents, pick or upload a PDF through Media, bind it to an onboarding subject, and send through the existing QES door.
Use Events / Page Settings chrome and the shared Media picker.
A new send still requires a QES-capable provider. Do not change defaultEnabled. Do not start D9. Do not start the Onboarding caller.
Success: staff bind a Media PDF to an onboarding subject and a QES send stores envelope id and status sent.
Failure: a viewer without the documents grant is refused. No QES-capable provider ready writes nothing.
Register the new tests in test:unit. Run npm run lint and the checks this slice names.
Use the admin send flow in the browser. Stop if a check fails. Do not weaken a check to pass it.
```

### D9 — Download the signed PDF

Serve the signed company-contract PDF through the existing `/api/media/[id]` and `/api/media/file/[...key]` routes. Add a Documents serve gate on those routes, copied from the Chat gate: Documents decides, Media keeps the bytes, a thrown gate or a missing Documents door 404s. Fail closed.

The courier downloads their own contract. Documents staff (`viewer.isAppAdmin` or `admin.documents` edit) may download. A stranger gets 404. An unbound file that is not a Documents contract continues to the existing Chat and Social gates. Do not add a second download route. Do not start the second QTSP in this slice. Do not change `defaultEnabled`.

- Success: the courier downloads their own signed PDF. Documents staff may download that same file.
- Failure: a stranger gets 404. A thrown Documents gate, or a missing Documents door on a Documents-bound file, 404s and does not leak the bytes.

Checks: `npm run lint`, the new serve-gate tests on `test:unit`, `npm run check:atomic` if the public door changed. Use the courier and staff download in the browser; confirm a stranger URL 404s.

Start prompt:

```
Build only slice D9 of docs/project-context/docs/documents-qes-plan.md.
Do not start the next slice.
Download the signed PDF through the existing /api/media routes.
Add a Documents serve gate. Fail closed. Courier downloads their own contract. Documents staff may download. A stranger gets 404.
Do not change defaultEnabled. Do not start D10. Do not start the Onboarding caller.
Success: the courier downloads their own signed PDF; Documents staff may download.
Failure: a stranger gets 404. A thrown or missing Documents gate 404s.
Register the new tests in test:unit. Run npm run lint and the checks this slice names.
Use the download flow in the browser. Stop if a check fails. Do not weaken a check to pass it.
```

### D10 — Second QTSP adapter on the same Core port

**In tree.** NetLock (`netlock`) is the second portable QTSP adapter on the same Core signature port. It registers from `register-online.ts`, reports QES-capable, and is ready when overlay keys are set. `SF_SIGNATURES_PROVIDER` can name it. A new send stores that provider id and envelope id. An unready or non-QES adapter writes nothing. Documents still stores provider id only.

Add a second portable QTSP adapter on the same Core signature port, for example NetLock. Register it the way DocuSign and the D7 QES adapter register (`src/core/signatures/<id>.ts`, import from `register-online.ts`). The adapter reports QES when it can create a QES envelope. The env overlay names the provider (`SF_SIGNATURES_PROVIDER`) and holds that adapter’s secrets. Documents still stores provider id only. Documents does not grow provider HTTP, webhook verify, or a second door.

A new company-contract send still requires a QES-capable provider that is ready. Switching the overlay name to the second QTSP stores that provider id on the link. An unready or non-QES adapter refuses and writes nothing. Slice 5 send for other documents stays on the Core port. Do not scaffold `product:signatures`. Do not change `defaultEnabled`. Do not start the Onboarding caller.

- Success: the second QTSP adapter reports QES-capable; the overlay can name it; a new send stores that provider id and envelope id.
- Failure: an unready second adapter, or a provider that is not QES-capable, writes nothing. Documents stores provider id only and does not call that QTSP except through the Core port.

Checks: `npm run lint`, the new adapter tests on `test:unit`, `npm run check:atomic` if a public Core export changed.

Start prompt:

```
Build only slice D10 of docs/project-context/docs/documents-qes-plan.md.
Do not start the next slice.
Add a second QTSP adapter on the same Core signature port, for example NetLock.
Documents still stores provider id only. Secrets stay in the env overlay.
A new company-contract send still requires a QES-capable provider.
Do not scaffold product:signatures. Do not change defaultEnabled. Do not start the Onboarding caller.
Success: the second QTSP reports QES-capable; a new send stores that provider id.
Failure: an unready or non-QES adapter writes nothing.
Register the new tests in test:unit. Run npm run lint and the checks this slice names.
Stop if a check fails. Do not weaken a check to pass it.
```

## After Documents close — Onboarding caller

Not a Documents slice. Documents QES work is closed. The Onboarding person card and driver home call the Documents door (`sendCompanyContract` and the signed-file link). Documents still does not read Onboarding tables. Do not start that caller in a Documents chat. Joomla stays the system of record until that record type’s reconcile passes.

## Related

- Decision: [2026-12-29-documents-qes-company-contract](./decisions/2026-12-29-documents-qes-company-contract.md)
- Signing ownership: [2026-11-27-documents-signing](./decisions/2026-11-27-documents-signing.md)
- Pack plan: [documents-pack-plan](./documents-pack-plan.md)
- Build spec: [documents-build-spec](./documents-build-spec.md)
- Live map: [architecture-current](./architecture-current.md)
- Owner README: `src/modules/documents/README.md`, `packages/module-documents/README.md`
