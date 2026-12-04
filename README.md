# Baron Pit — League of Legends, together

![Baron Pit](public/baron-hero.png)

**[baronpit.com](https://baronpit.com)** is a social home for League of Legends players: look up any player, talk about the games you just played, and find a ranked duo partner who actually fits how you play.

## What you can do

- **Player lookup** — public player pages with Riot's ranked record by queue and up to 100 recent matches in supported public queues.
- **Match discussion** — share a game and discuss it with the community: posts, comments, polls, and the Daily Call.
- **Find a duo** — community profiles and duo matching built on your most recent 20 games, with verified-by-API looking-for-group posts.
- **Rooms** — broad community rooms plus a room for every champion.
- **Guest voting** — vote in community polls without an account.
- **Champion & item pages** — browse every champion and item, with community discussion attached.

Sign-in is passwordless: a magic link or a 6-digit email code. No password, no download.

**Play now: https://baronpit.com**

## Development

This is the source for [baronpit.com](https://baronpit.com), Vercel project `ward-party`. The brand comes from `NEXT_PUBLIC_APP_NAME`.

### Run

Use Node 24, as in CI. Node 22.12 or later in the 22.x release line also works. Run `npm ci` and `npm run dev`. Use `npm test`, `npm run lint`, `npx tsc --noEmit`, `npm run build` and then `npm run smoke:all` to verify a release. Install the CI browsers once with `npx playwright install --with-deps webkit chromium`. The browser suite checks tagging, desktop and mobile scoreboards, and a two-account discussion. Captures default to a temporary directory. Set `SMOKE_SCREENSHOTS` to choose their location. The smoke command runs the built application on loopback with synthetic PostgreSQL data. It uses no real account, database, Riot key or email recipient.

Run `npm run check:release -- https://baronpit.com` after promotion. This checks public page content for both the social/duo release and the Baron release. Compare the live deployment ID with the one reviewed before promotion.

### Configuration

Set secrets in the appropriate Vercel environment or in a local, ignored env file. The example file contains variable names only. Production uses `DATABASE_URL`. A Vercel preview can use a dedicated `WARD_PREVIEW_DATABASE_URL`. Without that setting the preview serves the public catalog and read-only pages and labels community data unavailable. This prevents a review deployment from migrating a database shared with production.

Resend needs a verified sender and canonical origin. Set `AUTH_PUBLIC_ALIASES` to the comma-separated HTTPS origins of other verified project domains where existing users sign in. Each email returns to the same origin as its draft. The app will accept the Vercel system origin or an explicit `APP_ORIGIN`. Riot lookup uses a server-side key. A public player lookup or a claim cannot establish ownership. Leave verified duo matching off until the RSO client is approved, configured and tested. Native media intake stays paused. Moderators can review canonical links to supported video providers for outbound sharing.

### Persistence and deployment

The database stores one replaceable player snapshot with up to 100 recent matches. The first 20 supply social summaries. The older portion belongs to the player lookup. Refresh freshness is ten minutes. A user-published match card keeps the selected summary. The only historical series records a maximum of one rank observation per player, queue and UTC date. A past-season line requires recorded rank observations. Persistent social records and protected moderation records use separate tables. A revision check skips setup on an up-to-date database. An upgrade uses an ordered, advisory-locked transaction. Keep older account and social data when rolling forward.

Deploy this directory to the existing `ward-party` project. Check the live alias immediately before promotion for intervening releases. Run the smoke suite on the exact source bundle, check the preview and review the safety release gates with the owner before changing the live alias.

### Sharing the release with Muse

Muse and Codex share [jayvierl/BaronPit](https://github.com/jayvierl/BaronPit) on `main`. Fetch `origin/main` before starting work. Vercel deploys changes to the shared branch to `baronpit.com` on the `ward-party` project. For a release uploaded from local files, compare the deployment's source file hashes with the checkout before pushing. The production build checks the original emblem and hero, optimized images, icons and champion portrait sheet in `public/`. GitHub's Verify workflow runs on pull requests and pushes to `main` using fixture data. To gate production on it, enable a pull request requirement and the Application status check in the repository settings once GitHub has run it.

To bring a bundled release into an existing clone, run `git fetch /path/to/Baron-Pit-community-sprint.bundle main`, then `git merge --ff-only FETCH_HEAD`. This preserves the release's commit identity. If either branch has advanced, compare the two histories and reconcile the changes before pushing.

## Docs

- [Integrated League community release](docs/integrated-community/README.md) covers the champion, item, build, match and conversation paths, mobile verification and rollout.
- [Match discussion implementation and release review](docs/match-discussion/README.md) covers explicit game sharing, social discovery, privacy, two-account verification and operational readiness.
- [Muse's original audit](AUDIT.md) records the initial problems. Some findings were already repaired when this source was recovered.
- [Baron Pit round-two audit](BARON-ROUND-2-AUDIT.md) covers the production-source reconciliation and the six Baron feature checks. [Muse's round-one handoff](CODEX-DEEP-AUDIT.md) is preserved for comparison.
- [Engineering handoff](ENGINEERING-HANDOFF.md) records the newer findings, changes, measurements and release checks.
- [Engineering runbook](docs/RUNBOOK.md) covers incident first response, rollback, database restore, kill switches and Riot key rotation.
- [Muse's original build brief](docs/league-social-app-build-brief-for-codex.md), [moderation research](docs/league-social-app-moderation-spec.md), [community feature research](docs/ward-party-40-features-deep-dive.md), and [second audit handoff](BARON-PIT-AUDIT-FOR-CODEX.md) give the product context behind the first release.
- [Community safety operations](COMMUNITY-SAFETY.md) covers staffing, evidence, appeals, emergency controls and urgent paging.
- [Duo and media operations](DUO-AND-MEDIA.md) covers verified first contact, existing public objects and upload prerequisites.
- [Duo appreciation and tipping](DUO-TIPPING.md) covers the proposed money flow and the external decisions it requires.
- [Community pilot](PILOT.md) covers recruitment, useful replies, retention, costs, and the investment decision. The public pilot opens at `/pilot` and the private results at `/admin/pilot`.

---

Baron Pit is a fan-made community project. It is not affiliated with or endorsed by Riot Games.
