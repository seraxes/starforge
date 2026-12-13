# Core Dashboard host

Canonical admin home at `/admin`. Packs and `platform:dashboard` contribute cards via manifest `admin.dashboard[]`.

## Editable layout

- Persist enable / order / optional `sizeOverride` on `sf_site_settings.dashboard_layout`.
- Settings → Dashboard: enable/disable catalog cards + refresh interval + online window.
- `/admin` card cog (Settings manage): size, move up/down, hide — `DashboardCardOptions` + `updateDashboardLayoutCardAction`.
- Size only changes mosaic span (`sm`/`md` half column, `lg` full); it does not relocate the card. Order from layout / Move up-down is kept.
- Resolve: `resolveDashboardWidgets({ layout })` after ACL + module soft-off.
- Pinned: `attention.rail` (cannot hide / disable).
- Null layout = all catalog cards in manifest order and size (package defaults match live starforge.hu: Latest users before Sales; Email / Forms / Media trends at `md`).
- Instance layout only; personal / tenant layouts parked — [user-dashboard-layout-park](../../../docs/project-context/docs/user-dashboard-layout-park.md).
- Decision: [2026-12-09-editable-dashboard-layout](../../../docs/project-context/docs/decisions/2026-12-09-editable-dashboard-layout.md).

## Card footers

Use `DashboardCardFooter` (or SoftPlaceholder `footerHref` / `footerLabel`) for admin deep-links. Do not invent a second card chrome.

## Count-trend graph cards

Pack contributions such as `forms.trend`, `email.trend`, and `media.trend` reuse `assembleCountTrend` + `DashboardCountTrendBody` / `DashboardCharts` (sparkline + area). Soft-fail and module-off shells stay on the host. Not a custom chart builder.
