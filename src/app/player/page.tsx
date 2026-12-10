import type { Metadata } from "next";
import { Suspense } from "react";
import { after } from "next/server";
import { PilotVisit } from "@/components/pilot-visit";
import { WinStreak } from "@/components/win-streak";
import { currentWinStreak } from "@/lib/current-win-streak";
import { Avatar } from "@/components/ui";
import Link from "next/link";
import { redirect } from "next/navigation";
import { matchSectionId, recentMatchHistory } from "@/lib/match-history";
import styles from "./history.module.css";
import profileStyles from "./profile.module.css";
import type { ChampionSort } from "@/components/player-analytics";
import { RefreshPlayer } from "@/components/refresh-player";
import { canOpenPlayerMention, mentionKey } from "@/lib/player-mentions";
import { getCurrentUser } from "@/lib/auth";
import { getCachedPlayerByRiotId, lookupPlayer, lookupPlayerIdentity, refreshPlayerSnapshot, isPlatform, PLATFORMS, currentPatch, profileIconUrl, type LookupResult, type Player, type PlayerIdentity } from "@/lib/riot";
import { q } from "@/lib/db";
import { publicRiotOwner } from "@/lib/player-insights";
import { playerStatsHref, splitRiotId, isBareRiotId } from "@/lib/platforms";
import { resolvePlayerName } from "@/lib/player-name-resolution";
import { playerServeMode } from "@/lib/player-serve";
import { playerSnapshotTiming } from "@/lib/player-summary";
import { readSearchReturn, searchHref, withSearchReturn } from "@/lib/search-scopes";
import { safeReturnTo } from "@/lib/signin-return";
import { validId } from "@/lib/ids";
import { RetryPage, SessionRecovery } from "@/components/page-recovery";
import { LinkPlayerButton, LookupForm } from "@/components/social-ui";
import { buildPlayerHrefs, type PlayerHrefContext } from "./player-hrefs";
import { PlayerSections, playerLookupErrorText } from "./profile-sections";
import { ProfileSectionsSkeleton } from "./sections-skeleton";

export const dynamic = "force-dynamic";

const PLAYER_TITLE = "Player Stats — League of Legends Ranked Stats & Match History Lookup";
const PLAYER_DESCRIPTION = "Look up any League of Legends player's ranked stats on Baron Pit: recent match history, " +
  "champion performance, match ratings and performance trends across the last 20 games.";
const PLAYER_METADATA: Metadata = {
  title: PLAYER_TITLE,
  description: PLAYER_DESCRIPTION,
  alternates: { canonical: "/player" },
  openGraph: { title: PLAYER_TITLE, description: PLAYER_DESCRIPTION },
  twitter: { title: PLAYER_TITLE, description: PLAYER_DESCRIPTION },
};

export const metadata: Metadata = PLAYER_METADATA;

interface FilterInput {
  queue?: string; champion?: string; role?: string; patchFilter?: string; resultFilter?: string;
  csort?: string; cdir?: string;
}

function sortForHref({ csort, cdir }: FilterInput): ChampionSort | undefined {
  return csort || cdir ? {
    key: (["games", "winrate", "kda", "cs", "rating", "damage"] as const).find(key => key === csort) ?? "games",
    dir: cdir === "asc" ? "asc" : "desc",
    base: "",
  } : undefined;
}

function refreshHrefFor(player: Player, filters: FilterInput, ctx: PlayerHrefContext) {
  const matches = player.matchHistory?.matches ?? player.snapshot.matches;
  const history = recentMatchHistory(matches, filters.queue, filters.champion, filters.role, filters.patchFilter, filters.resultFilter);
  return buildPlayerHrefs(player, history, sortForHref(filters), ctx).refreshHref;
}

/** The win streak joins the header once a streamed first lookup lands. */
async function StreamedStreak({ full }: { full: Promise<LookupResult> }) {
  const result = await full.catch(() => null);
  if (!result?.ok || result.source === "partial") return null;
  const streak = currentWinStreak(result.player.snapshot, result.player.fetchedAt);
  return streak ? <> · <WinStreak wins={streak} /></> : null;
}

/** The Update control joins the header once a streamed first lookup lands,
 * with the snapshot's true fetch time — never a placeholder time. */
async function StreamedRefresh({ full, filters, ctx }: { full: Promise<LookupResult>; filters: FilterInput; ctx: PlayerHrefContext }) {
  const result = await full.catch(() => null);
  if (!result?.ok) return null;
  return <RefreshPlayer href={refreshHrefFor(result.player, filters, ctx)} fetchedAt={result.player.fetchedAt} source={result.source} retryAt={result.retryAt} requested={false} />;
}

