import type { ReactNode } from 'react'

import type { FeatureFlags, SiteSettingsData } from '@/core/settings/defaults'

import type { LayoutContainerMode, LayoutDocumentStyles, LayoutSectionStyles } from './styles'

export type {
  LayoutBreakpoints,
  LayoutContainerMode,
  LayoutDocumentStyles,
  LayoutSectionStyles,
} from './styles'

/**
 * Slot width is an integer **percent** of the row (Gantry-style block size).
 * Not Bootstrap. Resize steps are 1%; shared-row min 5% / max 95%.
 */
export const LAYOUT_GRID_COLUMNS = 100 as const

export type LayoutGridWidth = number

/**
 * Built-in section ids used by the default seed. Admins may add more —
 * any registered module (particle) may go in any section/slot.
 */
export const LAYOUT_POSITIONS = ['header', 'navigation', 'main', 'footer'] as const

export type LayoutPositionId = (typeof LAYOUT_POSITIONS)[number] | (string & {})

/** Per-slot particle config (typed Logo/Copyright/Social fields, Custom HTML/CSS/JS, …). */
export type LayoutSlotConfig = {
  html?: string
  css?: string
  /**
   * Custom JS source. Stored for later; execution is gated to developer-admins
   * (not run in this foundation slice).
   */
  js?: string
  title?: string
  [key: string]: unknown
}

/**
 * Outline inheritance mode for a section or particle relative to `document.inheritFrom`.
 * - `inherit` — live link to parent (same id); structure/config comes from parent at merge
 * - `local` — child owns the blob (no live link); also the result after **Copy**
 * Absent section on child = inherit-by-absence. Present without mode = `local` (compat).
 */
export type LayoutInheritMode = 'inherit' | 'local'

/**
 * One particle instance in a row (Gantry “particle” / module assignment).
 * `width` is percent of the row (1% steps; min 5% when shared).
 */
export type LayoutSlot = {
  id: string
  moduleId: string
  /**
   * Optional instance display name on the canvas (editable).
   * Does not change `moduleId` / particle type. Empty → catalog name.
   */
  name?: string
  /** Percent of the row (typically 5–100). Defaults to 100. */
  width: LayoutGridWidth
  enabled?: boolean
  order?: number
  /**
   * Who can see this particle (same tokens as Nav):
   * `public` | `registered` | `group:<id>`. Match ANY; omitted / empty = public.
   * Groups are the only ACL entity; SlotRenderer filters by session.
   */
  accessTags?: string[]
  /** @deprecated Prefer `accessTags`; still read for legacy single-value slots. */
  accessLevel?: string
  /** Optional public HTML `id` on the particle column wrapper. */
  htmlId?: string
  /** Optional public CSS classes on the particle column wrapper. */
  cssClass?: string
  /**
   * Optional CSS injected inside this particle’s public wrapper (every particle).
   * Distinct from Custom particle `config.css` (content stylesheet).
   */
  particleCss?: string
  /**
   * Optional JS for this particle wrapper. Editable by developer-admins;
   * execution uses the same injector path as Page Settings assets.
   */
  particleJs?: string
  config?: LayoutSlotConfig
  /**
   * Particle inherit vs local vs a source outline slot (same id, or `inheritFromSlotId`).
   * Source outline defaults to this layout’s parent. `inheritFromOutlineId` picks another layout.
   */
  inheritMode?: LayoutInheritMode
  /** Parent slot id to inherit from when different from this slot’s id. */
  inheritFromSlotId?: string
  /**
   * Layout outline to inherit or copy this particle from.
   * Empty = this outline’s parent layout.
   */
  inheritFromOutlineId?: string
}

/** Horizontal row of slots inside a section (widths should sum to ~100%). */
export type LayoutRow = {
  id: string
  order?: number
  slots: LayoutSlot[]
}

/** Vertical section on the canvas (Header, Main, Footer, …). */
export type LayoutSection = {
  id: string
  /** Display name on the canvas (editable; id stays stable). */
  label: string
  /**
   * Optional public HTML `id` on the section wrapper (for `#…` targets / atoms).
   * Distinct from the stable layout `id` (`data-sf-section`).
   */
  htmlId?: string
  /**
   * Optional space-separated CSS classes applied on the public section wrapper.
   * Does not replace the built-in `sf-layout-section` class.
   */
  cssClass?: string
  /**
   * Section owns container width (SF-34): `full` = edge-to-edge, `boxed` =
   * constrained to `--sf-container-max` (outline large-desktop breakpoint).
   * Ignored while this section shares a row container — the container owns
   * full vs boxed, and this section only contributes `width`.
   * Omitted → inherit Page Settings sections layout default (`fullwidth` → full).
   */
  containerMode?: LayoutContainerMode
  /**
   * Mosaic column span as percent (same model as particle/slot widths and Forms
   * sections): 5–100. Widths that fit on one line share a row container.
   * Omitted → full (`100`).
   */
  width?: LayoutGridWidth
  /**
   * Gantry-like Section Styles on this instance (bg + text; image/overlay later).
   * Outline-scoped via the layout document — not a fixed Navigation/Header name list.
   */
  styles?: LayoutSectionStyles
  /**
   * Structure inherit vs local relative to a source outline section (same id).
   * `inherit` = thin stub (rows ignored); merge pulls that layout’s settings and particles.
   * Absent from child doc = inherit-by-absence from this outline’s parent.
   * Present without mode = `local`.
   */
  inheritMode?: LayoutInheritMode
  /**
   * Layout outline this section inherits or copies from.
   * Empty = this outline’s parent layout.
   */
  inheritFromOutlineId?: string
  /**
   * Section Styles card inherit vs local (Layouts → Styles).
   * `inherit` / omitted when structure is inherited → use parent `styles`.
   * `local` → use this section’s `styles` bag.
   */
  stylesInheritMode?: LayoutInheritMode
  order?: number
  rows: LayoutRow[]
}

