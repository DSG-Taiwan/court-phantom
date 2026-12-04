// Browser check for Side-Out Challenge on a phone viewport in Chromium.
// Local only: serves the four game files in-process on 127.0.0.1. Uses the Playwright already installed under ../hud/node_modules.
// Run: node tests/verify-browser.mjs   (screenshots go to tests/shots/)
// Haptics: navigator.vibrate is replaced by a recorder, so this proves the game *asks* for vibration. It cannot prove a device buzzes.
import { createRequire } from 'node:module';
import http from 'node:http';
import { readFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const require = createRequire(import.meta.url);
const { chromium } = require(join(root, '..', 'hud', 'node_modules', 'playwright'));
const SO = require(join(root, 'game.js'));
const shots = join(here, 'shots');
mkdirSync(shots, { recursive: true });

// Seeds by seeded opener: OPP = the Mob serves first, YOU = Graveyard Shift serves first.
const OPP = [1031, ...Array.from({ length: 50 }, (_, i) => i)].find((s) => SO.newMatch(s).opener === 'opp');
const YOU = Array.from({ length: 50 }, (_, i) => i).find((s) => SO.newMatch(s).opener === 'you');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const allowed = ['/index.html', '/game.js', '/ui.js', '/style.css'];
const server = http.createServer((req, res) => {
  let p = new URL(req.url, 'http://x').pathname; if (p === '/') p = '/index.html';
  if (!allowed.includes(p)) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'content-type': types[p.slice(p.lastIndexOf('.'))] + '; charset=utf-8', 'cache-control': 'no-store' });
  res.end(readFileSync(join(root, p)));
}).listen(0, '127.0.0.1'); // any free port, so a stale run can never block this one
await new Promise((r) => server.once('listening', r));
const PORT_USED = server.address().port;

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`); };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
// Record vibration requests instead of relying on hardware.
await ctx.addInitScript(() => { window.__vib = []; Object.defineProperty(Navigator.prototype, 'vibrate', { configurable: true, value: function (p) { window.__vib.push(p); return true; } }); });
let page = await ctx.newPage();
const errors = [];
const watch = (pg) => { pg.on('pageerror', (e) => errors.push(String(e))); pg.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); };
watch(page);

const shot = (n) => page.screenshot({ path: join(shots, n + '.png') });
const dbg = (fn, arg) => page.evaluate(fn, arg);
const waitPhase = (p, ms = 15000) => page.waitForFunction((p) => window.__soDebug.phase === p, p, { timeout: ms });
const tapCenter = async (sel) => { const b = await page.locator(sel).boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); };
async function tapAt(sel, offset) {
  await page.waitForFunction((o) => { const m = window.__soDebug.msToContact(); return window.__soDebug.phase === 'ring' && m !== null && m <= o; }, offset, { polling: 'raf', timeout: 15000 });
  await tapCenter(sel);
}
const goodOffset = () => dbg(() => { const r = window.__soDebug.match.rally; return Math.round(145 * r.mult); });
const text = (sel) => page.locator(sel).innerText();
const openLaneJs = () => dbg(() => { const rl = window.__soDebug.match.rally; return [0, 1, 2].find((l) => l !== rl.block && l !== rl.dig); });
const startLog = () => dbg(() => { window.__log = []; clearInterval(window.__logT); window.__logT = setInterval(() => { const s = window.__soDebug.shown; const k = s.you + '-' + s.opp; if (window.__log[window.__log.length - 1] !== k) window.__log.push(k); }, 8); });
const stampNow = () => dbg(() => { const s = document.getElementById('stamp'); return { cls: s.className, text: s.innerText.replace(/\n/g, ' '), op: Number(getComputedStyle(s).opacity) }; });

async function newGame(seed, quick = false) {
  await page.goto(`http://127.0.0.1:${PORT_USED}/`);
  await page.fill('#seedIn', String(seed));
  await page.tap(quick ? '#quick' : '#start');
  await waitPhase('idle');
}
// One receiving rally that ends in a clean kill.
async function receiveAndKill() {
  await tapCenter('#go'); await waitPhase('ring');
  await tapAt('#go', 0);
  await waitPhase('ring', 20000);
  await tapAt(`.lane[data-lane="${await openLaneJs()}"]`, 0);
}
// One serving rally that is a perfect serve away from their receiver: an ace.
async function aceServe() {
  await tapCenter('#go'); await waitPhase('ring');
  const lane = await dbg(() => { const rl = window.__soDebug.match.rally; return [0, 1, 2].find((l) => l !== rl.recvLane); });
  await tapAt(`.lane[data-lane="${lane}"]`, 0);
}

