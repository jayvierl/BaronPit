import { getCurrentUser } from "@/lib/auth";
import { gameSuggestions } from "@/lib/game-search";
import { isPlatform } from "@/lib/platforms";
import { canSuggestNames, searchNameSuggestions, type SearchSuggestion } from "@/lib/search-suggestions";

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const term = params.get("q") ?? "";
  const scope = params.get("scope") ?? "all";
  const region = params.get("region") || undefined;
  if ((scope !== "all" && scope !== "league" && scope !== "players" && scope !== "people" && scope !== "mentions") ||
      (region !== undefined && !isPlatform(region)) || term.length > 80) {
    return Response.json({ error: "Invalid suggestion search." }, { status: 400, headers });
  }
  if (!canSuggestNames(term, scope === "league" ? "all" : scope)) return Response.json({ suggestions: [] }, { headers });
  // Catalog data is public. Personal names require a verified session read, including for guests.
  const [catalog, names] = await Promise.all([
    (scope === "all" || scope === "league") && !term.includes("#")
      ? gameSuggestions(term, scope === "league").catch(() => null) : [],
    scope === "league" ? [] : getCurrentUser().then(viewer =>
      searchNameSuggestions(term, scope, viewer?.id ?? null, region)).catch(() => null),
  ]);
  const candidates: SearchSuggestion[] = [...(names ?? []).slice(0, 8 - (catalog?.length ?? 0)), ...(catalog ?? [])];
  const query = term.trim().toLowerCase();
  const exact = (entry: SearchSuggestion) => entry.kind === "player"
    ? [entry.riotId, entry.riotId.split("#")[0]].some(label => label.toLowerCase() === query)
    : entry.name.toLowerCase() === query;
  const suggestions = candidates.sort((a, b) => Number(exact(b)) - Number(exact(a)));
  if (names === null || catalog === null) {
    if (!suggestions.length) return Response.json({ error: "Suggestions are temporarily unavailable." }, { status: 503, headers });
    return Response.json({ suggestions, unavailable: names === null ? "names" : "catalog" }, { headers });
  }
  return Response.json({ suggestions }, { headers });
}
