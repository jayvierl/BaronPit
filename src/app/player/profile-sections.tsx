import type { ReactNode } from "react";
import Link from "next/link";
import Form from "next/form";
import { redirect } from "next/navigation";
import { MATCH_DETAIL_LIMIT, matchQueueName, matchRoleLabel, matchSectionId, recentMatchHistory } from "@/lib/match-history";
import { RATING_DESCRIPTION, RATING_VERSION } from "@/lib/match-performance";
import { LatestGames, OlderGames } from "./match-history-view";
import { ChampionSummary } from "./champion-summary";
import styles from "./history.module.css";
import profileStyles from "./profile.module.css";
import { buildPlayerAnalytics, enemyChampionRecords, formComparison, personalTierList } from "@/lib/player-analytics";
import { buildPerformanceIndex, formCurve, personalBests, ratingTrend, teammateRecords, type PoolGame } from "@/lib/performance-index";
import { buildPlayerStrengths } from "@/lib/player-strengths";
import { performancePool } from "@/lib/performance-pool";
import { DuoSynergySection, EnemyCountersSection, FormCurveSparkline, FormDeltas, PerformanceIndexCard, PersonalBestsSection, PersonalTierListSection, RatingTrendSection, RecentStrengths } from "@/components/player-insights";
import { PlayerActivity, PlayerChampionAnalytics, PlayerPerformance, PlayerPlayStyle, PlayerRoleBreakdown, type ChampionSort } from "@/components/player-analytics";
import { masteryNeedsCatalog, PlayerMastery } from "@/components/player-mastery";
import { PlayerRankHistory } from "@/components/player-rank-history";
import type { getCurrentUser } from "@/lib/auth";
import { championList, type LookupResult, type PlatformId } from "@/lib/riot";
import { latestRankedMatch } from "@/lib/match-review";
import { visibleChampionRoomSlugs } from "@/lib/rooms";
import { searchHref } from "@/lib/search-scopes";
import { playerStatsHref } from "@/lib/platforms";
import { PlayerStats } from "@/components/player-stats";
import { PlayerRail } from "@/components/player-rail";
import { RecentResults } from "@/components/player-overview";
import { RecentSummary } from "@/components/recent-summary";
import { buildRecentSummary } from "@/lib/recent-summary";
import { loadTeamForms } from "@/lib/team-form";
import { loadParticipantRanks } from "@/lib/participant-ranks";
import { currentSeason, readChampionSeason } from "@/lib/champion-season";
import { gameCount, earnedBadges } from "@/lib/pure";
import { buildPlayerHrefs } from "./player-hrefs";
import { matchFilterPath } from "./older-match-page";

/** The reader-facing sentence for a failed lookup, shared by every path. */
export function playerLookupErrorText(
  code: "not_found" | "invalid_key" | "key_unavailable" | "rate_limited" | "upstream" | "unavailable",
  ctx: { name: string; tag: string; platform: string; bareNameMiss: boolean },
) {
  return code === "not_found" && ctx.bareNameMiss ? `No saved player uses the name ${ctx.name} on ${ctx.platform.toUpperCase()}, and ${ctx.name}#${ctx.tag} doesn't exist. A first-time lookup needs the full Riot ID with its #tag — Riot offers no name-only search.`
    : code === "not_found" ? `No player named ${ctx.name}#${ctx.tag} on ${ctx.platform.toUpperCase()}. Check the spelling and the #tag.`
    : code === "key_unavailable" || code === "invalid_key" ? "Live player lookup is temporarily unavailable. Please try again later."
    : code === "rate_limited" ? "Riot is limiting lookups. Wait a moment before trying again."
    : code === "unavailable" ? "We couldn’t open saved player records. Please try again shortly."
    : "The Riot API didn't answer just now. Try again in a moment.";
}

