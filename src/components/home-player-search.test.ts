import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { HomePlayerSearch } from "./home-player-search";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));

it("exposes player search immediately and keeps latest-match review opt-in for native GET submissions", () => {
  const html = renderToStaticMarkup(createElement(HomePlayerSearch));
  expect(html.indexOf('name="riotId"')).toBeLessThan(html.indexOf("<details"));
  expect(html).toMatch(/<details[^>]*><summary>Lookup options<\/summary>[\s\S]*name="review"[\s\S]*<\/details>/);
  expect(html).toContain('role="search" aria-label="Player search" action="/player" method="get"');
  expect(html).toMatch(/<input[^>]*role="combobox"[^>]*name="riotId"/);
  expect(html).toContain('name="platform"');
  expect(html).toMatch(/<input type="checkbox" name="review" value="1"\s*\/?\s*>/);
  expect(html).toContain("Open latest ranked match");
});
