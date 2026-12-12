---
kind: decision
last_verified: 2026-12-10
---
# Decision: onboarding trainer identity (internal vs external)

**Date:** 2026-12-10

**Decision:** A PrimeOne instructor driver is our Core user with `sf_onboarding_identity_facts.trainer = true` (set from Active Drivers / person facts; Fleet may write the same flag through the Onboarding door). The betanuló / Training calendar lists only those instructors and their `sf_onboarding_trainer_slots`. An onboarding procedure event may assign either (a) an internal instructor via `instructorUserId`, which creates or links a trainer slot, or (b) an external contact via free-text `courierName` / `courierPhone` on the event only — no account, no calendar row. Do not keep a second parallel “trainer people” catalog as the source of truth for our drivers.

**Status:** accepted

**Supersedes:** Treating `sf_onboarding_trainers` (name / phone / optional `linkedUserId`) as the instructor list for the Training calendar. Free-text-only trainer on the event as the only way to name an instructor who already works for us.

**Constraint (one sentence an agent can follow):** Our trainers are identity `trainer=true` Core users; calendar slots use `instructorUserId`; external trainers stay event-local courier name/phone with no slot.

**Consequences:**

- **Truth for “oktatófutár”:** `sf_onboarding_identity_facts.trainer`. Name and email stay on the Core user; phone from identity (Profiles fallback). No copied second person row for an internal instructor.
- **Training calendar:** under Onboarding Training admin. Columns / day view = instructors with `trainer=true`. Slots are `sf_onboarding_trainer_slots` (`instructorUserId`, date, slot index 1–3, trainee, kind, status). Refuse a slot whose instructor is not flagged trainer.
- **Reports vs calendar UX:** keep **separate views** for now (not one side-by-side dashboard). Training reports (betanítási jelentések) and the trainer calendar are different screens under Training. They must **cross-link both ways** (Reports → Calendar, Calendar → Reports). A later optional dashboard (calendar + list) is allowed; it does not replace the separate views or the links. Qualifications stay with reports or a sibling Training subview — same Training area, not Fleet.
- **Event confirm — internal:** set `instructorUserId` on `sf_onboarding_events`; resolve display name/phone for mail from Core + identity; create or link one active trainer slot (`eventId` on the slot and/or `trainerSlotId` on the event). Same person who goes betanulni is the event’s `userId` / slot `traineeUserId`.
- **Event confirm — external:** leave `instructorUserId` empty; keep `courierName` / `courierPhone` (and location/address on the event). Still selectable on the person card. **No** trainer slot. External contacts do not appear under “our instructors” on the calendar.
- **External recall (optional UX):** suggest recent distinct courier name/phone pairs from events with empty `instructorUserId`. Do not require `sf_onboarding_trainers` for that.
- **`sf_onboarding_trainers`:** stop using as the internal instructor source. New work does not create a trainer-people row for a flagged driver. Linked legacy rows are display-only until a migrate/retire slice; do not write a second account for the same Core user.
- **Fleet:** may flip trainer / Clearquote / home-run through `writeOnboardingIdentityFacts`. Fleet does not own the trainee calendar or procedure events. A Fleet shift is not a ride-along seat.
- **Not `product:events`:** a ride-along / training day is not a public ticketed event.

**Verification:** This decision; Onboarding README trainer ownership; live map open note for the wire-up slice. Schema stub: event `instructorUserId` + slot `eventId` (plain text); calendar list filters `trainer=true`.

**Files to update:**

- Rule: none (stays under Onboarding / `sf-module-ownership`)
- Live map: `docs/project-context/docs/architecture-current.md`
- Owner README: `src/modules/onboarding/README.md`
- Spec: `docs/project-context/docs/onboarding-build-spec.md`
- Remaining: `docs/project-context/docs/onboarding-remaining-plan.md`
