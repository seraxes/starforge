---
kind: plan
last_verified: 2026-12-19
---
# Events polish — parked public detail ideas

**Status:** parked. Do not build these in the current queue.  
**Owner:** `product:events`.  
**Does not move:** ASN 1.0 queue on [architecture-current](./architecture-current.md).  
**Live map:** Open work row for this park.

Public ticket / faction area cards already carry Register, Edit / Cancel, and Switch-to (`EventTicketTypes` on `/[locale]/events/[slug]`). That stays.

## Parked ideas

These come from the current Airsoft Nexus event page. They are later Events polish, after the owner unparks them.

1. **Occupancy card.** Total registered / capacity, remaining free seats, and one row per ticket / faction slot with count and a progress bar.
2. **Registration on the event page rail.** The same public event page may show occupancy plus registration in a side column, beside the description and details.
3. **Desktop stick to the screen edge.** On a wide viewport that rail may stay in view (sticky / floating at the screen edge) while the visitor scrolls the event.

## Standing until unpark

- Area-card Register stays the signup path on each ticket / faction slot.
- Header Register, waitlist, approval, paid checkout, and the registration form stay as they are.
- Public color stays on the active skin tokens. Pack layout stays in `events.css`.
- Forms still owns the registration field schema. Events does not grow a second form.

## Out of this park

- Replacing area-card Register with a single page-level form.
- Building the occupancy card or the floating rail now.
- Moving this work ahead of the ASN 1.0 queue.
