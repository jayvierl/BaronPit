import { createHash } from "node:crypto";
import type { NextResponse } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { postgres } from "../../test/postgres";
import { q } from "./db";
import { TERMS_VERSION } from "./account-policy";
import { guestKeyForCookie } from "./guest-vote";
import { POST as vote } from "../app/api/social/vote/route";

vi.mock("@neondatabase/serverless", async () => ({ neon: (await import("../../test/postgres")).neonForTests }));
const jar = vi.hoisted(() => ({ map: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => jar.map.has(name) ? { value: jar.map.get(name) } : undefined,
    set: (name: string, value: string) => { jar.map.set(name, value); },
    delete: (name: string) => { jar.map.delete(name); },
  }),
}));

const SESSION_TOKEN = "c".repeat(64);
const request = (body: unknown) => new Request("https://app.test/api/social/vote", {
  method: "POST",
  headers: { "Content-Type": "application/json", origin: "https://app.test" },
  body: JSON.stringify(body),
});
const guestCookieOf = (res: NextResponse) => res.cookies.get("wp_guest_voter")?.value;

beforeAll(async () => {
  vi.stubEnv("DATABASE_URL", "postgresql://fixture:fixture@ep-fixture.invalid/ward_smoke");
  vi.stubEnv("VERCEL_ENV", "development");
  vi.stubEnv("RESEND_API_KEY", "inert-test-value");
  vi.stubEnv("AUTH_RATE_KEY", "");
  vi.stubEnv("SAFETY_PAUSE_PUBLICATION", "false");
  await q`SELECT 1`;
  await postgres.exec(`
    INSERT INTO wp_users(id,email,display_name,avatar_hue,age_band,terms_version,terms_accepted_at) VALUES
      (1,'1@fixtures.invalid','Viewer',31,'adult','${TERMS_VERSION}',now()),
      (2,'2@fixtures.invalid','Main',22,'adult','${TERMS_VERSION}',now());
    INSERT INTO wp_rooms(id,slug,name,kind) VALUES (1,'general','General','general');
    INSERT INTO wp_posts(id,author_id,kind,body,status,room_id,data) VALUES
      (12,2,'poll','plain poll','visible',1,'{"options":["A","B"]}'),
      (20,2,'poll','open ballot','visible',1,'{"options":["A","B","C","D"]}'),
      (21,2,'poll','closed ballot','visible',1,'{"options":["A","B","C","D"]}'),
      (25,2,'poll','reconciliation ballot','visible',1,'{"options":["A","B","C","D"]}'),
      (26,2,'poll','cap ballot','visible',1,'{"options":["A","B","C","D"]}'),
      (27,2,'poll','other poll','visible',1,'{"options":["A","B"]}');
    INSERT INTO wp_daily_calls(day,post_id,title,opens_at,closes_at) VALUES
      ('2026-11-28',20,'Open ballot',now()-interval '1 hour',now()+interval '1 hour'),
      ('2026-11-27',21,'Closed ballot',now()-interval '2 days',now()-interval '1 day'),
      ('2026-11-26',25,'Reconciliation ballot',now()-interval '1 hour',now()+interval '1 hour'),
      ('2026-11-25',26,'Cap ballot',now()-interval '1 hour',now()+interval '1 hour');
  `);
  await q`INSERT INTO wp_sessions(user_id,token_hash,expires_at)
    VALUES(1,${createHash("sha256").update(SESSION_TOKEN).digest("hex")},now()+interval '1 day')`;
}, 30000);
beforeEach(() => { jar.map.clear(); });
afterAll(async () => { await postgres.close(); vi.unstubAllEnvs(); });