/** The link prompt joins the header once a streamed first lookup lands and
 * the record proves complete enough to link. */
async function StreamedLinkButton({ full, userId, platform }: { full: Promise<LookupResult>; userId: number; platform: string }) {
  const result = await full.catch(() => null);
  if (!result?.ok) return null;
  const linked = await q`SELECT 1 FROM wp_links WHERE user_id=${userId} AND puuid=${result.player.puuid}`.catch(() => null);
  if (!(linked?.length === 0 && result.source !== "partial")) return null;
  return <LinkPlayerButton platform={platform} gameName={result.player.gameName} tagLine={result.player.tagLine} />;
}

export default async function PlayerPage({ searchParams }: {
  searchParams: Promise<{ platform?: string; riotId?: string; name?: string; tag?: string; force?: string; match?: string; older?: string; queue?: string; champion?: string; role?: string; patch?: string; result?: string; csort?: string; cdir?: string; from?: string; fromPlayer?: string; fromDiscussion?: string; timeline?: string; via?: string; playerKey?: string; review?: string }>;
}) {
  const sp = await searchParams;
  const platform = sp.platform && isPlatform(sp.platform) ? sp.platform : "na1";
  const searchReturn = readSearchReturn(sp.from);
  const playerPath = safeReturnTo(sp.fromPlayer);
  const playerReturn = playerPath.startsWith("/player?") ? playerPath : undefined;
  const gameName = typeof sp.name === "string" ? sp.name : "";
  const input = typeof sp.riotId === "string" ? sp.riotId : typeof sp.tag === "string" ? `${gameName}#${sp.tag}` : gameName;
  const { gameName: name, tagLine: tag } = splitRiotId(input, platform);
  const previous = playerReturn ?? searchReturn;
  const searchLink = previous && <Link href={previous} className={styles.searchLink}>← {playerReturn ? "Back to previous player" : "Back to search"}</Link>;
  const discussionId = typeof sp.fromDiscussion === "string" && /^\d+$/.test(sp.fromDiscussion) && validId(Number(sp.fromDiscussion)) &&
    typeof sp.match === "string" && matchSectionId(sp.match) ? Number(sp.fromDiscussion) : null;
  const discussionLink = discussionId && <Link href={`/post/${discussionId}`} className={styles.searchLink} prefetch={false}>← Back to discussion</Link>;
  const lookupForm = <LookupForm key={JSON.stringify([input, platform])} platforms={PLATFORMS.map(({ id, label }) => ({ id, label }))}
    defaultPlatform={input || sp.platform ? platform : undefined} initialRiotId={input} searchReturn={searchReturn} playerReturn={playerReturn} />;

  const recordsUnavailable = () => <div className={profileStyles.lookup}>
    {discussionLink || searchLink}
    <h1 className="page-title">Player Stats</h1>
    <p role="status">{playerLookupErrorText("unavailable", {name, tag, platform, bareNameMiss: false})}</p>
    <RetryPage/>
    {lookupForm}
  </div>;

  // A bare game name (no '#' typed) resolves against stored players before
  // any default tag is assumed: Riot offers no name-only search, so only a
  // player Baron Pit has already stored can be opened this way. One stored
  // identity opens directly; several render a chooser; none falls through to
  // the default-tag lookup below, whose not-found state then says why. An
  // explicit Name#TAG never comes through here, and mention links keep their
  // own ownership check untouched.
  let bareNameMiss = false;
  if (isBareRiotId(input) && sp.via !== "mention") {
    const viewer = await getCurrentUser().catch(() => undefined);
    if (viewer === undefined) return <SessionRecovery title="Player Stats"/>;
    const candidates = await resolvePlayerName(platform, name, viewer?.id ?? null).catch(() => null);
    if (candidates === null) return recordsUnavailable();
    if (candidates.length === 1) {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(sp)) if (typeof value === "string") params.set(key, value);
      params.set("platform", platform);
      params.set("riotId", candidates[0].riotId);
      params.delete("name");
      params.delete("tag");
      redirect(`/player?${params}`);
    }
    if (candidates.length > 1) {
      const regionLabel = PLATFORMS.find(p => p.id === platform)?.label ?? platform.toUpperCase();
      return (
        <div className={profileStyles.lookup}>
          {discussionLink || searchLink}
          <div>
            <h1 className="page-title">Player Stats</h1>
            <p className="meta">{"More than one player uses the name " + name + " on " + regionLabel + ". Choose the full Riot ID:"}</p>
            <ul className={profileStyles.candidates}>
              {candidates.map(candidate => {
                const href = new URL(withSearchReturn(playerStatsHref(platform, candidate.riotId), searchReturn), "https://lookup.invalid");
                if (playerReturn) href.searchParams.set("fromPlayer", playerReturn);
                if (sp.review === "1") href.searchParams.set("review", "1");
                return (
                  <li key={candidate.riotId}>
                    <Link href={href.pathname + href.search} prefetch={false}>{candidate.riotId}</Link>
                    {candidate.rank && <span className="meta"> · {candidate.rank}</span>}
                  </li>
                );
              })}
            </ul>
            {lookupForm}
          </div>
        </div>
      );
    }
    bareNameMiss = true;
  }

  if (!name || !tag) {
    return (
      <div className={profileStyles.lookup}>
        {discussionLink || searchLink}
        <div>
          <h1 className="page-title">Player Stats</h1>
          <p className="meta">{input ? "Enter the game name and tag from the Riot ID. For example, Jay Lewis#NA1." : "Search by Riot ID to see rank and recent games."}</p>
          {lookupForm}
        </div>
      </div>
    );
  }

  const session = getCurrentUser().catch(() => undefined);
  const tagUnavailable = () => <div className={profileStyles.lookup}>
    <h1 className="page-title">Player tag unavailable</h1>
    <p className="meta">This player record is unavailable to view.</p>
    {lookupForm}
  </div>;
  if (sp.via === "mention") {
    const viewer = await session;
    const available = viewer !== undefined && await canOpenPlayerMention(viewer?.id ?? null, platform, name, tag, sp.playerKey).catch(() => false);
    if (!available) return tagUnavailable();
  }

  // How this view is served (see player-serve.ts): a stored snapshot renders
  // immediately, fresh or stale — a stale one's Riot refresh runs after the
  // response instead of blocking it. Only a first-ever lookup streams: the
  // identity header paints from the cheap account/summoner calls while the
  // full fetch resolves behind a Suspense boundary. force=1, mention links
  // and the review=1 redirect keep the original blocking lookup.
  const force = sp.force === "1";
  const cached = !force && sp.via !== "mention"
    ? await getCachedPlayerByRiotId(platform, name, tag).catch(() => undefined)
    : null;
  if (cached === undefined) return recordsUnavailable();
  const mode = playerServeMode({
    hasSnapshot: cached !== null,
    fresh: cached ? playerSnapshotTiming(cached.fetchedAt).fresh : false,
    force,
    mention: sp.via === "mention",
    review: sp.review === "1",
  });
  let result: LookupResult | undefined;
  let identity: PlayerIdentity | undefined;
  let full: Promise<LookupResult> | undefined;
  if (mode === "serve" || mode === "serve-refresh") {
    if (mode === "serve-refresh") {
      after(async () => {
        await refreshPlayerSnapshot(platform, name, tag).catch(() => undefined);
      });
    }
    result = { ok: true, player: cached!, fresh: false, source: "cache" };
  } else if (mode === "stream") {
    const idResult = await lookupPlayerIdentity(platform, name, tag);
    if (!idResult.ok) {
      result = idResult;
    } else {
      identity = idResult.identity;
      full = lookupPlayer(platform, name, tag, { profile: true });
      // Sections and header fragments await this promise; the catch keeps a
      // rejection from surfacing as unhandled if rendering bails early.
      full.catch(() => undefined);
    }
  } else {
    result = await lookupPlayer(platform, name, tag, { profile: true, force });
  }

  if (result && !result.ok) {
    if (result.code === "unavailable") return recordsUnavailable();
    const text = playerLookupErrorText(result.code, { name, tag, platform, bareNameMiss });
    return (
      <div className={profileStyles.lookup}>
        {discussionLink || searchLink}
        <div>
          <h1 className="page-title">Player Stats</h1>
          <div className="notice warn">{discussionId ? `This match link couldn’t open the player’s history. ${text}` : text}</div>
          {lookupForm}
          <Link className={styles.searchLink} href={searchHref("players", input, platform, true)}>Search saved player records</Link>
        </div>
      </div>
    );
  }

  const [patch, user] = await Promise.all([currentPatch(), session]);

  // The cached ID could have been reassigned while Riot refreshed the lookup.
  if (result?.ok && sp.via === "mention" && mentionKey(result.player.puuid) !== sp.playerKey) return tagUnavailable();

  const headerPlayer = result?.ok ? result.player : undefined;
  const puuid = headerPlayer?.puuid ?? identity?.puuid;
  const owner = user !== undefined && puuid
    ? await publicRiotOwner(puuid, user?.id ?? null).catch(() => null)
    : null;
  const ownerLine = owner && <p className="meta">Verified <Link href={withSearchReturn(`/u/${owner.id}`, searchReturn)}>{owner.name}<span className="sr-only">, community profile</span></Link>
    {" · "}<Link href={withSearchReturn(`/u/${owner.id}?tab=discussions`, searchReturn)} prefetch={false}>Match discussions</Link></p>;
  const filters: FilterInput = {
    queue: sp.queue, champion: sp.champion, role: sp.role, patchFilter: sp.patch, resultFilter: sp.result,
    csort: sp.csort, cdir: sp.cdir,
  };
  const hrefCtx: PlayerHrefContext = {
    searchReturn, playerReturn, discussionId, via: sp.via, playerKey: sp.playerKey, match: sp.match, older: sp.older,
  };
  const streak = headerPlayer && result?.ok && result.source !== "partial"
    ? currentWinStreak(headerPlayer.snapshot, headerPlayer.fetchedAt)
    : null;
  const sectionProps = {
    user, patch, platform, name, tag, input, bareNameMiss, discussionId, searchReturn, playerReturn, lookupForm,
    queue: sp.queue, champion: sp.champion, role: sp.role, patchFilter: sp.patch, resultFilter: sp.result,
    csort: sp.csort, cdir: sp.cdir, match: sp.match, older: sp.older, timeline: sp.timeline, review: sp.review,
    via: sp.via, playerKey: sp.playerKey,
  };

  return (
    <div className={`player-page ${profileStyles.profile}`}>
      {user?.pilotActive && <PilotVisit kind="stats" />}
      {discussionLink || searchLink || <Link className={styles.searchLink} href={searchHref("players", "", platform)}>Search for another player</Link>}
      {headerPlayer && result?.ok ? (
        <header className={profileStyles.header}>
          <div className={profileStyles.identity}>
            <div className={profileStyles.identityText}>
              <h1 className="profile-name">{headerPlayer.gameName}<span className={profileStyles.tag}>#{headerPlayer.tagLine}</span></h1>
              <p className="meta">
                {platform.toUpperCase()}{headerPlayer.summonerLevel > 0 && ` · Level ${headerPlayer.summonerLevel}`}
                {streak && <> · <WinStreak wins={streak} /></>}
              </p>
              {ownerLine}
            </div>
            <Avatar name={headerPlayer.gameName} hue={265} size={64} imageUrl={profileIconUrl(patch, headerPlayer.profileIcon)} />
          </div>
          <RefreshPlayer href={refreshHrefFor(headerPlayer, filters, hrefCtx)} fetchedAt={headerPlayer.fetchedAt} source={result.source} retryAt={result.retryAt} requested={force} />
          {user && result.source !== "partial" && (
            <PreloadedLinkButton userId={user.id} puuid={headerPlayer.puuid} platform={platform} gameName={headerPlayer.gameName} tagLine={headerPlayer.tagLine} />
          )}
        </header>
      ) : identity && full ? (
        <header className={profileStyles.header}>
          <div className={profileStyles.identity}>
            <div className={profileStyles.identityText}>
              <h1 className="profile-name">{identity.gameName}<span className={profileStyles.tag}>#{identity.tagLine}</span></h1>
              <p className="meta">
                {platform.toUpperCase()}{identity.summonerLevel > 0 && ` · Level ${identity.summonerLevel}`}
                <Suspense fallback={null}><StreamedStreak full={full} /></Suspense>
              </p>
              {ownerLine}
            </div>
            <Avatar name={identity.gameName} hue={265} size={64} imageUrl={profileIconUrl(patch, identity.profileIcon)} />
          </div>
          <Suspense fallback={<p className="meta" role="status">Loading the latest record…</p>}>
            <StreamedRefresh full={full} filters={filters} ctx={hrefCtx} />
          </Suspense>
          {user && <Suspense fallback={null}><StreamedLinkButton full={full} userId={user.id} platform={platform} /></Suspense>}
        </header>
      ) : null}
      {result?.ok
        ? <PlayerSections result={result} {...sectionProps} />
        : full
          ? <Suspense fallback={<><p className="sr-only" role="status">Loading match history and insights…</p><ProfileSectionsSkeleton /></>}>
              <PlayerSections resultPromise={full} {...sectionProps} />
            </Suspense>
          : null}
    </div>
  );
}

/** The link prompt for an already-resolved profile (stored or refreshed). */
async function PreloadedLinkButton({ userId, puuid, platform, gameName, tagLine }: {
  userId: number; puuid: string; platform: string; gameName: string; tagLine: string;
}) {
  const linked = await q`SELECT 1 FROM wp_links WHERE user_id=${userId} AND puuid=${puuid}`.catch(() => null);
  if (linked?.length !== 0) return null;
  return <LinkPlayerButton platform={platform} gameName={gameName} tagLine={tagLine} />;
}