export interface PlayerSectionsProps {
  /** A resolved lookup (cache serve, force, mention) — or, for a streamed
   * first lookup, the promise of one, awaited inside this component so the
   * page header can paint first. */
  result?: LookupResult;
  resultPromise?: Promise<LookupResult>;
  user: Awaited<ReturnType<typeof getCurrentUser>> | undefined;
  patch: string;
  platform: PlatformId;
  name: string;
  tag: string;
  input: string;
  bareNameMiss: boolean;
  discussionId: number | null;
  searchReturn?: string;
  playerReturn?: string;
  lookupForm: ReactNode;
  queue?: string;
  champion?: string;
  role?: string;
  patchFilter?: string;
  resultFilter?: string;
  csort?: string;
  cdir?: string;
  match?: string;
  older?: string;
  timeline?: string;
  review?: string;
  via?: string;
  playerKey?: string;
}

export async function PlayerSections(props: PlayerSectionsProps) {
  const result = props.result ?? (await props.resultPromise!);
  const {
    user, patch, platform, discussionId, searchReturn, playerReturn, lookupForm,
    queue, champion, role, patchFilter, resultFilter, match, older, timeline, review, via, playerKey,
  } = props;
  if (!result.ok) {
    const text = playerLookupErrorText(result.code, { name: props.name, tag: props.tag, platform, bareNameMiss: props.bareNameMiss });
    return (
      <div>
        <div className="notice warn">{discussionId ? `This match link couldn’t open the player’s history. ${text}` : text}</div>
        {lookupForm}
        <Link className={styles.searchLink} href={searchHref("players", props.input, platform, true)}>Search saved player records</Link>
      </div>
    );
  }

  const player = result.player;
  const partial = result.source === "partial";
  const snap = player.snapshot;
  const matches = player.matchHistory?.matches ?? snap.matches;
  // "Review your last game" entry: a successful lookup lands on the latest
  // completed ranked match (expanded, under the Ranked filter so it is in
  // the detailed window), not on a generic profile. With no completed ranked
  // game stored, the profile renders with an explicit notice instead.
  const reviewRequested = review === "1";
  if (reviewRequested) {
    const target = latestRankedMatch(matches);
    const targetId = target ? matchSectionId(target.matchId) : undefined;
    if (target && targetId) {
      const href = new URL(playerStatsHref(player.platform, `${player.gameName}#${player.tagLine}`), "https://review.invalid");
      href.searchParams.set("queue", "ranked");
      href.searchParams.set("match", target.matchId);
      href.hash = targetId;
      redirect(href.pathname + href.search + href.hash);
    }
  }
  const analytics = buildPlayerAnalytics(matches, undefined, { excludeEarlySurrenders: true });
  const recentSummary = buildRecentSummary(matches);
  const incompleteHistory = partial || player.matchHistory?.complete === false;
  const [roomSlugs, masteryCatalog] = await Promise.all([
    visibleChampionRoomSlugs(analytics.champions.map(entry => entry.id)).catch(() => []),
    masteryNeedsCatalog(player.championMastery) ? championList() : [],
  ]);
  const publicRooms = new Set(roomSlugs);
  const canOpenMatchContext = !partial && user !== undefined;
  const badges = earnedBadges(snap);
  const history = recentMatchHistory(matches, queue, champion, role, patchFilter, resultFilter);
  const publicSample = gameCount(history.sampleSize, "public");
  const latest = history.matches.slice(0, MATCH_DETAIL_LIMIT);
  // Team form covers exactly the rows that can render a scoreboard: the
  // detailed window plus the anchored older match, if any. Stored data
  // only — any failure simply hides the figures.
  const teamFormTargets = [...latest, ...history.matches.filter(entry => entry.matchId === match && !latest.includes(entry))];
  const [teamForms, seasonRanked, participantRanks] = await Promise.all([
    loadTeamForms(teamFormTargets, player.platform, matches).catch(() => new Map()),
    readChampionSeason(player.puuid, currentSeason()).catch(() => null),
    // Scoreboard ranks come from the same stored-only evidence as team form:
    // participants who have themselves been looked up, observed nearest the
    // match date. Any failure simply leaves the board rank-free.
    loadParticipantRanks(teamFormTargets, player.platform, player.puuid).catch(() => new Map()),
  ]);
  const filtered = Boolean(history.queue || history.champion || history.role || history.patch || history.result);
  const championSort: ChampionSort | undefined = props.csort || props.cdir ? {
    key: (["games", "winrate", "kda", "cs", "rating", "damage"] as const).find(key => key === props.csort) ?? "games",
    dir: props.cdir === "asc" ? "asc" : "desc",
    base: "",
  } : undefined;
  const { lookupHref, historyHref, formPath } = buildPlayerHrefs(player, history, championSort, {
    searchReturn, playerReturn, discussionId, via, playerKey, match, older,
  });

  // Match history establishes shared games only. Older snapshots have names without tags.
  const mateCounts = new Map<string, number>();
  for (const game of snap.matches.slice(0, 3)) {
    if (game.queueId === 0) continue;
    const teammates = new Set((game.teammates ?? []).filter(t => t.name && t.tag).map(t => `${t.name}#${t.tag}`));
    for (const id of teammates) mateCounts.set(id, (mateCounts.get(id) ?? 0) + 1);
  }
  const frequent = [...mateCounts].filter(([, games]) => games >= 2);
  // Retention layer: the index and form curve stay on the last-20 window.
  // The percentile pool is a cached sample of other stored snapshots; any
  // failure simply hides the index — bests and duo records are computed from
  // this player alone.
  const insightWindow = matches.slice(0, 20);
  const pool: PoolGame[] = await performancePool(user?.id ?? null).catch(() => []);
  const performanceIndex = buildPerformanceIndex(insightWindow, pool);
  // Records and duo synergy run over the full stored sample (recent + older,
  // up to 100 games) and are labelled with that sample wherever they render.
  const bests = personalBests(matches);
  // Wave 3 extras run over the same full stored sample as the records and
  // duo sections, and carry that sample in their labels.
  const counters = enemyChampionRecords(matches);
  const tierList = personalTierList(matches);
  const trend = ratingTrend(matches);
  const form = formCurve(insightWindow);
  const duoPartners = teammateRecords(matches).filter(record => record.games >= 2);
  const identifiedGames = matches.filter(entry => (entry.teammates ?? []).some(mate => mate.name && mate.tag)).length;
  const comparison = formComparison(matches);
  return (
    <>
      {reviewRequested && (
        <div className="notice" role="status">
          No completed ranked match in the stored games for {player.gameName}#{player.tagLine} yet — showing the full profile instead.
          {partial || result.source === "stale"
            ? " This record couldn’t be fully refreshed from Riot; use Update below to try again."
            : " Use Update below to check Riot for newer games."}
        </div>
      )}
      <div id="summary" className={profileStyles.anchor}>
        <PlayerStats player={player} source={result.source} variant="profile" />
        <RecentStrengths summary={buildPlayerStrengths(matches)} />
        <RecentResults matches={history.matches} historyPath={formPath} partial={partial} />
      </div>
      <div className={profileStyles.layout}>
      <PlayerRail analytics={analytics} partial={incompleteHistory} className={profileStyles.railCell} />
      <section className={`${styles.history} ${profileStyles.historyCell}`} aria-labelledby="match-history">
        {recentSummary && <RecentSummary summary={recentSummary} patch={patch} />}
        <div className={styles.historyHeader}>
          <h2 id="match-history" className={styles.heading}>Match history</h2>
          {history.sampleSize > 0 && <nav aria-label="Quick queue filters" className={styles.quickFilters}>
            {[["", "All"], ["ranked", "Ranked"]].map(([q, label]) => (
              <Link key={label} href={matchFilterPath(lookupHref, q, history.champion, history.role, history.patch, history.result) + "#match-history"}
                aria-current={history.queue === q ? "page" : undefined} prefetch={false}>{label}</Link>
            ))}
          </nav>}
          {history.sampleSize > 0 && <details className={styles.filterDisclosure} open={filtered || undefined}>
            <summary>Filters</summary>
              <Form action="/player#match-history" className={styles.filters} key={JSON.stringify([platform, player.gameName, player.tagLine, history.queue, history.champion, history.role, history.patch, history.result])}>
                <input type="hidden" name="platform" value={platform}/>
                <input type="hidden" name="riotId" value={player.gameName + "#" + player.tagLine}/>
                {via === "mention" && playerKey && <>
                  <input type="hidden" name="via" value="mention"/><input type="hidden" name="playerKey" value={playerKey}/>
                </>}
                {searchReturn && <input type="hidden" name="from" value={searchReturn}/>}
                {playerReturn && <input type="hidden" name="fromPlayer" value={playerReturn}/>}
                {discussionId && <><input type="hidden" name="fromDiscussion" value={String(discussionId)}/><input type="hidden" name="match" value={match}/></>}
                <label>Queue<select name="queue" defaultValue={history.queue}>
                  <option value="">All supported queues</option>
                  <option value="ranked">{matchQueueName("ranked")}</option>
                  {history.queue && history.queue !== "ranked" && !history.queues.includes(history.queue) && <option value={history.queue}>Outside this sample</option>}
                  {history.queues.map(q => <option key={q} value={q}>{matchQueueName(q)}</option>)}
                </select></label>
                <label>Champion<select name="champion" defaultValue={history.champion}>
                  <option value="">All champions</option>
                  {history.champion && !history.champions.includes(history.champion) && <option value={history.champion}>Outside this sample</option>}
                  {history.champions.map(c => <option key={c} value={c}>{c}</option>)}
                </select></label>
                <label>Role<select name="role" defaultValue={history.role}>
                  <option value="">All roles</option>
                  {history.role && !(history.roles as readonly string[]).includes(history.role) && <option value={history.role}>{matchRoleLabel(history.role)} · outside this sample</option>}
                  {history.roles.map(r => <option key={r} value={r}>{matchRoleLabel(r)}</option>)}
                </select></label>
                <label>Patch<select name="patch" defaultValue={history.patch}>
                  <option value="">All patches</option>
                  {history.patch && !history.patches.includes(history.patch) && <option value={history.patch}>Outside this sample</option>}
                  {history.patches.map(p => <option key={p} value={p}>{p}</option>)}
                </select></label>
                <label>Result<select name="result" defaultValue={history.result}>
                  <option value="">All results</option>
                  <option value="win">Wins</option>
                  <option value="loss">Losses</option>
                </select></label>
                <button className="btn secondary small">Apply</button>
              </Form>
          </details>}
        </div>
        {history.sampleSize > 0 && <p className={styles.result} aria-live="polite">
          {history.winRate === null ? `No matching games among the ${incompleteHistory ? "available" : "latest"} ${publicSample}` : <>
            {filtered ? `${history.matches.length} of ${publicSample}` : incompleteHistory ? `${publicSample} available` : `Latest ${publicSample}`}
            {" · "}{history.wins}W–{history.losses}L · {history.winRate}% win rate
          </>}
          {history.excluded > 0 && <> · {history.excluded} remake or early surrender {history.excluded === 1 ? "game" : "games"} not counted</>}
          {history.patch && history.missingPatch > 0 && <> · {history.missingPatch} {history.missingPatch === 1 ? "game" : "games"} in this sample {history.missingPatch === 1 ? "has" : "have"} no patch recorded and {history.missingPatch === 1 ? "is" : "are"} not shown</>}
          {filtered && <Link href={historyHref} className={styles.reset}>Clear filters</Link>}
        </p>}
        {history.sampleSize === 0 && !discussionId && <p className="meta">{partial ? "Riot couldn’t provide recent public games for this lookup." : "No recent public games in this lookup."}</p>}
        {latest.length > 0 && (
          <LatestGames matches={latest} patch={patch} platform={player.platform} riotId={`${player.gameName}#${player.tagLine}`}
            persisted={canOpenMatchContext} lookupHref={lookupHref} teamForms={teamForms} participantRanks={participantRanks}
            queueFilter={history.queue} championFilter={history.champion} roleFilter={history.role} patchFilter={history.patch} resultFilter={history.result} rawMatch={match} showTimeline={timeline === "objectives" || timeline === "moments"} timelineMode={timeline === "moments" ? "moments" : "objectives"}/>
        )}
        <OlderGames matches={history.matches} patch={patch} platform={player.platform} riotId={`${player.gameName}#${player.tagLine}`} persisted={canOpenMatchContext} lookupHref={lookupHref}
          teamForms={teamForms} participantRanks={participantRanks}
          rawPage={older} rawMatch={match} showTimeline={timeline === "objectives" || timeline === "moments"} timelineMode={timeline === "moments" ? "moments" : "objectives"} queueFilter={history.queue} championFilter={history.champion} roleFilter={history.role} patchFilter={history.patch} resultFilter={history.result}/>

        {history.sampleSize > 0 && <details className={styles.ratingGuide}>
          <summary>How match ratings work</summary>
          <p>Baron Match Rating v{RATING_VERSION} · {RATING_DESCRIPTION}</p>
          <p>Remakes, early surrenders and games with insufficient evidence are unrated.</p>
        </details>}
      </section>
      <ChampionSummary analytics={analytics} patch={patch} partial={incompleteHistory} championsHref={`${lookupHref}#player-champions`} className={profileStyles.summaryCell} />
      </div>

      <details className={profileStyles.disclosure}>
        <summary>Insights</summary>
        {performanceIndex
          ? <PerformanceIndexCard index={performanceIndex} bests={bests} bestBaseHref={lookupHref} partial={partial} bestsSampleGames={matches.length} />
          : <PersonalBestsSection bests={bests} bestBaseHref={lookupHref} partial={partial} sampleGames={matches.length} />}
        {form && <FormCurveSparkline form={form} />}
        <FormDeltas comparison={comparison} />
        <PlayerRoleBreakdown analytics={analytics} partial={incompleteHistory} />
        <PlayerPerformance analytics={analytics} partial={incompleteHistory} />
        <PlayerActivity analytics={analytics} partial={incompleteHistory} />
        <DuoSynergySection partners={duoPartners} identifiedGames={identifiedGames} sampleGames={matches.length} />
        <EnemyCountersSection counters={counters} />
        <PersonalTierListSection tier={tierList} />
        {trend && <RatingTrendSection trend={trend} />}
        {badges.length > 0 && <p className="meta">{badges.join(" · ")}</p>}
        {frequent.length > 0 && <p className="meta">Also on the same team recently · {frequent.map(([n, games]) => `${n} (${games} games)`).join(", ")}</p>}
      </details>
      <details className={profileStyles.disclosure}>
        <summary>Champions and roles</summary>
        <div id="player-champions" className={profileStyles.anchor}>
          <PlayerChampionAnalytics analytics={analytics} partial={incompleteHistory} patch={patch} visibleRooms={publicRooms} sort={championSort} seasonRanked={seasonRanked}/>
          <PlayerPlayStyle analytics={analytics} partial={incompleteHistory}/>
        </div>
      </details>
      <details className={profileStyles.disclosure}>
        <summary>Champion mastery</summary>
        <div id="player-mastery" className={profileStyles.anchor}>
          <PlayerMastery mastery={player.championMastery} patch={patch} champions={masteryCatalog}/>
        </div>
      </details>
      <details className={profileStyles.disclosure}>
        <summary>Rank history</summary>
        <div id="rank-history" className={profileStyles.anchor}>
          <PlayerRankHistory puuid={player.puuid} platform={platform}/>
        </div>
      </details>
    </>
  );
}
