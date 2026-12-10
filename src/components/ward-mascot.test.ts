import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import MissingPage from "../app/not-found";
import PageError from "../app/error";
import { WardEmptyState, WardMascot } from "./ward-mascot";

it("keeps empty states to the description and one action with a 72-pixel mascot", () => {
  const html = renderToStaticMarkup(createElement(WardEmptyState, {
    text: "No threads in this room yet.", action: createElement("a", { href: "#compose" }, "Start the first thread"),
  }));
  const img = html.match(/<img\b[^>]*>/)?.[0];
  for (const attribute of ['alt="The Baron Pit ward mascot"', 'width="72"', 'height="72"', 'src="/mascot.png"']) expect(img).toContain(attribute);
  expect(html.match(/<a\b/g)).toHaveLength(1);
});

it("offers home for missing pages and retries the current route for render failures", () => {
  expect(renderToStaticMarkup(createElement(WardMascot, { size: 36, compact: true }))).toContain('/mascot-avatar.png');
  const missing = renderToStaticMarkup(createElement(MissingPage));
  expect(missing).toContain("The pit is quiet here.</h1>");
  expect(missing).toContain('<a href="/">Return home</a>');

  const failed = renderToStaticMarkup(createElement(PageError, { retry() {} }));
  expect(failed).toContain("This page couldn’t load.</h1>");
  expect(failed).toContain("Try again</button>");
});
