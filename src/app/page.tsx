import type { Metadata } from "next";
import styles from "./home.module.css";
import { FeedRetry } from "@/components/feed-retry";
import { FeedArrivals } from "@/components/feed-arrivals";
import { FeedReadingPosition } from "@/components/feed-reading-position";
import { DailyBuild } from "@/components/editorial-builds";
import { FollowingStarter } from "@/components/following-starter";
import { hasIncomingDuoRequest } from "@/lib/duo-activity";
import { SessionRecovery } from "@/components/page-recovery";
import { Suspense } from "react";
import { CommunityObjective } from "@/components/community-objective";
import { TonightInThePit } from "@/components/tonight-in-the-pit";
import { tonightInThePit } from "@/lib/tonight-in-the-pit";
import { DailyCallHome } from "@/components/daily-call-home";
import { CommunityWelcome } from "@/components/community-welcome";
import { WardEmptyState } from "@/components/ward-mascot";
import { LobbyRally } from "@/components/lobby-rally";
import { CommunityReview } from "@/components/community-review";
import { hasUnreadReplies } from "@/lib/discussion-library";
import { PilotVisit } from "@/components/pilot-visit";
import { buildCatalog, cardItems } from "@/lib/build-catalog";
import { signInHref } from "@/lib/signin-return";
import Link from "next/link";
import { redirect } from "next/navigation";
import { HomeComposer } from "@/components/home-composer";
import { SearchNameFields } from "@/components/search-name-fields";
import { HomeDiscoveryRail } from "@/components/home-discovery-rail";
import { LookupForm } from "@/components/social-ui";
import { getCurrentUser } from "@/lib/auth";
import { publicAvatarIdentity } from "@/lib/author-identity";
import { dbAvailable } from "@/lib/db";
import { joinedRoomIds, listFeaturedRooms } from "@/lib/rooms";
import { todaysSpotlight, dailyHighlight } from "@/lib/social";
import { homeFeedHref, readFeedCursor, type HomeFeedTab } from "@/lib/feed-pagination";
import { readHomeFeedPage } from "@/lib/post-reader";
import { currentGuestKey } from "@/lib/guest-vote";
import { currentPatch, championList } from "@/lib/riot";
import { PLATFORMS } from "@/lib/platforms";
import { MatchCard } from "@/components/match-card";
import { ReviewHero } from "@/components/review-hero";
import { ChampionPortrait } from "@/components/champion-portrait";
import { PostCard } from "@/components/post-card";
import { socialRankLabel } from "@/lib/player-summary";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default async function HomePage({ searchParams }: { searchParams: Promise<{ tab?: string; before?: string; summary?: string; kind?: string }> }) {
  const [params,user] = await Promise.all([searchParams,getCurrentUser().catch(() => undefined)]);
  if (user === undefined) return <><DailyBuild day={new Date()} browse/><SessionRecovery title="Home"/></>;
  const activeTab: HomeFeedTab = params.tab === "following" ? "following" : "everyone";
  const now = new Date();
  const before = readFeedCursor(params.before, activeTab, now.getTime());
  const requestedSummary = params.summary === "tonight";
  const summaryParams = new URLSearchParams({ summary: "tonight" });
  if (activeTab === "following") summaryParams.set("tab", activeTab);
  if (before && params.before) summaryParams.set("before", params.before);
  const summaryHref = `/?${summaryParams}#tonight-in-the-pit-title`;
  if (activeTab === "following" && !user) redirect(signInHref(requestedSummary ? summaryHref : homeFeedHref(activeTab, before ? params.before : null)));
  const today = now.toISOString().slice(0, 10);
  const available = dbAvailable();
  const rooms = available ? listFeaturedRooms(user?.id).catch(() => []) : Promise.resolve([]);
  const interests = user && available ? joinedRoomIds(user.id).catch(() => []) : Promise.resolve([]);
  const guestKey = await currentGuestKey().catch(() => null);
  const pageRead = available ? readHomeFeedPage(user?.id ?? null, activeTab, before, now.getTime(), 30, guestKey).catch(error => {
    const code = typeof error?.code === "string" && /^[A-Z0-9]{5}$/.test(error.code) ? error.code : "unclassified";
    console.warn("Community feed read failed", { code });
    return null;
  }) : Promise.resolve(null);
  // Keep the actual feed in the initial HTML for readers without JavaScript.
  // The editor catalog, activity indicators and optional summary can load independently.
  const championsRead = user ? championList() : Promise.resolve([]);
  const [patch, page] = await Promise.all([currentPatch(), pageRead]);
  return (
    <div className={`home-layout ${styles.home}`}>
      {user?.pilotActive && <PilotVisit kind="social"/>}
      <div className={styles.column}>
        {activeTab === "everyone" && !before && <DailyBuild day={now} browse/>}
        <ReviewHero platforms={PLATFORMS.map(({id,label}) => ({id,label}))}/>
        <header className={styles.heading}>
          <nav className={styles.feeds} aria-label="Feed selection">
            {([
              ["everyone", "For you", "/?tab=everyone"],
              ["following", "Following", user ? "/?tab=following" : signInHref("/?tab=following")],
            ] as const).map(([value, label, href]) => activeTab === value
              ? <h1 key={value}><Link aria-current="page" href={href}>{label}</Link></h1>
              : <Link key={value} href={href}>{label}</Link>)}
          </nav>
          <Link className={styles.statsShortcut} href="/player" prefetch={false}>Player Stats</Link>
          {!user && <Link className={styles.signIn} href={signInHref(requestedSummary ? summaryHref : homeFeedHref(activeTab, before ? params.before : null))}>Sign in</Link>}
          <details className={styles.discover}>
            <summary aria-label="Discover"><span className={styles.magnifier} aria-hidden="true" /><span>Discover</span></summary>
            <div className={styles.discoverContent} id="home-discover" tabIndex={-1}>
              <form action="/search" method="get" role="search" aria-label="Community search" className={styles.search}>
                <SearchNameFields scope="all" initialQuery="" placeholder="Search players, champions or posts" required/>
                <button type="submit" aria-label="Search"><span className={styles.magnifier} aria-hidden="true" /></button>
              </form>
              <HomeDiscoveryRail asOf={now.getTime()} activeTab={activeTab} posts={page?.posts ?? []} roomsRead={rooms} interestsRead={interests} patch={patch} viewerId={user?.id ?? null}/>
            </div>
          </details>
        </header>
        <section id="home-feed" tabIndex={-1} className={styles.feed} aria-label="Conversations">
          <Suspense fallback={<p className="meta" role="status" data-pending-composer>Loading composer…</p>}>
            <HomeComposePanel user={user} patch={patch} championsRead={championsRead} initialKind={params.kind === "build" ? "build" : undefined}/>
          </Suspense>
          {user && available && <Suspense fallback={null}><HomeActivity userId={user.id}/></Suspense>}
          <HomeTimeline user={user} activeTab={activeTab} patch={patch} rooms={rooms} page={page} older={!!before}/>
        </section>
      </div>

      <div className={styles.community}>
        <details open={requestedSummary}>
          <summary>Around the community</summary>
          <nav className={styles.destinations} aria-label="Community shortcuts">
            <Link href="/questions">Match questions</Link><Link href="/rooms">Rooms</Link><Link href="/player" prefetch={false}>Player Stats</Link>
            {available && !requestedSummary && <Link href={summaryHref} prefetch={false}>Tonight in the pit</Link>}
          </nav>
          {activeTab === "everyone" && <>
            <Suspense fallback={null}><CommunityReview viewerId={user?.id ?? null}/></Suspense>
            {available && <Suspense fallback={null}><CommunityObjective viewerId={user?.id ?? null}/></Suspense>}
            {available && <Suspense fallback={null}><DailyCallHome viewerId={user?.id ?? null}/></Suspense>}
          </>}
          {available && requestedSummary && <Suspense fallback={null}>
            {tonightInThePit(user?.id ?? null, now.getTime()).catch(() => null).then(summary =>
              <TonightInThePit summary={summary} now={now.getTime()}/>)}
          </Suspense>}
          {available && <Suspense fallback={null}><HomeSpotlight today={today} viewerId={user?.id ?? null} patch={patch}/></Suspense>}
          <details className="community-lookup">
            <summary>Look up a player</summary>
            <LookupForm platforms={PLATFORMS.map(({id,label}) => ({id,label}))}/>
          </details>
          <LobbyRally />
        </details>
        {!user && <CommunityWelcome/>}
      </div>
    </div>
  );
}

