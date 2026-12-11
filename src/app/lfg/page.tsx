import type { Metadata } from "next";
import { APP_NAME } from "@/lib/brand";
import { isQueueGame, queueGames, queueHref, queueSeed } from "@/lib/queue-arcade";
import { arrivalConsent } from "@/lib/duo-evening";
import { SessionRecovery } from "@/components/page-recovery";
import { PilotVisit } from "@/components/pilot-visit";
import { signInHref } from "@/lib/signin-return";
import "./duo.css";
import Link from "next/link";
import Image from "next/image";
import { getCurrentUser } from "@/lib/auth";
import { duoEnabled, readDuoBoard, type DuoBoardOptions, type DuoListing, type DuoRequest } from "@/lib/duo";
import { privateDuoReadiness, type DuoReadiness } from "@/lib/duo-readiness";
import { loadDuoFit } from "@/lib/duo-fit-store";
import { readPastDuos, type PastDuo } from "@/lib/duo-activity";
import { LfgBoard, type DuoBoardFilters } from "@/components/lfg-ui";
import { RankBadge } from "@/components/rank-badge";
import { DuoGameChecks } from "@/components/duo-game-checks";
import { DuoFitForm } from "@/components/duo-fit-form";
import { pinnedDuoIds } from "@/lib/duo-shortlist";

export const dynamic = "force-dynamic";
type BoardState =
  | { status: "guest" | "error" }
  | { status: "paused"; readiness?: DuoReadiness }
  | { status: "ineligible"; asOf: number; earlierRequests?: DuoRequest[]; readiness: Extract<DuoReadiness,{ready:false}> }
  | { status: "ready"; riotId: string; rankedPilot: boolean; listings: DuoListing[]; requests: DuoRequest[]; hasMore: boolean; asOf: number };

async function loadBoard(userId: number | undefined, onlyFit: boolean, options: DuoBoardOptions): Promise<BoardState> {
  const enabled = duoEnabled();
  if (!userId) return { status: enabled ? "guest" : "paused" };
  try {
    const readiness = await privateDuoReadiness(userId);
    if (!enabled) return { status: "paused", readiness };
    const asOf = Date.now();
    if (!readiness.ready) return {
      status: "ineligible", readiness, asOf,
      ...(readiness.regionOutsidePilot ? { earlierRequests: (await readDuoBoard(userId)).requests } : {}),
    };
    return { status: "ready", riotId: readiness.riotId, rankedPilot: readiness.rankedPilot, asOf, ...(await readDuoBoard(userId, onlyFit, asOf, options)) };
  } catch {
    return { status: "error" };
  }
}

type LfgQuery = Partial<Record<"game" | "day" | "practice" | "view" | "role" | "champ" | "sort" | "page", string | string[]>>;

export async function generateMetadata({ searchParams }: { searchParams: Promise<LfgQuery> }): Promise<Metadata> {
  const { game, day, practice } = await searchParams;
  if (!isQueueGame(game)) return {};
  const seed = queueSeed(day, practice);
  const title = queueGames[game].name + " · " + (seed.startsWith("practice-") ? "Practice round" : seed + " UTC");
  const description = queueGames[game].intro;
  const image = { url: "/baron-hero.png", alt: APP_NAME + " queue game challenge" };
  return { title, description, openGraph: { title, description, url: queueHref(game, seed), images: [image] },
    twitter: { card: "summary", title, description, images: [image] } };
}

