import { championBuildGuides, GUIDE_VERSION } from "@/lib/champion-build-guides";
import { GameAssetIcon } from "./game-asset-icon";
import { itemIconUrl } from "@/lib/game-tags";
import { ItemPreview } from "@/components/item-preview";
import styles from "./build-playbook.module.css";
import { Suspense } from "react";
import Link from "next/link";
import shop from "@/lib/build-catalog.json";
import { savedCores, trialGames, coreRecord, type TrialMatch } from "@/lib/build-trials";
import { publicPatch } from "@/lib/patch-notes";
import { validId } from "@/lib/ids";
import { BuildReflection } from "./build-reflection";
import { SavedBuildPatchAlerts } from "./saved-build-patch-alerts";

const names = new Map(shop.items.map(item=>[item.id,item.name]));
const path = "/playbook?tab=builds";
function matchLabel(match: TrialMatch) {
  const date=match.time>0 && Number.isFinite(new Date(match.time).valueOf())
    ? new Date(match.time).toISOString().slice(0,10) : "Date unavailable";
  return [match.win ? "Win" : "Loss", date, match.id].join(" · ");
}

export async function BuildPlaybook({userId,before,saved,notesBefore}: {userId:number; before?:string; saved?:string; notesBefore?:string}) {
  const anchor=Number(saved), cursor=Number(before);
  const page=await savedCores(userId,validId(anchor) ? anchor+1 : validId(cursor) ? cursor : null,
    validId(anchor) && validId(Number(notesBefore)) ? {trial:anchor,before:Number(notesBefore)} : undefined).catch(()=>null);
  if (!page) return <p role="alert">Your saved builds couldn’t load. <a href={path}>Try again</a></p>;
  const {cores,older}=page;
  if (!cores.length) return <p>{before || saved ? "No saved builds here." : "Save a champion’s guide to try it in your next game."} <Link href={before || saved ? path : "/builds"}>{before || saved ? "Latest saves" : "Browse builds"}</Link></p>;
  const account=await trialGames(userId,[...new Set(cores.map(c=>c.champion))]).catch(()=>undefined);
  return <div>
    <p className="meta">Only you can see these saved editions and reflections.</p>
    {(before || saved) && <Link href={path}>All saved builds</Link>}
    <Suspense fallback={null}><SavedBuildPatchAlerts builds={cores.map(c=>({champion:c.champion,guideSlug:c.guide.slug,items:c.guide.items,patch:c.patch}))}/></Suspense>
    {account === null ? <p><Link href="/me">Verify a Riot account</Link> to see your match results here.</p>
      : account === undefined ? <p role="status">Match results are temporarily unavailable. Your private notes are still accessible.</p>
      : <p className="meta">{account.riotId} · Up to 100 stored games · Snapshot updated {new Date(account.updated).toLocaleDateString("en-US",{timeZone:"UTC"})} UTC</p>}
    {cores.map(core=>{
      const games=account?.matches.filter(m=>m.champion===core.champion) ?? [];
      const record = coreRecord(core,games);
      const current = championBuildGuides(core.champion).find(guide => guide.slug === core.guide.slug);
      const swaps = current?.items.flatMap((id, slot) => {
        const before = core.guide.items[slot];
        return before && before !== id ? [{before, id, slot}] : [];
      }) ?? [];
      return <article className={`card ${styles.entry}`} key={core.id} id={"saved-"+core.id}>
        <h2>{core.champion} · {core.guide.title.replace(core.champion+" · ","")}</h2>
        <p>{core.guide.items.map((id,index)=><span key={id}>{index>0 && " → "}<ItemPreview id={id} name={core.guide.itemNames?.[index] ?? names.get(id) ?? "Item "+id}/></span>)} · Patch {publicPatch(core.patch)}</p>
        {swaps.map(({before,id,slot}) => <p className="meta" key={slot}>
          {slot === 0 ? "First" : "Second"} core item changed in the current guide ·{" "}
          <GameAssetIcon size={24} name={names.get(before)} src={itemIconUrl(core.patch,before)}/> {core.guide.itemNames?.[slot] ?? names.get(before) ?? before} →{" "}
          <GameAssetIcon size={24} name={names.get(id)} src={itemIconUrl(GUIDE_VERSION,id)}/> {names.get(id) ?? id}
        </p>)}
        <p>{core.guide.when}</p><details><summary>Trade-off</summary><p>{core.guide.tradeoff}</p></details>
        {account && <section><h3>How this build went for me</h3>
          <p>{record.eligible ? `${record.finished.length} of ${record.eligible} eligible games finished with both items.` : "No stored games with a known final inventory for this champion and patch."}
            {record.finished.length>0 && <strong> {record.wins}W · {record.finished.length-record.wins}L</strong>}</p>
          {record.finished.length>0 && <details><summary>Games with this core</summary><ul>{record.finished.map(m=><li key={m.id}><Link href={m.href}>{matchLabel(m)}</Link></li>)}</ul></details>}
          <small>Riot final inventories · Public Summoner’s Rift queues · Patch {publicPatch(core.patch)}. Purchase order is unknown.</small>
        </section>}
        {core.reflections.length>0 && <section><h3>{notesBefore && anchor===core.id ? "Earlier reflections" : "Latest reflections"}</h3>{core.reflections.map(r=>{
          const m=games.find(g=>g.id===r.matchId);
          return <div key={r.id}><strong>{r.verdict==="again" ? "Would run again" : r.verdict==="change" ? "Would change an item" : "Private note"}</strong>
            {r.note && <p>{r.note}</p>}{m ? <p><Link href={m.href}>{matchLabel(m)}</Link>{m.discuss ? <> · <Link href={m.discuss}>Discuss this match</Link></> : " · Refresh Player Stats to discuss"}</p>
              : r.matchId && <small>This match is unavailable in your verified account’s current snapshot.</small>}</div>;
        })}</section>}
        {core.olderNotes && <Link href={path+"&saved="+core.id+"&notesBefore="+core.olderNotes+"#saved-"+core.id}>Earlier reflections</Link>}
        {notesBefore && anchor===core.id && <Link href={path+"&saved="+core.id+"#saved-"+core.id}>Latest reflections</Link>}
        <BuildReflection id={core.id} games={games.map(m=>({id:m.id,label:matchLabel(m)}))}/>
        <Link href={"/builds?champ="+encodeURIComponent(core.champion)+"#guide-"+core.guide.slug}>Open current guide</Link>
      </article>;
    })}
    {older && <Link href={path+"&before="+older}>Older saved builds</Link>}
  </div>;
}
