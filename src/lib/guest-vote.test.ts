import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { postgres } from "../../test/postgres";
import { q } from "./db";
import { getPost, castPollVote, castGuestPollVote } from "./social";
import { runDailyCall } from "./daily-call";
import { guestKeyForCookie, guestVotingEnabled, issueGuestVoter } from "./guest-vote";
import type { User } from "./auth";

vi.mock("@neondatabase/serverless", async () => ({ neon: (await import("../../test/postgres")).neonForTests }));
vi.mock("./riot", async importOriginal => ({ ...await importOriginal<typeof import("./riot")>(), confirmedPatch: async () => "16.23.1" }));

const viewer: User = { id: 1, email: "viewer@example.invalid", displayName: "Viewer", avatarHue: 1, createdAt: "2025-01-01", bio: "", bannedUntil: null, strikeCount: 0, ageBand: "adult", termsCurrent: true };
const OPTIONS4 = JSON.stringify({ options: ["A", "B", "C", "D"] });

beforeAll(async () => {
  vi.stubEnv("DATABASE_URL", "postgresql://fixture:fixture@ep-fixture.invalid/ward_smoke");
  vi.stubEnv("VERCEL_ENV", "development");
  vi.stubEnv("RESEND_API_KEY", "inert-test-value");
  vi.stubEnv("AUTH_RATE_KEY", "");
  await q`SELECT 1`;
  await postgres.exec(`
    INSERT INTO wp_users(id,email,display_name,avatar_hue) VALUES
      (1,'1@fixtures.invalid','Viewer',31),(2,'2@fixtures.invalid','Main',22);
    INSERT INTO wp_rooms(id,slug,name,kind) VALUES (1,'general','General','general');
    INSERT INTO wp_posts(id,author_id,kind,body,status,room_id,data) VALUES
      (12,2,'poll','plain poll','visible',1,'{"options":["A","B"]}'),
      (13,2,'poll','tally poll','visible',1,'{"options":["A","B"]}'),
      (20,2,'poll','open ballot','visible',1,'${OPTIONS4}'),
      (24,2,'poll','reconciliation ballot','visible',1,'${OPTIONS4}'),
      (21,2,'poll','closed ballot','visible',1,'${OPTIONS4}'),
      (22,2,'poll','future ballot','visible',1,'${OPTIONS4}'),
      (23,2,'poll','removed poll','removed',1,'{"options":["A","B"]}');
    INSERT INTO wp_daily_calls(day,post_id,title,opens_at,closes_at) VALUES
      ('2026-11-28',20,'Open ballot',now()-interval '1 hour',now()+interval '1 hour'),
      ('2026-11-26',24,'Reconciliation ballot',now()-interval '1 hour',now()+interval '1 hour'),
      ('2026-11-27',21,'Closed ballot',now()-interval '2 days',now()-interval '1 day'),
      ('2026-11-29',22,'Future ballot',now()+interval '1 hour',now()+interval '2 hours');
    SELECT setval(pg_get_serial_sequence('wp_users','id'), (SELECT max(id) FROM wp_users));
  `);
}, 30000);
afterAll(async () => { await postgres.close(); vi.unstubAllEnvs(); });

const newGuest = () => {
  const issued = issueGuestVoter();
  if (!issued) throw new Error("guest voting should be enabled in this fixture");
  return issued;
};

describe("guest voter cookie", () => {
  it("round-trips a signed cookie to its stored guest_key and rejects tampering", () => {
    const issued = newGuest();
    expect(guestKeyForCookie(issued.cookieValue)).toBe(issued.guestKey);
    const flipped = issued.cookieValue.slice(0, -1) + (issued.cookieValue.endsWith("0") ? "1" : "0");
    expect(guestKeyForCookie(flipped)).toBeNull();
    expect(guestKeyForCookie("not-a-cookie")).toBeNull();
    expect(guestKeyForCookie(undefined)).toBeNull();
    // The stored key is the token's hash, never the cookie material itself.
    expect(issued.guestKey).not.toBe(issued.cookieValue.split(".")[0]);
  });

  it("fails closed when no signing secret is configured", () => {
    const mintedWhileEnabled = newGuestValue();
    vi.stubEnv("RESEND_API_KEY", "");
    try {
      expect(guestVotingEnabled()).toBe(false);
      expect(issueGuestVoter()).toBeNull();
      expect(guestKeyForCookie(mintedWhileEnabled)).toBeNull();
    } finally {
      vi.stubEnv("RESEND_API_KEY", "inert-test-value");
    }
  });
});

// A cookie value minted while the secret was configured, checked after it is gone.
let minted = "";
function newGuestValue() {
  if (!minted) minted = newGuest().cookieValue;
  return minted;
}

