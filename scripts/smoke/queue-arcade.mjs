import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { capture, fixtureContext, load, openFixtureBrowser, visible } from "./browser-helpers.mjs";
import { startFixtureServer } from "./fixture-server.mjs";

const modes = ["signal-sweep", "cargo-clues", "crew-sort", "harbor-call", "channel-run", "harbor-guess"];
const hubPath = "/lfg?game=arcade";

async function copyText(page, activate, button) {
  await visible(button);
  await page.bringToFront();
  await page.evaluate(() => navigator.clipboard.writeText(""));
  await activate(button);
  await page.waitForFunction(async () => (await navigator.clipboard.readText()).includes("via=duo-share"));
  return page.evaluate(() => navigator.clipboard.readText());
}

async function readChallenge(page, activate, origin, game, variant) {
  await page.waitForURL(url => url.searchParams.get("game") === game && (variant !== "practice" || url.searchParams.has("practice")), {waitUntil:"domcontentloaded"});
  const copied = await copyText(page, activate, page.getByRole("button", {name: "Copy challenge link", exact: true}));
  const link = new URL(copied.match(/https?:\/\/\S+/)?.[0] ?? "");
  assert.equal(link.origin, origin);
  assert.equal(link.pathname, "/lfg");
  assert.equal(link.searchParams.get("game"), game);
  assert.equal(link.searchParams.get("via"), "duo-share");
  assert.deepEqual([...link.searchParams.keys()].sort(), ["game", variant, "via"].sort());
  assert.match(link.searchParams.get(variant) ?? "", variant === "day" ? /^\d{4}-\d{2}-\d{2}$/ : /^[a-f0-9]{8}$/);
  return link;
}

async function checkMotionGame(page, friend, game, activate) {
  if (game === "channel-run") {
    const consolePanel = tab => tab.getByRole("group", {name: /Steer your boat/});
    const status = tab => consolePanel(tab).getByRole("status");
    assert.equal(await status(page).innerText(), await status(friend).innerText());
    const hold = page.getByRole("button", {name: /Hold$/});
    await activate(hold);
    await page.reload();
    await visible(page.getByText(/^Gate 2 of 6/));
    await visible(friend.getByText(/^Gate 1 of 6/));
    for (let gate = 2; gate <= 6; gate++) await activate(hold);
    await visible(page.getByText(/^Dock reached/));
    return;
  }
  assert.equal(game, "harbor-guess");
  const map = tab => tab.getByRole("group", {name: "Harbor map"});
  await Promise.all([visible(map(page)), visible(map(friend))]);
  const labels = tab => map(tab).locator("[aria-label]").evaluateAll(tiles => tiles.map(t => t.getAttribute("aria-label")));
  const cells = await labels(page);
  assert.deepEqual(cells, await labels(friend));
  const clue = [];
  for (const side of ["Top", "Bottom"]) {
    const row = await page.getByText(new RegExp("^" + side + " · ")).innerText();
    clue.push(...row.split(" · ")[1].split(", "));
  }
  const positions = [0,1,2,4,5,6,8,9,10];
  const matches = positions.filter(i => [0,1,4,5].every((d, j) => cells[i+d].split(", ")[1] === clue[j]));
  assert.equal(matches.length, 1, "The clue has exactly one visible solution");
  const pin = async i => {
    await activate(map(page).getByRole("button", {name: cells[i], exact:true}));
    await activate(page.getByRole("button", {name: "Pin " + cells[i].split(", ")[0], exact:true}));
  };
  await pin(positions.find(i => i !== matches[0]));
  await page.reload();
  await visible(page.getByText(/matches [0-3] of 4 landmarks/));
  await visible(friend.getByText("Choose the top-left tile of the matching fragment."));
  await pin(matches[0]);
  await visible(page.getByText(/found at .+ in 2 pins/i));
}

