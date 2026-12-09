import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { capture, fixtureContext, load, openFixtureBrowser, visible } from "./browser-helpers.mjs";
import { startFixtureServer } from "./fixture-server.mjs";

const fixture = await startFixtureServer();
let browser;
try {
  browser = await openFixtureBrowser();
  for (const width of [390, 1280]) {
    const mobile = width === 390;
    const context = await fixtureContext(browser, fixture.origin, width, true, mobile, mobile);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    const activate = el => mobile ? el.tap() : el.press("Enter");
    await load(page, fixture.origin, "/lfg");
    await activate(page.getByRole("link", {name: /Play Signal Sweep/}));
    const board = page.getByRole("group", {name: "Harbor chart"});
    await visible(board);
    assert.equal(await board.getByRole("button").count(), 16);
    if (process.env.SMOKE_SCREENSHOTS) {
      await mkdir(process.env.SMOKE_SCREENSHOTS, {recursive:true});
      await capture(page, join(process.env.SMOKE_SCREENSHOTS, "signal-sweep-" + width + ".png"));
    }
    await page.getByLabel("Highlight possibilities").check();
    // A water tile ruled out by the free reading is a safe non-winning first sweep.
    const probe = board.getByRole("button", {name: /, Water$/}).first();
    await activate(probe);
    await activate(page.getByRole("button", {name: /^Sweep [A-D][1-4]$/}));
    await visible(page.getByText(/1 sweeps? left/));
    await page.reload();
    await visible(page.getByText(/1 sweeps? left/));
    await page.getByLabel("Highlight possibilities").check();
    await activate(board.getByRole("button", {name: /, Possible$/}).first());
    await activate(page.getByRole("button", {name: /^Call [A-D][1-4]$/}));
    await visible(page.getByText("Round over", {exact:false}));
    await page.reload();
    await visible(page.getByRole("button", {name: "Copy spoiler-free result"}));
    await activate(page.getByRole("link", {name: "Play a practice chart"}));
    await visible(page.getByText("Practice chart", {exact:true}));
    assert.match(page.url(), /practice=[a-f0-9]{8}/);
    await activate(page.getByRole("link", {name: "Today’s chart"}));
    await visible(page.getByRole("button", {name: "Copy spoiler-free result"}));
    assert.deepEqual(errors, []);
    await context.close();
    console.log("PASS", width, "duo entry, selection, sweep, reload, call, and practice");
  }
} finally {
  await browser?.close();
  await fixture.stop();
}
