# Demo outline (about 2 minutes)
Status: playable prototype. 40 logic tests, a 51-check Chromium run at 390x844 (phone) and a 32-check run at 1920x1080 with touch emulation pass. Not tested on a real phone or a real Promethean board.
1. Open on a phone or emulator (seed 1031: Gourdon serves first; one RECEIVE button and the line "Gourdon is serving."). It is an original arcade side game, not the Court Phantom HUD.
2. Play one rally: Receive, pass to setter, set arc, aim a lane (red = block), watch the outcome, then the score.
3. Winning that point flips service: chip and button switch to SERVE. Serve into their labelled receiver lane with good timing to show the return coming back over the net, then finish the rally.
4. Win the point on your serve: you keep serving. Let your serve go (no swing): they score and the chip flips back to RECEIVE.
5. Aim into the digger lane for a dig, or sub: SUBS, Bramble for Mossy shows "Easier receive" with ms, and the opponent counter rotates its lineup.
6. Finish to 3 and press REMATCH: ownership, score and lineups return to the seeded opener.
## Verified in the browser run (tests/verify-browser.mjs)
- Receive then serve ownership flips both ways (their serve -> our win -> our serve; our lost serve -> their serve).
- Serving-side win keeps service. A served ball into their receiver is returned and plays into a normal rally to a point.
- Scoreboard moved once per point in order (1-0, 2-0, 2-1, 3-1), only after the ball landed.
- Rematch reset ownership to the seeded opener (after the match ended with us serving) and replayed identical first-rally timings and lanes.
- Dig return exchange, block stuff, sub sheet, counter, no horizontal overflow, no page errors.
## Opening and timing pass (verified at 390x844)
- Opening shows exactly one Receive label (the button). No header pill, banner pill or idle timing strip. Status line: "Gourdon is serving." With our service the one button reads SERVE.
- Idle ball rests beside Gourdon at hand height, clear of his face and nameplate (geometry checked), and does not move or spin.
- After RECEIVE: ring appears around the receiver, button reads TAP, and "Tap when the ring lights up." sits beside it (SUBS is hidden in that row). In the scoring window the button reads TAP NOW; gold and green stay as feedback on the ring.
- Service switching, serve into a return, retention, rematch reset, far-team formation, sub tradeoffs and lane controls still pass.
- Screenshots: tests/shots/opening-390x844.png and tests/shots/active-receive-390x844.png (also final-2-serve and final-3-spike).

## Net and ball pass (verified at 390x844)
- Net is built like a real volleyball net: top tape at 73 px (about 1.35 x a 54 px player at the net line), but only a 30 px band of black mesh hanging below it, so the court shows underneath. Slim posts outside the sidelines, white tape, thin red and white antennae.
- Ball is off-white with a broad blue band, a broader gold band and a thin blue line. All markings are clipped to the ball, so none run past its edge.
- Idle ball is held beside the server at shoulder height, clear of his face and of every nameplate (checked).
- Ball paths clear the 73 px tape. Screenshots: tests/shots/opening-390x844.png, final-3-spike-390x844.png, net-390x844.png.

## Polish pass (verified in Chromium at 390x844, phone emulation)
- Team names and crests on the scoreboard, point calls, side-out messages and result screen; serve marker moves with service.
- First to 7 by default; Quick Play first to 3. Both rematches keep the seed and length and replay identically.
- Four-player benches on both sides; Midnight Mob answered Bramble-for-Mossy with Hexa-for-Gourdon exactly as the sheet predicted (receive window 185 ms), and its pips dropped from 2 to 1.
- Ace, kill and stuff feedback each distinct; still visible with audio and vibration removed.
- Haptics: the run records navigator.vibrate requests (10 ms tap pulse; ace, kill, stuff patterns). It does not prove a device vibrates. iOS Safari has no vibration API.
- Screenshots: tests/shots/opening-390x844.png, active-receive-390x844.png, serve-aim-390x844.png, motion-serve-a/b.png, spike-aim-390x844.png, motion-spike-a/b.png, fx-ace.png, fx-kill.png, fx-stuff.png, sub-sheet-preview.png, mob-sub-done.png, result-first-to-7.png, result-quick-play.png.

## Board pass (verified in Chromium at 1920x1080, touch emulation; tests/verify-wide.mjs)
- Assist is the default on the wide start card and Standard stays selectable. Assist cue on seed 1031: 1853 ms, against 1235 ms in Standard.
- A full point was played with court taps only (start, receive, spike into the open lane), and the score went 1-0.
- RECEIVE/SERVE button and all three serve and spike lanes are 178-573 px wide and 302 px tall, placed between y 734 and 1037. SUBS is 119 px tall.
- The bench sheet shows all 8 buttons on one screen with no scrolling and no clipped text.
- Phone portrait spot check: Standard default, single column layout. The full phone suite still passes.
- Screenshots: tests/shots/wide-00 to wide-08.
- Not checked: a real board's touch latency or palm rejection, or viewing distance.

## Simplified
- Your serve is one timed tap plus a lane; ace odds come from a seeded roll. Only receive, serve and spike are timed.
- Opponent serves are not aimed; their serve always comes at your receiver.
- Counter is a fixed rule. Art is procedural canvas shapes. Not tested on real devices or other browsers.
