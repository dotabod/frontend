-- /streamers looks up each streamer's newest match by "userId" and updated_at. No index covers both
-- columns, so Postgres reads far more matches than it needs.
--
-- CONCURRENTLY keeps matches writable during the build, but can't run inside a transaction: run this
-- statement on its own. If a build fails it leaves an invalid index behind that IF NOT EXISTS would
-- keep, so drop it with DROP INDEX CONCURRENTLY before trying again.
create index concurrently if not exists matches_user_updated_at_idx
  on public.matches ("userId", updated_at);
