# Premium details release checklist

The signed-out production audit used the homepage, Kayn guides, build comparison, the item directory, Boots of Swiftness, Player Stats, and Search. This pass changes existing destinations. Saved build editions and social visibility rules still apply.

| # | Detail | Where to check |
|---|---|---|
| 1 | Feed recovery | Retry refreshes in place. The storage readiness probe from PR #62 checks the expected schema with a timeout. The release check separately fails on a rendered feed error. Resolving the production incident requires production diagnostics. |
| 2 | First screen | The daily guide and a collapsed last-game lookup leave room for a conversation. |
| 3 | Champion choices | Both Kayn forms link to their sections above the publishing and filter controls. |
| 4 | Credible effects | Catalog ingestion detects unresolved variables and suspect durations. Bastionbreaker retains verified information and discloses incomplete values. |
| 5 | Save confirmation | Save to playbook confirms inline, retains focus, links to the exact entry, and checks saved editions for a returning member. |
| 6 | Primary action | Save is the primary button within each build. Secondary publishing and comparison links follow the guides. |
| 7 | Alignment | The daily feature, review disclosure, tab heading and post rows share the home gutter. |
| 8 | Spacing | Tight, group and section intervals separate item rows, actions and builds. |
| 9 | Keep related words together | Guide patch and core price remain together at narrow widths. Long guide titles can wrap. |
| 10 | Metadata | The guide labels editorial origin, mode and guide patch. Shop costs carry a separate patch when necessary. |
| 11 | Gold | Item rows, accessible item labels and comparison slots use grouped digits. |
| 12 | Navigation icons | Internal guide actions use the shared icon family. In-place lookup and disclosures use their own controls. |
| 13 | Portraits | The daily feature uses the bundled square champion crop at 52 pixels. Smaller champion controls retain their existing Riot portraits. |
| 14 | Color | The champion and item art carry the color in the daily feature. The surrounding surface uses the page background. |
| 15 | Mobile navigation | The active destination gets the visible text treatment; all destinations retain accessible names. |
| 16 | Decision sentence | Each build starts with its authored use case before the inventory and trade-off. |
| 17 | Core strip | Item artwork, item detail links and independent preview controls appear together. |
| 18 | Completion cost | The guide totals both items using the same price function as Compare. Missing catalog entries suppress the total. |
| 19 | Situational swaps | Each swap leads with the game situation, replacement and trade-off; this existing order survives direct sharing. |
| 20 | Changed slots | Compare shows replacements, additions and removals by slot. |
| 21 | Path names | Named guides appear in the comparison summary. Custom comparisons retain their A/B fallback. |
| 22 | Edition changes | The playbook compares the saved core with the current guide and shows the changed item's slot, old icon and replacement. |
| 23 | Daily rationale | Why today introduces the editorial observation on the homepage. |
| 24 | Exact share links | Guide and swap shares include their champion and guide; the requested swap opens at its own anchor. |
| 25 | Chat cards | Guide metadata points to a 1200 × 630 PNG with the champion, form, guide patch and core item art. It renders from bundled art. |
| 26 | Item directory | Rows show price and a known item category. Numeric ID lookup still works. |
| 27 | Item previews | Preview content separates verified base stats from the named effects. |
| 28 | Touch | Item info targets are at least 44 × 44 CSS pixels on touch devices. Item names still open the detail route. |
| 29 | Recipes | Item details distinguish total price, available components and known combine cost. |
| 30 | Player search | Name matches are emphasized. Riot tag, region and community account identity are separate. |
| 31 | Region | Lookup remembers an intentional region on the device. A supplied region wins on entry through a shared URL. |
| 32 | Match timing | Shared cards, discussion previews and history rows label playing time separately from elapsed time. |
| 33 | Rating evidence | A rated row opens the existing explanation for that exact match. Unrated rows retain their reason. |
| 34 | Viewed player | Scoreboards distinguish the player with text and a row edge that remains visible in grayscale. |
| 35 | Exact timestamps | Post options expose the original UTC timestamp; compact rows retain relative time. |
| 36 | Back navigation | Home history entries preserve their page, expanded threads and visible row offset. Restoration checks the current viewer. |
| 37 | New posts | A bounded visibility-filtered count offers an explicit refresh and keeps existing posts still while reading. |
| 38 | Unread divider | A device-local per-viewer marker identifies new visible peer replies on return. |
| 39 | Reply context | The reply field names the recipient and includes the topic when available. |
| 40 | Undo | Removing a saved discussion or unfollowing offers a short undo using the existing server actions. |
| 41 | Draft recovery | Restored replies and match-question drafts acknowledge recovery and keep their original context. |
| 42 | Tag proofreading | A tagged draft can be previewed through the published text renderer. |
| 43 | Contextual empty result | A successful empty champion build search invites a second-item discussion. Read failures keep their distinct status. |
| 44 | Continue a daily game | The index reads existing device saves and identifies unfinished and complete daily rounds. |
| 45 | Commitment | Each game describes its actual format, including scans, guesses, groups or optional auto-sail. |
| 46 | Queue interruption | Optional auto-sail pauses on loss of focus or visibility and requires explicit resume. Other games advance on player input. |
| 47 | Challenge shares | Daily date or practice mode and a spoiler-safe result can be copied; recipients open the exact seed. |
| 48 | Confirmation motion | Save feedback uses a short transition and respects reduced motion. |
| 49 | Stable layout | Portraits and core icons reserve their boxes. Prices use tabular numerals, and new posts wait for explicit insertion. |
| 50 | Keyboard flow | Visible focus and scroll clearance work with sticky navigation. Item previews support Escape and their links retain keyboard navigation. |