export default async function LfgPage({ searchParams }: { searchParams: Promise<LfgQuery> }) {
  const query = await searchParams;
  if (query.game === "arcade") {
    const { QueueArcadeIndex } = await import("@/components/queue-arcade-index");
    return <><Link className="meta" href="/lfg">← Find a duo</Link><QueueArcadeIndex/></>;
  }
  if (isQueueGame(query.game)) {
    const { QueueGameShell } = await import("@/components/queue-game-shell");
    return <><nav className="queue-nav meta" aria-label="Game navigation"><Link href="/lfg?game=arcade">← Queue games</Link>
      <Link href="/lfg">Find a duo</Link></nav><QueueGameShell game={query.game} seed={queueSeed(query.day, query.practice)}/></>;
  }
  const viewer = await getCurrentUser().catch(() => undefined);
  if (viewer === undefined) return <><SessionRecovery title="Find a duo"/><Link href="/lfg?game=arcade">Browse queue games</Link></>;
  const onlyFit = query.view !== "all";
  const filters: DuoBoardFilters = {
    role: typeof query.role === "string" ? query.role : "",
    champ: typeof query.champ === "string" ? query.champ.trim().slice(0, 30) : "",
    sort: query.sort === "soon" ? "soon" : "new",
    page: typeof query.page === "string" && /^\d{1,6}$/.test(query.page) ? Number(query.page) : 0,
  };
  const boardOptions: DuoBoardOptions = {
    role: filters.role || null,
    champ: filters.champ || null,
    sort: filters.sort,
    page: filters.page,
  };
  const boardHref = onlyFit ? "/lfg" : "/lfg?view=all";
  const [state, stored, measuring] = await Promise.all([
    loadBoard(viewer?.id, onlyFit, boardOptions),
    viewer ? loadDuoFit(viewer.id).catch(() => undefined) : null,
    viewer && onlyFit && duoEnabled() ? arrivalConsent(viewer.id,true).catch(() => false) : false,
  ]);
  const pastDuos: PastDuo[] = state.status === "ready" && viewer
    ? await readPastDuos(viewer.id).catch(() => [])
    : [];
  const fit = stored ?? null;
  const readiness = state.status === "paused" || state.status === "ineligible" ? state.readiness : undefined;
  const requests = state.status === "ready" ? state.requests : state.status === "ineligible" ? state.earlierRequests ?? [] : [];
  const pins = viewer ? await pinnedDuoIds(viewer.id, requests.flatMap(request => request.socialProfileId ?? [])).catch(() => null) : null;
  return (
    <div className="duo-page">
      {measuring && fit && state.status === "ready" && <PilotVisit kind="duo-board"/>}
      <header className="duo-intro">
        <div>
          <h1 className="page-title">Find a duo</h1>
          {state.status === "paused" ? <details className="duo-availability">
            <summary>Verified duo matching is coming</summary>
            <p>Listings open after Riot account verification and safety coverage are ready. You can save your private preferences now.</p>
            <Link href="#duo-plan">Set duo preferences</Link>
          </details> : <p>Find a lane partner for the hours you actually play.</p>}
          {viewer && <Link className="meta" href="/playbook?tab=duos" prefetch={false}>Your Duo shortlist</Link>}
        </div>
        <Image unoptimized src="/baron-duo.webp" width={112} height={84} alt="" />
      </header>
      <p className="meta"><strong>Queue games</strong> · <Link href="/lfg?game=signal-sweep" prefetch={false}>Play Signal Sweep with your duo</Link> · <Link href="/lfg?game=arcade" prefetch={false}>Browse all queue games →</Link></p>
      {state.status === "guest" && (
        <p><Link href={signInHref(boardHref)} className="btn">Sign in to find a duo</Link></p>
      )}
      {readiness && !readiness.ready && (
        <aside className="duo-status">
          <h2>{readiness.title}</h2>
          <p>{readiness.detail}</p>
          {readiness.availableAt && <p>Check again after <time dateTime={readiness.availableAt}>{new Date(readiness.availableAt).toUTCString()}</time>.</p>}
          {readiness.href && <Link href={readiness.href}>{readiness.action}</Link>}
        </aside>
      )}
      {state.status === "ineligible" && !!state.earlierRequests?.length && (
        <LfgBoard requestsOnly listings={[]} requests={state.earlierRequests} fit={fit} onlyFit={false} asOf={state.asOf} pinnedIds={pins}/>
      )}
      {state.status === "ready" && (
        <>
          <p>Matching as <strong>{state.riotId}</strong> · NA · <Link href="/me">Manage Riot accounts</Link></p>
          <p className="meta">Choose an hour of Ranked Solo/Duo or Normal Draft on NA. Ranked listings match compatible Solo/Duo placements from Iron through Emerald. League confirms final queue eligibility.</p>
          {!!pastDuos.length && (
            <section aria-labelledby="past-duos-title">
              <h2 id="past-duos-title">Past duos</h2>
              <p className="meta">Players you actually shared a game with in the last 30 days.</p>
              {pastDuos.map(duo => (
                <article className="card duo-past" key={duo.requestId}>
                  <p>
                    {duo.riotId ? <strong>{duo.riotId}</strong> : <strong>Duo partner</strong>}
                    {" · "}<RankBadge tier={duo.rankTier}>{duo.rank}</RankBadge>
                    {duo.matchedAt && <span className="meta"> · Matched {new Date(duo.matchedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>}
                  </p>
                  {duo.requeue && <p className="meta">{duo.requeue === "mutual"
                    ? "Both of you want another game."
                    : duo.requeue === "waiting"
                      ? "You’d queue again — your choice stays private until you both opt in."
                      : "You can opt in to queue together again from your duo requests."}</p>}
                  {duo.openListingId !== null && (
                    <p><Link href={`/lfg?view=all#duo-listing-${duo.openListingId}`} prefetch={false}>They have an open listing</Link></p>
                  )}
                </article>
              ))}
            </section>
          )}
          <LfgBoard listings={state.listings} requests={state.requests} fit={fit} onlyFit={onlyFit} asOf={state.asOf} pinnedIds={pins}
            filters={filters} hasMore={state.hasMore}
            hosting={{ riotId: state.riotId, rankedPilot: state.rankedPilot }}/>
          <p className="meta"><Link href="/pilot#duo-study">Volunteer for the Duo Finder study</Link></p>
        </>
      )}
      {viewer && duoEnabled() && <DuoGameChecks userId={viewer.id}/> }
      {state.status === "error" && <p className="notice" role="status">Duo Finder couldn’t load. Try again shortly.</p>}
      {stored === undefined ? <p id="duo-plan" className="duo-plan" role="status">Your saved duo plan is temporarily unavailable. Refresh to try again.</p>
        : <DuoFitForm saved={fit} signedIn={!!viewer} returnTo={`${boardHref}#duo-plan`} />}
      <p><Link href="/pilot#duo-evening">Share availability for the proposed NA bot-lane evening</Link></p>
      <footer className="duo-foot">
        <p className="meta">Keep passwords, payment details and contact handles private. You can report a listing or request. Voice is optional.</p>
        <Link href="/lfg/thanks">Thanking a teammate after a game</Link>
      </footer>
    </div>
  );
}
