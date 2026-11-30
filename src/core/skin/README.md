# Skin

Replaceable public brand. Tokens plus optional `skin.css`, and outline seeds. Not admin chrome.

## Owns

- **Color tokens** for the public site: `SkinTokens` in `types.ts`, emitted by `buildSkinRootCss` as `--sf-primary`, `--sf-primary-strong`, `--sf-secondary`, `--sf-secondary-strong`, `--sf-ink`, `--sf-muted`, `--sf-paper`, `--sf-line`, `--sf-accent`, `--sf-accent-ink` on `body.sf-skin-*`.
- Optional `skin.css` for brand-only extras. Not module layout.
- Not yet: a token for popover and full-screen window backgrounds. Until that exists, those sheets reuse a current token (stories use `--sf-ink`).

## Consumes

- Pack and Core particle stylesheets read those variables. They do not copy a skin’s hex.

Decision: [skin color tokens](../../../docs/project-context/docs/decisions/2026-11-30-skin-color-tokens.md). Layout layers: [CSS ownership](../../../docs/project-context/docs/decisions/2026-11-29-css-ownership-layers.md).
