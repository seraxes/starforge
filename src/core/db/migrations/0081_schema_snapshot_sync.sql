-- Snapshot sync only. Ads/documents/onboarding/marketplace CREATE migrations
-- ship in 0058–0080. Social base tables were historically push-only; they ship
-- in 0110_social_base_tables (additive ALTERs 0078–0108 stay as-is). This file
-- exists so meta/0081_snapshot.json matches the TypeScript schema and
-- `drizzle-kit generate` stays empty in CI.
SELECT 1;
