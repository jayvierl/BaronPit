import type { Metadata } from "next";
import Link from "next/link";
import { ChampionGuideLinks, ChampionGuides, DailyBuild } from "@/components/editorial-builds";
import { ThreadIcon } from "@/components/thread-icon";
import { BuildsLink } from "@/components/builds-link";
import { Composer } from "@/components/composer";
import { GuestPostDraft } from "@/components/guest-draft";
import { PostCard } from "@/components/post-card";
import { RetryPage } from "@/components/page-recovery";
import { getCurrentUser } from "@/lib/auth";
import { publicAvatarIdentity } from "@/lib/author-identity";
import { buildCatalog } from "@/lib/build-catalog";
import { buildDraftScope, buildGuideHref, buildItemId, buildsHref, readBuildBrowseReturn } from "@/lib/build-sharing";
import { savedGuideIds } from "@/lib/build-trials";
import { championBuildGuides } from "@/lib/champion-build-guides";
import { readItemBrowseReturn, readItemDirectoryReturn } from "@/lib/item-navigation";
import { roomFeedHref } from "@/lib/room-feed";
import { getRoom } from "@/lib/rooms";
import { championList, currentPatch } from "@/lib/riot";
import { readSearchReturn, withSearchReturn } from "@/lib/search-scopes";
import { buildFeed } from "@/lib/social";
import styles from "./builds.module.css";

type Params = { guide?: string; choice?: string; champ?: string; item?: string; offmeta?: string; compose?: string; room?: string; from?: string | string[]; swap?: string | string[] };

const BUILDS_TITLE = "League of Legends Builds — Daily Pick & Champion Guides";
const BUILDS_DESCRIPTION = "Explore the daily League of Legends build, compare core items for each champion, and discuss when to change your build with other players.";
const defaultMetadata: Metadata = {
  title: BUILDS_TITLE,
  description: BUILDS_DESCRIPTION,
  alternates: { canonical: "/builds" },
  openGraph: { title: BUILDS_TITLE, description: BUILDS_DESCRIPTION },
  twitter: { title: BUILDS_TITLE, description: BUILDS_DESCRIPTION },
};

export async function generateMetadata({searchParams}: {searchParams: Promise<Params>}): Promise<Metadata> {
  const {champ, guide: slug} = await searchParams;
  const guide = typeof champ === "string" && championBuildGuides(champ).find(entry => entry.slug === slug);
  if (!guide) return defaultMetadata;
  const title = guide.title.startsWith(champ + " · ") ? guide.title : champ + " · " + guide.title;
  const image = `/builds/card?champ=${encodeURIComponent(champ!)}&guide=${encodeURIComponent(guide.slug)}`;
  const canonical = `/builds?champ=${encodeURIComponent(champ!)}&guide=${encodeURIComponent(guide.slug)}`;
  return { title, description: guide.when, alternates: {canonical}, openGraph: {title, description:guide.when, images:[{url:image, width:1200,height:630,alt:title}]},
    twitter:{card:"summary_large_image",title,description:guide.when,images:[image]} };
}

export const dynamic = "force-dynamic";

