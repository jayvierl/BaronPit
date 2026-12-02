/**
 * How the /player page obtains the profile it renders.
 *
 * - "blocking": today's original path — the render waits for lookupPlayer
 *   (a live Riot refresh when the snapshot is stale or missing). Kept for
 *   explicit refreshes (force=1), mention/ownership links, and the
 *   review=1 redirect flow, all of which must act on fresh data.
 * - "serve": a stored snapshot inside its freshness window renders as-is.
 * - "serve-refresh": a stored snapshot past its freshness window still
 *   renders immediately (stale-while-revalidate); the Riot refresh is
 *   scheduled after the response instead of blocking it.
 * - "stream": no stored snapshot exists (a first-ever lookup). The render
 *   paints the identity header from the cheap account/summoner calls and
 *   streams the full profile in behind a Suspense boundary.
 */
export type PlayerServeMode = "blocking" | "serve" | "serve-refresh" | "stream";

export function playerServeMode(input: {
  hasSnapshot: boolean;
  fresh: boolean;
  force: boolean;
  mention: boolean;
  review: boolean;
}): PlayerServeMode {
  if (input.force || input.mention) return "blocking";
  if (!input.hasSnapshot) return input.review ? "blocking" : "stream";
  return input.fresh ? "serve" : "serve-refresh";
}
