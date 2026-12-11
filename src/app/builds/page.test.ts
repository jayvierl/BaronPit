import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { championBuildGuides } from "@/lib/champion-build-guides";
import { buildsHref, buildThreadReturn } from "@/lib/build-sharing";
import { withSearchReturn } from "@/lib/search-scopes";
import BuildsPage from "./page";
import ComparePage from "./compare/page";
import ItemPage from "../items/[id]/page";

const fixture = vi.hoisted(() => ({ user: vi.fn(), room: vi.fn(), builds: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: fixture.user }));
vi.mock("@/lib/social", () => ({ buildFeed: fixture.builds }));
vi.mock("@/lib/rooms", () => ({ getRoom: fixture.room }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/lib/riot", () => ({
  currentPatch: async () => "16.23.1",
  confirmedPatch: async () => "16.23.1",
  championList: async () => [{ id: "Ashe", name: "Ashe" }, { id: "Nami", name: "Nami" }, { id: "Kayn", name: "Kayn" }],
}));

describe("contextual build sharing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fixture.builds.mockResolvedValue([]);
    fixture.user.mockResolvedValue(null);
    fixture.room.mockResolvedValue(null);
  });
  it("hands off the champion room and draft through a real sign-in route without extra compose anchors", async () => {
    fixture.room.mockResolvedValue({ id: 42, championId: "Ashe", slug: "champ-ashe", name: "Ashe Mains" });
    const html = renderToStaticMarkup(await BuildsPage({ searchParams: Promise.resolve({ champ: "ashe", compose: "1", room: "1" }) }));
    expect(html).toContain("Ashe builds");
    expect(html).toContain("Posting in Ashe Mains");
    expect(html).toContain('href="/rooms/champ-ashe?feed=builds"');
    expect(html.match(/id="compose"/g)).toHaveLength(1);
    const signIn = html.match(/href="(\/signin\?next=[^"]+)"/)?.[1];
    expect(new URL(signIn!, "https://fixture.invalid").searchParams.get("next")).toBe(buildsHref({ champion: "Ashe", compose: true, room: true }));
    expect(fixture.room).toHaveBeenCalledWith("champ-ashe", undefined);
  });
  it("rejects an unavailable room rather than opening a composer in a different audience", async () => {
    const html = renderToStaticMarkup(await BuildsPage({ searchParams: Promise.resolve({ champ: "ashe", compose: "1", room: "1" }) }));
    expect(html).toContain("This champion room is unavailable");
    expect(html).not.toContain("<textarea");
  });
  it("keeps the exact public item swap guide through sign-in and explains the draft", async () => {
    const html = renderToStaticMarkup(await BuildsPage({ searchParams: Promise.resolve({ champ: "Kayn", compose: "1", swap: "kayn-rhaast" }) }));
    expect(html).toContain("Propose an item swap");
    expect(html).toContain("Black Cleaver");
    expect(html).toContain("Spear of Shojin");
    expect(html).toContain('href="/builds?champ=Kayn#guide-kayn-rhaast"');
    expect(html).toContain('aria-label="Swap reasoning"');
    const signIn = html.match(/href="(\/signin\?next=[^"]+)"/)?.[1];
    expect(new URL(signIn!, "https://fixture.invalid").searchParams.get("next"))
      .toBe("/builds?champ=Kayn&compose=1&swap=kayn-rhaast#compose");
  });
  it("opens the signed-in swap editor with one original choice and a replacement search", async () => {
    fixture.user.mockResolvedValue({ id: 7, displayName: "River", avatarHue: 42 });
    const html = renderToStaticMarkup(await BuildsPage({ searchParams: Promise.resolve({ champ: "Kayn", compose: "1", swap: "kayn-shadow-assassin" }) }));
    for (const text of ["Item to replace", "Search replacement items", "Swap reasoning", "Publish swap", "Bastionbreaker"]) expect(html).toContain(text);
    expect(html.match(/>Propose an item swap</g)).toHaveLength(1);
    expect(html).not.toContain("Keystone");
    expect(html).not.toContain("Build paths for Kayn");
  });
  it("does not fall back to an unrelated build composer when the swap guide is invalid", async () => {
    const html = renderToStaticMarkup(await BuildsPage({ searchParams: Promise.resolve({ champ: "Ashe", compose: "1", swap: "kayn-rhaast" }) }));
    expect(html).toContain("This guide is unavailable for an item swap.");
    expect(html).not.toContain("<textarea");
  });
  it("seeds an existing item from its detail page and keeps the filtered collection useful", async () => {
    const item = renderToStaticMarkup(await ItemPage({ params: Promise.resolve({ id: "1001" }), searchParams: Promise.resolve({ from: "/search?q=Boots" }) }));
    expect(item).toContain('href="/search?q=Boots"');
    expect(item).toContain('href="/builds?item=1001&amp;compose=1&amp;from=%2Fsearch%3Fq%3DBoots#compose"');
    const from = "/search?q=Boots";
    const builds = renderToStaticMarkup(await BuildsPage({ searchParams: Promise.resolve({ item: "1001", compose: "1", from }) }));
    expect(builds).toContain("Starts with Boots in the first slot.");
    expect(builds).toContain(`href="${withSearchReturn("/items/1001", from)}">Back to item</a>`);
    expect(buildThreadReturn(withSearchReturn("/items/1001", from), "Ashe", [1001])).toEqual({
      href: withSearchReturn("/items/1001", from), label: "Back to item",
    });
    expect(fixture.builds).toHaveBeenCalledWith(null, { champion: undefined, item: 1001, offMeta: false });
  });
  it("returns from item build browsing and composition to the exact filtered item directory", async () => {
    const from = "/items?q=Boots&scope=all";
    const collection = buildsHref({ item: 1001, from });
    const compose = buildsHref({ item: 1001, from, compose: true });
    const itemHref = withSearchReturn("/items/1001", from);
    const htmlItems = renderToStaticMarkup(await ItemPage({ params: Promise.resolve({ id: "1001" }), searchParams: Promise.resolve({ from }) }));
    for (const href of [from, collection, compose]) {
      expect(htmlItems).toContain('href="' + href.replaceAll("&", "&amp;") + '"');
    }
    const list = renderToStaticMarkup(await BuildsPage({ searchParams: Promise.resolve({ item: "1001", from }) }));
    expect(list).toContain('href="' + itemHref + '"');
    expect(list).toContain('name="from" value="/items?q=Boots&amp;scope=all"');
    const editor = renderToStaticMarkup(await BuildsPage({ searchParams: Promise.resolve({ item: "1001", compose: "1", from }) }));
    expect(editor).toContain('href="' + itemHref + '">Back to item</a>');
    const signIn = editor.match(/href="(\/signin\?next=[^"]+)"/)?.[1];
    expect(new URL(signIn!, "https://fixture.invalid").searchParams.get("next")).toBe(compose);
    expect(buildThreadReturn(itemHref, "Ashe", [1001])).toEqual({ href: itemHref, label: "Back to item" });
    expect(buildThreadReturn(collection, "Ashe", [1001])).toEqual({ href: collection, label: "Back to builds" });
  });
  it("allows only a matching room, item or build collection as a stable return", () => {
    expect(buildThreadReturn("/rooms/champ-ashe?feed=builds", "Ashe", [1001])).toMatchObject({ roomSlug: "champ-ashe", href: "/rooms/champ-ashe?feed=builds" });
    expect(buildThreadReturn("/items/1001?p=unsupported", "Ashe", [1001])).toMatchObject({ href: "/items/1001" });
    expect(buildThreadReturn("/items/3190", "Ashe", [1001])).toBeNull();
    expect(buildThreadReturn("/rooms/champ-nami?feed=builds", "Ashe", [1001])).toBeNull();
    expect(buildThreadReturn("//example.invalid/builds", "Ashe", [1001])).toBeNull();
  });
  it("returns from a build thread to the exact filtered collection and preserves its search origin", async () => {
    const from = "/search?scope=league&q=Boots";
    const collection = buildsHref({ champion: "Ashe", item: 1001, offMeta: true, from });
    fixture.builds.mockResolvedValue([{ id: 61, authorId: 12, authorName: "River", authorHue: 55, kind: "build",
      body: "Keep pace", status: "visible", data: { champion: "Ashe", items: [1001], offMeta: true, patch: "16.23.1" },
      reactions: {}, myReactions: [], commentCount: 0, createdAt: "2026-11-27T00:00:00Z" }]);
    const html = renderToStaticMarkup(await BuildsPage({ searchParams: Promise.resolve({ champ: "Ashe", item: "1001", offmeta: "1", from }) }));
    expect(html).toContain(`href="/post/61?${new URLSearchParams({ fromBuild: collection })}"`);
    expect(html).toContain(`href="${withSearchReturn("/items/1001", from)}"`);
    expect(html).toContain('name="from" value="/search?scope=league&amp;q=Boots"');
    expect(buildThreadReturn(collection, "Ashe", [1001])).toEqual({ href: collection, label: "Back to builds" });
    expect(buildThreadReturn("/builds?item=bad", "Ashe", [1001])).toBeNull();
    expect(buildThreadReturn("/builds?from=https%3A%2F%2Foutside.invalid", "Ashe", [1001])).toMatchObject({ href: "/builds" });
  });
  it("opens the two champion paths together in the comparison editor", async () => {
    const html = renderToStaticMarkup(await ComparePage({ searchParams: Promise.resolve({ champ: "Kayn" }) }));
    for (const guide of championBuildGuides("Kayn")) {
      expect(html).toMatch(new RegExp('value="guide-' + guide.slug + '" selected=""'));
      expect(html).toContain(guide.title);
    }
    const summary = html.match(/<section[^>]*aria-label="Gold comparison"[\s\S]*?<\/section>/)?.[0];
    for (const guide of championBuildGuides("Kayn")) {
      expect(summary).toContain(guide.when);
      for (const id of guide.items) expect(summary).toContain(`/img/item/${id}.png`);
    }
    expect(fixture.builds).toHaveBeenCalledWith(null, {champion: "Kayn"});
  });
  it("opens a featured second path first and keeps the discussion tied to it", async () => {
    const [first, second] = championBuildGuides("Ashe");
    const html = renderToStaticMarkup(await ComparePage({ searchParams: Promise.resolve({ champ: "Ashe", guide: second.slug }) }));
    const summary = html.match(/<section[^>]*aria-label="Gold comparison"[\s\S]*?<\/section>/)?.[0] ?? "";
    expect(summary).toContain(second.when);
    expect(summary.indexOf(second.when)).toBeLessThan(summary.indexOf(first.when));
    expect(html).toContain("swap=" + second.slug + "#compose");
    expect(html).toContain("Ashe_0.jpg");
  });
  it("serves editorial guides without issuing anonymous community reads when session storage fails", async () => {
    fixture.user.mockRejectedValueOnce(new Error("Storage unavailable"));
    const html = renderToStaticMarkup(await BuildsPage({ searchParams: Promise.resolve({ champ: "Ashe" }) }));
    expect(html).toContain("Build paths for Ashe");
    expect(html).toContain("We couldn’t load your community builds.");
    expect(fixture.builds).not.toHaveBeenCalled();
  });
  it("describes comparison data and its optional matchup note accurately", async () => {
    const html = renderToStaticMarkup(await ComparePage({ searchParams: Promise.resolve({ item: "1001" }) }));
    expect(html).toContain("Shop costs and rune effects · Riot patch");
    expect(html).toContain("Matchup note (optional)");
    expect(html).toContain("Start one path with this item, then add the rest of the build.");
  });
});