/**
 * Automatic wrapper when two or more sections share one line.
 * Id and name are unique to this outline and to these sections (`rowc-<layout>-1`, `Container 1`).
 * Owns the basic section settings (container, colors, spacing, id, classes).
 * Member sections keep their width % and do not paint their own container mode.
 */
export type LayoutRowContainer = {
  id: string
  /** Section ids on this line, in canvas order. Identity is this exact set. */
  sectionIds: string[]
  label: string
  htmlId?: string
  cssClass?: string
  containerMode?: LayoutContainerMode
  styles?: LayoutSectionStyles
}

/**
 * Canonical layout document (version 3).
 * Storage: JSON in `sf_layouts`. Seed / fallback: `default-layout.json`.
 * `styles.breakpoints`, `styles.body` (page background), and `styles.typography`
 * (title/text fonts and colors, accent and hover) are outline-scoped.
 *
 * Inheritance (skin Default shell → children):
 * - `inheritFrom` — parent outline id; merged on public load (and admin preview)
 * - `omitSectionIds` — parent section ids to drop (e.g. Offline omits navigation)
 * - Missing child section id = inherit structure from parent
 * - Child section `inheritMode: 'inherit'` = stub; `'local'` / omitted = own rows
 * - `stylesInheritMode` / slot `inheritMode` — Styles card + particle inherit
 */
export type LayoutDocument = {
  version: 3
  /** Parent outline id (usually the skin Default shell). */
  inheritFrom?: string | null
  /** Section ids from the parent to exclude after inherit. */
  omitSectionIds?: string[]
  sections: LayoutSection[]
  /**
   * Side-by-side row wrappers. One per outline per exact section set, numbered
   * in that outline. Settings stay on that container and paint only on that line.
   */
  rowContainers?: LayoutRowContainer[]
  /** Outline-scoped styles: breakpoints, page background, and type. */
  styles?: LayoutDocumentStyles
}

export type ModuleRenderContext = {
  /** Section id the slot lives in (layout “position” in the Gantry sense). */
  position: LayoutPositionId
  settings: SiteSettingsData
  slot: LayoutSlot
  /** Page body for the built-in `page-content` particle. */
  pageContent?: ReactNode
  /** Active outline id — used for content-locale keys. */
  layoutId?: string
}

/**
 * A public (or admin) route a module exposes for Nav manager “module” links.
 * Declared on the module / catalog entry; only enabled modules appear in pickers.
 */
export type ModuleNavView = {
  /** Stable key within the module (e.g. `register`, `login`). */
  key: string
  /** Admin picker label. */
  label: string
  /** Resolved path or absolute URL. */
  href: string
}

/**
 * A Starforge extension module / particle — own folder under `src/modules/`
 * (or built-in under `src/core/modules/particles/`), registered via `registerModule`.
 */
export type StarforgeModule = {
  id: string
  name: string
  description?: string
  /**
   * Built-ins (`page-content`, `site-header`, …) always render — they are not
   * gated by the site-settings Modules master toggle.
   */
  builtin?: boolean
  featureFlag?: keyof FeatureFlags
  /** Hint for palette / seeds. */
  defaultWidth?: LayoutGridWidth
  /** Optional navigable views for Nav manager module link type. */
  navViews?: ModuleNavView[]
  render: (ctx: ModuleRenderContext) => ReactNode | Promise<ReactNode>
}

/* —— Legacy shapes (still accepted on read, upgraded to v3) —— */

/** @deprecated v2 position bag */
export type LayoutModuleAssignment = {
  moduleId: string
  enabled?: boolean
  order?: number
  width?: number
  config?: LayoutSlotConfig
}

/** @deprecated v2 */
export type LayoutPosition = {
  id: LayoutPositionId
  label: string
  order?: number
  placement?: 'before' | 'after'
  content?: boolean
  modules: LayoutModuleAssignment[]
}

/** @deprecated v2 section */
export type LayoutSectionV2 = {
  id: string
  label: string
  order?: number
  content?: boolean
  positions: LayoutPosition[]
}

export type LayoutDocumentV2 = {
  version: 2
  sections: LayoutSectionV2[]
}

export type LayoutAssignmentV1 = {
  moduleId: string
  position: LayoutPositionId
  enabled?: boolean
  order?: number
}

export type LayoutDocumentV1 = {
  version: 1
  assignments: LayoutAssignmentV1[]
}

/** @deprecated Prefer LayoutSlot */
export type LayoutAssignment = LayoutModuleAssignment & { position?: LayoutPositionId }