async function HomeComposePanel({ user, patch, championsRead, initialKind }: {
  user: Awaited<ReturnType<typeof getCurrentUser>>;
  patch: string;
  championsRead: ReturnType<typeof championList>;
  initialKind?: "build";
}) {
  const champions = await championsRead;
  return <HomeComposer viewerId={user?.id ?? null} patch={patch} champions={champions.map(c => c.id)}
    viewerIdentity={publicAvatarIdentity(user)} initialKind={initialKind}/>;
}

async function HomeActivity({ userId }: { userId: number }) {
  const [unread, duoInvite] = await Promise.all([
    hasUnreadReplies(userId).catch(() => false),
    hasIncomingDuoRequest(userId).catch(() => false),
  ]);
  if (!unread && !duoInvite) return null;
  return <nav className={styles.activity} aria-label="New activity">
    {unread && <Link href="/activity">New replies</Link>}
    {duoInvite && <Link href="/activity?tab=duos">New duo request</Link>}
  </nav>;
}

async function HomeTimeline({ user, activeTab, patch, rooms, page, older }: {
  user: Awaited<ReturnType<typeof getCurrentUser>>;
  activeTab: HomeFeedTab;
  patch: string;
  rooms: ReturnType<typeof listFeaturedRooms>;
  page: Awaited<ReturnType<typeof readHomeFeedPage>> | null;
  older: boolean;
}) {
  const posts = page?.posts ?? null;
  const viewerIdentity = publicAvatarIdentity(user);
  function renderPost(post: NonNullable<typeof posts>[number]) {
    return <PostCard key={post.id} post={post} patch={patch} signedIn={!!user}
      viewerId={user?.id ?? null} viewerIdentity={viewerIdentity} />;
  }

  return <>
    {page && <FeedReadingPosition viewerId={user?.id ?? null}/>}
    {page && !older && <FeedArrivals key={page.asOf + activeTab} asOf={page.asOf} tab={activeTab} viewerId={user?.id ?? null}/>}
    {posts === null ? (
      <FeedRetry label="The feed is temporarily unavailable."/>
    ) : posts.length === 0 ? (
      older ? <p className="empty">You’ve reached the end of this feed.</p> :
      activeTab === "following" && user ? <FollowingStarter userId={user.id} rooms={await rooms}/> :
        <WardEmptyState text="Start the first conversation." action={<Link href="/questions/new">Ask a match question</Link>}/>
    ) : posts.map(renderPost)}
    {(older || page?.next) && <nav className={styles.pages} aria-label="Feed pages">
      {older && <Link prefetch={false} href={`${homeFeedHref(activeTab)}#home-feed`}>Back to latest posts</Link>}
      {page?.next && <Link prefetch={false} href={`${homeFeedHref(activeTab, page.next)}#home-feed`}>Older posts</Link>}
    </nav>}
  </>;
}

