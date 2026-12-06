---
kind: decision
last_verified: 2026-12-06
---
# Decision: installer requires a live domain

**Date:** 2026-12-06

**Status:** accepted

**Decision:** The Linux installer runs only when Node, Postgres, Redis, the nginx site, and the domain are already in place. The domain answers on HTTPS and nginx already proxies it to `127.0.0.1:3000`. The terminal installer and `bootstrap.sh --browser` both assume that. Opening the installer on a server whose domain is not live is a later upgrade.

**Constraint (one sentence an agent can follow):** Do not add a path that starts the installer, or opens the browser installer, on a server that does not already have Node, Postgres, Redis, an nginx site, and a live domain.

**Consequences:** The operator opens `https://the-domain` for the browser installer. The script still checks versions and stops when one is missing. It does not install those services and it does not create the domain.

**Files to update:**

- Rule: none — ops precondition, recorded here
- Live map: `docs/project-context/docs/architecture-current.md`
- Owner README: `INSTALL.md`, `docs/ops/linux-install-plan.md`, `docs/ops/browser-installer-plan.md`
