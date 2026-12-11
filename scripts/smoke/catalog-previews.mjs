import assert from "node:assert/strict";
import { load, localPost, visible } from "./browser-helpers.mjs";

export async function checkPublishedPreviews(page, origin) {
  const body = "Try [[c:Ashe|Ashe]] with [[i:3031|Infinity Edge]]. [[c:Missing|" + "W".repeat(72) + "]]";
  const { commentId } = await localPost(page, origin, "/api/social/comments", { postId: 521, body }, 200);
  await page.setViewportSize({ width: 320, height: 520 });
  await load(page, origin, "/post/521#reply-" + commentId);
  const row = page.locator("#reply-" + commentId);
  await page.waitForLoadState("networkidle");
  const fits = () => document.documentElement.scrollWidth <= document.documentElement.clientWidth;
  assert.ok(await page.evaluate(fits), "Long catalog tags wrap inside a narrow reply");
  const tip = page.getByRole("tooltip");
  for (const label of ["Ashe, champion", "Infinity Edge, item"]) {
    const link = row.getByRole("link", { name: label, exact: true });
    await link.focus();
    await visible(tip);
    assert.equal(await tip.count(), 1);
    assert.equal(await link.getAttribute("aria-describedby"), await tip.getAttribute("id"));
    const box = await tip.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 320, "The open preview stays in view");
  }
  await page.keyboard.press("Escape");
  await tip.waitFor({ state: "hidden" });
  assert.equal(await row.getByRole("link", { name: "Infinity Edge, item" }).evaluate(link => link === document.activeElement), true);
}
