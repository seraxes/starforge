---
kind: reference
last_verified: 2026-11-26
---
# product:warehouse — pack plan (later)

**Status:** Superseded by `product:resources` on 2026-12-03. Do not scaffold `product:warehouse`. Live map: [architecture-current](./architecture-current.md). Decision: [2026-12-03-company-pack-ownership](./decisions/2026-12-03-company-pack-ownership.md).  
**Placement:** Advanced module (`product:warehouse`) when built. Not Core.  
**Family index:** [primeone-pack-plans](./primeone-pack-plans.md).

## Ownership (planned)

| Owns | Consumes |
| --- | --- |
| SKUs, quantity on hand, assignment to a Core user, stocktakes | **Core users** (assignment target) |
| | **Core ACL** (`admin.warehouse`) |
| | Callers such as **fleet** (clothing request may draw stock once this is on) |

**Rule of thumb:** This plan is superseded. Resources owns assignment and counted stock. Do not build a second stock pack. Phones and fuel cards stay fields on the Fleet vehicle for the first build.

## Notes

- Does not require Onboarding or Fleet. Fleet may call it later via the public door.
- Until this pack exists, clothing requests stay in Fleet with no stock draw.
- Build only when a second caller needs those rows (family build order step 10).

## Explicit non-goals

| Out | Why |
| --- | --- |
| Shop / marketplace catalog and shipping | Later `product:shop` / Marketplace |
| Payments cart for stock sales | `product:payments` when commerce needs it |
| Starting in the first Onboarding / Fleet build | Later |

## Related

- Family index: [primeone-pack-plans](./primeone-pack-plans.md)
- Fleet interim: [fleet-pack-plan](./fleet-pack-plan.md)
