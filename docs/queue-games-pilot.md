# Queue games pilot

## What the counters measure

Open **Optional play study** in any queue game to see account settings. Sign in and opt in to include this browser’s subsequent game actions. On an additional browser, open the study control once while signed in to the enrolled account. Games remain available to guests when the database is unavailable. Cached puzzle moves and study consent are independent.

The first eligible opt-in starts a shared 14-calendar-day UTC window. Named QA accounts in `PILOT_FIXTURE_EMAILS`, configured staff, pilot hosts, reserved test domains and the system account are excluded. Put real QA logins in the existing exclusion list before operating against production. Run smoke tests against the fixture database. A preview uses the existing isolated preview database.

Use **Admin → Pilot results → Queue games pilot** (`/admin/pilot`). The existing admin allowlist controls access. Inspect the sample and denominators before interpreting percentages. On days 15–28 staff can read the completed totals. Withdrawal and account deletion remove participant rows immediately. The patch-watch daily cleanup removes all participant records once the window reaches 28 days. A non-identifying UTC opening date remains to prevent inadvertent re-enrollment. Staff who want to retain a decision should record the aggregate totals before that cleanup.

| Measure | Numerator | Denominator |
|---|---|---|
| First move | Account/game/UTC-day combinations with a first committed action | Combinations opened by a consenting player |
| Completion | Started combinations also recording a finish | Started combinations |
| Link copying | Combinations recording a successful challenge or result copy | Reported as a count |
| Shared recipients | Distinct volunteers who started from a result link marked `via=duo-share` | Distinct volunteers who opened a marked link |
| Seven-day daily return | Eligible starters who started any current-day puzzle on one of the seven subsequent UTC dates | First current-day starters whose seven subsequent full UTC dates fit inside the observed window |

The site counts each combination once, including when events arrive out of order or players replay practice. Shared starts require the marker on the started game; opening a link and later starting from the ordinary duo page only counts toward shared opens. The marker identifies a link type. It contains no sender, and someone can open their own link. Returns across browsers require the same consenting account and an enabled browser. Archived boards and practice starts are excluded from daily returns. The counters measure opt-in participants and game-days, not total site traffic, link sends, unique rounds, or incremental lift.

## Field procedure

1. Invite existing duos through an independently authorized channel. Explain the optional two-week study and leave participation voluntary. Offer both keyboard and phone play. Record the immediately preceding two-week duo-page baseline from existing aggregate analytics if available.
2. Ask players to invite a partner using the result link. Observe whether the partner can make a first move unaided and whether a queue pop interrupts or destroys a round. Use short interviews to distinguish unclear rules from an expected early exit.
3. During week one, check shared opens, first moves and finishes. Shared opens with few shared starts suggest testing entry instructions before building more games. Cross-check whether the existing Find a duo path remains usable.
4. After the observation window, record the matured return numerator and denominator plus the window dates and sample limitations. Review both repeat daily play and invited-player starts when deciding whether to expand.

Schema generation 12 adds two empty cascade-linked tables. It needs no paid services, old-row backfill, tracking pixel or new scheduler. Reverting the application disables collection; keep the additive tables and honor withdrawal and retention if a rollback outlasts the pilot.
