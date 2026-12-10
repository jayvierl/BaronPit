// Riot lists matches newest first. The social snapshot uses the first 20 slots.
export const COMMUNITY_MATCH_LIMIT = 20;
export const PROFILE_MATCH_LIMIT = 25;
export const OLDER_MATCH_LIMIT = PROFILE_MATCH_LIMIT - COMMUNITY_MATCH_LIMIT;

// Older partial snapshots from the 100-ID fetch omit failed games, so the
// first five stored extras may lie outside the first 25 source positions.
export function hasBoundedOlderWindow(stored?: { historyComplete?: unknown; matchWindow?: unknown } | null) {
  return stored?.historyComplete === true || stored?.matchWindow === PROFILE_MATCH_LIMIT;
}

// Limit each source before filtering. An ineligible or malformed game must
// never bring an older, out-of-window game into an attachment or build trial.
export function storedMatchWindowSql(snapshot: "s.snapshot" | "p.snapshot") {
  const slice = (key: string, count: number) =>
    `CASE WHEN jsonb_typeof(${snapshot}->'${key}')='array' THEN jsonb_path_query_array(${snapshot}->'${key}', '$[0 to ${count - 1}]') ELSE '[]'::jsonb END`;
  const older = `CASE WHEN ${snapshot}->'historyComplete'='true'::jsonb OR ${snapshot}->'matchWindow'='${PROFILE_MATCH_LIMIT}'::jsonb
    THEN ${slice("olderMatches", OLDER_MATCH_LIMIT)} ELSE '[]'::jsonb END`;
  return `(${slice("matches", COMMUNITY_MATCH_LIMIT)} || ${older})`;
}