async function HomeSpotlight({ today, viewerId, patch }: { today: string; viewerId: number | null; patch: string }) {
  const spotlight = await todaysSpotlight(today, viewerId).catch(() => null);
  if (!spotlight) return null;
  const spotlightGame = dailyHighlight(spotlight.player, today);
  if (!spotlightGame) return null;
  const spotlightItems = await buildCatalog(patch);
  return (
    <div className="spotlight">
      <div className="spot-label">Hand of Baron · community spotlight</div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", margin: "9px 0 2px" }}>
        <ChampionPortrait compact id={spotlightGame.champion} patch={patch} size={48} />
        <div>
          <strong>{spotlight.player.gameName}#{spotlight.player.tagLine}</strong>
          <div className="meta">{socialRankLabel(spotlight.player, true)}</div>
        </div>
      </div>
      <MatchCard patch={patch} itemPatch={spotlightItems?.patch} itemDetails={spotlightItems ? cardItems(spotlightItems,spotlightGame.items) : []} data={{ platform: spotlight.player.platform, matchId: spotlightGame.matchId, riotId: `${spotlight.player.gameName}#${spotlight.player.tagLine}`, match: spotlightGame }} />
      {spotlight.ownerId && (
        <p style={{ margin: "10px 0 0", fontSize: 14.5 }}>
          <Link href={`/u/${spotlight.ownerId}`}>Verified player · {spotlight.ownerName}</Link>
        </p>
      )}
    </div>
  );
}
