import { beforeEach, expect, it, vi } from "vitest";
import { getCurrentUser } from "@/lib/auth";
import { searchNameSuggestions } from "@/lib/search-suggestions";
import { gameSuggestions } from "@/lib/game-search";
import { GET } from "./route";

vi.mock("@/lib/game-search", () => ({ gameSuggestions: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/search-suggestions", async original => ({
  ...await original<typeof import("@/lib/search-suggestions")>(), searchNameSuggestions: vi.fn(),
}));
beforeEach(() => { vi.resetAllMocks(); vi.mocked(gameSuggestions).mockResolvedValue([]); });
const request = (query: string) => GET(new Request("https://example.invalid/api/search/suggestions?" + query));

it("binds name discovery to the current viewer and prevents shared caches", async () => {
  vi.mocked(getCurrentUser).mockResolvedValue({ id: 19 } as NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>);
  const suggestions = [{ kind: "player" as const, riotId: "Jay Lewis#NA1", platform: "na1" as const }];
  vi.mocked(searchNameSuggestions).mockResolvedValue(suggestions);
  const res = await request("q=Ja&region=na1&scope=players");
  expect(await res.json()).toEqual({ suggestions });
  expect(res.headers.get("cache-control")).toBe("private, no-store");
  expect(res.headers.get("vary")).toBe("Cookie");
  expect(searchNameSuggestions).toHaveBeenCalledWith("Ja", "players", 19, "na1");
});

it("avoids storage for invalid or undersized searches and fails closed when a session cannot be checked", async () => {
  expect((await request("q=j&scope=rooms")).status).toBe(400);
  expect((await request("q=jay&region=unknown")).status).toBe(400);
  expect((await request("q=" + "j".repeat(81))).status).toBe(400);
  expect(await (await request("q=j")).json()).toEqual({ suggestions: [] });
  expect(getCurrentUser).not.toHaveBeenCalled();
  vi.mocked(getCurrentUser).mockRejectedValue(new Error("Private error detail"));
  const response = await request("q=jay");
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain("Private error detail");
  expect(searchNameSuggestions).not.toHaveBeenCalled();
});

const ashe = { kind: "champion", id: "Ashe", name: "Ashe", classes: ["Marksman"], patch: "16.23.1" } as const;

it("returns public champion matches when private suggestions fail, without retrying as a guest", async () => {
  vi.mocked(gameSuggestions).mockResolvedValue([{ ...ashe, classes: [...ashe.classes] }]);
  vi.mocked(getCurrentUser).mockRejectedValue(new Error("session failed"));
  const response = await request("q=As&scope=all");
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ suggestions: [ashe], unavailable: "names" });
  expect(searchNameSuggestions).not.toHaveBeenCalled();
  expect(gameSuggestions).toHaveBeenCalledWith("As", false);
});

it("keeps the Game data picker independent of private storage and skips catalog for tag lookups", async () => {
  vi.mocked(gameSuggestions).mockResolvedValue([{ ...ashe, classes: [...ashe.classes] }]);
  expect(await (await request("q=As&scope=league")).json()).toEqual({ suggestions: [ashe] });
  expect(getCurrentUser).not.toHaveBeenCalled();
  expect(gameSuggestions).toHaveBeenCalledWith("As", true);
  vi.mocked(getCurrentUser).mockResolvedValue(null);
  vi.mocked(searchNameSuggestions).mockResolvedValue([]);
  expect(await (await request("q=Ashe%23NA1&scope=all")).json()).toEqual({ suggestions: [] });
  expect(gameSuggestions).toHaveBeenCalledTimes(1);
});

it("includes private names and champion matches together while ranking an exact label first", async () => {
  vi.mocked(getCurrentUser).mockResolvedValue(null);
  vi.mocked(searchNameSuggestions).mockResolvedValue([{ kind: "player", riotId: "Ashe Main#NA1", platform: "na1" }]);
  vi.mocked(gameSuggestions).mockResolvedValue([{ ...ashe, classes: [...ashe.classes] }]);
  const result = await (await request("q=ashe")).json();
  expect(result.suggestions.map((s: { kind: string }) => s.kind)).toEqual(["champion", "player"]);
});
