---
kind: decision
last_verified: 2026-11-29
---
# Decision: Chat staff do not browse inboxes

**Date:** 2026-11-29

**Decision:** App admins and pack staff do not browse chat inboxes and do not search private threads. They may tombstone a reported message and disable that member’s chat, and only from the report queue.

**Status:** accepted

**Supersedes:** nothing. This is the explicit narrower gate the staff-bypass rule allows.

**Constraint (one sentence an agent can follow):** Do not give `isAppAdmin` or `admin.chat` a path that lists or opens another member’s conversations. Staff act only on a report snapshot, or by setting that member’s chat disabled.

**Consequences:**

- The report row copies the reported message and the five preceding messages at report time. That copy is the only thread text the queue shows.
- A later sender delete does not change the snapshot. Resolving the report deletes the snapshot.
- Disabling chat blocks new sends and new conversations for that member. It does not open their history to staff.
- Member delete of their own message stays an author action. Staff tombstone of a reported message is the queue action. Those two do not become an inbox browser.

**Verification:** [chat-pack-plan](../chat-pack-plan.md) rule 12, [chat-build-spec](../chat-build-spec.md) slice 4. When that slice lands, its failure test refuses an app admin who asks for a conversation list they do not belong to.

**Files to update:**

- Rule: n/a. [sf-staff-bypass](../../../../.cursor/rules/sf-staff-bypass.mdc) already requires this exception to live as a decision.
- Live map: `docs/project-context/docs/architecture-current.md`
- Owner README: written when slice 1 of [chat-build-spec](../chat-build-spec.md) scaffolds the pack. Until then the pack plan is the owner text.
