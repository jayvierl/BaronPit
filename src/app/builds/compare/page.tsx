import type { Metadata } from "next";
import { publicPatch } from "@/lib/patch-notes";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { buildFeed, getPost } from "@/lib/social";
import { validId } from "@/lib/ids";
import { currentBuildCatalog } from "@/lib/build-catalog";
import roster from "@/lib/champion-catalog.json";
import { championBuildGuides } from "@/lib/champion-build-guides";
import { buildItemId, buildsHref } from "@/lib/build-sharing";
import { examplePaths, pathFromPost } from "@/lib/build-comparison";
import { BuildBanner } from "@/components/build-banner";
import { BuildCompare } from "@/components/build-compare";

const COMPARE_TITLE = "Compare Build Paths — League of Legends Builds";
const COMPARE_DESCRIPTION = "Compare League of Legends build paths side by side: item order, total gold cost and what each path does better.";
export const metadata: Metadata = {
  title: COMPARE_TITLE,
  description: COMPARE_DESCRIPTION,
  alternates: { canonical: "/builds/compare" },
  openGraph: { title: COMPARE_TITLE, description: COMPARE_DESCRIPTION },
  twitter: { title: COMPARE_TITLE, description: COMPARE_DESCRIPTION },
};

export const dynamic = "force-dynamic";
export default async function ComparePage({
  searchParams,
}: {
  searchParams: Promise<{ build?: string; item?: string; champ?: string; guide?: string }>;
}) {
  const shop = currentBuildCatalog();
  const [{ build, item, champ, guide }, user] = await Promise.all([searchParams, getCurrentUser().catch(() => undefined)]);
  const champion = typeof champ === "string" ? roster.list.find(entry => entry.id.toLowerCase() === champ.toLowerCase()) : undefined;
  const [{ catalog, current }, community, target] = await Promise.all([
    shop,
    user === undefined ? null : buildFeed(user, champion ? {champion: champion.id} : {}).catch(() => null),
    user !== undefined && typeof build === "string" && /^[1-9]\d{0,9}$/.test(build) && validId(Number(build))
      ? getPost(Number(build), user).catch(() => null)
      : null,
  ]);
  const items = catalog.items
    .filter((i) => i.shop)
    .map(({id,name,shop,gold,effect,statsLength}) => ({id,name,shop,gold,effect,statsLength}))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
  const shopIds = new Set(items.map((i) => i.id));
  const keystoneIds = new Set(catalog.runes.filter(rune => rune.slot === 0).map(rune => rune.id));
  const builds = new Map((community ?? []).map((p) => [p.id, p]));
  if (target) builds.set(target.id, target);
  const guides = champion ? championBuildGuides(champion.id) : [];
  const editorial = guides.filter(guide => guide.items.every(id => shopIds.has(id))).map(guide => ({
    key: "guide-" + guide.slug, title: guide.title, when: guide.when, rationale: guide.when + " " + guide.tradeoff,
    items: [...guide.items], runes: [], secondaryTree: "", runeNotes: "",
  }));
  const choices = [
    ...editorial,
    ...examplePaths(items, catalog.runes),
    ...Array.from(builds.values()).flatMap((p) => pathFromPost(p, shopIds, keystoneIds) ?? []),
  ];
  const requestedItem = buildItemId(item);
  const selectedItem = items.find((i) => i.id === requestedItem);
  if (selectedItem)
    choices.unshift({
      key: "selected-item",
      title: selectedItem.name,
      items: [selectedItem.id],
      runes: [],
      secondaryTree: "",
      runeNotes: "",
      rationale: "Start one path with this item, then add the rest of the build.",
    });
  choices.push({
    key: "custom",
    title: "Start empty",
    rationale: "Choose items and runes for the matchup.",
    items: [],
    runes: [],
    runeNotes: "",
    secondaryTree: "",
  });
  const featuredGuide = editorial.find(path => path.key === "guide-" + guide);
  const initial = selectedItem ? "selected-item" : build ?? featuredGuide?.key;
  return (
    <div>
      {champion ? <BuildBanner champion={champion.id}>
        <Link href={buildsHref({ champion: champion.id })}>← {champion.name} builds</Link>
        <h1>{champion.name} build paths</h1>
      </BuildBanner> : <>
        <Link href={buildsHref({})}>Builds</Link>
        <h1 className="page-title">Compare build paths</h1>
      </>}
      <p className="meta">
        Shop costs and rune effects · Riot patch {publicPatch(catalog.patch) ?? "unavailable"}.
        {!current && " Riot’s current shop could not be verified. This comparison uses the last available catalog."}
      </p>
      {champion && editorial.length < 2 && <p>Editorial paths are unavailable for comparison. Choose alternatives in the editors below.</p>}
      {community === null && (
        <p className="notice">
          Community builds are temporarily unavailable. You can still compare shop items.
        </p>
      )}
      {requestedItem && !selectedItem && <p className="notice">This item is unavailable in the comparison catalog.</p>}
      {build && !choices.some((p) => p.key === build) && (
        <p className="notice">This build is unavailable for comparison with this shop catalog.</p>
      )}
      {guide && !featuredGuide && <p className="notice">The featured guide is unavailable in this shop catalog.</p>}
      <BuildCompare
        key={`${catalog.patch}/${champion?.id ?? ""}/${selectedItem?.id ?? initial ?? "default"}`}
        shopPatch={catalog.patch}
        choices={choices}
        items={items}
        runes={catalog.runes}
        initial={initial}
        champion={champion?.id}
        compactEditors={!!champion && editorial.length >= 2 && !item && !build}
      />
    </div>
  );
}