try {
  // ================= Quick Play: layout, a full point, service switching, rematch =================
  await newGame(OPP, true);
  await shot('01-ready-receive');
  const serverName = await dbg(() => window.SideOut.monsterById(window.__soDebug.match.opp.receiver).name);
  const vis = await page.evaluate(() => {
    const shown = (s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
    return { call: shown('#call'), prompt: shown('#prompt'), text: document.body.innerText };
  });
  check('opening: exactly one Receive label (the button), no banner pill', (await text('#go')) === 'RECEIVE' && !vis.call && (vis.text.match(/receive/gi) || []).length === 1, String((vis.text.match(/receive/gi) || []).length));
  check('opening: no idle timing strip or instruction', !vis.prompt && !/ring lights up|gold or green/i.test(vis.text));
  check('opening: status line reads "<server> is serving."', (await text('#say')) === serverName + ' is serving.', await text('#say'));
  const board = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const fs = (s) => parseFloat(getComputedStyle(q(s)).fontSize);
    const col = (s) => getComputedStyle(q(s)).color;
    const r = (s) => q(s).getBoundingClientRect();
    return { home: q('#tYou .tname').innerText.replace(/\n/g, ' '), away: q('#tOpp .tname').innerText.replace(/\n/g, ' '), crests: document.querySelectorAll('#board .crest svg').length,
      scoreSize: [fs('#sYou'), fs('#sOpp')], colors: [col('#sYou'), col('#sOpp')], len: q('#lenLbl').innerText, oppServing: q('#tOpp').classList.contains('serving'),
      inView: ['#sYou', '#sOpp', '#tYou .tname', '#tOpp .tname'].every((s) => { const b = r(s); return b.left >= 0 && b.right <= 390 && b.top >= 0; }) };
  });
  check('scoreboard: team names, two crests, big distinct-colored scores, length label', board.home === 'GRAVEYARD SHIFT' && board.away === 'MIDNIGHT MOB' && board.crests === 2 && board.scoreSize.every((s) => s >= 36) && board.colors[0] !== board.colors[1] && board.len === 'QUICK PLAY · TO 3' && board.inView, JSON.stringify(board));
  check('scoreboard marks the serving team (Midnight Mob serves first on this seed)', board.oppServing);
  const idle = await dbg(() => window.__soDebug.idleLayout());
  check('opening: idle ball clear of the server face and every nameplate on court', !idle.overlapsFace && !idle.overlapsPlate, JSON.stringify({ face: idle.overlapsFace, plate: idle.overlapsPlate }));
  const h0 = await dbg(() => ({ hand: window.__soDebug.hand(), ball: window.__soDebug.ballState() }));
  await page.waitForTimeout(600);
  const h1 = await dbg(() => ({ hand: window.__soDebug.hand(), ball: window.__soDebug.ballState() }));
  check('ball rests steady in the server\'s hand (palm under it, no drift, no spin)', h0.hand.gap < 1 && h1.hand.gap < 1 && h0.ball.x === h1.ball.x && h0.ball.z === h1.ball.z && h0.ball.roll === h1.ball.roll && h1.ball.spinMode === 'none', JSON.stringify({ gap: h1.hand.gap, roll: [h0.ball.roll, h1.ball.roll], mode: h1.ball.spinMode }));
  await shot('opening-390x844');
  const ctrl0 = await page.evaluate(() => ['#go', '#subBtn'].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { s, top: r.top, bottom: r.bottom, left: r.left, right: r.right, h: r.height }; }));
  check('opening controls fully inside the 390x844 viewport and at least 48px tall', ctrl0.every((c) => c.top >= 0 && c.bottom <= 844 && c.left >= 0 && c.right <= 390 && c.h >= 48), JSON.stringify(ctrl0.map((c) => [c.s, Math.round(c.top), Math.round(c.bottom)])));
  const poses = await dbg(() => window.__soDebug.poses());
  check('home players stand in role stances', poses.mossy === 'receiver' && poses.nyx === 'setter' && poses.pip === 'hitter', JSON.stringify(poses));
  // far-team formation in every block/dig layout
  const combos = [[null, null], [null, 0], [null, 1], [null, 2], [0, null], [1, null], [2, null], [0, 1], [0, 2], [1, 0], [1, 2], [2, 0], [2, 1]];
  const bad = [];
  for (const [b, d] of combos) {
    await page.evaluate(([b, d]) => window.__soDebug.pose(b, d), [b, d]);
    await page.waitForTimeout(1100);
    const fm = await dbg(() => window.__soDebug.farFormation());
    if (fm.length !== 3) bad.push(`${b},${d}: ${fm.length} on court`);
    for (const u of fm) { if (u.l < u.sideL + 1 || u.r > u.sideR - 1 || u.tagBottom > u.netTop - 2 || u.headTop > u.netTop - 20) bad.push(`${b},${d}:${u.id}`); }
    if (fm.some((u, i) => fm.some((v, k) => k > i && Math.abs(u.x - v.x) < 40 && Math.abs(u.y - v.y) < 60))) bad.push(`${b},${d}: overlap`);
  }
  await page.evaluate(() => window.__soDebug.pose(null, null));
  await page.waitForTimeout(900);
  check('far 3v3 formation: inside sidelines, above the net top, no overlaps (13 layouts)', bad.length === 0, bad.slice(0, 4).join(' | '));
  const ng = await dbg(() => window.__soDebug.netGeometry());
  check('net: volleyball height, ~1 m of mesh, floor visible under it, tape meets the posts', ng.height >= 1.2 * ng.playerHeight && ng.band <= 0.7 * ng.playerHeight && ng.gap >= 0.6 * ng.playerHeight && ng.postTop === ng.tapeTop && ng.tapeL <= ng.postL + 0.01 && ng.tapeR >= ng.postR - 0.01);
  check('no horizontal overflow at 390x844', !(await dbg(() => document.documentElement.scrollWidth > window.innerWidth)));

  // ---- one complete point: Receive -> TAP -> pass -> set -> aimed spike -> kill -> score ----
  await tapCenter('#go');
  await page.waitForFunction(() => window.__soDebug.phase === 'windup');
  const onset = await page.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); const g = r('#go'), p = r('#prompt'); return { go: document.getElementById('go').textContent, prompt: document.getElementById('prompt').textContent, sameRow: Math.abs(g.top - p.top) < 4, left: p.right <= g.left, sub: getComputedStyle(document.getElementById('subBtn')).display }; });
  check('after Receive: button reads TAP and the single instruction sits beside it', onset.go === 'TAP' && onset.prompt === 'Tap when the ring lights up.' && onset.sameRow && onset.left && onset.sub === 'none', JSON.stringify(onset));
  const pulse1 = await dbg(() => ({ pulses: window.__soDebug.pulses, vib: window.__vib.slice(), ring: document.getElementById('go').classList.contains('pulse') }));
  check('deliberate tap pulse: visible ring on the button and a 10 ms haptic request', pulse1.pulses.includes('go') && pulse1.vib.some((v) => v === 10) && pulse1.ring, JSON.stringify(pulse1));
  await waitPhase('ring');
  const rs0 = await dbg(() => window.__soDebug.ballState()); await page.waitForTimeout(200); const rs1 = await dbg(() => window.__soDebug.ballState());
  check('their serve floats in: no panel spin while it travels', rs0.spinMode === 'float' && rs0.roll === rs1.roll && (rs0.x !== rs1.x || rs0.z !== rs1.z), JSON.stringify({ mode: rs0.spinMode, roll: [rs0.roll, rs1.roll] }));
  await shot('active-receive-390x844');
  await page.waitForFunction(() => window.__soDebug.tapNow === true, null, { polling: 'raf', timeout: 8000 });
  check('in the scoring window the button reads TAP NOW', (await text('#go')) === 'TAP NOW');
  await tapAt('#go', 0);
  await page.waitForFunction(() => window.__soDebug.stage === 'spike' && window.__soDebug.phase === 'play');
  await page.waitForTimeout(350);
  await shot('03-pass-to-setter');
  await waitPhase('ring');
  const lanes = await dbg(() => { const rl = window.__soDebug.match.rally; return { block: rl.block, dig: rl.dig }; });
  const open = [0, 1, 2].find((l) => l !== lanes.block && l !== lanes.dig);
  const laneLabels = await page.$$eval('.lane', (bs) => bs.map((b) => b.innerText.replace(/\n/g, ' ')));
  check('lane buttons label the block before the spike', laneLabels[lanes.block].includes('BLOCK'), laneLabels.join(' | '));
  check('spike prompt', (await dbg(() => window.__soDebug.prompt())) === 'Spike: tap an open lane as the ring closes');
  const laneBoxes = await page.$$eval('.lane', (bs) => bs.map((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom), Math.round(r.height), Math.round(r.left), Math.round(r.right)]; }));
  check('lane buttons visible, tall enough and inside the viewport', laneBoxes.every(([t0, b0, h, l, r]) => t0 >= 0 && b0 <= 844 && h >= 48 && l >= 0 && r <= 390), JSON.stringify(laneBoxes));
  await shot('spike-aim-390x844');
  const before = await dbg(() => ({ ...window.__soDebug.shown }));
  await tapAt(`.lane[data-lane="${open}"]`, 0);
  await page.waitForFunction(() => window.__soDebug.phase === 'play');
  const sp0 = await dbg(() => window.__soDebug.ballState());
  await page.waitForTimeout(60); await shot('motion-spike-a');
  await page.waitForTimeout(150); await shot('motion-spike-b');
  const sp1 = await dbg(() => window.__soDebug.ballState());
  check('spike rolls: panels turn fast as the ball drives down over the net', sp1.spinMode === 'roll' && sp1.roll - sp0.roll > 0.8 && sp1.y < sp0.y, JSON.stringify({ mode: sp1.spinMode, droll: +(sp1.roll - sp0.roll).toFixed(2), y: [Math.round(sp0.y), Math.round(sp1.y)] }));
  const justAfter = await dbg(() => ({ shown: { ...window.__soDebug.shown }, logic: { ...window.__soDebug.match.score } }));
  check('logic scored but scoreboard waits for the ball to land', justAfter.logic.you === 1 && justAfter.shown.you === before.you, JSON.stringify(justAfter));
  await page.waitForFunction(() => window.__soDebug.fxLog.includes('kill'), null, { timeout: 8000 });
  await page.waitForTimeout(150);
  const kill = await stampNow();
  await shot('fx-kill');
  await page.waitForFunction(() => window.__soDebug.shown.you === 1, null, { timeout: 8000 });
  const killCue = await dbg(() => ({ sfx: window.__soDebug.sfx, vib: window.__vib.map((v) => JSON.stringify(v)) }));
  check('clean kill: KILL! stamp, kill sound and kill haptic', kill.cls === 'kill' && /KILL!/.test(kill.text) && kill.op > 0.3 && killCue.sfx.includes('kill') && killCue.vib.includes('[30,30,70]'), JSON.stringify({ kill, sfx: killCue.sfx }));
  check('point call uses the team name', /GRAVEYARD SHIFT POINT/.test(await text('#call')) && /Graveyard Shift point/.test(await text('#say')), await text('#call') + ' / ' + await text('#say'));
  await waitPhase('idle');

  // ---- service switching ----
  check('side out names the new serving team and the scoreboard moves the serve marker', (await dbg(() => window.__soDebug.owner)) === 'you' && (await text('#go')) === 'SERVE' && /Side out! Graveyard Shift win the serve\. Mossy is serving\./.test(await text('#say')) && (await dbg(() => document.getElementById('tYou').classList.contains('serving'))), await text('#say'));
  await shot('14-side-out-we-serve');
  await startLog();
  const hs = await dbg(() => window.__soDebug.hand());
  await tapCenter('#go'); await waitPhase('ring');
  const recvLane = await dbg(() => window.__soDebug.match.rally.recvLane);
  check('serve lanes mark their receiver; serve prompt shows', (await page.$$eval('.lane', (bs) => bs.map((b) => b.innerText)))[recvLane].includes('RECEIVER') && (await dbg(() => window.__soDebug.prompt())) === 'Serve: choose a lane');
  await shot('serve-aim-390x844');
  await tapAt(`.lane[data-lane="${recvLane}"]`, await goodOffset());
  await page.waitForFunction(() => window.__soDebug.phase === 'play');
  const sv0 = await dbg(() => window.__soDebug.ballState());
  await page.waitForTimeout(120); await shot('motion-serve-a');
  await page.waitForTimeout(250); await shot('motion-serve-b');
  const sv1 = await dbg(() => window.__soDebug.ballState());
  check('float serve: the ball travels with no panel spin', hs.gap < 1 && sv0.spinMode === 'float' && sv1.spinMode === 'float' && sv0.roll === sv1.roll && (sv1.y < sv0.y), JSON.stringify({ mode: sv1.spinMode, roll: [sv0.roll, sv1.roll], y: [Math.round(sv0.y), Math.round(sv1.y)] }));
  await page.waitForFunction(() => window.__soDebug.phase === 'ring' && window.__soDebug.stage === 'receive', null, { timeout: 8000 });
  check('return is announced', /SERVE RETURNED/.test(await text('#call')), await text('#call'));
  await tapAt('#go', 0);
  await waitPhase('ring', 20000);
  await tapAt(`.lane[data-lane="${await openLaneJs()}"]`, 0);
  await page.waitForFunction(() => window.__soDebug.shown.you === 2, null, { timeout: 8000 });
  await waitPhase('idle');
  check('serving-side win keeps service, named', (await dbg(() => window.__soDebug.owner)) === 'you' && /Graveyard Shift keep the serve\./.test(await text('#say')), await text('#say'));
  await tapCenter('#go'); await waitPhase('ring');
  await page.waitForFunction(() => window.__soDebug.shown.opp === 1, null, { timeout: 8000 });
  await waitPhase('idle');
  check('losing our serve: side out to Midnight Mob, named, marker moves', (await dbg(() => window.__soDebug.owner)) === 'opp' && (await text('#go')) === 'RECEIVE' && /Side out! Midnight Mob win the serve\./.test(await text('#say')) && (await dbg(() => document.getElementById('tOpp').classList.contains('serving'))), await text('#say'));
  await receiveAndKill();
  await page.waitForSelector('#overlay.show #again', { timeout: 12000 });
  const qres = await text('#overlay');
  await shot('result-quick-play');
  check('Quick Play ends at 3: result screen names the winner, both teams and the length', /GRAVEYARD SHIFT\s*WIN!/.test(qres) && /Graveyard Shift\s*3/.test(qres) && /Midnight Mob\s*1/.test(qres) && /Quick Play · first to 3/.test(qres), qres.replace(/\n/g, ' / '));
  check('scoreboard changed once per point, in order', JSON.stringify(await dbg(() => window.__log)) === JSON.stringify(['1-0', '2-0', '2-1', '3-1']), JSON.stringify(await dbg(() => window.__log)));
  const seedQ = await dbg(() => window.__soDebug.match.seed);
  await page.tap('#again');
  await waitPhase('idle');
  const re = await dbg(() => { const d = window.__soDebug; const fresh = window.SideOut.newMatch(d.match.seed, d.match.target); return { seed: d.match.seed, target: d.match.target, len: document.getElementById('lenLbl').innerText, owner: d.owner, opener: fresh.opener, score: d.match.score, same: JSON.stringify(d.match) === JSON.stringify(fresh) }; });
  check('Quick Play rematch keeps first to 3 and the seed, and resets to the seeded start', re.seed === seedQ && re.target === 3 && re.len === 'QUICK PLAY · TO 3' && re.owner === re.opener && re.same, JSON.stringify(re));
  const rallyA = await dbg(() => JSON.stringify(window.SideOut.beginRally(window.SideOut.newMatch(window.__soDebug.match.seed, 3))));
  const rallyB = await dbg(() => { const d = window.__soDebug; d.serve(); return JSON.stringify(d.match.rally); });
  check('Quick Play replay: same first-rally timings and lanes', rallyA === rallyB);

  // ================= Seven-point match, default length =================
  await newGame(OPP);
  check('default PLAY is first to 7', (await dbg(() => window.__soDebug.match.target)) === 7 && (await text('#lenLbl')) === 'FIRST TO 7');
  await startLog();
  await receiveAndKill();                                     // 1-0 kill
  await page.waitForFunction(() => window.__soDebug.shown.you === 1, null, { timeout: 8000 }); await waitPhase('idle');
  await aceServe();                                           // 2-0 ace
  await page.waitForFunction(() => window.__soDebug.fxLog.includes('ace'), null, { timeout: 8000 });
  await page.waitForTimeout(150);
  const ace = await stampNow();
  await shot('fx-ace');
  await page.waitForFunction(() => window.__soDebug.shown.you === 2, null, { timeout: 8000 });
  const aceCue = await dbg(() => ({ sfx: window.__soDebug.sfx, vib: window.__vib.map((v) => JSON.stringify(v)) }));
  check('ace: ACE! stamp, ace sound and ace haptic', ace.cls === 'ace' && /ACE!/.test(ace.text) && ace.op > 0.3 && aceCue.sfx.includes('ace') && aceCue.vib.includes('[20,40,20,40,60]'), JSON.stringify(ace));
  await waitPhase('idle');
  // 2-1: serve into the receiver, they return it, our good spike goes into the block
  await tapCenter('#go'); await waitPhase('ring');
  const rl3 = await dbg(() => window.__soDebug.match.rally.recvLane);
  await tapAt(`.lane[data-lane="${rl3}"]`, await goodOffset());
  await page.waitForFunction(() => window.__soDebug.phase === 'ring' && window.__soDebug.stage === 'receive', null, { timeout: 8000 });
  await tapAt('#go', 0);
  await waitPhase('ring', 20000);
  const blk = await dbg(() => window.__soDebug.match.rally.block);
  await tapAt(`.lane[data-lane="${blk}"]`, await goodOffset());
  await page.waitForFunction(() => window.__soDebug.fxLog.includes('stuff'), null, { timeout: 8000 });
  await page.waitForTimeout(150);
  const stuff = await stampNow();
  await shot('fx-stuff');
  await page.waitForFunction(() => window.__soDebug.shown.opp === 1, null, { timeout: 8000 });
  const stuffCue = await dbg(() => ({ sfx: window.__soDebug.sfx, vib: window.__vib.map((v) => JSON.stringify(v)) }));
  check('stuff block: STUFF BLOCK! stamp, stuff sound and stuff haptic', stuff.cls === 'stuff' && /STUFF BLOCK!/.test(stuff.text) && stuff.op > 0.3 && stuffCue.sfx.includes('stuff') && stuffCue.vib.includes('[90]'), JSON.stringify(stuff));
  check('ace, kill and stuff use three different stamps, sounds and haptics', new Set([ace.cls, kill.cls, stuff.cls]).size === 3 && new Set(['[20,40,20,40,60]', '[30,30,70]', '[90]']).size === 3);
  await waitPhase('idle');
  await receiveAndKill();                                     // 3-1
  await page.waitForFunction(() => window.__soDebug.shown.you === 3, null, { timeout: 8000 }); await waitPhase('idle');
  const at3 = await dbg(() => ({ winner: window.__soDebug.match.winner, overlay: document.getElementById('overlay').classList.contains('show') }));
  check('3 points does not end a seven-point match', at3.winner === null && !at3.overlay, JSON.stringify(at3));
  for (let k = 4; k <= 7; k++) {                              // 4-1 .. 7-1 on aces
    await aceServe();
    if (k < 7) { await page.waitForFunction((k) => window.__soDebug.shown.you === k, k, { timeout: 8000 }); await waitPhase('idle'); }
  }
  await page.waitForSelector('#overlay.show #again', { timeout: 12000 });
  const res7 = await text('#overlay');
  await shot('result-first-to-7');
  check('seven-point match ends at 7-1 with the result screen', /GRAVEYARD SHIFT\s*WIN!/.test(res7) && /Graveyard Shift\s*7/.test(res7) && /Midnight Mob\s*1/.test(res7) && /First to 7/.test(res7), res7.replace(/\n/g, ' / '));
  check('seven-point scoreboard changed once per point, in order', JSON.stringify(await dbg(() => window.__log)) === JSON.stringify(['0-0', '1-0', '2-0', '2-1', '3-1', '4-1', '5-1', '6-1', '7-1']), JSON.stringify(await dbg(() => window.__log)));
  const seed7 = await dbg(() => window.__soDebug.match.seed);
  await page.tap('#again');
  await waitPhase('idle');
  const re7 = await dbg(() => { const d = window.__soDebug; return { seed: d.match.seed, target: d.match.target, len: document.getElementById('lenLbl').innerText, score: d.match.score, same: JSON.stringify(d.match) === JSON.stringify(window.SideOut.newMatch(d.match.seed, 7)) }; });
  check('seven-point rematch keeps first to 7 and the seed', re7.seed === seed7 && re7.target === 7 && re7.len === 'FIRST TO 7' && re7.score.you === 0 && re7.same, JSON.stringify(re7));

  // ================= Substitution: our named sub, Midnight Mob answers from its bench =================
  await newGame(1031);
  await page.tap('#subBtn');
  await page.waitForSelector('#sheet.show');
  const cardTxt = await page.$$eval('.bc', (bs) => bs.map((b) => b.innerText.replace(/\n/g, ' / ')));
  check('our bench shows four options with receive/set/spike tradeoffs', cardTxt.length === 4 && cardTxt.every((c) => /Receive [+\u2212]\d+%.*Set [+\u2212]\d+%.*Spike [+\u2212]\d+%/.test(c)), cardTxt.join(' || '));
  const mobLine = await text('#sheet .mob');
  check('the sheet shows Midnight Mob\'s budget and four-monster bench', /Midnight Mob\s*subs left: 2\/2/.test(mobLine) && /Ghoulia/.test(mobLine) && /Fang/.test(mobLine) && /Hexa/.test(mobLine) && /Grimm/.test(mobLine), mobLine);
  await page.tap('.bc[data-id="bramble"]');
  await page.waitForTimeout(150);
  const roleText = await text('.rb[data-role="receiver"]');
  check('before spending it: named swap, effect in ms, and the Mob\'s predicted answer', /Bramble for Mossy · Receiver/.test(roleText) && /Easier receive/.test(roleText) && (() => { const m = /±(\d+) ms \(now ±(\d+)\)/.exec(roleText); return m && Number(m[1]) > Number(m[2]); })() && /Midnight Mob answer: Hexa \(moon\) in for Gourdon\. Then ±\d+ ms\./.test(roleText), roleText.replace(/\n/g, ' / '));
  await shot('sub-sheet-preview');
  check('no overflow with the sub sheet open', !(await dbg(() => document.documentElement.scrollWidth > window.innerWidth)));
  const predicted = Number(/Then ±(\d+) ms/.exec(roleText)[1]);
  await page.tap('.rb[data-role="receiver"]');
  await page.waitForTimeout(400);
  const ours = await dbg(() => ({ rec: window.__soDebug.match.you.receiver, bench: window.__soDebug.match.bench, call: document.getElementById('call').innerText }));
  check('our sub: Bramble replaces Mossy at Receiver, Mossy goes to the bench', ours.rec === 'bramble' && ours.bench.includes('mossy') && /GRAVEYARD SHIFT SUB/.test(ours.call), JSON.stringify(ours));
  await page.waitForTimeout(1100);
  await shot('mob-sub-walks-on');
  await page.waitForTimeout(1300);
  const mob = await dbg(() => { const d = window.__soDebug; const f = d.farFormation(); const hx = f.find((u) => u.id === 'hexa'); const mu = window.SideOut.lineupMults(d.match.you, d.match.opp, null); return { opp: d.match.opp, ui: d.uiOpp, bench: d.match.oppBench, left: d.match.oppSubsLeft, call: document.getElementById('call').innerText, say: document.getElementById('say').innerText, pipsOn: document.querySelectorAll('#pipsOpp i.on').length, hexaOnCourt: !!hx && hx.x < 300, recvMs: Math.round(190 * mu.recv) }; });
  await shot('mob-sub-done');
  check('Midnight Mob sub: Hexa replaces Gourdon at Receiver from its bench', mob.opp.receiver === 'hexa' && mob.ui.receiver === 'hexa' && mob.bench.includes('gourdon') && !mob.bench.includes('hexa') && /MIDNIGHT MOB SUB/.test(mob.call) && /Hexa \(moon\) replaces Gourdon at Receiver/.test(mob.say), JSON.stringify({ opp: mob.opp, call: mob.call }));
  check('Midnight Mob budget drops visibly (2 -> 1) and Hexa is on court', mob.left === 1 && mob.pipsOn === 1 && mob.hexaOnCourt, JSON.stringify({ left: mob.left, pips: mob.pipsOn, hexa: mob.hexaOnCourt }));
  check('the preview predicted the receive window after their answer', mob.recvMs === predicted, `${predicted} vs ${mob.recvMs}`);
  await waitPhase('idle', 8000);

  check('no page errors (main run)', errors.length === 0, errors.join(' | '));

  // ================= No sound, no vibration: visuals still carry the feedback =================
  const quiet = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await quiet.addInitScript(() => { delete window.AudioContext; delete window.webkitAudioContext; Object.defineProperty(Navigator.prototype, 'vibrate', { configurable: true, value: undefined }); });
  page = await quiet.newPage(); watch(page);
  await newGame(YOU, true);
  const env = await dbg(() => ({ audio: typeof window.AudioContext, vib: typeof navigator.vibrate }));
  await aceServe();
  const pulseQ = await dbg(() => window.__soDebug.pulses.includes('lane'));
  await page.waitForFunction(() => window.__soDebug.fxLog.includes('ace'), null, { timeout: 8000 });
  await page.waitForTimeout(150);
  const aceQ = await stampNow();
  await shot('fx-ace-no-sound');
  check('without audio or vibration: tap ring and ACE! stamp still show, no errors', env.audio === 'undefined' && env.vib === 'undefined' && pulseQ && aceQ.cls === 'ace' && aceQ.op > 0.3 && errors.length === 0, JSON.stringify({ env, aceQ, errors }));
  await quiet.close();
} catch (e) {
  check('script completed', false, String(e && e.stack || e));
  try { await shot('99-failure'); } catch (_) {}
} finally {
  await browser.close();
  server.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} browser checks passed`);
process.exit(failed.length ? 1 : 0);
