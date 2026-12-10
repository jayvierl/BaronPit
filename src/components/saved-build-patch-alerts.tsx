import { ItemPreview } from "@/components/item-preview";
import Link from "next/link";
import { buildsHref } from "@/lib/build-sharing";
import { GUIDE_VERSION } from "@/lib/champion-build-guides";
import { publicPatch } from "@/lib/patch-notes";
import { readSavedBuildPatchAlerts, type SavedBuildPatchAlertSource } from "@/lib/saved-build-patch-alerts";
import roster from "@/lib/champion-catalog.json";

function versionLabel(version: string) {
  return publicPatch(version) ?? version;
}

function itemSource(version: string) {
  return "https://ddragon.leagueoflegends.com/cdn/" + version + "/data/en_US/item.json";
}

const number = new Intl.NumberFormat("en-US");
const championNames = new Map(roster.list.map(champion => [champion.id, champion.name]));

export async function SavedBuildPatchAlerts({ builds }: { builds: readonly SavedBuildPatchAlertSource[] }) {
  if (builds.length === 0) return null;
  const report = await readSavedBuildPatchAlerts(builds).catch(() => ({ currentPatch: null, incomplete: true, alerts: [] }));
  return <section aria-labelledby="saved-build-patch-heading">
    <h2 id="saved-build-patch-heading" className="section">Patch alerts</h2>
    {!report.currentPatch ? <p className="meta" role="status">Riot’s item patch check is temporarily unavailable.</p>
      : <>
        {report.alerts.length === 0 && !report.incomplete && <p className="meta">No tracked item changes through patch {versionLabel(report.currentPatch)}.</p>}
        {report.incomplete && <p className="meta" role="status">Some saved item versions couldn’t be checked.</p>}
        {report.alerts.map(alert => {
          const champion = championNames.get(alert.champion) ?? alert.champion;
          const title = alert.title.startsWith(champion + " · ") ? alert.title : champion + " · " + alert.title;
          return <article className="card" key={alert.champion + "/" + alert.guideSlug + "/" + alert.savedPatch + "/" + alert.latestPatch}>
            <h3><Link href={buildsHref({ champion: alert.champion }) + "#guide-" + alert.guideSlug} prefetch={false}>{title}</Link></h3>
            <p className="meta">Item changes since saved patch {versionLabel(alert.savedPatch)} · Latest patch {versionLabel(alert.latestPatch)}</p>
            <p className="meta">Current guide reviewed for patch {versionLabel(GUIDE_VERSION)}.</p>
            <ul>
              {alert.changes.map(change => <li key={change.id}>
                {change.removed ? <strong>{change.name}</strong> : <ItemPreview id={change.id} name={change.name}/>}
                {change.removed && " · No longer listed in Riot’s Summoner’s Rift shop data"}
                {change.previousName && <> · Previously {change.previousName}</>}
                {change.cost && <> · Cost {number.format(change.cost[0])} → {number.format(change.cost[1])} gold</>}
                {change.stats.map(stat => <span key={stat.label}> · {stat.label} {stat.before} → {stat.after}</span>)}
              </li>)}
            </ul>
            <p className="meta">Riot item data · <a href={itemSource(alert.savedPatch)}>Patch {versionLabel(alert.savedPatch)}</a> · <a href={itemSource(alert.latestPatch)}>Patch {versionLabel(alert.latestPatch)}</a></p>
          </article>;
        })}
      </>}
  </section>;
}
