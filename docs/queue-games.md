# Queue games and Signal Sweep

Research and design review, December 9, 2026. The audience is a player waiting for a League match, their duo on voice, or someone watching a stream. These are different jobs. A great practice tool for the player can be difficult for a spectator to follow.

## What people actually play

| Reference and evidence | Player loop | What travels to Baron Pit |
|---|---|---|
| LoLdle. Its live menu offered Classic, Quote, Ability, Emoji, and Splash. Classic opened with a champion input and yesterday’s answer. [Game](https://loldle.net/classic) | Make a guess, inspect clues, guess again. A shared daily answer gives friends something to compare. Champion knowledge and spelling are part of the experience. | A common daily board and a result people can compare. Keep the required knowledge low so a new duo can play together. |
| LoL Dodge Game. The maker lists dodge, skillshots, kiting and farming. Its high-score page asks for a run video. [Modes](https://loldodgegame.com/play/) · [High scores](https://loldodgegame.com/highscore/) | Move or aim repeatedly, fail, restart, chase a better run. Mechanical practice gives the player an immediate reason to play. | Borrow the short attempt. A reflex test competes with the queue alert for attention and puts mouse and touchscreen players on different footing. A public leaderboard would also create verification work. |
| LoL Guessr. The instructions ask players to identify where a small map section belongs. [Instructions](https://loldodgegame.com/lol-guessr/) | Inspect a visual clue, name a location, see the reveal. A viewer can point to the same location before the player commits. | Give each tile a spoken coordinate. “Try C2” works over voice and in a stream chat. Draw an original chart. |
| Champdle. Its Quadra Lore board displayed sixteen named tiles and a Submit action. [Board](https://www.champdle.com/play/quadra/lore) | Examine the same evidence, propose groups, submit. People can debate a move with the board still on screen. | Keep prior readings visible. A partner joining halfway through can reconstruct the decision. |
| Rankdle. The site offered creator-hosted events and clip submissions and explains audience participation in its FAQ. [Events](https://rankdle.com/) · [FAQ](https://rankdle.com/faq) | A creator and viewers assess the same clip, predict an outcome, then compare. | The valuable moment is committing before the reveal. A local daily puzzle delivers that without video hosting, player judgments, or a clip moderation queue. |
| Jump King on a League stream. Dot Esports reported on January 28, 2020 that Faker played while queued and tabbed back to League. [Report and embedded clip](https://dotesports.com/league-of-legends/faker-rage-quits-jump-king) | Each jump has a visible goal. Someone arriving mid-attempt can follow immediately. | One glance should explain what is at stake. Preserve the position the instant a player acts so accepting a match has no penalty. |

These observations establish mechanics and one documented queue use. They do not establish current streamer adoption, typical queue duration, or a traffic effect. Interruption and replay trade-offs above are design judgments.

## The playable adaptation

Signal Sweep lives in Find a duo. You start with a free reading on a 4×4 harbor chart. Two reefs obstruct the signal path. Each sweep reports the shortest horizontal or vertical water path to the beacon. Spend up to two sweeps, then call the coordinate. Landing a sweep on the beacon wins immediately.

The reefs matter. On an unobstructed square, scanning the same two adjacent corners solves every location. Here the daily seed changes the layout, opening and beacon. The generator admits only openings with multiple candidates and at least one strategy that solves the board within budget. Choosing a less informative sweep can still leave uncertainty. Optional highlights mark cells consistent with every reading. Coordinates, text, and reef patterns also work without color.

Daily boards roll at midnight UTC. Date-specific links reopen the same chart. Practice gives a duo another shared board after the daily. Both modes save the most recent twelve played rounds in local browser storage. There are no accounts, timers, audio, uploads, prizes, paid services, or calls to Riot or Neon in the game. The surrounding website uses its existing shell. Original mechanics, chart, and symbols keep the game independent of Riot art and data. The product operator should reflect the feature in the registered product description through the usual portal review process. [Riot general policy](https://developer.riotgames.com/policies/general) · [Riot fan project policy](https://www.riotgames.com/en/legal)

## Can it bring people back?

A player sends their spoiler-free result to a duo. The recipient opens that exact puzzle, plays as a guest, and can return tomorrow for a fresh board. That is a specific distribution path. A copy-button click alone cannot establish that anyone opened the link.

For a two-week pilot, invite a small group of existing duos to play during their normal queues. Ask each pair to explain one reading in their own words, put the game away on a queue pop, and try to resume later. An opening that needs spoken instructions or loses a move warrants a fix before more content. Ask streamers whether a viewer can join mid-round and call a coordinate before the reveal. A small interview cohort can expose confusion; it cannot establish a retention lift.

For a separately instrumented pilot, count first sweeps per game visitor, finished boards per starter, recipients who start from a shared result, and starters returning on a *different* UTC day within seven days. Report denominators, sample size, test-account exclusions and device-only measurement limits. Compare against the existing duo-page baseline over the same weekdays and check that duo discovery continues to work. Repeat daily play and recipient starts are the signals for expanding. No new tracking ships in this version. If players enjoy it once but do not share or return, interview them before investing in a second game.

## Arcade release

Find a duo now also opens the [queue arcade](https://baronpit.com/lfg?game=arcade). Signal Sweep retains its previous saved rounds and links. Five additional original games cover different ways to pass a queue:

| Game | Play with a duo |
|---|---|
| Cargo Clues | Read the shipping dispatch aloud. Each wrong cargo guess reveals another clue. |
| Crew Sort | Discuss which three supplies belong to each crew before committing a group. |
| Channel Run | Steer through six gates, collecting flares and avoiding reefs. Take one step at a time or opt into two-second auto-sailing. |
| Harbor Guess | Match a four-tile fragment to an original map. A partner can call out a coordinate from the landmarks. |
| Harbor Call | Compare ferry schedules, lock a prediction and let everyone call the finish before revealing the answer. |

Every mode has a dated daily, shareable practice rounds and a pre-game challenge link. Result links carry the puzzle identifier and an attribution flag. Friends start with their own board and can compare results over voice or chat. Guest play saves on-device. The separate voluntary measurement pilot is described in the [study and metric definitions](./queue-games-pilot.md).

After a production build, run `npm run smoke:queue` with the repository's Chromium fixture to check guest play, keyboard and touch, resumed rounds and shared links.
