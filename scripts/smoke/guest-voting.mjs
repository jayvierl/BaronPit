import assert from "node:assert/strict";

// Guest voting on the fixture Daily Call ballots seeded in transport.mjs:
// 524 is inside its window, 525 closed yesterday. Raw fetch is used because
// the run's journey() helper only carries the fixed session cookies — the
// guest cookie has to be captured from Set-Cookie and replayed by hand.
// Returns the number of passed assertions so run.mjs can add them to its
// journey count.
export async function checkGuestVoting({ origin, session }) {
  let passed = 0;
  const vote = (body, cookie) => fetch(origin + "/api/social/vote", {
    method: "POST",
    headers: { origin, "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
    redirect: "manual",
    signal: AbortSignal.timeout(20000),
  });
  const page = async (cookie) => {
    const res = await fetch(origin + "/post/524", {
      headers: cookie ? { cookie } : {},
      signal: AbortSignal.timeout(20000),
    });
    assert.equal(res.status, 200);
    // React separates adjacent text nodes with comments in the server response.
    return (await res.text()).replaceAll("<!-- -->", "");
  };

  function assertSingleVote(html, chosen) {
    const tally = html.match(/<ul aria-label="Vote totals">([\s\S]*?)<\/ul>/)?.[1];
    assert.ok(tally, "the vote breakdown is available");
    for (const option of ["A", "B", "C", "D"]) {
      const result = option === chosen ? "1 vote (100%)" : "0 votes (0%)";
      assert.ok(tally.includes(`<li>Fixture call ${option} — ${result}</li>`), `expected option ${option} to have ${result}`);
    }
  }

  // A guest votes on the open ballot: 200, a signed httpOnly guest cookie
  // is issued, and the tally moves to one vote on the chosen option.
  const first = await vote({ postId: 524, optionIdx: 0 });
  assert.equal(first.status, 200);
  const setCookie = first.headers.get("set-cookie") ?? "";
  const match = setCookie.match(/wp_guest_voter=[^;]+/);
  assert.ok(match, "guest vote issues the wp_guest_voter cookie");
  assert.match(setCookie, /httponly/i);
  const guest = match[0];
  passed++;
  let html = await page(guest);
  assertSingleVote(html, "A");
  passed++;

  // A replayed vote does not double count, and changing the vote moves
  // the guest's single count to the new option.
  assert.equal((await vote({ postId: 524, optionIdx: 0 }, guest)).status, 200);
  html = await page(guest);
  assertSingleVote(html, "A");
  passed++;
  assert.equal((await vote({ postId: 524, optionIdx: 2 }, guest)).status, 200);
  html = await page(guest);
  assertSingleVote(html, "C");
  passed++;

  // The same browser signs in and votes differently: the guest vote is
  // superseded, so the ballot still totals exactly one vote — the account's.
  assert.equal((await vote({ postId: 524, optionIdx: 1 }, guest + "; wp_session=" + session)).status, 200);
  html = await page("wp_session=" + session);
  assertSingleVote(html, "B");
  passed++;
  html = await page(guest);
  assertSingleVote(html, "B");
  passed++;

  // Closed ballots and invalid options reject guests with the same
  // statuses account votes get.
  assert.equal((await vote({ postId: 525, optionIdx: 0 }, guest)).status, 409);
  passed++;
  assert.equal((await vote({ postId: 524, optionIdx: 9 }, guest)).status, 400);
  passed++;
  return passed;
}
