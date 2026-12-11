import assert from "node:assert/strict";
import { checkDelayedComposer } from "./composer-focus.mjs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { capture, fixtureContext, load, openFixtureBrowser, visible } from "./browser-helpers.mjs";
import { checkGameCardMotion } from "./game-card-motion.mjs";
import { startFixtureServer } from "./fixture-server.mjs";
import { depthMatchId, depthName, depthTag } from "./profile-depth-fixture.mjs";

const riotId = depthName + "#" + depthTag;
const screenshotDir = process.env.SMOKE_SCREENSHOTS;

async function checkCatalog(page, origin, activate) {
  await load(page, origin, "/search");
  await activate(page.getByRole("navigation", { name: "Search categories" }).getByRole("link", { name: "Game data" }));
  await activate(page.getByRole("link", { name: /Browse items/ }));
  await visible(page.getByRole("heading", { name: "Items", exact: true }));
  await activate(page.getByRole("navigation", { name: "Item pages" }).getByRole("link", { name: /Next/ }));
  await page.waitForURL(url => url.pathname === "/items" && url.searchParams.get("page") === "2");
  const first = page.locator("main ul a").first();
  const detail = new URL(await first.getAttribute("href"), origin);
  assert.equal(detail.searchParams.get("from"), "/items?page=2");
  await activate(first);
  await page.waitForURL(url => url.pathname === detail.pathname);
  await activate(page.getByRole("link", { name: /Back to items/ }));
  await page.waitForURL(url => url.pathname === "/items" && url.searchParams.get("page") === "2");
  for (const [id, name] of [["3009", "Boots of Swiftness"], ["6631", "Stridebreaker"]]) {
    await page.getByRole("searchbox", { name: "Item name or ID" }).fill(id);
    await activate(page.getByRole("button", { name: "Apply" }));
    await activate(page.getByRole("link", { name: new RegExp(name) }));
    await page.waitForURL(url => url.pathname === "/items/" + id);
    await visible(page.getByRole("heading", { name, exact: true }));
    await activate(page.getByRole("link", { name: /Back to items/ }));
    await page.waitForURL(url => url.pathname === "/items" && url.searchParams.get("q") === id);
  }
}

async function checkItemPreview(page, origin, phone) {
  await load(page, origin, "/builds?champ=Ashe");
  const core = page.getByRole("list", { name: "Core item order" }).first();
  const item = core.getByRole("link").first();
  const name = await item.getAttribute("aria-label");
  assert.ok(name, "Core item links have a stable accessible name");
  const href = await item.getAttribute("href");
  const button = core.getByRole("button", {name:"Preview "+name, exact:true});
  if (phone) {
    const bounds = await button.boundingBox();
    assert.ok(bounds && bounds.width >= 44 && bounds.height >= 44, "Item preview touch target");
    await button.tap();
  } else await item.hover();
  const tip = await visible(page.getByRole("tooltip"));
  await visible(tip.getByText(/gold · Patch/));
  assert.equal(await tip.getByText(name, {exact:true}).count(), 1);
  const description = await tip.locator("[data-item-description]").textContent();
  const catalog = await (await page.request.get(origin+"/api/game-tags")).json();
  const itemId = Number(href.split("/").at(-1));
  assert.equal(description, catalog.items.find(entry => entry.id === itemId).effect.trim());
  assert.ok(await tip.locator('[style*="/img/item/"]').count());
  const bounds = await tip.boundingBox();
  assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= page.viewportSize().width);
  if (phone) await button.tap();
  else {
    await tip.hover();
    await page.keyboard.press("Escape");
    await tip.waitFor({state:"hidden"});
    await item.focus();
    await visible(tip);
    assert.equal(await item.getAttribute("aria-describedby"),await tip.getAttribute("id"));
    await page.keyboard.press("Escape");
  }
  await tip.waitFor({state:"hidden"});
  if (phone) await item.tap();
  else await item.press("Enter");
  await page.waitForURL(url=>url.pathname===href);
  await visible(page.getByRole("heading",{name,exact:true}));
}

