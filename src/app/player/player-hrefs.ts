import { matchSectionId, recentMatchHistory } from "@/lib/match-history";
import { playerStatsHref } from "@/lib/platforms";
import { withSearchReturn } from "@/lib/search-scopes";
import type { ChampionSort } from "@/components/player-analytics";
import { matchFilterPath } from "./older-match-page";

type MatchHistory = ReturnType<typeof recentMatchHistory>;

export interface PlayerHrefContext {
  searchReturn?: string;
  playerReturn?: string;
  discussionId: number | null;
  via?: string;
  playerKey?: string;
  match?: string;
  older?: string;
}

/**
 * The canonical profile hrefs for a loaded player: the plain lookup href,
 * the refresh href (lookup + the active history filters, so Update keeps
 * the reader's place), the history anchor and the form-strip path. Shared
 * by the page header and the profile sections so both build identical
 * hrefs from the same loaded player, whichever order they render in.
 */
export function buildPlayerHrefs(
  player: { platform: string; gameName: string; tagLine: string },
  history: MatchHistory,
  championSort: ChampionSort | undefined,
  ctx: PlayerHrefContext,
) {
  const route = new URL(withSearchReturn(playerStatsHref(player.platform, player.gameName + "#" + player.tagLine), ctx.searchReturn), "https://lookup.invalid");
  if (ctx.via === "mention" && ctx.playerKey) {
    route.searchParams.set("via", "mention");
    route.searchParams.set("playerKey", ctx.playerKey);
  }
  if (ctx.playerReturn) route.searchParams.set("fromPlayer", ctx.playerReturn);
  if (ctx.discussionId) route.searchParams.set("fromDiscussion", String(ctx.discussionId));
  const lookupHref = route.pathname + route.search;
  if (history.queue) route.searchParams.set("queue", history.queue);
  if (history.champion) route.searchParams.set("champion", history.champion);
  if (history.role) route.searchParams.set("role", history.role);
  if (history.patch) route.searchParams.set("patch", history.patch);
  if (history.result) route.searchParams.set("result", history.result);
  if (championSort) {
    route.searchParams.set("csort", championSort.key);
    route.searchParams.set("cdir", championSort.dir);
  }
  if (typeof ctx.match === "string" && matchSectionId(ctx.match)) route.searchParams.set("match", ctx.match);
  if (typeof ctx.older === "string" && /^\d{1,3}$/.test(ctx.older)) route.searchParams.set("older", ctx.older);
  const refreshHref = route.pathname + route.search;
  if (championSort) championSort.base = refreshHref;
  const historyHref = `${lookupHref}#match-history`;
  const filtered = Boolean(history.queue || history.champion || history.role || history.patch || history.result);
  // The form strip reflects the same filtered sample the history shows.
  const formPath = filtered ? matchFilterPath(lookupHref, history.queue, history.champion, history.role, history.patch, history.result)
    : ctx.match || ctx.older ? lookupHref : "";
  return { lookupHref, refreshHref, historyHref, formPath, filtered };
}