export default async function BuildsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const [params, user, patch, champions] = await Promise.all([searchParams, getCurrentUser().catch(() => undefined), currentPatch(), championList()]);
  const lookup = typeof params.champ === "string" ? params.champ.trim().slice(0, 64) : "";
  const champion = champions.find(entry => entry.id.toLowerCase() === lookup.toLowerCase() || entry.name.toLowerCase() === lookup.toLowerCase());
  const filteredChampion = champion?.id ?? lookup;
  const offMeta = params.offmeta === "1";
  const composing = params.compose === "1";
  const swapRequested = composing && params.swap !== undefined;
  const itemId = swapRequested ? undefined : buildItemId(params.item);
  const roomRequested = composing && !swapRequested && params.room === "1";
  const guide = swapRequested && champion ? championBuildGuides(champion.id).find(path => path.slug === params.swap) : undefined;
  const filters = { champion: filteredChampion || undefined, item: itemId, offMeta };
  const browseReturn = readBuildBrowseReturn(params.from);
  const showGuides = !composing && !itemId && !offMeta;
  const [editionCatalog, saved] = showGuides && champion ? await Promise.all([
    buildCatalog(patch),
    user ? savedGuideIds(user.id, champion.id).catch(() => undefined) : undefined,
  ]) : [];
  const editorial = showGuides && (champion && editionCatalog ? <ChampionGuides catalog={editionCatalog} saved={saved} id={champion.id} name={champion.name} selectedSlug={params.guide} choice={Number(params.choice)}/> : !lookup && <DailyBuild day={new Date()}/>);
  if (user === undefined) return <div><h1 className="page-title">{champion ? champion.name + " builds" : "Builds"}</h1>
    {editorial}<p role="status">We couldn’t load your community builds. We couldn’t check your session. Try again shortly.</p><RetryPage/><Link href="/champions">Browse champions</Link></div>;
  const [builds, catalog, candidate] = await Promise.all([
    buildFeed(user, filters).catch(() => null),
    itemId || guide ? buildCatalog(patch) : null,
    roomRequested && champion ? getRoom(`champ-${champion.id.toLowerCase()}`, user?.id).catch(() => null) : null,
  ]);
  const item = catalog?.items.find(entry => entry.id === itemId);
  const guideItems = guide?.items.flatMap(id => {
    const entry = catalog?.items.find(item => item.id === id);
    return entry ? [{ id, name: entry.name }] : [];
  });
  const swap = guide && guideItems?.length === guide.items.length ? { slug: guide.slug, title: guide.title, items: guideItems } : undefined;
  const room = candidate?.championId === champion?.id ? candidate : null;
  const firstGuide = showGuides && champion ? championBuildGuides(champion.id)[0] : undefined;
  const viewOptions = { ...filters, from: browseReturn };
  const collectionHref = buildsHref(viewOptions);
  const destination = buildsHref({ ...viewOptions, compose: true, room: !!room, swap: swap?.slug });
  const itemHref = item ? withSearchReturn(`/items/${item.id}`, readItemBrowseReturn(browseReturn)) : undefined;
  const returnHref = room ? withSearchReturn(roomFeedHref(room.slug, "builds"), browseReturn) : itemHref ?? collectionHref;
  const editorBack = champion && swap ? buildGuideHref(champion.id, swap.slug) : returnHref;
  const scope = swap ? `build-swap:${champion?.id}:${swap.slug}` : buildDraftScope(champion?.id, item?.shop ? item.id : undefined, room?.id, offMeta);
  const viewerIdentity = publicAvatarIdentity(user);
  const compareHref = item?.shop ? `/builds/compare?item=${item.id}`
    : champion ? `/builds/compare?champ=${encodeURIComponent(champion.id)}` : "/builds/compare";
  const shareLabel = swapRequested ? "Propose an item swap" : item?.shop && !champion ? `Share a build with ${item.name}` : "Share a build";

  return (
    <div>
      <header className={styles.header}>
        {!composing && item && itemHref && <Link className={styles.inlineLink} href={itemHref} prefetch={false}>← Back to {item.name}</Link>}
        {!composing && !itemHref && browseReturn && <Link className={styles.inlineLink} href={browseReturn} prefetch={false}>
          {readSearchReturn(browseReturn) ? "← Back to search" : readItemDirectoryReturn(browseReturn) ? "← Back to items" : "← Back to champions"}
        </Link>}
        <div className={styles.composeHeading}>
          <h1 className="page-title">{champion ? `${champion.name} builds` : item ? `Builds with ${item.name}` : "Builds"}</h1>
          {!composing && <Link className={styles.inlineLink} href="/playbook?tab=builds"><ThreadIcon name="save"/> My saved builds</Link>}
        </div>
        {showGuides && champion ? <ChampionGuideLinks id={champion.id} name={champion.name}/> :
          <p className="meta">Browse core items, matchup choices and builds shared by players.</p>}
      </header>
      {editorial}
      <nav className={styles.links} aria-label="Build tools">
        <BuildsLink className={styles.inlineLink} href={compareHref}>Compare build paths</BuildsLink>
      </nav>
      {composing && <section className={styles.compose} aria-labelledby="build-composer-title">
        <div className={styles.composeHeading}>
          <h2 id="build-composer-title">{shareLabel}</h2>
          <Link className={styles.inlineLink} href={editorBack} prefetch={false}>{swap ? "Back to guide" : room ? "Back to champion room" : itemHref ? "Back to item" : "Close editor"}</Link>
        </div>
        {swapRequested && !swap ? <p role="status">This guide is unavailable for an item swap. <Link className={styles.inlineLink} href={collectionHref}>Browse builds</Link>.</p>
          : roomRequested && !room ? <p role="status">This champion room is unavailable. <Link className={styles.inlineLink} href={destination}>Share in community builds</Link>.</p>
          : itemId && !item?.shop ? <p role="status">This item is unavailable in the loaded Summoner’s Rift catalog. <Link className={styles.inlineLink} href={buildsHref({ ...viewOptions, item: undefined, compose: true, room: !!room })}>Start without this item</Link>.</p>
          : <>
            {room && <p className="meta">Posting in {room.name}</p>}
            {item?.shop && <p className="meta">Starts with {item.name} in the first slot.</p>}
            {swap && <p className="meta">{swap.title} · Published swaps appear in community builds.</p>}
            {user ? <Composer key={`${user.id}:${scope}`} viewerId={user.id} viewerIdentity={viewerIdentity} patch={patch}
              champions={champions.map(entry => entry.id)} roomId={room?.id}
              buildContext={{ scope, champion: champion?.id, item: item?.id, offMeta, returnHref, roomSlug: room?.slug, swap }}/>
              : <>
                {champion && <p className="meta">Champion · {champion.name}</p>}
                {swap && <>
                  <ol aria-label="Guide items">{swap.items.map(item => <li key={item.id}>{item.name}</li>)}</ol>
                  <p className="meta">Sign in to choose your replacement and post your reasoning.</p>
                </>}
                <GuestPostDraft draftScope={scope} destination={destination} label={swap ? "Swap reasoning" : "Build reasoning"}/>
              </>}
          </>}
      </section>}
      {itemId && !item && !composing && <p role="status" className="meta">The selected item is unavailable in the catalog.</p>}
      <div className={styles.composeHeading}>
        <h2>Community builds</h2>
        {!composing && builds?.length !== 0 && <BuildsLink className={styles.inlineLink} href={destination}>{shareLabel}</BuildsLink>}
      </div>
      <form method="get" className={styles.filters} key={collectionHref}>
        {browseReturn && <input type="hidden" name="from" value={browseReturn}/>}
        {itemId && <input type="hidden" name="item" value={itemId}/>}
        <input className="inline" name="champ" aria-label="Filter by champion" list="build-champs" placeholder="Filter by champion…" defaultValue={filteredChampion}/>
        <datalist id="build-champs">{champions.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</datalist>
        <label className={styles.filterCheck}><input type="checkbox" name="offmeta" value="1" defaultChecked={offMeta}/> Off-meta only</label>
        <button type="submit" className="btn small">Filter</button>
        {(filteredChampion || offMeta || itemId) && <Link href={buildsHref({ from: browseReturn })} className="btn small secondary">Clear</Link>}
      </form>
      {builds === null ? <p className="notice warn" role="status">Community builds are temporarily unavailable. Try again shortly.</p> : builds.length === 0
        ? <div className={styles.empty}>
            <p>{firstGuide ? `Tried a different second item for ${firstGuide.title}?` : filteredChampion || offMeta || itemId || roomRequested
              ? "No builds match those filters yet."
              : "No builds shared yet."}</p>
            <div className={styles.links}>
              {firstGuide ? <BuildsLink className="btn" href={buildsHref({...viewOptions,compose:true,swap:firstGuide.slug})}>Discuss a swap</BuildsLink> : !swapRequested && <BuildsLink className="btn" href={destination}>{shareLabel}</BuildsLink>}
              {(filteredChampion || offMeta || itemId || roomRequested) && <Link href={buildsHref({ from: browseReturn })} className="btn secondary">Clear filters</Link>}
            </div>
          </div>
        : builds.map(post => <PostCard key={post.id} post={post} patch={patch} signedIn={Boolean(user)} viewerId={user?.id ?? null} viewerIdentity={viewerIdentity} fromBuild={collectionHref}/>)}
    </div>
  );
}
