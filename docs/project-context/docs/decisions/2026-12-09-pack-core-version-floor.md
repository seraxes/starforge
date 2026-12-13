---
kind: decision
last_verified: 2026-12-09
---

# Pack versions carry a Core floor

**Date:** 2026-12-09

**Decision:** Core and each optional pack keep their own semver. Every published pack version records the oldest `@seraxes/core` it can run on. Install and Update of that pack are legal only when the installed Core satisfies that floor. Core Update does not install or bump packs.

**Status:** accepted

**Supersedes:** The clause in [2026-12-07-modules-admin-install](./2026-12-07-modules-admin-install.md) that left “refuse a pack Update because the installed Core is older than `stable`” as a later gate. A pack Update is not refused merely because Core is older than the Core version on `stable`.

**Constraint (one sentence an agent can follow):** Do not Install or Update an optional pack unless the installed `@seraxes/core` satisfies that catalog row’s `core` range, and do not give Core and the packs one shared version or treat an npm peer as that gate.

**Consequences:**

- Core semver: a major breaks the host API, the shims, or a migration that packs built for the previous major cannot run. A minor adds host API and already-installed packs keep running. A patch adds no host API.
- Pack semver stays independent. A pack patch keeps that pack’s Core floor. A pack minor keeps the floor unless the change needs a new Core export or a new Core migration, in which case the floor rises to that Core. A pack major breaks that pack’s data or public door and still carries a floor.
- The floor is a semver range on the `module-catalog.json` row (`core`), set to the Core that pack version was built against. Example: `"^1.4.0"`. A pack patch that does not need new host API publishes the same floor as the previous pack version.
- Install and Update refuse before any allowlist write when the installed Core does not satisfy the floor. The refusal tells the admin to update Core first. Remove does not consult the floor.
- Core Update still downloads `@seraxes/core` at the `stable` version, keeps the instance allowlist, and does not take newer pack versions. Afterward, pack versions whose floor the new Core satisfies become legal. They are not installed by the Core Update.
- One shared version for Core and every pack is not the rule. An npm `peerDependency` on `@seraxes/core` is not the gate. `legacy-peer-deps` does not replace the catalog floor.
- Install and Update refuse in `planModulesApply` and `planModulesApplyBatch` before the allowlist write when the row’s `core` range is present and the installed Core does not satisfy it. A missing `core` does not refuse. Published catalog rows may still omit `core`.

**Verification:** The rule is [sf-pack-core-versions](../../../../.cursor/rules/sf-pack-core-versions.mdc). The open check is the live-map row for Settings → Modules.

**Files to update:**

- Rule: `.cursor/rules/sf-pack-core-versions.mdc`
- Live map: `docs/project-context/docs/architecture-current.md`
- Owner README: `src/core/modules/README.md`
- Reference: `docs/project-context/docs/module-install-packages.md`, `docs/project-context/docs/glossary.md`
