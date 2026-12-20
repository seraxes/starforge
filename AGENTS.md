# Starforge — agent index

Start here. This file only points to the sources of truth.

## Where to look

- [Glossary](docs/project-context/docs/glossary.md) — Core, base module, advanced module, Hero, port, `requires`, public door.
- [Live map](docs/project-context/docs/architecture-current.md) — current architecture and open work.
- [Rules](.cursor/rules/) — always-applied Cursor rules (`sf-*.mdc`).
- [Staff bypass](.cursor/rules/sf-staff-bypass.mdc) — app admins / developers may use ownership-gated member actions anywhere.
- [Security](.cursor/rules/sf-security.mdc) — media audience, production seed refusal, distinct secrets, proxy hops, member-write rate limits.
- [Install tree ownership](.cursor/rules/sf-install-tree-ownership.mdc) — after unpack/update the install tree is `starforge`-owned; never root-own `src/`/`scripts/`/`packages/`/`public/`.
- [Build memory](.cursor/rules/sf-build-memory.mdc) — size install/modules-apply heap from free RAM (reserve + headroom); never hardcode 2048/3G.
- [Pack and core versions](.cursor/rules/sf-pack-core-versions.mdc) — own semver for Core and each pack; Install and Update require the catalog Core floor.
- [Admin stays in admin](.cursor/rules/sf-admin-stays-admin.mdc) — admin Edit stays under `/admin`; public has its own editor; shared form elements OK.
- [Admin form defaults](.cursor/rules/sf-admin-form-defaults.mdc) — new selects/options on `useActionState` forms must survive post-save reset (controlled or remount `key`).
- [Skin colors](.cursor/rules/sf-skin-colors.mdc) — public modules take color from the active skin tokens, not a palette in the pack.
- [UI design](.cursor/rules/sf-ui-design.mdc) — particle styling: class hooks on new/explicit updates only (no backfill); new color pickers only when asked.
- [Decision template](docs/project-context/docs/decision-template.md) — record an accepted boundary decision.
- [Decisions](docs/project-context/docs/decisions/) — accepted boundary decisions.
- [Definition of done](.cursor/rules/sf-definition-of-done.mdc) — lint, area tests, `check:atomic` when required.
- [Module close](.cursor/rules/sf-module-close.mdc) — finish one module, then check, commit, and push. Do not push mid-module.
- [Dev / staging workflow](docs/ops/deploy.md#dev--staging-workflow) — local first, then publish and verify on the server; staging is not a remote IDE. Reminder preference in [preferences](docs/project-context/preferences.md).

## Commands

- `npm run dev` — local app
- `npm run lint` — lint
- `npm run test:unit` — unit tests
- `npm run test:e2e` — Playwright page smoke (app must be running; seed for auth routes)
- `npm run test:e2e:ui` — Playwright UI mode for triage
- `npm run check:atomic` — pack boundary check
- `npm run check:docs` — docs link / hygiene check
- `npm run db:migrate` — apply migrations
- `npm run modules:generate` — regenerate module artifacts

## Slice protocol

- One slice per chat. Stop when that slice’s checks pass. Do not start the next slice in the same chat.
- Stay on one module until that module’s planned work is done. Then check, commit, and push. Do not push mid-module. The next module starts after that push. Rule: [sf-module-close](.cursor/rules/sf-module-close.mdc).

## Authority

- When docs disagree, the [live map](docs/project-context/docs/architecture-current.md) wins. If the live map is wrong, say so in the reply and fix it in the same change.
- A boundary change updates the matching rule, the live map, and the owner README in the same change.
- Plans and audits are history. They do not override the live map or the rules.

## Where to put things

- Accepted choices → [decisions](docs/project-context/docs/decisions/)
- Open work → [live map](docs/project-context/docs/architecture-current.md)
- A plan → its own file
- A finished plan → [docs/archive/](docs/archive/)

## Do not touch

- Generated files (`AUTO-GENERATED` headers, `src/generated`)
- [docs/archive/](docs/archive/)
- [scripts/module-boundary-allowlist.json](scripts/module-boundary-allowlist.json)

## Ask before

- Changing a boundary
- Adding a table to another pack
- Enabling a module the live map still has parked
