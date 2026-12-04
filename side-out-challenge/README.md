# Side-Out Challenge
Original Halloween 3v3 monster volleyball arcade prototype: **Graveyard Shift** (you, orange tombstone crest) vs **Midnight Mob** (violet crescent-and-bat crest). Portrait phone layout. PLAY is first to 7; QUICK PLAY is first to 3. Self-contained: plain HTML, CSS and JavaScript, no dependencies, no imports from the rest of this repo. Not part of the Court Phantom coach simulator.
## Run
Open `side-out-challenge/index.html` in a browser (works from `file://`), or run `node serve.mjs [port]` from this folder for a LAN URL. Desktop keys: Space taps; A/S/D or 1/2/3 or arrow keys aim the spike.
## Test
```
node --test tests/game.test.js        # game logic, no install
node tests/verify-browser.mjs         # Chromium, 390x844 touch viewport, screenshots in tests/shots/
node tests/verify-wide.mjs            # Chromium, 1920x1080 with touch emulation (board layout, Assist, court taps)
node tests/verify-input.mjs           # Chromium, 1920x1080 touch: no context menu in court/dock, right-click ignored, one action per tap
```
The browser check reuses the Playwright already installed in `../hud/node_modules` (read only) and serves the game from a local port. Nothing is published.
## Timing: Assist and Standard
The start card has a TIMING toggle. Assist is the default on wide screens (landscape and at least 900 px wide, such as an interactive board). Standard is the default on phones. Add `?timing=standard` or `?timing=assist` to the URL to change the default.

- Assist: every cue (serve, receive, spike) runs 1.5x slower and every timing window is 1.6x wider. A large on-court TAP NOW (or TAP A LANE NOW) badge shows while a tap would score, and the lane buttons pulse.
- Standard: the original timing, with no on-court badge.
- Both modes play the same seeded rally plan, so rematches still replay exactly within a mode.

## Wide screens and court taps
On wide screens the court fills the left side and the controls sit bottom-right at board size. Taps on the court act as controls too: a tap starts the rally, tap anywhere to receive, and when you serve or spike the lane under your finger is your aim. SUBS still opens the bench.

Inside the court and the dock the browser context menu is suppressed (long-press, right-click, menu key), and only a primary touch, pen or left-button press counts as a game input. A right-click or synthesized right-click does nothing, and so does a second finger. If one physical tap arrives as two presses less than 50 ms apart, it counts once. Controls use `touch-action: manipulation` so double-tap zoom never fires. The rest of the page keeps normal browser behaviour. The source is still public: View Source works from anywhere outside the game area.

## How a rally works
Each side fields a **receiver**, a **setter** and a **hitter** (letter badges on the court). Your bench has two more kids.
1. **Receive.** (When they own service; the idle button says RECEIVE.) The opponent's receiver serves. A ring closes on your receiver; tap on gold or green (windows unchanged: perfect ±90 ms, good ±190 ms, scaled by matchup and role stat). A miss drops the ball and scores for them.
2. **Pass and set.** The ball visibly passes to your setter, who sets it in an arc to your hitter. A perfect pass also sweetens the set and shows where their digger will stand. A good pass shows only the block.
3. **Aim the spike.** Three lane buttons (Left, Middle, Right) are the tap input. Red lane = their block. Tap the lane on gold or green.
4. **Outcome on the court.** Open lane: floor. Block lane: good timing is stuffed back at you; perfect timing may wipe the block out or tip it back. Digger lane: perfect smashes through; good may be dug. Early taps hit the net, late taps go long.
5. **Return exchange.** A dug or tipped ball comes back over the net and you receive again, then set and spike once more. The second spike is final. The scoreboard only changes after the ball lands.
## Service switching
The seeded opener decides who serves first (the board chip shows **SERVE** when your team owns service, **RECEIVE** when theirs does). The point winner serves next: a receiving-side win flips service, a serving-side win keeps it.
When you serve, your receiver-role kid serves. Their receiver stands in one lane (labelled RECEIVER); the three lane buttons are the aim and the tap. Perfect into an open lane is an ace. Good into an open lane may be an ace or may be scooped up. Into their receiver it is returned (rarely an ace on a perfect). Early taps hit the net, late or no taps go long or are a whiff. A returned ball comes back over the net and you receive, set and spike in the normal rally.

