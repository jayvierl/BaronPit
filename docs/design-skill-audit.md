# Baron Pit design skill audit

Reviewed December 10, 2026 (Chicago), against main at `5256d37`. The installed user collection contained 41 web, design and engineering skills and one unrelated restaurant-operations skill. All 41 primary design skill files and all 68 Markdown resources reached by following their package-relative links opened successfully. This checked readability and file resolution. External sites, heading anchors and named third-party tools were outside the integrity check.

## Findings in the product

1. **A single long tag could make an entire thread scroll sideways.** In a local PostgreSQL fixture, a reply contained ordinary champion and item links plus a 72-character label for a missing catalog entry. On a 320 px viewport, the original document was 1,198 px wide. Allowing the chip text to wrap and constraining the chip to its parent brought it back to 320 px. A missing entry still has its stored display name.
2. **The same catalog interaction had two implementations.** Build items had a floating preview that handled Escape, outside clicks and viewport edges. Post tags had a separate delayed hover card positioned relative to the tag. The two could stay open together and the latter could be clipped by an ancestor. Both now use one preview link with a portal, viewport-aware positioning, keyboard dismissal and a cancellable hover delay. Build rows retain their dedicated touch preview button. Inline tags retain single-tap navigation to the catalog.
3. **Loading an item icon moved its title.** The build preview now reserves the 44 px artwork column before delayed item data arrives. Text can still grow vertically as the description loads. The existing game-asset component gives tagged catalog entries initials when artwork cannot be loaded.
4. **Pause showed the wrong frame.** The original build hid a game card's decoded video on pause, revealing the poster. The repaired player keeps the actual paused frame visible. The reduced-motion preference still selects a still image and can change while the page is open.

These are local production-build observations. A narrow viewport and touch emulation exercise layout and input handling. Physical iPhone pinch zoom, assistive technology and field layout-shift or retention metrics require separate evidence.

## Fourteen newest skills

| Skill | Decision for Baron Pit |
| --- | --- |
| apple-design | Keep predictable focus, immediate dismissal and a stable reading position. The current Threads-style navigation and Baron palette already establish the app's identity. |
| ask-sonner | Keep preview state beside its link. A toast would duplicate that feedback. Revisit for a cross-page, undoable action. |
| break-ui | Tested a real saved reply containing two normal tags and an unbroken fallback name. The regression runs through the post route. |
| emil-design-eng | Reused one lightweight preview interaction across builds and conversations. Kept the underlying links usable for navigation. |
| find-animation-opportunities | Reviewed the tooltip and pause control as candidates. Immediate inspection and dismissal serve this repeated reading task. |
| fix-layout-shift | Reserved space for the late-loading item icon. This is a component-level fix. Site-wide performance metrics need field measurements. |
| gestures | Retained tap-to-open links and scrollable descriptions. There is no draggable sheet or swipe action in this change. |
| interrupt-ui | Exercised switching preview targets, pressing Escape, pausing a video, restarting with the keyboard and changing motion preference during playback. |
| learn-taste | The existing parity standard already records the owner's preference for restrained chrome and readable posts. It remains the design reference. |
| mobile-native | Constrained the preview to the visual viewport and preserved the 44 px build preview control. Device-level testing remains open. |
| prototype | The failures were reproducible on existing screens. A temporary fixture supplied the worst-case state without adding a public demo or destination. |
| remove-animations | Preserved the approved optional game-card loop and eliminated the visible jump on pause. Repeated catalog inspection warrants immediate feedback. |
| write-swift | The shipped client is a Next.js web app. No native Swift target was identified. |
| improve-animations | Used as a read-only review reference. The playback regression and implementation live in the app's existing video component and browser suite. |

## Earlier design and engineering skills

| Skill | Fit and disposition |
| --- | --- |
| deslop | Consolidated the two preview interaction paths and removed their duplicate timers, markup and styles. |
| better-accessibility | Checked accessible names, focus, Escape dismissal, intact link destinations and reduced motion. A full screen-reader pass remains separate. |
| better-layout | Allowed long labels to wrap inside a reply and placed floating content outside clipping ancestors. |
| better-writing | Kept existing catalog-unavailable copy and removed the redundant type footer in tag previews. |
| better-typography | Checked the worst-case label at the normal text size. Wrapping preserves the whole name. |
| better-colors | Kept the established blue champion and orange item chips in both themes. Existing text and names also identify their purpose. |
| better-ui | Reused the existing game-asset icon and preview surface across both paths. |
| better-motion | Retained user-controlled video, reduced-motion handling and immediate keyboard feedback. |
| better-interface | Reviewed the combined thread-to-catalog and build-to-item journeys. |
| build-design | A source design or new screen would justify a design-to-code pass. This pass repairs existing controls. |
| interface-review | Available for focused, explicitly requested diff reviews. An independent source and browser review covered the motion fix. |
| explain-interface | Suitable for a requested visual teardown. Here the deliverables are implementation and evidence. |
| break | A broad scenario renderer overlaps with break-ui. The production-build fixture reproduced the exact issue at lower cost. |
| state-machine | A state gallery would be valuable for a redesigned composer. The preview transition regression covers this smaller control. |
| variant | Design alternatives are useful for a subjective choice. Overflow and incorrect pause behavior have objective acceptance checks. |
| grill-me | The owner already specified the reading, mobile and motion goals. Another interview would add friction. |
| viewport-audit | Prior work covered route-wide widths. This pass checks the open tooltip and worst-case thread contents those ordinary-width checks missed. |
| afk | A broad autonomous review overlaps with the current work. The bounded browser fixtures supply reproducible evidence. |
| ask-emil | Useful for choosing among similar motion skills. This review records which one owns assessment and which one drives the fix. |
| upskill | The resource check found overlap but no missing capability that warrants a new project skill. |
| choreograph | Coordinated entrances would delay repeated reading. No sequence was added to the feed. |
| pick-ui-library | Native links, video, CSS and the existing portal cover these controls. Dependency footprint stays constant. |
| animation-performance | Checked decoded media, stable playback time and reduced-motion removal of the video element. GPU/frame-time profiling remains separate. |
| review-animations | Useful for reviewing a specific motion diff. In this case a browser regression distinguishes a frozen frame from a hidden video. |
| animate | No new animation was required to expose catalog facts or show playback state. |
| animate-expo | There is no React Native or Expo delivery target in this repository. |
| animation-vocabulary | A shared terminology reference. Here the observed issue is a poster replacement during pause, which can be tested directly. |

## How to use the collection

Start with one real task and a failing fixture. Use the narrowest diagnostic skill that distinguishes the causes. Make the change in the shared component, then test the original input and a neighboring surface that uses the same code. In particular, a motion audit, an animation implementation guide and a motion-removal guide serve different stages. Running all three as edit passes on the same control could produce conflicting changes.

The catalog, touch and keyboard regressions run through `scripts/smoke/tag-picker.mjs` and `scripts/smoke/player-match-review.mjs`. Their local fixture uses synthetic accounts and data. Neither requires production writes.
