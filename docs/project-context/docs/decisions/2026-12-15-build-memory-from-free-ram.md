---
kind: decision
last_verified: 2026-12-15
---

# Build memory from free RAM

**Date:** 2026-12-15

**Decision:** `npm run build` and the Settings → Modules compile scope size `--max-old-space-size` and soft cgroup `MemoryHigh` from current free RAM (`MemAvailable` on Linux, else `os.freemem()`). Floor is 2048 MB. Leave-behind is 2 GiB reserve (OS + live app + sibling `tsc`) plus 1 GiB headroom. `MemoryHigh` = heap + 512 MB native overhead. No `MemoryMax` under that heap. No artificial upper cap beyond free minus leave-behind.

**Status:** accepted

**Supersedes:** The fixed `--max-old-space-size=2048` in `package.json` and compile-scope `MemoryHigh=3G` that capped builds on hosts with more free RAM and contributed to swap thrashing during modules apply.

**Constraint (one sentence an agent can follow):** Never hardcode a 2048 MB heap or 3G MemoryHigh for install/modules-apply builds; always resolve heap from free RAM minus reserve and headroom via `scripts/lib/build-memory.mts`.

**Consequences:**

- `scripts/run-install-build.mts` owns `npm run build` heap sizing.
- `compileScopeProperties` sets `MemoryHigh` from the same resolver.
- Preflight still refuses under 2 GiB free (the floor), not “exactly the heap size”.
- Larger hosts get larger heaps; small hosts stay at the 2048 MB floor.

**Verification:** `scripts/pack-apply-release.test.ts` asserts large `MemAvailable` → heap ≫ 2048 and `MemoryHigh` = heap+512; low available → floor 2048. Live: `run-install-build` logs `--max-old-space-size=` above 2048 when MemAvailable allows.

**Files to update:**

- Rule: `.cursor/rules/sf-build-memory.mdc` (globs: build/installer scripts; AGENTS index)
- Live map: `docs/project-context/docs/architecture-current.md`
- Owner: `scripts/lib/build-memory.mts`, `scripts/run-install-build.mts`
- Reference: `docs/ops/linux-install-plan.md`, `AGENTS.md`
