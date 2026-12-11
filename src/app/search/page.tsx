import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { publicAvatarIdentity } from "@/lib/author-identity";
import { searchAll } from "@/lib/community-search";
import { currentGuestKey } from "@/lib/guest-vote";
import { searchGameData } from "@/lib/game-search";
import { SearchGameResults } from "@/components/search-game-results";
import { SearchNameFields } from "@/components/search-name-fields";
import { currentPatch } from "@/lib/riot";
import { isPlatform, playerStatsHref, splitRiotId, PLATFORMS } from "@/lib/platforms";
import { resolvePlayerName } from "@/lib/player-name-resolution";
import { isExactRiotId, searchHref, searchScope, searchScopes, searchTerm, withSearchReturn } from "@/lib/search-scopes";
import { RankBadge } from "@/components/rank-badge";
import { MatchedName } from "@/components/matched-name";
import { Avatar } from "@/components/ui";
import { LookupForm, PostCard } from "@/components/social-ui";
import { WardEmptyState } from "@/components/ward-mascot";
import styles from "./search.module.css";

export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;
const placeholders = {
  all: "Players, champions, items or posts", league: "Champion or item name", builds: "Champion, build rationale or #tag", people: "Community name", rooms: "Room or champion name",
  posts: "Words or #tags", players: "Player name or GameName#TAG",
};
const browseSections = [
  { title: "Game data", links: [["/player", "Player Stats"], ["/champions", "Champion hubs"], ["/items", "Browse items"]] },
  { title: "Community", links: [["/builds", "Community builds"], ["/lfg", "Find a duo"], ["/rooms", "Browse rooms"], ["/questions", "Matchup Notebook"]] },
] as const;
const sectionNames = { people: "Community profile", players: "Riot player", rooms: "Room", posts: "Post", builds: "Community build", league: "Game data" };

