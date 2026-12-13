/**
 * Where the later staged pack-apply slice runs `db:migrate`.
 *
 * Proof: `src/core/db` refuses `pool.connect` while `NEXT_PHASE` is
 * `phase-production-build`. The public locale layout is force-dynamic and
 * `generateStaticParams` returns locale codes only. `GET /api/health` is
 * force-dynamic, so Next does not call it during the build. `sitemap.ts`
 * is a metadata route Next would otherwise prerender (and that handler
 * reads the database); it is force-dynamic so the prerender bails before
 * the handler. A production build with the guard generated its pages and
 * did not hit the refusal, so `npm run build` does not open a connection.
 *
 * Pack migrate stays in the stopped window after the build, the same order
 * as Core update. Do not move it in front of the build.
 */
export const PACK_APPLY_MIGRATE_WINDOW = 'after-build-stopped' as const

export type PackApplyMigrateWindow = typeof PACK_APPLY_MIGRATE_WINDOW
