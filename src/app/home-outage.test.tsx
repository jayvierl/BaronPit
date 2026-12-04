import { expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import HomePage from "./page";

vi.mock("@/lib/auth", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/auth")>(),
  getCurrentUser: async () => { throw Error("session storage unavailable"); },
}));

it("keeps a returning visitor on the requested feed and serves the editorial during a session outage", async () => {
  const html = renderToStaticMarkup(await HomePage({searchParams: Promise.resolve({tab:"following"})}));
  expect(html).toContain("Practice scenario");
  expect(html).toContain("Contact the safety team");
  expect(html).not.toContain("Create account");
});
