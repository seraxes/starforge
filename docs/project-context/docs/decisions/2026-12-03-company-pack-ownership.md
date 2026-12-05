---
kind: decision
last_verified: 2026-12-03
---
# Decision: company-pack ownership (support, resources, inspection)

**Date:** 2026-12-03

**Decision:** Faults, damage, work reports, delay reports, shift-change requests, and workwear requests belong to `product:support`. Who-holds-what and counted stock belong to `product:resources`, which replaces `product:warehouse`. Checklist templates and runs belong to `product:inspection`. Fleet keeps stations, vehicles, access, shifts, leave, holidays, rentals, and home-run claims. A pack that cannot function without another pack is one pack. These packs can each run with the others off, so they stay separate. They follow the PrimeOne wave order, beside Social polish. Social polish continues. PrimeOne is likely to go live first. These packs overlap little with Airsoft Nexus. InspecTra may still use Inspection earlier under the launch decision.

**Status:** accepted

**Supersedes:** Fleet ownership of clothing requests, damage, faults, work reports, and the dated inspection checklist. The later `product:warehouse` plan.

**Constraint (one sentence an agent can follow):** Do not scaffold Support, Resources, Inspection, or Fleet from this decision, and do not put a stock quantity, a ticket thread, or a checklist run in Fleet.

**Consequences:**

- Support, Fleet, Resources, and Inspection call each other through public doors. No hard `requires` between them. A missing pack hides that section.
- Accepting a drop calls Fleet `cancel`. Accepting a handoff calls Fleet `reassign`. Support does not write a Fleet table. Rejecting the ticket leaves the shift.
- The car phone and the fuel card stay fields on the Fleet vehicle. No PINs and no full card numbers.
- A depot is the Fleet station id when Fleet is on. When Fleet is off, Resources stores a plain depot key. There is no second station pack.
- Company home is the Coming up page. It stores nothing. Analytics stays a later page.
- Nonconformance, corrective action, suppliers, and sampling are later slices of Inspection, not a new pack.
- Do not import `#__primeone_fleet_vehicle_logs`. Routes, clock-in, and the live map stay after PrimeOne cutover until a live source exists.
- Trainer, Clearquote, and home-run stay Onboarding columns until a second courier company. Shift types are a catalog inside Fleet.
- Social polish continues (2026-12-04). PrimeOne runs beside it and is likely to go live first. Onboarding continues now. Onboarding and these packs overlap little with Airsoft Nexus. Fleet, Support, and Resources still follow the action-plan waves. PrimeOne is the low-traffic site used to find Starforge bugs.

**Verification:** [company-pack-plan](../company-pack-plan.md) and the parked PrimeOne lines on [architecture-current](../architecture-current.md).

**Files to update:**

- Rule: `.cursor/rules/sf-module-ownership.mdc`
- Live map: `docs/project-context/docs/architecture-current.md`
- Owner README: none until scaffold. Pack plans are the owner docs while the packs are parked.