describe("guest voting route", () => {
  it("records a guest vote and issues a signed httpOnly guest cookie", async () => {
    const res = await vote(request({ postId: 20, optionIdx: 1 }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("wp_guest_voter=");
    expect(setCookie).toMatch(/httponly/i);
    const cookie = guestCookieOf(res);
    expect(cookie).toBeTruthy();
    const guestKey = guestKeyForCookie(cookie!);
    expect(guestKey).toBeTruthy();
    expect(await q`SELECT option_idx FROM wp_guest_poll_votes WHERE post_id=20 AND guest_key=${guestKey}`)
      .toEqual([{ option_idx: 1 }]);
  });

  it("replays and changes a guest vote under the same cookie without double counting", async () => {
    const first = await vote(request({ postId: 20, optionIdx: 0 }));
    const cookie = guestCookieOf(first)!;
    jar.map.set("wp_guest_voter", cookie);
    expect((await vote(request({ postId: 20, optionIdx: 0 }))).status).toBe(200);
    expect((await vote(request({ postId: 20, optionIdx: 2 }))).status).toBe(200);
    // No fresh cookie is issued once the browser presents a valid one.
    expect(guestCookieOf(await vote(request({ postId: 20, optionIdx: 2 })))).toBeUndefined();
    const guestKey = guestKeyForCookie(cookie);
    expect(await q`SELECT option_idx FROM wp_guest_poll_votes WHERE post_id=20 AND guest_key=${guestKey}`)
      .toEqual([{ option_idx: 2 }]);
  });

  it("rejects invalid options and closed ballots with the account path's statuses", async () => {
    expect((await vote(request({ postId: 20, optionIdx: 9 }))).status).toBe(400);
    expect((await vote(request({ postId: 12, optionIdx: 3 }))).status).toBe(400);
    expect((await vote(request({ postId: 12, optionIdx: 1.5 }))).status).toBe(400);
    const closed = await vote(request({ postId: 21, optionIdx: 0 }));
    expect(closed.status).toBe(409);
    expect(await closed.json()).toMatchObject({ error: "Daily Call voting has closed." });
  });

  it("treats a tampered guest cookie as a brand-new guest", async () => {
    jar.map.set("wp_guest_voter", "f".repeat(64) + "." + "0".repeat(64));
    const res = await vote(request({ postId: 20, optionIdx: 3 }));
    expect(res.status).toBe(200);
    const cookie = guestCookieOf(res);
    expect(cookie).toBeTruthy();
    expect(cookie).not.toContain("f".repeat(64));
  });

  it("fails closed to sign-in-only when no signing secret is configured", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    try {
      const res = await vote(request({ postId: 20, optionIdx: 0 }));
      expect(res.status).toBe(401);
      expect(await res.json()).toMatchObject({ error: "Sign in first." });
      expect(guestCookieOf(res)).toBeUndefined();
    } finally {
      vi.stubEnv("RESEND_API_KEY", "inert-test-value");
    }
  });

  it("an account vote through the route supersedes the browser's guest vote", async () => {
    // Ballot 25, not 20: the shared "local" test connection's per-ballot
    // guest cap on 20 is already spent by the three guests above.
    const guestRes = await vote(request({ postId: 25, optionIdx: 0 }));
    const cookie = guestCookieOf(guestRes)!;
    const guestKey = guestKeyForCookie(cookie);
    jar.map.set("wp_guest_voter", cookie);
    jar.map.set("wp_session", SESSION_TOKEN);
    expect((await vote(request({ postId: 25, optionIdx: 2 }))).status).toBe(200);
    expect(await q`SELECT post_id FROM wp_guest_poll_votes WHERE post_id=25 AND guest_key=${guestKey}`).toEqual([]);
    expect(await q`SELECT option_idx FROM wp_poll_votes WHERE post_id=25 AND user_id=1`).toEqual([{ option_idx: 2 }]);
  });

  it("caps a connection at three new guest votes on one ballot, then points to sign-in", async () => {
    // Every request below arrives without a guest cookie, so each mints a
    // fresh guest identity from the same connection — the stuffing pattern.
    for (let i = 0; i < 3; i++) {
      jar.map.clear();
      expect((await vote(request({ postId: 26, optionIdx: 0 }))).status).toBe(200);
    }
    jar.map.clear();
    const fourth = await vote(request({ postId: 26, optionIdx: 0 }));
    expect(fourth.status).toBe(429);
    expect(await fourth.json()).toMatchObject({
      error: "Too many guest votes from this connection on this poll — sign in to vote instead.",
    });
    // A different poll is unaffected for the same connection.
    expect((await vote(request({ postId: 27, optionIdx: 1 }))).status).toBe(200);
    // And signing in remains a working path on the capped ballot.
    jar.map.clear();
    jar.map.set("wp_session", SESSION_TOKEN);
    expect((await vote(request({ postId: 26, optionIdx: 2 }))).status).toBe(200);
    expect(await q`SELECT option_idx FROM wp_poll_votes WHERE post_id=26 AND user_id=1`).toEqual([{ option_idx: 2 }]);
  });

  it("keeps the plain account path working with no guest cookie present", async () => {
    jar.map.set("wp_session", SESSION_TOKEN);
    expect((await vote(request({ postId: 12, optionIdx: 1 }))).status).toBe(200);
    expect(await q`SELECT option_idx FROM wp_poll_votes WHERE post_id=12 AND user_id=1`).toEqual([{ option_idx: 1 }]);
  });
});
