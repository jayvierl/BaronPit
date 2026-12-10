-- Optional operational cleanup for dormant profiles created before the 25-game
-- limit. Deploy the bounded readers/writers first. Each execution trims up to
-- 100 rows, preserving all metadata and the order returned by Riot. Run as
-- its own transaction until zero rows are trimmed and no refresh holds locks.
-- This removes stored match details; apply to existing user data only after
-- the owner approves. A normal successful player refresh also replaces them.
WITH batch AS MATERIALIZED (
  SELECT puuid FROM wp_players
  WHERE (jsonb_typeof(snapshot->'matches') = 'array' AND snapshot->'matches'->20 IS NOT NULL)
     OR (jsonb_typeof(snapshot->'olderMatches') = 'array' AND (
       snapshot->'olderMatches'->5 IS NOT NULL OR (
         snapshot->'olderMatches'->0 IS NOT NULL
         AND (snapshot->'historyComplete'='true'::jsonb OR snapshot->'matchWindow'='25'::jsonb) IS NOT TRUE)))
  ORDER BY puuid LIMIT 100 FOR UPDATE SKIP LOCKED
), trimmed AS (
  UPDATE wp_players p
  SET snapshot = p.snapshot
    || CASE WHEN jsonb_typeof(p.snapshot->'matches') = 'array'
       THEN jsonb_build_object('matches', jsonb_path_query_array(p.snapshot->'matches', '$[0 to 19]'))
       ELSE '{}'::jsonb END
    || CASE WHEN jsonb_typeof(p.snapshot->'olderMatches') = 'array'
       THEN jsonb_build_object('olderMatches', CASE
         WHEN p.snapshot->'historyComplete'='true'::jsonb OR p.snapshot->'matchWindow'='25'::jsonb
         THEN jsonb_path_query_array(p.snapshot->'olderMatches', '$[0 to 4]') ELSE '[]'::jsonb END)
       ELSE '{}'::jsonb END
  FROM batch WHERE p.puuid = batch.puuid RETURNING p.puuid
)
SELECT count(*)::int AS trimmed_profiles FROM trimmed;
