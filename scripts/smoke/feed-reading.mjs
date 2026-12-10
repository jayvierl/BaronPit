import assert from "node:assert/strict";
import { account, fixtureContext, load, localPost, openFixtureBrowser, visible } from "./browser-helpers.mjs";
import { startFixtureServer } from "./fixture-server.mjs";

const fixture = await startFixtureServer({ demo: "workflows", feedPages: true });
let browser;
try {
  const { origin } = fixture;
  browser = await openFixtureBrowser();
  const reader = await fixtureContext(browser, origin, 390);
  const author = await fixtureContext(browser, origin, 390);
  await account(reader, origin, fixture.session);
  await account(author, origin, fixture.helperSession);
  const page = await reader.newPage();
  const peer = await author.newPage();
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(45000);

  await load(page, origin, "/post/521");
  await visible(page.getByText("Fixture followup", { exact: true }));
  await page.waitForFunction(() => Object.hasOwn(JSON.parse(localStorage.getItem("pit-reply-visits/v1") || "{}"), "551/521"));
  const reply = await localPost(peer, origin, "/api/social/comments", { postId: 521, body: "Return test: watch the next wave." }, 200);
  await page.reload();
  const divider = await visible(page.getByText("New replies", { exact: true }));
  assert.equal(await divider.evaluate(el => el.nextElementSibling.id), "reply-" + reply.commentId);
  await divider.scrollIntoViewIfNeeded();
  await divider.waitFor({ state: "detached" });
  await page.reload();
  assert.equal(await page.getByText("New replies", { exact: true }).count(), 0);
  console.log("PASS visible peer reply marked once on return");

  await load(page, origin, "/");
  const article = page.locator('[data-feed-post="521"]');
  const toggle = article.locator('[aria-controls="thread-replies-521"]');
  await toggle.click();
  await visible(article.getByText("Fixture followup", { exact: true }));
  await article.locator('a[href="/post/521"]').first().click();
  await page.waitForURL(url => url.pathname === "/post/521");
  await page.goBack();
  await visible(article.getByText("Fixture followup", { exact: true }));
  assert.equal(await toggle.getAttribute("aria-expanded"), "true");
  const anchor = await page.evaluate(() => window.history.state.pitReading);
  assert.ok(anchor);
  const restored = await page.locator(`[data-feed-post="${anchor.row}"]`).boundingBox();
  assert.ok(Math.abs(restored.y - anchor.offset) < 40);
  console.log("PASS Back restores expanded replies and reading position");

  await page.getByRole("link", {name:"Older posts"}).click();
  await page.waitForURL(url => url.searchParams.has("before"));
  const pageTwo = page.url();
  const older = page.locator("#home-feed article[data-feed-post]").nth(4);
  const olderId = await older.getAttribute("data-feed-post");
  await older.getByRole("button", {name:/Show replies/}).click();
  await visible(older.getByText("No replies yet.", {exact:true}));
  await older.locator(`a[href="/post/${olderId}"]`).first().click();
  await page.waitForURL(url => url.pathname === "/post/" + olderId);
  await page.goBack();
  assert.equal(page.url(), pageTwo);
  await visible(older.getByText("No replies yet.", {exact:true}));
  const secondAnchor = await page.evaluate(() => window.history.state.pitReading);
  assert.ok(secondAnchor);
  const secondPosition = await page.locator(`[data-feed-post="${secondAnchor.row}"]`).boundingBox();
  assert.ok(Math.abs(secondPosition.y - secondAnchor.offset) < 40);
  console.log("PASS paged feed returns to same cursor, row and open reply panel");

  await localPost(page, origin, "/api/social/follow", { userId: 552, follow: true }, 200);
  await load(page, origin, "/u/552");
  await page.getByRole("button", { name: "Following", exact: true }).click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await visible(page.getByRole("button", { name: "Following", exact: true }));
  await page.reload();
  await visible(page.getByRole("button", { name: "Following", exact: true }));
  await localPost(page, origin, "/api/library", { action: "save", kind: "post", id: 521, active: true }, 200);
  await load(page, origin, "/playbook?tab=posts");
  const saved = page.getByRole("listitem").filter({ has: page.locator('a[href="/post/521"]') });
  await saved.getByRole("button", { name: "Remove", exact: true }).click();
  await saved.getByRole("button", { name: "Undo", exact: true }).click();
  await visible(saved.getByRole("button", { name: "Remove", exact: true }));
  await page.reload();
  await visible(saved.getByRole("button", { name: "Remove", exact: true }));
  console.log("PASS unfollow and bookmark removal can be undone and persist");

  await page.clock.install();
  await load(page, origin, "/");
  // A fresh full page can hydrate after domcontentloaded. Exercise a React
  // handler before advancing its polling clock.
  await page.bringToFront();
  const hydratedRow = page.locator('[data-feed-post="521"]');
  const replies = hydratedRow.locator('[aria-controls="thread-replies-521"]');
  if (await replies.getAttribute("aria-expanded") !== "true") await replies.click();
  await visible(hydratedRow.getByText("Fixture followup", {exact:true}));
  const body = "I prefer the jungle clear through blue before drake.";
  const posted = await localPost(peer, origin, "/api/social/post", { kind: "text", body }, 200);
  const newCard = page.locator(`article[data-feed-post="${posted.postId}"]`);
  await page.bringToFront();
  const response = page.waitForResponse(r => new URL(r.url()).pathname === "/api/social/feed-arrivals");
  await page.clock.fastForward(125000);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  assert.deepEqual(await (await response).json(), { count: 1 });
  const arrivals = await visible(page.getByRole("button", { name: "1 new post", exact: true }));
  assert.equal(await newCard.count(), 0);
  await arrivals.click();
  await visible(newCard.getByRole("link", { name: body, exact: true }));
  console.log("PASS new posts wait for an explicit refresh");
} finally {
  await browser?.close();
  await fixture.stop();
}
