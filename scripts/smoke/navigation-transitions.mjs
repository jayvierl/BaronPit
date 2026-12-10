import assert from "node:assert/strict";
import { fixtureContext, load, openFixtureBrowser } from "./browser-helpers.mjs";
import { startFixtureServer } from "./fixture-server.mjs";

const fixture = await startFixtureServer({ fullChampionCatalog: true });
let browser;
try {
  browser = await openFixtureBrowser();
  for (const width of [390, 1440]) {
    const mobile = width === 390;
    const context = await fixtureContext(browser, fixture.origin, width, true, mobile, mobile);
    const page = await context.newPage();
    await load(page, fixture.origin, "/items");
    await page.waitForLoadState("networkidle");
    const documents = [];
    page.on("request", request => {
      if (request.resourceType() === "document" && request.frame() === page.mainFrame()) documents.push(request.url());
    });
    const pendingRead = Promise.withResolvers();
    await page.route("**/items?*", async route => {
      const url = new URL(route.request().url());
      if (url.searchParams.get("q") === "boots" && route.request().headers().rsc) await pendingRead.promise;
      await route.fallback();
    });
    await page.getByRole("searchbox", { name: "Item name or ID" }).fill("boots");
    try {
      await page.getByRole("button", { name: "Apply" }).click();
      await page.getByText("Updating items…", { exact: true }).waitFor();
      assert.equal(await page.locator("main [inert] a").count() > 0, true, "Stale item links must be inert during filtering");
    } finally { pendingRead.resolve(); }
    await page.waitForURL(url => url.pathname === "/items" && url.searchParams.get("q") === "boots");
    const nav = page.getByRole("navigation", { name: mobile ? "Primary" : "Primary desktop", exact: true });
    await nav.getByRole("link", { name: "Search", exact: true }).click();
    await page.getByRole("heading", { name: "Search", exact: true }).waitFor();
    await page.goBack();
    await page.getByRole("searchbox", { name: "Item name or ID" }).waitFor();
    assert.equal(await page.getByRole("searchbox", { name: "Item name or ID" }).inputValue(), "boots");
    assert.deepEqual(documents, [], "Search, filtering and Back should keep the existing document");

    await load(page, fixture.origin, "/builds");
    await page.waitForLoadState("networkidle");
    documents.length = 0;
    await page.getByLabel("Filter by champion").fill("Kayn");
    await page.getByRole("button", { name: "Filter", exact: true }).click();
    await page.getByRole("heading", { name: "Kayn builds", exact: true }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get("champ"), "Kayn");
    assert.deepEqual(documents, [], "Build filters should stay inside the app");
    console.log("PASS", width, "Search navigation, item/build filters and Back");
    await context.close();
  }
  const native = await fixtureContext(browser, fixture.origin, 390, false);
  const page = await native.newPage();
  await load(page, fixture.origin, "/");
  await page.locator("[data-feed-post]").first().waitFor();
  await page.getByRole("link", { name: "Sign in", exact: true }).first().waitFor();
  await load(page, fixture.origin, "/builds");
  await page.getByRole("heading", { name: "Builds", exact: true }).waitFor();
  console.log("PASS public feed and builds remain readable with JavaScript disabled");
  await native.close();
} finally {
  await browser?.close();
  await fixture.stop();
}
