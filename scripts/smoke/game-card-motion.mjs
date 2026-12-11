import assert from "node:assert/strict";
import { load, visible } from "./browser-helpers.mjs";

export async function checkGameCardMotion(page, origin) {
  await load(page, origin, "/?summary=tonight");
  const card = page.locator(".spotlight [data-motion]");
  await card.scrollIntoViewIfNeeded();
  const video = card.locator("video");
  assert.equal(await video.count(), 0, "Reduced motion starts with only the poster");

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await visible(card.getByRole("button", { name: "Pause game animation" }));
  await page.waitForFunction(() => document.querySelector(".spotlight video")?.currentTime > 0.1);
  await card.getByRole("button", { name: "Pause game animation" }).click();
  await page.waitForFunction(() => document.querySelector(".spotlight video")?.paused === true);
  assert.equal(await video.isVisible(), true, "Pausing keeps the decoded frame on screen");
  const frozen = await video.evaluate(async element => {
    const time = element.currentTime;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return [time, element.currentTime];
  });
  assert.equal(frozen[0], frozen[1], "The paused frame stays still");

  await card.getByRole("button", { name: "Play game animation" }).press("Enter");
  await page.waitForFunction(time => {
    const element = document.querySelector(".spotlight video");
    return element && !element.paused && element.currentTime !== time;
  }, frozen[1]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await video.waitFor({ state: "detached" });
  assert.equal(await card.locator("img").isVisible(), true, "Changing preferences restores the poster");
}
