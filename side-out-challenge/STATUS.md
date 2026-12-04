# Side-Out Challenge: status for PM review

Date: 4 December 2026. Local prototype only: nothing pushed, deployed or submitted. Every file is inside `side-out-challenge/`, and the game does not depend on the Court Phantom HUD.

## Where it stands

It is a playable original Halloween volleyball arcade game: Graveyard Shift (you) vs Midnight Mob (a seeded opponent). It runs in a browser with no install. There are two lengths, Quick Play (first to 3) and the standard match (first to 7).

**Core loop.** The Mob serves. You time the receive, your setter sets, then you pick a lane (left, middle or right) and time the spike against their block and digger. You can also serve: choose a lane away from their receiver and time it. A dug ball comes back for one more exchange.

**Substitutions.** Each team gets 2 subs between rallies. A preview shows how the sub changes your timing window. The Mob answers a sub by a fixed, visible rule, and it can spend its own subs to counter.

**Same-seed rematch.** The seed decides the opening lineup, who serves first and every rally's timing. A rematch replays it exactly.

**Timing modes.**
- **Standard:** the original speed.
- **Assist:** cues run 1.5× slower and timing windows are 1.6× wider.
- Assist is the default on wide screens (interactive board, landscape tablet, desktop). Standard is the default on phones. The player can switch either way on the start screen, and `?timing=` in the URL changes the default.

**Board layout (wide screens).** The court sits on top and one centered dock sits at the bottom.
- SERVE, RECEIVE and TAP NOW share one 600×80 px slot.
- When it is time to aim, LEFT, MIDDLE and RIGHT (each 192×80 px) take over that same slot.
- SUBS sits at the left edge of the dock between rallies and hides during a rally.
- One short instruction sits above the controls.
- The timing cue is the lit control itself. There is no on-court badge and nothing flashes.
- Tapping the court still works as an extra input: tap anywhere to start or receive, or tap the lane you want to aim at.

**Phone portrait.** The single-column phone layout is unchanged.

## Evidence

All runs are local, on the current files. The browser checks use Chromium with touch emulation.

| Check | Result | What it covers |
|---|---|---|
| `node --test tests/game.test.js` | 40/40 pass | Grading, matchups, tells, seeding, serve, spike, block and dig, subs, the Mob's counter, win condition, Assist vs Standard timing |
| `node tests/verify-browser.mjs` (390×844 phone) | 51/51 pass | A full point, service switching, effects, the sub sheet, rematch, controls inside the screen |
| `node tests/verify-input.mjs` (1920×1080 touch) | 22/22 pass | No context menu in the court or dock (right-click, long-press, menu key); right-clicks and second fingers are not game inputs; rapid taps and long-presses on the court, RECEIVE/TAP NOW, lanes and SUBS each give one action; a driver-duplicated press counts once; the menu still works outside the game area |
| `node tests/verify-wide.mjs` (1920×1080 touch) | 39/39 pass | Dock layout and sizes; full points played on the dock alone in Assist and in Standard, plus our serve; a full point by court taps only; every dock tap inside the same slot; the bench sheet fits with nothing clipped; timing defaults; phone spot check |

Screenshots are in `tests/shots/` (the `wide-*` files are the board layout). How to run the game: see `README.md`. Demo outline: see `DEMO.md`.

## Open items for PM decision

1. **Not tested on real hardware.** There has been no real Promethean board and no real phone. The acceptance test of standing in one spot and playing a full rally has passed only in emulation. Next step: a 10-minute hands-on check on the board.
2. **Two instructions on screen during aiming.** The court's status line (for example "Pick a lane and tap on gold or green. Red is the block.") repeats the dock instruction. The request asked for one instruction above the controls. Options: hide the court line on wide screens while the dock instruction shows, or shorten it.
3. **Unused side space on the board.** The court keeps its portrait shape, so at 1920×1080 it fills only the middle third, and the scoreboard stretches far wider than the court. This works, but the score sits far from the play. Option: narrow the scoreboard to the court's width.
4. **Small text overlap on court.** Lane labels on the near side of the net (OPEN, BLOCK) can be partly covered by a player or the ball. This is cosmetic.
5. **Assist numbers are a first guess** (1.5× slower, 1.6× wider). They have not been tuned with real players.
6. **Design simplifications:** the Mob's counter is a fixed rule, not an AI. The art is drawn in code. There is no calibration for input lag.

## Process note

The folder was reworked between sessions, from a single-player prototype into the 3v3 version described here. In one session a scripted edit of mine briefly broke `game.js`. I found and reverted it before any further work, and the test suites above were all run afterwards.

A Restart demo button was requested in this thread, but that request was for the Court Phantom HUD (`hud/`), not for this game. Side-Out Challenge has no Restart button, and I made no HUD changes.