const fixture = await startFixtureServer({ fullChampionCatalog: true });
let browser;
try {
  browser = await openFixtureBrowser();
  if (screenshotDir) await mkdir(screenshotDir, { recursive: true });
  for (const width of [1440, 390]) {
    const phone = width === 390;
    const context = await fixtureContext(browser, fixture.origin, width, true, phone, phone);
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    if (phone) await page.emulateMedia({ colorScheme: "dark" });
    let badgeRequests = 0;
    page.on("request", request => { if (new URL(request.url()).pathname === "/api/lfg/incoming") badgeRequests++; });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const activate = locator => phone ? locator.tap() : locator.press("Enter");
    const match = index => page.locator("#match-" + depthMatchId(index));
    await load(page, fixture.origin, "/");
    const playerSearch = page.getByRole("search", { name: "Player search", exact: true });
    const nameField = playerSearch.getByRole("combobox", { name: "Riot ID" });
    await visible(nameField);
    const fieldBox = await nameField.boundingBox();
    assert.ok(fieldBox && fieldBox.width >= 160 && fieldBox.y + fieldBox.height < page.viewportSize().height);
    await nameField.fill(depthName.slice(0, 2));
    await visible(playerSearch.getByRole("option").first());
    await nameField.fill(riotId);
    const savedPlayer = playerSearch.getByRole("option").filter({ hasText: riotId });
    await visible(savedPlayer);
    if (phone) await savedPlayer.tap();
    else {
      await nameField.press("ArrowDown");
      assert.equal(await savedPlayer.getAttribute("aria-selected"), "true");
      await nameField.press("Enter");
    }
    await page.waitForURL(url => url.pathname === "/player" && url.searchParams.get("riotId") === riotId);
    assert.equal(new URL(page.url()).searchParams.has("review"), false);
    await visible(page.getByRole("heading", { name: riotId }));
    await load(page, fixture.origin, "/");
    await activate(playerSearch.locator("summary").filter({hasText: "Lookup options"}));
    await playerSearch.getByRole("checkbox", { name: "Open latest ranked match" }).check();
    await nameField.fill(riotId);
    await nameField.press("Enter");
    await page.waitForURL(url => url.searchParams.get("match") === depthMatchId(0));
    await load(page, fixture.origin, "/player");
    await page.waitForLoadState("networkidle");
    await page.getByRole("combobox", { name: "Server" }).selectOption("euw1");
    await page.waitForFunction(() => localStorage.getItem("bp-lookup-region") === "euw1");
    await page.reload();
    await page.waitForFunction(() => document.querySelector('select[name="platform"]')?.value === "euw1");
    await load(page, fixture.origin, "/player?platform=na1");
    assert.equal(await page.getByRole("combobox", { name: "Server" }).inputValue(), "na1");
    await load(page, fixture.origin, "/search");
    await activate(page.getByRole("navigation", { name: "Search categories" }).getByRole("link", { name: "Player stats" }));
    const search = await visible(page.getByRole("combobox", { name: "Player name or Riot ID" }));
    await page.getByRole("combobox", { name: "League region" }).selectOption("na1");
    await search.fill(riotId);
    await search.press("Enter");
    await page.waitForURL(url => url.pathname === "/player" && url.searchParams.get("riotId") === riotId);
    await visible(page.getByRole("heading", { name: riotId }));
    await activate(page.getByText("Compare wins and losses", {exact: true}));
    const table = page.getByRole("table", {name: /Support.*Ranked Solo.*latest 25 games/});
    await visible(table);
    await visible(table.getByRole("columnheader", {name: "3 losses"}));
    await visible(table.getByRole("rowheader", {name: "Deaths per 10 min"}));
    const quick = page.getByRole("navigation", { name: "Quick queue filters" });
    await activate(quick.getByRole("link", { name: "Ranked", exact: true }));
    await page.waitForURL(url => url.searchParams.get("queue") === "ranked");

    const first = match(0);
    const unrated = match(2);
    await visible(first.getByLabel("Baron Match Rating 8.3 out of 10", { exact: true }).first());
    await visible(first.getByText("MVP", { exact: true }).first());
    await visible(first.getByText("65% KP", { exact: true }));
    await visible(first.getByText("58 vision", { exact: true }).first());
    await visible(match(1).getByText("Duration 17m 31s", { exact: true }));
    await visible(match(1).getByText("Played 7h ago", { exact: true }));
    await visible(unrated.getByText("Not rated", { exact: true }).first());
    await visible(unrated.getByText(/no current rating evidence/));
    assert.equal(await unrated.locator("[aria-label^='Baron Match Rating']").count(), 0);
    const inventory = first.getByRole("list", { name: "Final inventory", exact: true });
    assert.equal(await inventory.isVisible(), false);
    assert.equal(await first.getByRole("link", { name: "Fixture Archer#NA1" }).isVisible(), false);
    if (screenshotDir) {
      await first.evaluate(el => el.scrollIntoView({ block: "start" }));
      await capture(page, join(screenshotDir, "ranked-matches-" + width + ".png"));
    }
    await activate(first.getByRole("link", { name: /Explain this match rating/ }));
    await page.waitForURL(url => url.hash === "#match-" + depthMatchId(0) + "-rating");
    await visible(first.getByText("Why this score?", { exact: true }));
    await visible(inventory.getByRole("link", { name: /Ionian Boots of Lucidity/ }));
    await visible(first.getByText("What went well"));
    await visible(first.getByText(/65% vs 35%/));
    await visible(first.getByText("Worth reviewing"));
    await visible(first.getByText(/1.9 vs 2.2/));
    for (const team of ["Allied team", "Opposing team"]) {
      // The heading sits in the teamHead row (with the Won/Lost pill); the
      // member list lives on the enclosing team panel, two parents up.
      const list = first.getByRole("heading", { name: team }).locator("..").locator("..").getByRole("list");
      assert.equal(await list.getByRole("listitem").count(), 5);
      assert.equal(await list.locator("[aria-label^='Baron Match Rating']").count(), 5);
      if (team === "Allied team") {
        assert.equal(await list.getByText("MVP", { exact: true }).count(), 1);
        assert.equal(await list.getByLabel("Baron Match Rating 8.3 out of 10", { exact: true }).count(), 2);
        const selected = list.getByRole("listitem").filter({ hasText: "Looked-up player" });
        await visible(selected.getByText("MVP", { exact: true }));
      } else {
        assert.equal(await list.getByText("Shared Team Ace", { exact: true }).count(), 2);
      }
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.equal(overflow, 0, "Expanded match must fit the viewport at " + width);
    if (screenshotDir) {
      await first.getByRole("heading", { name: "Allied team" }).evaluate(el => {
        el.scrollIntoView({ block: "start" });
        window.scrollBy(0, -(document.querySelector("header")?.getBoundingClientRect().height || 64) - 8);
      });
      await capture(page, join(screenshotDir, "scoreboard-" + width + ".png"));
    }

    const member = first.getByRole("link", { name: "Fixture Archer#NA1" });
    await activate(member);
    await visible(page.getByRole("heading", { name: "Fixture Archer#NA1" }));
    await activate(page.getByRole("link", { name: /Back to previous player/ }));
    await page.waitForURL(url => url.searchParams.get("queue") === "ranked" && url.hash === "#match-" + depthMatchId(0));
    await activate(quick.getByRole("link", { name: "All", exact: true }));
    await page.waitForURL(url => !url.searchParams.has("queue"));
    await activate(page.locator("#older-games > summary"));
    await visible(match(3).getByText("Not rated", { exact: true }).first());
    await visible(match(3).getByText(/Only ranked Solo\/Duo and Flex games are rated/));
    assert.ok(await match(3).getByText(/Normal Draft/).isVisible());
    await checkCatalog(page, fixture.origin, activate);
    await load(page, fixture.origin, "/questions?mode=answered&champion=Ashe&role=Support&before=120");
    assert.equal(await page.getByRole("button", {name: "Apply filters"}).isVisible(), false);
    await activate(page.getByRole("link", {name: "Remove champion filter Ashe"}));
    await page.waitForURL(url => url.searchParams.get("role") === "Support" && !url.searchParams.has("before") && !url.searchParams.has("champion"));
    await activate(page.locator("summary").filter({ hasText: "Filters" }));
    assert.equal(await page.getByLabel("Champion", { exact: true }).inputValue(), "");
    assert.equal(await page.getByLabel("Role", { exact: true }).inputValue(), "Support");
    await activate(page.getByRole("button", {name: "Apply filters"}));
    await page.waitForURL(url => url.searchParams.get("role") === "Support" && !url.searchParams.get("champion") && url.searchParams.get("mode") === "answered");
    await activate(page.getByRole("link", {name: "Remove role filter Support"}));
    await page.waitForURL(url => url.search === "?mode=answered");
    await load(page, fixture.origin, "/");
    const daily = page.getByRole("region", { name: "Build of the day" });
    await visible(daily.getByRole("list", { name: "Featured item order" }));
    const comparison = daily.locator('a[href^="/builds/compare?"]');
    const comparisonUrl = new URL(await comparison.getAttribute("href"), fixture.origin);
    await activate(comparison);
    await page.waitForURL(comparisonUrl.href);
    const totals = page.getByRole("region", { name: "Gold comparison" });
    await visible(totals);
    const paths = totals.locator(":scope > div");
    const [a, b] = await Promise.all([paths.nth(0).boundingBox(), paths.nth(1).boundingBox()]);
    assert.ok(a && b && (phone ? b.y >= a.y + a.height - 1 : b.x >= a.x + a.width - 1));
    await activate(page.locator("summary").filter({ hasText: "Edit builds and runes" }));
    const firstPath = page.getByRole("region", { name: "Path A", exact: true });
    assert.equal(await firstPath.getByLabel("Starting build").inputValue(), "guide-" + comparisonUrl.searchParams.get("guide"));
    const swap = page.getByRole("link", { name: "Discuss an item swap" });
    await activate(swap);
    await page.waitForURL(u => u.pathname === "/builds" && u.searchParams.get("swap") === comparisonUrl.searchParams.get("guide") && u.hash === "#compose");
    await load(page, fixture.origin, "/");
    const guide = daily.locator('a[href*="#guide-"]');
    const guideUrl = new URL(await guide.getAttribute("href"), fixture.origin);
    await activate(guide);
    await page.waitForURL(guideUrl.href);
    await visible(page.locator(guideUrl.hash));

    await load(page, fixture.origin, "/u/504");
    await activate(page.locator("summary").filter({ hasText: "League form" }));
    await page.waitForLoadState("networkidle");
    const win = page.getByRole("region", { name: "Recent form" }).getByRole("link").first();
    const target = new URL(await win.getAttribute("href"), fixture.origin);
    await page.evaluate(() => { window.formNavigationMarker = true; });
    await activate(win);
    await page.waitForURL(target.href);
    await visible(page.locator(target.hash));
    assert.equal(await page.evaluate(() => window.formNavigationMarker), true, "Recent form keeps the current document");
    await checkItemPreview(page, fixture.origin, phone);
    await checkDelayedComposer(page, fixture.origin);
    assert.equal(badgeRequests, 0, "Paused duo matching must not trigger navigation badge requests");
    await checkGameCardMotion(page, fixture.origin);
    assert.deepEqual(errors, []);
    await context.close();
    console.log(`PASS ${width}px player search, ranked and unrated rows, ten-player scores, exact-match return, paged item browsing, item previews and animation controls`);
  }
} finally {
  await browser?.close();
  await fixture.stop();
}