export default async function SearchPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const term = searchTerm(params.q);
  const scope = searchScope(params.scope);
  const playersOnly = scope === "players";
  const region = typeof params.region === "string" && isPlatform(params.region) ? params.region : undefined;
  const searchReturn = searchHref(scope, term, region, true);
  const exactId = isExactRiotId(term);
  const directLookup = exactId && params.results !== "1";
  if (directLookup && region && (scope === "all" || playersOnly)) {
    const { gameName, tagLine } = splitRiotId(term, region);
    redirect(withSearchReturn(playerStatsHref(region, gameName + "#" + tagLine), searchReturn));
  }
  const searched = term.length >= 2 || (term.length === 1 && (scope === "rooms" || scope === "all" || scope === "league"));
  const wantsSocial = searched && scope !== "league";
  const wantsCatalog = searched && (scope === "all" || scope === "league") && !term.includes("#");
  const catalogRead = wantsCatalog ? searchGameData(term, scope === "league" ? 20 : 3).catch(() => null) : null;
  const viewer = wantsSocial ? await getCurrentUser().then(user => ({ user })).catch(() => null) : null;
  const user = viewer?.user ?? null;
  // A bare game name with a region chosen resolves against stored players,
  // exactly like the player page: one stored identity opens directly, while
  // several (or none) stay on the results list below.
  if (viewer && !term.includes("#") && region && (scope === "all" || playersOnly) && params.results !== "1") {
    const candidates = await resolvePlayerName(region, term, user?.id ?? null).catch(() => []);
    if (candidates.length === 1) redirect(withSearchReturn(playerStatsHref(region, candidates[0].riotId), searchReturn));
  }
  const viewerIdentity = publicAvatarIdentity(user);
  const [results, gameData] = await Promise.all([
    viewer ? currentGuestKey().catch(() => null).then(guestKey => searchAll(term, user, scope, region, guestKey)).catch(() => null) : null,
    catalogRead,
  ]);
  // An unknown tag is not a platform. Only open an unambiguous cached match automatically.
  if (directLookup && scope === "all" && !region && results) {
    const { gameName, tagLine } = splitRiotId(term, "na1");
    const normalized = (gameName + "#" + tagLine).toLowerCase();
    const candidates = results.players.filter(p => p.riotId.toLowerCase() === normalized);
    if (candidates.length === 1) redirect(withSearchReturn(playerStatsHref(candidates[0].platform, candidates[0].riotId), searchReturn));
  }
  const patch = results?.posts.length ? await currentPatch() : "";
  const noGameHits = !gameData?.champions.length && !gameData?.items.length;
  const noCommunityHits = !results?.users.length && !results?.players.length && !results?.rooms.length && !results?.posts.length;
  const unavailable = results?.unavailable ?? [];
  const communityUnavailable = wantsSocial && (!results || unavailable.length > 0);
  const communityNotice = scope !== "all" ? `${sectionNames[scope]} search is temporarily unavailable.`
    : unavailable.length === 1 ? `${sectionNames[unavailable[0]]} search is temporarily unavailable.`
    : `Community results are temporarily unavailable${unavailable.length > 1 && unavailable.length < 4
      ? ` in ${unavailable.map(section => searchScopes.find(category => category.id === section)?.label.toLowerCase()).join(", ")}` : ""}.`;
  const empty = searched && !communityUnavailable && (!wantsCatalog || gameData) && noGameHits && noCommunityHits;
  const listedHubs = new Set(gameData?.champions.filter(c => c.hasRoom).map(c => c.id));
  const roomResults = results?.rooms.filter(r => !r.championId || !listedHubs.has(r.championId)) ?? [];
  return <div className={styles.search}>
    <h1 className="page-title">Search</h1>
    <Form key={JSON.stringify([scope, term, region])} action="/search" prefetch={false} role="search">
      {scope !== "all" && <input type="hidden" name="scope" value={scope}/>}
      {!playersOnly && region && <input type="hidden" name="region" value={region}/>}
      <div className={playersOnly ? `${styles.form} ${styles.playerForm}` : styles.form}>
        {scope === "all" || scope === "people" || scope === "players"
          ? <SearchNameFields scope={scope} initialQuery={term} initialRegion={region} placeholder={placeholders[scope]}/>
          : <input type="search" name="q" enterKeyHint="search" aria-label="Search the community"
              placeholder={placeholders[scope]} defaultValue={term} maxLength={80}/>}
        <button className={styles.submit} type="submit" aria-label="Search" title="Search">
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <circle cx="10.5" cy="10.5" r="6.8"/><path d="m16 16 4.7 4.7"/>
          </svg>
          {playersOnly && <span>Search</span>}
        </button>
      </div>
    </Form>
    <nav className={styles.scopes} aria-label="Search categories">
      {searchScopes.map(item => <Link key={item.id} href={searchHref(item.id, term, region, true)} scroll={false}
        prefetch={false} aria-current={scope === item.id ? "page" : undefined}>{item.label}</Link>)}
    </nav>
    {playersOnly && !term && <p className={styles.hint}>Search by name, or choose a region and enter a full Riot ID (Name#Tag).</p>}
    {!term && (scope === "all" || scope === "league" || scope === "builds") && <nav className={styles.places} aria-label="Explore the community">
      {browseSections.map(group => <section key={group.title}>
        <h2>{group.title}</h2>
        {group.links.map(([href, label]) => <Link key={href} href={href}>
          {label}<span aria-hidden="true">→</span>
        </Link>)}
      </section>)}
    </nav>}
    {term && !searched && <p role="status" className={styles.hint}>Enter at least two characters.</p>}
    {wantsCatalog && !gameData && <p role="status" className="notice warn">The game catalog is temporarily unavailable.</p>}
    {communityUnavailable && <p className="notice warn" role="status">
      {communityNotice} <a href={searchReturn}>Try again</a>{playersOnly && <> · <Link href={withSearchReturn("/player", searchReturn)}>Look up a Riot ID</Link></>}
    </p>}
    {empty && <WardEmptyState text={`No matches for “${term}”`} status action={scope === "all"
      ? <Link href="/rooms">Browse rooms</Link>
      : playersOnly ? <Link href={withSearchReturn("/player", searchReturn)}>Look up a Riot ID</Link>
      : <Link href={searchHref("all", term, region, true)}>Search all categories</Link>}/>}
    {gameData && <SearchGameResults result={gameData} from={searchReturn}/>}
    {results && <>
      {results.users.length > 0 && <section>
        <h2 className="section">Community profiles</h2>
        {results.users.map(u => <Link key={u.id} href={withSearchReturn(`/u/${u.id}`, searchReturn)} className={styles.result}>
          <Avatar name={u.name} hue={u.hue} avatar={u.avatar} size={36}/><strong className={styles.identity}><MatchedName name={u.name} query={term}/></strong>
        </Link>)}
      </section>}
      {roomResults.length > 0 && <section>
        <h2 className="section">Rooms</h2>
        {roomResults.map(r => <Link key={r.id} href={withSearchReturn(`/rooms/${r.slug}`, searchReturn)} className={styles.result}>
          <strong className={styles.identity}>{r.name}</strong><span className="meta">{r.members === 0 ? (r.latestPost ? "No members yet" : "Be the first to join") : `${r.members} ${r.members === 1 ? "member" : "members"}`}</span>
        </Link>)}
      </section>}
      {results.players.length > 0 && <section>
        <h2 className="section">Riot players</h2>
        {results.players.map(p => <Link key={p.platform + "/" + p.riotId} className={styles.result} href={withSearchReturn(playerStatsHref(p.platform, p.riotId), searchReturn)}>
          <span className={styles.identity}><strong><MatchedName name={p.riotId.split("#")[0]} query={term}/><span className="meta">{p.riotId.includes("#") ? p.riotId.slice(p.riotId.lastIndexOf("#")) : ""}</span></strong><small>{PLATFORMS.find(region => region.id === p.platform)?.label ?? p.platform}</small></span>
          <RankBadge tier={p.tier}>{p.rank}</RankBadge>
        </Link>)}
      </section>}
      {results.posts.length > 0 && <section>
        <h2 className="section">{scope === "builds" ? "Community builds" : term.startsWith("#") ? "Posts with this tag" : "Posts"}</h2>
        {results.posts.map(p => <PostCard key={p.id} post={p} patch={patch} signedIn={Boolean(user)} viewerId={user?.id ?? null} viewerIdentity={viewerIdentity} fromSearch={searchReturn}/>)}
      </section>}
    </>}
    {searched && (scope === "all" || scope === "posts") && !term.includes("#") && (
      <p className={styles.hint}><Link className={styles.notebook} href={`/questions?${new URLSearchParams({ mode: "answered", q: term })}`}>
        Search Matchup Notebook <span aria-hidden="true">→</span>
      </Link></p>
    )}
    {scope === "all" && <details key={searchReturn} className={styles.lookup} open={Boolean(term && (communityUnavailable || (!term.startsWith("#") && term.includes("#"))))}>
      <summary>Look up a Riot ID</summary>
      <LookupForm initialRiotId={term.startsWith("#") ? "" : term} defaultPlatform={region} searchReturn={searchReturn}
        platforms={PLATFORMS.map(p => ({id:p.id,label:p.label}))}/>
    </details>}
  </div>;
}
