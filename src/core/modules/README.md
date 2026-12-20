# Starforge modules + Gantry-like layout manager

Follows the [Gantry 5 Layout Manager](https://docs.gantry.org/gantry5/configure/layout-manager) model:
left **Particles** palette, main canvas of **Sections**, slots with block widths as
**percent** (1% steps; min 5%). Starforge owns the flex math — **do not** pull Bootstrap.

Reference: [docs.gantry.org](https://docs.gantry.org/).

## Quick map

| Piece | Path |
| --- | --- |
| Register API | `registerModule()` in `registry.ts` |
| Install allowlist | `starforge.modules.json` + `defineStarforgeModule` manifests → `npm run modules:generate` → `src/generated/module-registry.ts` |
| Admin install | Settings → Modules lists Core (`@seraxes/core`, Update only, via `install.sh core-update`, no `modules:sync`; core unpack keeps the instance `starforge.modules.json` and `media/`, replaces `src`, `scripts`, `packages`, and `public`, and core-update reinstalls those pinned registry versions after `npm ci` without taking newer catalog versions. Host pack shims re-export the installed package (`export *`) and load newer pages or boot paths by name, so that build still succeeds on the pins. `npm run check:pack-compat` refuses a Core tree whose host shims statically need a pack path or export missing from the Core 0.1.68 pins) and the last git `stable` check. An unlocked row that stable still lists with an empty package takes its package name and a missing `core` floor from the shipped `module-catalog.json`; `modules apply` uses that same fill. The check runs daily and from Check now. A core version bump is a manual commit; a push does not increment it ([2026-12-08-core-version-bump-is-manual](../../../docs/project-context/docs/decisions/2026-12-08-core-version-bump-is-manual.md)). App admin Install / Update / Remove one optional module or particle through `/run/starforge/host.sock` → `install.sh modules apply`. That apply copies the live tree to `<install>.release` with `cp -a --reflink=auto` (not a hardlink of `node_modules`; not `media/` or `.starforge/`; `.next/cache` is seeded). Member files are not stored under `public/`, so that directory is copied. The copy does not start unless free disk can hold the live tree, the release copy, and one `.previous`. It writes the new allowlist only there, and runs `modules:sync` and `npm run build` as `starforge` at low CPU priority while the service stays up (`MemoryHigh` near 3 GB, no `MemoryMax` under the 2048 MB heap, compiler `OOMScoreAdjust` above `starforge.service` which sets `OOMScoreAdjust=-500`). After the build exits 0 it stops, migrates, rename-exchanges including the allowlist, and starts. A failed copy or build deletes `.release` and leaves the live allowlist in place. A failure after stop puts the previous tree back and starts the old service. Core update still leaves the live allowlist in place. **Install enables** the pack for admin nav and Navigation module options (no second hide switch; [2026-12-12-modules-install-enables](../../../docs/project-context/docs/decisions/2026-12-12-modules-install-enables.md)). Core and each pack update separately. A pack Install or Update is legal only when the installed Core satisfies that pack version’s `core` floor ([2026-12-09-pack-core-version-floor](../../../docs/project-context/docs/decisions/2026-12-09-pack-core-version-floor.md)); the planner refuses Install and Update before the allowlist write when a present `core` range is not satisfied, and a missing `core` does not refuse. Remove takes the package off disk when nothing left uses it. A successful Install, Update, Remove, or Core Update appends one `sf_admin_audit` row. Remove uses AdminConfirmDialog (form still posts `modulesConfirm=id`); Core Update has no typed confirm. After unpack/update the install tree is `starforge`-owned (`chown -R`; locked rule [sf-install-tree-ownership](../../../.cursor/rules/sf-install-tree-ownership.mdc), [2026-12-09-install-tree-starforge-owned](../../../docs/project-context/docs/decisions/2026-12-09-install-tree-starforge-owned.md)). The host unit is root and runs `install.sh`; that does not make the app tree root-owned. Host unit: NoNewPrivileges, ProtectSystem=strict, PrivateTmp. Failures return a fixed message and the detail goes to `/var/log/starforge/host.log`. Spec: [modules-admin-install-plan](../../../docs/project-context/docs/modules-admin-install-plan.md). Work order: [modules-admin-install-build-plan](../../../docs/project-context/docs/modules-admin-install-build-plan.md). M1–M6 in tree (`src/core/modules/modules-admin/`; daily timer unit `scripts/lib/modules-check-timer.mts`) |
| Manifest contract | `define-module.ts` + `host-manifests.ts`; packs under `src/modules/<id>/manifest.ts` |
| Particle boot | `boot.ts` (`ensureModulesRegistered`) — Core imports `@/generated` only |
| Public shell host | `PublicShellSlots` — Consent (etc.) via generated `publicShellLoaders` |
| Proxy chain | `src/proxy.ts` → generated `runProxyHooks` (Redirects hook; Core does not import the pack) |
| Module process boot | generated `runModuleBoot`, then `runHeroBoot`, in `module-registry.server.ts`. `src/instrumentation.ts` asserts env, then calls both. Pack paths stay on each manifest `boot` declaration. The default hero loader is null. |
| Built-in particles | `page-content`, `site-header`, `logo` (image/text), `menu`, `copyright`, `social`, `custom` · `particles/` |
| Example extension | `src/modules/notice-bar/` (dynamic import when allowlisted) |
| Form particle | `src/modules/form/` + engine `src/modules/forms/` · definitions `sf_forms` · submissions `sf_form_submissions` · Admin `/admin/forms` |
| Layout document (v3) | sections → rows → slots (`moduleId` + `width` %) |
| Storage | `sf_layouts` JSON · fallback `default-layout.json` |
| Base install chrome | Navigation row: Logo (`/brand/starforge-logo.svg`) + Menu (Main) + Site header with the brand hidden (locale switcher when two locales are on). `npm run starter` adds the welcome page and the Main menu item when the site is empty |
| Admin UI | `/admin/layouts` — palette + canvas. Headline power switch sets `enabled: false` and leaves the particle in place |
| Code editors | CodeMirror 6 (`CodeEditorField`) for Custom HTML/CSS/JS |
| Public render | `PublicLayoutBody` + `SlotRenderer` |
| Page surround | `.public-shell` fills `html`/`body`/`main` (100dvh); sticky footer — no nested wrapper yet |

## Document shape

```json
{
  "version": 3,
  "styles": {
    "breakpoints": {
      "largeDesktop": "75rem",
      "desktop": "60rem",
      "tablet": "48rem",
      "mobile": "30rem",
      "mobileMenu": "48rem"
    }
  },
  "sections": [
    {
      "id": "header",
      "label": "Header",
      "containerMode": "full",
      "cssClass": "dark-header",
      "rows": [
        {
          "id": "header-row-1",
          "slots": [
            {
              "id": "…",
              "moduleId": "notice-bar",
              "name": "Promo notice",
              "width": 100,
              "enabled": true,
              "accessLevel": "public"
            }
          ]
        }
      ]
    },
    {
      "id": "main",
      "label": "Main",
      "containerMode": "boxed",
      "rows": [
        {
          "id": "main-row-1",
          "slots": [
            { "id": "…", "moduleId": "page-content", "width": 100 }
          ]
        }
      ]
    }
  ]
}
```

- `section.label` — editable canvas display name (id stays stable).
- `section.containerMode` — `full` | `boxed` (edge-to-edge vs max-width container). Omitted → Page Settings sections-layout default. Ignored while the section sits in a row container.
- `section.width` — percent `5`–`100`. Widths that fit on one line share a row container. Omitted → `100`.
- `rowContainers[]` — automatic wrapper when two or more sections share a line. Each one belongs to that outline and that exact section set (`rowc-<layout>-1`, label `Container 1`). A different set is a new number. Owns container mode plus basic section settings (name, colors, spacing, HTML id, CSS classes). Members keep width % only. An inheriting outline stores a container only when the line is its own, or it changed that container’s settings.
- `section.styles` — Gantry-like Section Styles: `backgroundColor` / `textColor` (hex); `backgroundImage` / `backgroundOverlay` reserved. Applied on the public section wrapper only.
- `section.inheritMode` / `stylesInheritMode` — outline inherit vs local (`inheritFrom` parent). Absent section = inherit-by-absence. Styles inherit is **per card**, not per input.
- `section.cssClass` — space-separated classes on the public section/`footer` wrapper (plus `sf-layout-section`).
- `styles.breakpoints` — outline-scoped rem/px presets (`/admin/breakpoints`). Default outline = site global. No separate Styles mega-page.
- `slot.name` — optional instance display name on the canvas; does **not** change `moduleId`.
- `slot.inheritMode` — particle inherit vs local against parent slot id (Inheritance tab).
- `slot.accessLevel` — who can see (`public` / `registered` / `group:<id>`); same groups as Nav tags; `SlotRenderer` filters by session.

### Outline inherit / copy

| Surface | Control |
| --- | --- |
| Section cog | Inherit slide + Copy from parent |
| Particle settings | Inheritance tab (when outline has `inheritFrom`) |
| Styles cards | Inherit styles slide (whole card) |
| Page Settings | Separate axis: per-field inherit from **site global** (not outline) |

See [skin-outline-model.md](../../../docs/project-context/docs/skin-outline-model.md).

Legacy v1 / v2 upgrade on read.

## Rules

1. **Any particle → any section/slot** — no hard locks.
2. **Built-ins** (`page-content`, `site-header`, `logo`, `copyright`, `social`, `custom`) always render.
3. **Extension particles** need site-settings **Modules** on (+ optional per-module flag).
4. **Width** is an integer **percent** (1% steps; min **5%**, max **95%** when shared so the pair can sum to 100%). Starforge flex math only (no Bootstrap).
5. **Typed Core particles** (`logo`, `copyright`, `social`) store structured config JSON and render with their own components — **not** Custom HTML blobs.
6. **Custom** remains the free-form escape hatch (HTML + CSS + JS); JS is **not executed** until developer-admin ACL.
7. **No plain textareas for code** — Custom / future Styles use CodeMirror (syntax highlight + resizable panels). Monaco is an optional later upgrade for a heavier Styles IDE.

## Admin UX (this PR) — Gantry Layout Manager flow

1. **Create section** — edit **name**, **Width** (full / boxed), **Background / Text** (Section Styles), + **CSS classes** inline; drag the **⋮⋮** handle to **reorder sections** (persists `order` in JSON). Outline **Breakpoints** live at `/admin/breakpoints` (Layouts → Breakpoints).
2. **Add row** inside the section
3. **Drag** a particle from the left palette **into the row** — edit the instance **display name** (type id unchanged)
4. Drop a second beside it → **side-by-side** in one horizontal row (~50%/50%; `flex-wrap: nowrap`); **drag the divider** to resize in **1%** steps (**5%–95%**, pair sums to **100%**). Particle settings expand **inside** the cell — they never force the row to stack.
5. Layout admin page is **full width** (no narrow max-width column)
6. **Drag ⋮⋮** on a particle to **reorder** left↔right in the same row (keeps % widths) **or move** into another section’s row (both rows rebalance %)
7. Custom particle: CodeMirror HTML/CSS/JS (resizable panels — no plain code textareas)
8. Typed / Custom settings open in a **floating overlay** (does not expand the slot or push the row). Clicking off that window, Escape, or Close dismisses it. A media picker or confirm stacked on top does not. Section and row-container cogs close the same way.

### Typed Core particles

| Id | Config | Public render |
| --- | --- | --- |
| `logo` | `mediaId` / `mediaUrl`, `alt`, optional `maxWidth`/`maxHeight`, optional `linkUrl` | `<img>` or placeholder; Media id resolves via Payload |
| `copyright` | `text`, `yearMode` (`auto`\|`manual`) + `year`, optional `linkUrl`/`linkLabel` | `© {year} {text}` + optional link |
| `social` | `items[]` of `{ id, platform, url, label?, icon? }` | Nav list of links |

Custom stays available for free-form HTML — do **not** generate Logo/Copyright/Social into Custom blobs.

## Next polish (not in this PR)

| Gantry concept | Starforge next step |
| --- | --- |
| Drag particles between rows | Extend HTML5 DnD |
| **Block settings** (CSS classes, variations, tag attributes) | Per-slot settings panel (section `cssClass` + slot `name` already ship) |
| **Section settings** (boxed/fullwidth beyond classes) | More fields on `LayoutSection` |
| **Styles** | Styles admin with CodeMirror or **Monaco** |
| **Outlines** | ✅ Multiple named layout docs (`/admin/outlines`) — create / rename / duplicate / Inherit|Copy; Page Settings assigns any outline; pack seeds via Skins upload/download |
| **Menu editor** | After nav/menu depth grows |
| **Particle defaults** | Defaults store + overrides (outline section/particle inherit already ships) |
| **Custom JS execution** | Developer-admin ACL only |
| **YAML export / edit mode** | Dev-admin optional; JSON remains storage |

## Add an extension particle

1. Create `src/modules/<id>/` with a `StarforgeModule`.
2. Register from `src/modules/catalog.ts`.
3. Place it on the canvas under `/admin/layouts`.
