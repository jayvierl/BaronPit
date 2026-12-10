import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { searchHref, withSearchReturn } from "@/lib/search-scopes";
import type { PostView } from "@/lib/post-types";
import PostPage from "../post/[id]/page";
import SearchPage from "./page";

const fixture = vi.hoisted(() => ({ post: vi.fn(), user: vi.fn(), community: vi.fn(), catalog: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: fixture.user }));
vi.mock("@/lib/riot", () => ({ currentPatch: async () => "16.23.1" }));
vi.mock("@/lib/social", () => ({ getPost: async () => fixture.post() }));
vi.mock("@/lib/community-search", () => ({ searchAll: fixture.community }));
vi.mock("@/lib/game-search", () => ({ searchGameData: fixture.catalog }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), usePathname: () => "/search" }));

const emptyCommunity = { users: [], players: [], rooms: [], posts: [], unavailable: [] };
beforeEach(() => {
  fixture.user.mockReset().mockResolvedValue(null);
  fixture.community.mockReset().mockImplementation(async () => ({ ...emptyCommunity, posts: [fixture.post()] }));
  fixture.catalog.mockReset().mockResolvedValue({ championPatch: "16.23.1", itemPatch: "16.23.1", items: [],
    champions: [{ id: "Ashe", name: "Ashe", tags: ["Marksman"], hasRoom: false }] });
});

it.each(["all", "players", "people", "league", "builds", "posts", "rooms"])(
  "renders scoped native %s search with suggestions in identity and game-data scopes", async scope => {
    const html = renderToStaticMarkup(await SearchPage({ searchParams: Promise.resolve({ scope, region: "euw1" }) }));
    const form = html.match(/<form\b[^>]*role="search"[\s\S]*?<\/form>/)?.[0];
    expect(form).toBeDefined();
    expect(form).toContain('action="/search"');
    expect(form).toContain('name="q"');
    expect(form).toContain('name="region"');
    if (["all", "people", "players", "league"].includes(scope)) expect(form).toContain('role="combobox"');
    else expect(form).not.toContain('role="combobox"');
    if (scope === "players") expect(form).toMatch(/<option[^>]*value="euw1"[^>]*selected=""/);
    if (scope === "league" || scope === "all") expect(html).toContain('href="/items"');
  },
);

it("carries the exact scoped search through a build result and the server-rendered thread back link", async () => {
  fixture.post.mockReturnValue({
    id: 41, authorId: 23, authorName: "Fixture", authorHue: 30, kind: "build", status: "visible",
    body: "For shorter trades", data: { champion: "Ashe", patch: "16.23.1", items: [1001] },
    reactions: {}, myReactions: [], commentCount: 0, createdAt: "2026-11-27T12:00:00Z",
  } satisfies Partial<PostView>);
  const q = "Écho #support";
  const from = searchHref("builds", q, "euw1");
  const search = renderToStaticMarkup(await SearchPage({ searchParams: Promise.resolve({ q, scope: "builds", region: "euw1" }) }));
  expect(search).toContain(`href="${withSearchReturn("/post/41", from)}"`);
  const html = renderToStaticMarkup(await PostPage({ params: Promise.resolve({ id: "41" }), searchParams: Promise.resolve({ from }) }));
  expect(html).toContain(`href="${from.replaceAll("&", "&amp;")}"`);
  expect(html).toContain('aria-label="Back to search"');

  const foreign = renderToStaticMarkup(await PostPage({ params: Promise.resolve({ id: "41" }),
    searchParams: Promise.resolve({ from: "//external.invalid/search?q=Ashe" }) }));
  expect(foreign).not.toContain('aria-label="Back to search"');
  expect(foreign).toContain('aria-label="Back to builds"');
});

it("opens a tagged discovery thread with readable champion and item links", async () => {
  fixture.post.mockReturnValue({
    id: 27, authorId: 23, authorName: "Fixture", authorHue: 30, kind: "text", status: "visible",
    body: "[[c:Jayce|Jayce]] with [[i:3031|Infinity Edge]]", data: {}, reactions: {}, myReactions: [],
    commentCount: 0, createdAt: "2026-11-27T12:00:00Z",
  } satisfies Partial<PostView>);
  const thread = renderToStaticMarkup(await PostPage({ params: Promise.resolve({ id: "27" }), searchParams: Promise.resolve({}) }));
  expect(thread).toContain('aria-label="Jayce, champion"');
  expect(thread).toContain('href="/champions/Jayce"');
  expect(thread).toContain('aria-label="Infinity Edge, item"');
  expect(thread).toContain('href="/items/3031"');
  expect(thread).not.toMatch(/\[\[[ci]:/);
});

it("keeps champion and profile results visible when only one community category fails", async () => {
  fixture.community.mockResolvedValue({ ...emptyCommunity, unavailable: ["posts"], users: [{ id: 27, name: "Ashe fan", hue: 30 }] });
  const html = renderToStaticMarkup(await SearchPage({ searchParams: Promise.resolve({ q: "Ashe" }) }));
  expect(html).toContain('href="/champions?q=Ashe&amp;from=%2Fsearch%3Fq%3DAshe"');
  expect(html).toContain('href="/u/27?from=%2Fsearch%3Fq%3DAshe"');
  expect(html).toContain("Post search is temporarily unavailable.");
  expect(html).toContain('href="/search?q=Ashe">Try again');
  expect(html).not.toContain("No matches");
});

it("does not substitute guest social results when session storage fails, and skips auth for Game data", async () => {
  fixture.user.mockRejectedValue(new Error("Session storage is unavailable"));
  const all = renderToStaticMarkup(await SearchPage({ searchParams: Promise.resolve({ q: "Ashe" }) }));
  expect(all).toContain("Community results are temporarily unavailable.");
  expect(all).toContain("Catalog");
  expect(fixture.community).not.toHaveBeenCalled();

  fixture.user.mockClear();
  const league = renderToStaticMarkup(await SearchPage({ searchParams: Promise.resolve({ scope: "league", q: "Ashe" }) }));
  expect(league).toContain("Catalog");
  expect(league).not.toContain("temporarily unavailable");
  expect(fixture.user).not.toHaveBeenCalled();
});

it.each([["posts", "Post"], ["rooms", "Room"]])("scopes unavailable %s feedback and preserves the retry filters", async (scope, label) => {
  fixture.community.mockResolvedValue({ ...emptyCommunity, unavailable: [scope] });
  const html = renderToStaticMarkup(await SearchPage({ searchParams: Promise.resolve({ q: "Ashe", scope, region: "euw1" }) }));
  expect(html).toContain(`${label} search is temporarily unavailable.`);
  expect(html).toContain(`href="/search?scope=${scope}&amp;q=Ashe&amp;region=euw1">Try again`);
  expect(html).not.toContain("No matches");
  expect(fixture.catalog).not.toHaveBeenCalled();
});