async function checkOtherRounds(page, friend, game, activate) {
  if (game === "cargo-clues") {
    const choices = tab => tab.getByRole("group", {name: "Guess the cargo"});
    await Promise.all([visible(choices(page)), visible(choices(friend))]);
    assert.deepEqual(await choices(page).getByRole("button").allTextContents(), await choices(friend).getByRole("button").allTextContents());
    await activate(choices(page).getByRole("button").first());
    await page.reload();
    await visible(choices(page).locator("button:disabled").first());
    assert.equal(await choices(friend).locator("button:disabled").count(), 0);
    for (let i = 0; i < 2 && await choices(page).locator("button:enabled").count(); i++)
      await activate(choices(page).locator("button:enabled").first());
    await visible(page.getByRole("status").filter({hasText:/^(Cargo identified|Manifest revealed)/}));
    return;
  }
  if (game === "crew-sort") {
    const supplies = tab => tab.getByRole("group", {name: "Supplies on the quay"});
    const buttons = supplies(page).getByRole("button");
    await Promise.all([visible(supplies(page)), visible(supplies(friend))]);
    assert.deepEqual(await buttons.allTextContents(), await supplies(friend).getByRole("button").allTextContents());
    await activate(buttons.first());
    await page.reload();
    await visible(supplies(page).getByRole("button", {pressed:true}));
    assert.equal(await supplies(friend).getByRole("button", {pressed:true}).count(), 0);
    await activate(supplies(page).getByRole("button", {pressed:true}));
    const tried = new Set();
    for (let turn = 0; turn < 5; turn++) {
      const submit = page.getByRole("button", {name: /Assign three supplies/});
      if (!(await submit.count())) break;
      const names = await supplies(page).locator("button:enabled").allTextContents();
      let next;
      for (let i=0; i<names.length && !next; i++)
        for (let j=i+1; j<names.length && !next; j++)
          for (let k=j+1; k<names.length && !next; k++) {
            const trio = [names[i], names[j], names[k]];
            if (!tried.has(trio.join("|"))) next = trio;
          }
      assert.ok(next, "An untried trio remains");
      tried.add(next.join("|"));
      for (const name of next) await activate(supplies(page).getByRole("button", {name, exact:true}));
      await activate(submit);
    }
    await visible(page.getByText(/^(All three crews are ready|Out of attempts)/));
    return;
  }
  await checkMotionGame(page, friend, game, activate);
}

async function checkRound(page, friend, game, activate) {
  if (game === "signal-sweep") {
    const board = page.getByRole("group", {name: "Harbor chart"});
    const guestBoard = friend.getByRole("group", {name: "Harbor chart"});
    await Promise.all([visible(board), visible(guestBoard)]);
    assert.deepEqual(await board.getByRole("button").allTextContents(), await guestBoard.getByRole("button").allTextContents());
    await page.getByLabel("Highlight possibilities").check();
    await activate(board.getByRole("button", {name: /, Water$/}).first());
    await activate(page.getByRole("button", {name: /^Sweep [A-D][1-4]$/}));
    await page.reload();
    await visible(page.getByText(/1 sweep left/));
    await visible(friend.getByText(/2 sweeps left/));
    await page.getByLabel("Highlight possibilities").check();
    await activate(board.getByRole("button", {name: /, Possible$/}).first());
    await activate(page.getByRole("button", {name: /^Call [A-D][1-4]$/}));
  } else if (game === "harbor-call") {
    const timingTable = tab => tab.getByRole("table", {name: /travel time for each ferry/i});
    assert.equal(await timingTable(page).innerText(), await timingTable(friend).innerText());
    await activate(page.getByRole("button", {name: "Gull", exact: true}));
    await page.reload();
    await visible(page.getByText("Your call is locked.", {exact: true}));
    await visible(friend.getByRole("button", {name: "Gull", exact: true}));
    await activate(page.getByRole("button", {name: "Reveal the finish"}));
    assert.equal(await page.locator(".harbor-finish li").count(), 3);
  } else {
    await checkOtherRounds(page, friend, game, activate);
  }
  await page.reload();
  await visible(page.getByRole("button", {name: "Copy spoiler-free result"}));
  assert.equal(await friend.getByRole("button", {name: "Copy spoiler-free result"}).count(), 0);
}

