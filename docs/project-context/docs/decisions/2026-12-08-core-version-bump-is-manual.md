---
kind: decision
last_verified: 2026-12-08
---

# Core version bump is manual

**Date:** 2026-12-08

**Decision:** A person bumps `package.json` when a core tree should become a live release. A push does not bump the version. CI publishes the version already in that file. Module Manager Check now reads that version from the `stable` branch. Update downloads the published `@seraxes/core` package at that version.

**Status:** accepted

**Supersedes:**

**Constraint (one sentence an agent can follow):** Do not add a push, CI job, or Check now step that increments `package.json` `version`; a live core release is a commit a person made that bumps the version, pushed to `main` so CI can publish it, with `stable` moved to that same commit before Check now can see it.

**Consequences:**

- Every push to `main` stays the same version until someone edits `package.json`. GitHub Packages keeps the tarball already published for that version. A later push does not replace it.
- Check now compares the installed `@seraxes/core` version with `stable`'s `package.json` version. It does not read `main`. It does not install.
- Update on the Core row runs only when that `stable` version is newer, and only after CI has published that version.
- First install, update, and core-update pack `@seraxes/core` at the `stable` package.json version and refuse the tarball before stop when the unpacked version differs.
- Optional module versions stay on their own package versions. This decision is the core app version only.

**Verification:** `.github/workflows/ci.yml` `core-package` runs `npm run pack:core` and does not run `npm version`. `package.json` `version` changes only in a commit that exists to cut a release.

**Files to update:**

- Rule: none
- Live map: `docs/project-context/docs/architecture-current.md`
- Owner README: `src/core/modules/README.md`
- Reference: `docs/ops/starforge-hu.md`
