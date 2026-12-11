import assert from "node:assert/strict";
import { load } from "./browser-helpers.mjs";

export async function checkDelayedComposer(page, origin) {
  for (const visitorStartsSearching of [true, false]) {
    await load(page, origin, "/");
    await page.waitForFunction(() => !document.querySelector("#compose button:disabled") && document.querySelector("#compose textarea"));
    // Hold back the real fixture editor until after the fragment navigation.
    const delayed = await page.locator("#compose").evaluateHandle(editor => {
      const placeholder = document.createComment("delayed editor");
      editor.replaceWith(placeholder);
      return { editor, placeholder };
    });
    try {
      await page.evaluate(() => new Promise(resolve => {
        window.addEventListener("hashchange", () => resolve(), { once: true });
        location.hash = "compose";
      }));
      const search = page.getByRole("combobox", { name: "Riot ID", exact: true });
      if (visitorStartsSearching) {
        await search.focus();
        await search.pressSequentially("Ja");
      }
      await delayed.evaluate(({ editor, placeholder }) => placeholder.replaceWith(editor));
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const expected = visitorStartsSearching ? search : page.locator("#compose textarea");
      assert.ok(await expected.evaluate(el => el === document.activeElement),
        visitorStartsSearching ? "A late editor must preserve the visitor’s new focus" : "An uninterrupted compose link focuses the late editor");
    } finally {
      await delayed.dispose();
    }
  }
}
