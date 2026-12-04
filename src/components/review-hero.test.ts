import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ReviewHero } from "./review-hero";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));

const platforms = [
  { id: "na1", label: "North America" },
  { id: "euw1", label: "EU West" },
];

describe("ReviewHero", () => {
  it("keeps the lookup a plain GET form to /player with review=1", () => {
    const html = renderToStaticMarkup(createElement(ReviewHero, { platforms }));
    expect(html).toContain('action="/player"');
    expect(html).toContain('method="get"');
    expect(html).toContain('name="review"');
    expect(html).toContain('name="riotId"');
    expect(html).toContain('name="platform"');
    expect(html).toContain("Look up a player");
    expect(html).toContain("<summary>Review a game</summary>");
  });

  it("renders no example card or example toggle", () => {
    const html = renderToStaticMarkup(createElement(ReviewHero, { platforms }));
    expect(html).not.toContain("See an example");
    expect(html).not.toContain("example-review");
  });
});