describe("guest poll vote store", () => {
  it("records one counted vote per guest, idempotent on replay and changeable while open", async () => {
    const guest = newGuest();
    expect(await castGuestPollVote(guest.guestKey, 12, 0)).toBe("recorded");
    expect(await castGuestPollVote(guest.guestKey, 12, 0)).toBe("recorded");
    expect(await q`SELECT option_idx FROM wp_guest_poll_votes WHERE post_id=12 AND guest_key=${guest.guestKey}`)
      .toEqual([{ option_idx: 0 }]);
    expect(await castGuestPollVote(guest.guestKey, 12, 1)).toBe("recorded");
    const rows = await q`SELECT option_idx, updated_at >= created_at AS touched FROM wp_guest_poll_votes WHERE post_id=12 AND guest_key=${guest.guestKey}`;
    expect(rows).toEqual([{ option_idx: 1, touched: true }]);
    // A second guest is a second counted vote.
    const other = newGuest();
    expect(await castGuestPollVote(other.guestKey, 12, 1)).toBe("recorded");
    expect(await q`SELECT count(*)::int AS n FROM wp_guest_poll_votes WHERE post_id=12`).toEqual([{ n: 2 }]);
  });

  it("rejects invalid options and non-visible polls", async () => {
    const guest = newGuest();
    expect(await castGuestPollVote(guest.guestKey, 12, 2)).toBe("unavailable");
    expect(await castGuestPollVote(guest.guestKey, 12, 4)).toBe("unavailable");
    expect(await castGuestPollVote(guest.guestKey, 12, -1)).toBe("unavailable");
    expect(await castGuestPollVote(guest.guestKey, 12, 0.5)).toBe("unavailable");
    expect(await castGuestPollVote(guest.guestKey, 23, 0)).toBe("unavailable");
    expect(await q`SELECT post_id FROM wp_guest_poll_votes WHERE guest_key=${guest.guestKey}`).toEqual([]);
  });

  it("enforces the Daily Call window identically to account votes", async () => {
    const guest = newGuest();
    expect(await castGuestPollVote(guest.guestKey, 20, 3)).toBe("recorded");
    expect(await castGuestPollVote(guest.guestKey, 21, 0)).toBe("closed");
    expect(await castGuestPollVote(guest.guestKey, 22, 0)).toBe("unavailable");
    // The database guard trigger backstops direct writes on a closed ballot.
    await q`INSERT INTO wp_guest_poll_votes(post_id,guest_key,option_idx) VALUES (21,${guest.guestKey},1)
      ON CONFLICT (post_id,guest_key) DO NOTHING`;
    expect(await q`SELECT post_id FROM wp_guest_poll_votes WHERE post_id=21 AND guest_key=${guest.guestKey}`).toEqual([]);
  });

  it("composes tallies from account and guest votes with the right myVote per viewer", async () => {
    const guestA = newGuest();
    const guestB = newGuest();
    expect(await castPollVote(viewer, 13, 0)).toBe("recorded");
    expect(await castGuestPollVote(guestA.guestKey, 13, 1)).toBe("recorded");
    expect(await castGuestPollVote(guestB.guestKey, 13, 1)).toBe("recorded");
    expect(await getPost(13, null, guestA.guestKey)).toMatchObject({ pollResults: [1, 2], myVote: 1 });
    expect(await getPost(13, viewer)).toMatchObject({ pollResults: [1, 2], myVote: 0 });
    expect(await getPost(13, null)).toMatchObject({ pollResults: [1, 2], myVote: null });
  });
});

describe("signup reconciliation", () => {
  it("an account vote supersedes the same browser's guest vote atomically", async () => {
    const guest = newGuest();
    expect(await castGuestPollVote(guest.guestKey, 24, 1)).toBe("recorded");
    expect(await castPollVote(viewer, 24, 2, guest.guestKey)).toBe("recorded");
    expect(await q`SELECT post_id FROM wp_guest_poll_votes WHERE post_id=24 AND guest_key=${guest.guestKey}`).toEqual([]);
    // Exactly one counted vote remains on the ballot, and it is the account's.
    expect(await getPost(24, null)).toMatchObject({ pollResults: [0, 0, 1, 0] });
    expect(await getPost(24, viewer)).toMatchObject({ pollResults: [0, 0, 1, 0], myVote: 2 });
  });

  it("a guest vote stays counted when the account never votes on that poll", async () => {
    const guest = newGuest();
    expect(await castGuestPollVote(guest.guestKey, 13, 0)).toBe("recorded");
    // The same person signs in and votes on a DIFFERENT poll: no supersession here.
    expect(await castPollVote(viewer, 12, 0, guest.guestKey)).toBe("recorded");
    expect(await q`SELECT option_idx FROM wp_guest_poll_votes WHERE post_id=13 AND guest_key=${guest.guestKey}`)
      .toEqual([{ option_idx: 0 }]);
  });

  it("without the guest cookie at vote time there is nothing to reconcile", async () => {
    // Documents the link: reconciliation keys off the guest_key presented
    // with the account vote. A guest vote from another browser is untouched.
    const guest = newGuest();
    expect(await castGuestPollVote(guest.guestKey, 12, 1)).toBe("recorded");
    expect(await castPollVote(viewer, 12, 1)).toBe("recorded");
    expect(await q`SELECT option_idx FROM wp_guest_poll_votes WHERE post_id=12 AND guest_key=${guest.guestKey}`)
      .toEqual([{ option_idx: 1 }]);
  });
});