## Reading the screen
Opening: one button (RECEIVE when they serve, SERVE when we do) and one status line, for example "Gourdon is serving." There are no header or banner pills and no timing strip. The ball rests beside the server's hand, off his face and nameplate.
Press RECEIVE and the ring appears around your receiver. The button becomes **TAP** and one instruction sits beside it: "Tap when the ring lights up." While a tap would score, the button reads **TAP NOW** and the ring turns gold or green. When you aim a serve or spike, a prompt above the lane buttons says "Serve: choose a lane" or "Spike: tap an open lane as the ring closes".
The net is a regulation-style volleyball net: tape at about 2.4 m, one metre of black mesh hanging below it, slim posts and antennae, with the floor visible underneath. The far team stands in three separate lanes (receiver at the back, setter and hitter in front), inside the sidelines, with heads and nameplates above the net top. The ball is off-white with broad curved seams; it rotates only while it travels.

## Teams, benches and the Mob's answer
- Graveyard Shift: Mossy (scarecrow), Nyx (witch), Pip (imp) start; bench Bramble (Frankenstein, receive), Zip (vampire, spike), Bones (skeleton, sets), Wisp (ghost, all-rounder). Each stands in its role: receiver crouched with a forearm platform, setter hands above the forehead, hitter arm cocked.
- Midnight Mob: Gourdon, Vesper, Wrapt start (seeded roles); bench Ghoulia, Fang, Hexa, Grimm. Budget: 2 subs, shown as pips under the team name.
- Each side has 2 subs. Tap SUBS between rallies, pick a bench player, then the named player and role they replace. Before you commit, each option shows the ms change and the Mob's deterministic answer: if the monster in that role does not already beat your new player, the first bench monster (fixed order) whose type does comes in, and the sheet shows the resulting window. The bench monster walks on from the right.

## Feedback
- Ace, clean kill and stuff block each have their own stamp (ACE!, KILL!, STUFF BLOCK!), court effect (gold starburst, green crater, red block flash), screen tint, sound and vibration pattern. The visuals work with no sound or vibration.
- Accepted taps get a short ring on the control and a 10 ms vibration request where the browser supports it.
- The ball is matte with broad, unequal curved panels. It rests still in the server's hand, floats with no spin on serves, rolls slowly on passes and sets, and rolls fast on spikes.

## Subs and counter (older notes)
Tap SUBS between rallies, choose a bench kid, then choose whose role they take. Each bench card lists its Receive / Set / Spike percentages, and each role option states the effect in ms (Bramble: easier receive; Zip: stronger spike, fewer digs, blocks break; swapping into the wrong role shows a worse window). 2 subs per match. The opponent has one counter: if your new player is not already beaten by the monster in that role, it rotates its lineup (visible glide) so a type that beats them takes that role. Types: sun beats root beats moon beats sun.
Rematch replays the same seed: same opening lineup, timings and lanes.
## Monster tells
| Monster | Type | Tell |
|---|---|---|
| Gourdon (pumpkin) | root | Ring closes at a steady pace. |
| Vesper (bat) | moon | Ring blinks out twice. |
| Wrapt (mummy) | sun | Ring stalls mid-wind-up, then lunges. |
The tell follows the role: the serving monster for receive, the blocking monster for the spike.
## Files
`game.js` (pure logic), `ui.js`, `style.css`, `index.html`, `serve.mjs`, `tests/game.test.js`, `tests/verify-browser.mjs`, `tests/verify-wide.mjs`, `DEMO.md`.
