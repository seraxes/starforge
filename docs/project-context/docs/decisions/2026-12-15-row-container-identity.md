---
kind: decision
last_verified: 2026-12-15
---
# Decision: Row containers are unique to the outline and the sections

**Date:** 2026-12-15

**Decision:** A row container is created when two or more sections share a line. Its identity is that outline plus that exact set of sections. The layout manager numbers it (`Container 1`, `rowc-<layout>-1`, then 2, 3, …). Settings stay on that container and paint only while those sections are still the line. A different set is a new container. An inheriting outline does not reuse the parent container’s id for a different set.

**Status:** accepted

**Supersedes:** —

**Constraint (one sentence an agent can follow):** Number each row container for its outline and its exact section set, and do not move its settings onto a different set.

**Consequences:**

- The layout manager can tell Container 1 from Container 2 and keep each configuration on the line it belongs to.
- Dropping or adding a section on a shared row starts the next number instead of rewriting the previous container.
- A child outline stores a container when the line is its own, or when it changed that container’s settings. The parent container stays on the parent.

**Verification:** `src/core/modules/row-container.test.ts`, `src/core/modules/row-container-persist.test.ts`, and `src/core/modules/section-outline-edit.test.ts` on `test:unit`.

**Files to update:**

- Rule: —
- Live map: [architecture-current](../architecture-current.md)
- Owner README: `src/core/modules/README.md`