describe("per-ballot guest cap", () => {
  // The cap keys on the connection's IP digest, passed the way the route
  // passes it. Each test uses its own digest so buckets never interact.
  const capHits = async (digest: string, postId: number) =>
    q`SELECT array_length(hits,1) AS n FROM wp_action_windows WHERE bucket=${`guest-vote-post:${digest}:${postId}`}`;

  it("caps new guest votes per connection on one ballot at three per day", async () => {
    const digest = "cap-digest-a";
    const guests = [newGuest(), newGuest(), newGuest(), newGuest()];
    expect(await castGuestPollVote(guests[0].guestKey, 20, 0, digest)).toBe("recorded");
    expect(await castGuestPollVote(guests[1].guestKey, 20, 1, digest)).toBe("recorded");
    expect(await castGuestPollVote(guests[2].guestKey, 20, 2, digest)).toBe("recorded");
    expect(await castGuestPollVote(guests[3].guestKey, 20, 3, digest)).toBe("capped");
    // The rejected vote left no row, and exactly three cap hits were counted.
    expect(await q`SELECT post_id FROM wp_guest_poll_votes WHERE post_id=20 AND guest_key=${guests[3].guestKey}`).toEqual([]);
    expect(await capHits(digest, 20)).toEqual([{ n: 3 }]);
    // The same connection still votes as a guest on a different poll.
    expect(await castGuestPollVote(guests[3].guestKey, 12, 0, digest)).toBe("recorded");
  });

  it("never counts a guest's own replay or change against the cap", async () => {
    const digest = "cap-digest-b";
    const guest = newGuest();
    expect(await castGuestPollVote(guest.guestKey, 20, 0, digest)).toBe("recorded");
    for (const option of [0, 1, 2, 3, 0]) {
      expect(await castGuestPollVote(guest.guestKey, 20, option, digest)).toBe("recorded");
    }
    expect(await capHits(digest, 20)).toEqual([{ n: 1 }]);
    // Two more distinct guests from this connection still fit; a third caps.
    expect(await castGuestPollVote(newGuest().guestKey, 20, 1, digest)).toBe("recorded");
    expect(await castGuestPollVote(newGuest().guestKey, 20, 1, digest)).toBe("recorded");
    expect(await castGuestPollVote(newGuest().guestKey, 20, 1, digest)).toBe("capped");
  });

  it("does not consume cap on closed ballots or invalid options", async () => {
    const digest = "cap-digest-c";
    const guest = newGuest();
    expect(await castGuestPollVote(guest.guestKey, 21, 0, digest)).toBe("closed");
    expect(await castGuestPollVote(guest.guestKey, 20, 9, digest)).toBe("unavailable");
    expect(await castGuestPollVote(guest.guestKey, 23, 0, digest)).toBe("unavailable");
    // All three slots remain for genuine new votes from this connection.
    expect(await castGuestPollVote(newGuest().guestKey, 20, 0, digest)).toBe("recorded");
    expect(await castGuestPollVote(newGuest().guestKey, 20, 0, digest)).toBe("recorded");
    expect(await castGuestPollVote(newGuest().guestKey, 20, 0, digest)).toBe("recorded");
    expect(await castGuestPollVote(newGuest().guestKey, 20, 0, digest)).toBe("capped");
  });

  it("leaves account votes untouched once the cap is hit", async () => {
    const digest = "cap-digest-d";
    for (let i = 0; i < 3; i++) {
      expect(await castGuestPollVote(newGuest().guestKey, 20, 0, digest)).toBe("recorded");
    }
    expect(await castGuestPollVote(newGuest().guestKey, 20, 0, digest)).toBe("capped");
    expect(await castPollVote(viewer, 20, 1)).toBe("recorded");
    expect(await q`SELECT option_idx FROM wp_poll_votes WHERE post_id=20 AND user_id=1`).toEqual([{ option_idx: 1 }]);
  });
});

describe("daily call freeze", () => {
  it("freezes a combined account + guest tally", async () => {
    const guestA = newGuest();
    const guestB = newGuest();
    // Ballot 21 is already closed; write its votes as they would have stood
    // at close by moving the window instead of the votes.
    await q`UPDATE wp_daily_calls SET opens_at=now()-interval '2 days', closes_at=now()+interval '1 hour' WHERE post_id=21`;
    expect(await castPollVote(viewer, 21, 0)).toBe("recorded");
    expect(await castGuestPollVote(guestA.guestKey, 21, 0)).toBe("recorded");
    expect(await castGuestPollVote(guestB.guestKey, 21, 3)).toBe("recorded");
    await q`UPDATE wp_daily_calls SET closes_at=now()-interval '1 minute' WHERE post_id=21`;
    await runDailyCall(new Date());
    // Account vote (option 0) + guest A (option 0) + guest B (option 3).
    expect(await q`SELECT tally FROM wp_daily_calls WHERE post_id=21`).toEqual([{ tally: [2, 0, 0, 1] }]);
  });
});
