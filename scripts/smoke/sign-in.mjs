import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { startFixtureServer } from "./fixture-server.mjs";
import { fixtureContext, load, openFixtureBrowser, visible } from "./browser-helpers.mjs";

const fixture = await startFixtureServer({ demo: true });
const { origin, codes, mailbox } = fixture;
let browser;
try {
  browser = await openFixtureBrowser();
  for (const width of [390, 1280]) {
    const mobile = width < 500;
    const context = await fixtureContext(browser, origin, width, true, mobile, mobile);
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const email = mobile ? "demo-river@example.invalid" : "demo-lane@example.invalid";
    await load(page, origin, "/profile/edit");
    assert.equal(new URL(page.url()).searchParams.get("next"), "/profile/edit");
    if (mobile) {
      // Reproduce an early tap/autofill on a slow device before hydration reconciles the form.
      let resume;
      const paused = new Promise(resolve => { resume = resolve; });
      await page.route("**/_next/static/**/*.js", async route => { await paused; await route.continue(); });
      await page.reload({ waitUntil: "commit" });
      try {
        await page.getByLabel("Email address", { exact: true }).fill(email);
        assert.equal(await page.getByRole("button", { name: /Have a code/ }).isDisabled(), true);
      } finally { resume(); }
    } else {
      await page.getByLabel("Email address", { exact: true }).fill(email);
    }
    await page.getByRole("button", { name: /Have a code/ }).click();
    const code = page.getByLabel("6-digit code from the email");
    assert.equal(await page.locator("main form").count(), 1);
    assert.equal(await page.getByLabel("Email address", { exact: true }).inputValue(), email);
    await code.fill("123 456");
    assert.equal(await code.inputValue(), "123456", "Formatting is removed before enforcing six digits");
    await page.getByRole("button", { name: "Back to email sign-in" }).click();
    assert.equal(await page.getByLabel("Email address", { exact: true }).inputValue(), email);
    await page.getByRole("button", { name: "Email me a sign-in link" }).click();
    await visible(page.getByRole("heading", { name: "Check your email" }));
    assert.equal(await page.locator("main input[type=email]").count(), 0, "No repeated email entry required");
    for (let i = 0; i < 40 && !codes.get(email); i++) await delay(50);
    assert.ok(codes.has(email) && mailbox.has(email), "Received test-only email in fixture mailbox");
    if (mobile) {
      await code.fill(codes.get(email) === "111111" ? "222222" : "111111");
      await page.getByRole("button", { name: "Sign in with code" }).click();
      await visible(page.getByRole("alert").filter({ hasText: /code doesn't match/i }));
      await page.waitForFunction(() => document.activeElement?.id === "signin-code");
      const previousLink = mailbox.get(email);
      await page.getByRole("button", { name: "Request another email" }).click();
      for (let i = 0; i < 100 && mailbox.get(email) === previousLink; i++) await delay(100);
      assert.ok(mailbox.get(email) !== previousLink, "Resend issued a fresh fixture email");
      await visible(page.getByRole("status").filter({ hasText: "Another email was requested" }));
      const current = codes.get(email);
      await code.fill(current.slice(0, 3) + " " + current.slice(3));
      await code.press("Enter");
    } else {
      const link = new URL(mailbox.get(email));
      await load(page, origin, link.pathname + link.hash);
      await visible(page.getByRole("button", { name: "Sign in to my account" }));
      assert.equal((await context.cookies()).some(c => c.name === "wp_session"), false);
      await page.getByRole("button", { name: "Sign in to my account" }).click();
    }
    await page.waitForURL(url => url.pathname === "/profile/edit");
    assert.ok((await context.cookies()).some(c => c.name === "wp_session"));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await context.close();
    console.log(`PASS ${mobile ? "mobile formatted code + recovery" : "desktop explicit email-link confirmation"} returns to profile editor`);
  }

  const context = await fixtureContext(browser, origin, 390, true, true, true);
  const page = await context.newPage();
  const email = "signup@example.invalid";
  await load(page, origin, "/signin?mode=signup&next=%2Frooms%3Ffrom%3Dwelcome%23room-directory");
  await page.getByLabel("Age group").selectOption("child");
  assert.equal(await page.getByLabel("Email address", { exact: true }).count(), 0);
  await page.getByLabel("Age group").selectOption("teen");
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Send my welcome link" }).click();
  await visible(page.getByRole("heading", { name: "Check your email" }));
  for (let i = 0; i < 40 && !codes.get(email); i++) await delay(50);
  assert.ok(codes.has(email));
  await page.getByLabel("6-digit code from the email").fill(codes.get(email));
  await page.getByRole("button", { name: "Sign in with code" }).click();
  await visible(page.getByLabel("Age group"));
  assert.equal(await page.getByLabel("Age group").inputValue(), "teen", "The declared age group stays selected in this browser");
  const confirm = page.getByRole("button", { name: "Confirm and sign in" });
  assert.equal(await confirm.isDisabled(), true, "Terms acceptance is required");
  await page.getByRole("checkbox").check();
  await confirm.click();
  await page.waitForURL(url => url.pathname === "/rooms" && url.search === "?from=welcome" && url.hash === "#room-directory");
  await context.close();
  console.log("PASS account creation requires eligibility and terms, and preserves query and fragment");
} finally {
  await browser?.close();
  await fixture.stop();
}
