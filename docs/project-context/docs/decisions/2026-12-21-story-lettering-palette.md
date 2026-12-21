---
kind: decision
last_verified: 2026-12-21
---

# Story and reel lettering palette

**Date:** 2026-12-21

**Decision:** Story and reel lettering is content (skin law 6). The layer stores allowlisted palette ids (white, black, and a short hue set). Paint uses that list’s hex. A hex sweep must not move this palette onto `--sf-*`.

**Status:** accepted

**Supersedes:**

**Constraint (one sentence an agent can follow):** Keep story and reel lettering on content palette ids and do not retarget those colors onto skin tokens.

**Consequences:** Styles are `background` (text + fill), `stroke` (text + automatic contrast outline), and `plain` (text only). Read path maps `highlight` and `chip` to `background`, and `paper|ink|primary|accent` to the nearest palette id. New stories require a Media file and store `background` null. The column stays so old color-canvas rows still render.

**Verification:** `packages/module-social/src/stories.test.ts`

**Files to update:**

- Rule: `.cursor/rules/sf-skin-colors.mdc`
- Live map: `docs/project-context/docs/architecture-current.md`
- Owner README: `src/modules/social/README.md`
