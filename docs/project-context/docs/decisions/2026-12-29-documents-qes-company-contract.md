---
kind: decision
last_verified: 2026-12-29
---
# Decision: company-contract signing uses QES through the Core signature port

**Date:** 2026-12-29

**Decision:** Company-contract signing for a courier and the company uses QES through the Core signature port. Documents still owns the link, status, and signed `mediaId`. There is no `product:signatures`. A new company-contract send requires a QES-capable provider. The slice-6 drawn-image path stays only for rows already on that path. Joomla stays the system of record until that record type’s reconcile passes.

**Status:** accepted

**Supersedes:** the slice-6 standing that company-contract send, sign, and countersign do not use the Core signature port, for every new company-contract send. The drawn-image path remains only for rows already on that path. [2026-11-27-documents-signing](./2026-11-27-documents-signing.md) still holds: signing belongs to Documents; a provider is a Core adapter; there is no `product:contracts`.

**Constraint (one sentence an agent can follow):** New company-contract sends require a QES-capable Core signature provider; Documents stores the link, status, and signed `mediaId`; drawn-image sign stays only on rows already on that path; do not scaffold `product:signatures`; Joomla stays the system of record until that record type’s reconcile passes.

**Consequences:**

- Courier sign and company countersign on a new company contract go through the Core signature port as QES. Documents keeps the subject link, envelope status, and signed file’s `mediaId`. Media keeps the PDF bytes.
- A new `sendCompanyContract` refuses when no QES-capable provider is ready, and writes nothing. `noop` and a provider that is not QES-capable are not enough.
- Rows already on the slice-6 drawn-image path keep sign and countersign with a signature Media id and accept. A QES row does not fall back to a drawn image. A new send does not start the drawn-image path.
- Slice 5 `sendDocumentForSignature` stays for documents other than the company contract. DocuSign stays the first adapter for that path until a later adapter is registered. An admin does not upload a provider.
- Joomla stays the system of record for the company-contract record type until that type’s reconcile passes. The comparer writes nothing. Import stays after that pass.
- The pack stays `defaultEnabled: false`. This decision does not turn Documents on and does not start D1.

**Verification:** [documents-qes-plan](../documents-qes-plan.md), [documents-pack-plan](../documents-pack-plan.md), [documents-build-spec](../documents-build-spec.md), and the Documents open-work row on [architecture-current](../architecture-current.md). D1, D2, D3, D4, D5, D6, D7, D8, D9, and D10 are in tree.

**Files to update:**

- Rule: n/a (ownership already says one owner; the Core port already exists)
- Live map: `docs/project-context/docs/architecture-current.md`
- Owner README: `src/modules/documents/README.md` and `packages/module-documents/README.md`
