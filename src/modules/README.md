# Extension modules

Product packs hang off Starforge Core via **`defineStarforgeModule`** manifests (SF-141).
**Tiers:** a product pack that depends only on Core is base (Media). A product pack that `requires` another module is advanced (Forms, Rich editor, Email Manager, Payments, Profiles, Maps, Events, Subscriptions, Social, Marketplace, Ads, Onboarding). Site packs stay site. Hero does not live in this folder. Manifest `layer` is the boot tag and is not retagged here. See [sf-architecture](../../.cursor/rules/sf-architecture.mdc).
Core hosts extension points; packs contribute metadata + lazy import pointers. Codegen
writes `src/generated/module-registry.ts` — Core may import `@/generated/*` only, not
`@/modules/**` internals.

## Layout

```
src/modules/<id>/
  manifest.ts     # defineStarforgeModule({...}) — codegen reads this eagerly
  messages/       # optional <locale>.json UI chrome (i18n P3) — see MESSAGES.md
  …               # public/, admin/, server/, api.ts as the pack grows
```

**i18n:** Module UI strings register via `i18n.namespaces` + `messages/<locale>.json`.
Core merges enabled packs at request time. Contract for Events and later packs:
[`MESSAGES.md`](./MESSAGES.md).

Core-owned platform / builtin particle / atom rows live in
`src/core/modules/host-manifests.ts`. Packs are aggregated in `manifest-index.ts`.

## Allowlist (install / build)

Edit [`starforge.modules.json`](../../starforge.modules.json), or pick interactively:

```bash
npm run modules:wizard   # writes allowlist + syncs packages + generate
# or
npm run modules:sync     # align @starforge/module-* deps, then generate
npm run modules:generate # codegen only
```

| Layer | Role |
| --- | --- |
| Install / sync | `modules:sync` installs only allowlisted `@starforge/module-*` (GitHub Packages or `file:packages/…`) |
| Allowlist / generate | Which packs appear in the generated registry |
| Site Settings → Modules | On/off for installed packs (derived catalog) |

Override allowlist for one run: `SF_MODULES=platform:better-auth,page-content,... npm run modules:generate`.

Lean flavor: set `"flavor": "lean"` in `starforge.modules.json` (uses `presets.lean`). Full docs: [module-install-packages](../../docs/project-context/docs/module-install-packages.md).


## Packs in this tree

| Id | Path | Notes |
| --- | --- | --- |
| `product:forms` | `forms/` | Engine + `api.ts` door; admin UI in `forms/admin/` with generated `/admin/forms` shims; Dashboard `forms.submissions` |
| `product:rich-editor` | `rich-editor/` | Shared TipTap + sanitized HTML editor. Callers use `@/modules/rich-editor/api` and pass `MediaPicker` from `@/modules/media/api`. |
| `product:lexical-editor` | `lexical-editor/` | Optional Lexical pack (legacy JSON / opt-in fields) |
| `form` | `form/` | Form particle (dynamic import when allowlisted) |
| `product:email-manager` | `email-manager/` | Rules/templates + send log + Dashboard `email.sent` |
| `product:events` | `events/` | Events + venues + registration + particles |
| `product:profiles` | `profiles/` (+ `@starforge/module-profiles`) | Member persona — `/u/[handle]`, account editor, `getPersonas()`; Media/Forms stay in core |
| `product:marketplace` | `marketplace/` | Slice 4 public loop (`/marketplace` browse, create, you, detail, edit). Saves are slice 5. Plan: [marketplace-pack-plan](../../docs/project-context/docs/marketplace-pack-plan.md). Slices: [marketplace-build-spec](../../docs/project-context/docs/marketplace-build-spec.md) |
| `product:onboarding` | `onboarding/` | Slice 2 statuses and identity facts. Default off. Procedure is slice 3. Plan: [onboarding-pack-plan](../../docs/project-context/docs/onboarding-pack-plan.md). Slices: [onboarding-build-spec](../../docs/project-context/docs/onboarding-build-spec.md) |
| `product:media` | `media/` | Library + Dashboard `media.counts` stub |
| `product:consent` | `consent/` | Banner + `publicShell` bodyEnd via generated loaders |
| `product:pwa` | `pwa/` (+ `@starforge/module-pwa`) | Web App Manifest + Serwist SW (`publicShell` head/bodyEnd); opt-in; Media stays in core |
| `product:redirects` | `redirects/` | Engine, `sf_redirects`, admin CRUD + CSV, proxy hook via generated `runProxyHooks` (M3) |
| `notice-bar` | `notice-bar/` | Example extension particle |
| `product:search` / `search` | `search/` | Public `/search` + layout particle |

## Particles (builtin + optional)

| Particle | Id | Notes |
| --- | --- | --- |
| Notice bar | `notice-bar` | Extension — allowlist + Modules toggle |
| Form | `form` | Needs allowlisted `product:forms` + `form` |
| Search | `search` | Public search box → `/search` — needs allowlisted `product:search` + `search` |
| Page Content | `page-content` | Built-in (core, required) |
| Site Header | `site-header` | Built-in (core) |
| Logo / Image | `logo` | Built-in |
| Menu | `menu` | Built-in |
| Copyright | `copyright` | Built-in |
| Social | `social` | Built-in |
| Custom | `custom` | Built-in escape hatch |
| Login / Welcome | `login` | Built-in |

Place particles on the canvas at **`/admin/layouts`**. See `src/core/modules/README.md`.