async function checkWidth(browser, origin, width) {
  const phone = width < 800;
  const context = await fixtureContext(browser, origin, width, true, phone, phone);
  const recipient = await fixtureContext(browser, origin, width, true, phone, phone);
  try {
    await context.grantPermissions(["clipboard-read", "clipboard-write"], {origin});
    const page = await context.newPage();
    const friend = await recipient.newPage();
    const errors = [];
    const unsolicitedStudyWrites = [];
    for (const tab of [page, friend]) {
      tab.setDefaultTimeout(8500);
      tab.on("pageerror", e => errors.push(e.message));
      tab.on("request", req => {
        if (req.method() === "POST" && new URL(req.url()).pathname === "/api/pilot/queue") unsolicitedStudyWrites.push(req);
      });
    }
    const activate = locator => phone ? locator.tap() : locator.press("Enter");
    await load(page, origin, "/lfg");
    await activate(page.locator('main a[href="/lfg?game=arcade"]'));
    await page.waitForURL(url => url.searchParams.get("game") === "arcade");
    const hub = new URL(page.url());
    assert.equal(hub.pathname + hub.search, hubPath);
    for (const mode of modes) {
      const link = page.locator('main a[href="/lfg?game=' + mode + '"]');
      await visible(link);
    }
    if (process.env.SMOKE_SCREENSHOTS) {
      await mkdir(process.env.SMOKE_SCREENSHOTS, {recursive:true});
      await capture(page, join(process.env.SMOKE_SCREENSHOTS, "queue-arcade-" + width + ".png"));
    }
    for (const game of modes) {
      await activate(page.locator('main a[href="/lfg?game=' + game + '"]'));
      const shared = await readChallenge(page, activate, origin, game, "day");
      await load(friend, origin, shared.pathname + shared.search);
      await visible(friend.getByRole("button", {name: "Copy challenge link", exact: true}));
      await checkRound(page, friend, game, activate);
      const result = await copyText(page, activate, page.getByRole("button", {name:"Copy spoiler-free result"}));
      assert.equal(result.trim().split("\n").at(-1), shared.href, "Result and challenge reopen the same day without a move log");
      assert.match(await page.locator('meta[property="og:image:alt"]').getAttribute("content"), / queue game challenge$/);
      assert.equal(await page.locator('meta[property="og:title"]').getAttribute("content"), await page.title());
      assert.doesNotMatch(result, /\b[A-D][1-4]\b|Practice chart|Gull|Tern|Kite/, "Result text must omit solution coordinates and winning ferries");
      await activate(page.getByRole("link", {name: /practice/i}).first());
      const practice = await readChallenge(page, activate, origin, game, "practice");
      assert.notEqual(practice.href, shared.href);
      if (game === "channel-run") {
        await activate(page.getByRole("button", {name:"Auto-sail every 2 seconds"}));
        await visible(page.getByRole("button", {name:"Pause auto-sail"}));
        await page.evaluate(() => window.dispatchEvent(new Event("blur")));
        const resume = await visible(page.getByRole("button", {name:"Resume auto-sail"}));
        await page.waitForTimeout(2100); // A full sailing beat passes while paused.
        await visible(page.getByText(/^Gate 1 of 6/));
        await activate(resume);
        await visible(page.getByRole("button", {name:"Pause auto-sail"}));
      }
      await load(friend, origin, practice.pathname + practice.search);
      await visible(friend.getByRole("button", {name: "Copy challenge link", exact: true}));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      console.log("PASS", width, game, "fresh shared round, resume, finish and practice");
      await load(page, origin, hubPath);
      await visible(page.locator('main a[href="/lfg?game=' + game + '"]').getByText("Daily round complete", {exact:true}));
    }
    assert.equal(unsolicitedStudyWrites.length, 0, "Guest play requires no study writes");
    const practicePath = new URL(friend.url());
    await friend.getByText("Optional play study", {exact:true}).click();
    const login = await visible(friend.getByRole("link", {name: /Sign in to manage the study/}));
    const continuation = new URL(await login.getAttribute("href"), origin);
    assert.equal(continuation.searchParams.get("next"), practicePath.pathname + practicePath.search);
    assert.deepEqual(errors, []);
    console.log("PASS", width, "all six queue games, exact daily and practice shares, guest isolation and reload");
  } finally {
    await context.close();
    await recipient.close();
  }
}

async function checkBrowserRestrictions(browser, origin) {
  const context = await fixtureContext(browser, origin, 1024);
  try {
    await context.addInitScript(() => {
      Storage.prototype.setItem = () => { throw new DOMException("Blocked", "SecurityError"); };
      Object.defineProperty(navigator, "clipboard", {get: () => undefined});
    });
    const page = await context.newPage();
    await load(page, origin, "/lfg?game=harbor-call&practice=ee88cc11");
    await page.getByRole("button", {name: "Gull", exact:true}).click();
    await visible(page.getByText(/couldn’t save this call/));
    await page.getByRole("button", {name: "Reveal the finish"}).click();
    await page.getByRole("button", {name: "Copy spoiler-free result"}).click();
    const fallback = await visible(page.getByLabel("Copy manually"));
    assert.equal((await fallback.inputValue()).trim().split("\n").at(-1),
      origin + "/lfg?game=harbor-call&practice=ee88cc11&via=duo-share");
    await page.reload();
    await visible(page.getByRole("button", {name: "Gull", exact:true}));
    console.log("PASS blocked local storage and clipboard still allow a full round and manual sharing");
  } finally { await context.close(); }
}

const fixture = await startFixtureServer();
let browser;
try {
  browser = await openFixtureBrowser();
  for (const width of [390, 1280]) await checkWidth(browser, fixture.origin, width);
  await checkBrowserRestrictions(browser, fixture.origin);
} finally {
  await browser?.close();
  await fixture.stop();
}
