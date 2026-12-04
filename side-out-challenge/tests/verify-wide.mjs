// Wide-screen (interactive board) check for Side-Out Challenge: 1920x1080 Chromium with touch emulation.
// Local only: serves the four game files in-process on 127.0.0.1 and uses the Playwright already under ../hud/node_modules.
// Run: node tests/verify-wide.mjs   (screenshots go to tests/shots/wide-*.png)
// Covers: Assist default on wide screens, one complete point played with court taps only, serve and spike lane
// reach, bench sheet without clipping, Standard timing still selectable, and a phone-portrait (390x844) spot check.
// Touch emulation is Chromium's (hasTouch + touchscreen.tap). It is not a real Promethean panel.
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

const VW = 1920, VH = 1080;
// Seed where Midnight Mob serves first, so the point starts with a receive, then a spike; the next rally is our serve.
const OPP = [1031, ...Array.from({ length: 50 }, (_, i) => i)].find((s) => SO.newMatch(s).opener === 'opp');

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const allowed = ['/index.html', '/game.js', '/ui.js', '/style.css'];
const server = http.createServer((req, res) => {
  let p = new URL(req.url, 'http://x').pathname; if (p === '/') p = '/index.html';
  if (!allowed.includes(p)) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'content-type': types[p.slice(p.lastIndexOf('.'))] + '; charset=utf-8', 'cache-control': 'no-store' });
  res.end(readFileSync(join(root, p)));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const URL0 = `http://127.0.0.1:${server.address().port}/`;

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`); };

const browser = await chromium.launch();
const errors = [];
async function open(viewport, mobile, url = URL0) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: mobile ? 2 : 1, hasTouch: true, isMobile: mobile });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
  return { ctx, page };
}

let { ctx, page } = await open({ width: VW, height: VH }, false);
const dbg = (fn, arg) => page.evaluate(fn, arg);
const shot = (n) => page.screenshot({ path: join(shots, n + '.png') });
const waitPhase = (p, ms = 20000) => page.waitForFunction((p) => window.__soDebug.phase === p, p, { timeout: ms });
const box = (sel) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, sel);
const boxes = (sel) => page.$$eval(sel, (els) => els.map((e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height, clipped: e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1 }; }));
const inView = (b) => b.l >= 0 && b.t >= 0 && b.r <= VW + 0.5 && b.b <= VH + 0.5;
const tapXY = (x, y) => page.touchscreen.tap(Math.round(x), Math.round(y));
const tapEl = async (sel) => { const b = await box(sel); await tapXY(b.l + b.w / 2, b.t + b.h / 2); };
async function tapCourt(lane) { const p = await dbg((l) => window.__soDebug.courtPoint(l), lane); await tapXY(p.x, p.y); return p; }
// Wait until the ball is at contact (inside both windows), then tap.
const waitContact = () => page.waitForFunction(() => { const m = window.__soDebug.msToContact(); return window.__soDebug.phase === 'ring' && m !== null && m <= 0; }, null, { polling: 'raf', timeout: 20000 });
const reach = (b) => ({ w: Math.round(b.w), h: Math.round(b.h), top: Math.round(b.t), bottom: Math.round(b.b), left: Math.round(b.l), right: Math.round(b.r) });
// "Easy to reach" on a 1080p board: fully on screen, at least 120 px tall and wide (about 3 cm on a 75-inch panel),
// and in the lower 60% of the screen so a standing child does not have to reach the top edge.
const easy = (b) => inView(b) && b.h >= 120 && b.w >= 120 && b.t >= VH * 0.4;

try {
  // ================= start card: Assist is the default on a wide screen =================
  const card = await page.evaluate(() => [...document.querySelectorAll('#timing button')].map((b) => ({ mode: b.dataset.mode, on: b.getAttribute('aria-pressed') })));
  check('wide start card: ASSIST selected by default, STANDARD available', card.find((c) => c.mode === 'assist').on === 'true' && card.find((c) => c.mode === 'standard').on === 'false', JSON.stringify(card));
  const cardBtns = await boxes('#overlay button');
  check('start card buttons on screen and at least 72 px tall', cardBtns.every((b) => inView(b) && b.h >= 72), JSON.stringify(cardBtns.map((b) => Math.round(b.h))));
  await shot('wide-00-start-card');
  await page.fill('#seedIn', String(OPP));
  await tapEl('#quick');
  await waitPhase('idle');
  check('match runs in Assist timing; scoreboard says so', (await dbg(() => window.__soDebug.match.mode)) === 'assist' && (await page.innerText('#modeLbl')) === 'ASSIST TIMING');

  // ================= layout at 1920x1080 =================
  const cv = await box('#cv'), ctl = await box('#controls');
  check('court fills the left side (canvas at least 1100 px wide and 850 px tall)', cv.w >= 1100 && cv.h >= 850, JSON.stringify(reach(cv)));
  check('controls panel sits on the right, beside the court', ctl.l >= cv.r - 1 && ctl.r <= VW + 0.5, JSON.stringify(reach(ctl)));
  check('no page scroll at 1920x1080', !(await dbg(() => document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight)));
  const go0 = await box('#go'), sub0 = await box('#subBtn');
  check('RECEIVE/SERVE button easy to reach', easy(go0), JSON.stringify(reach(go0)));
  check('SUBS button on screen and at least 80 px tall', inView(sub0) && sub0.h >= 80, JSON.stringify(reach(sub0)));
  await shot('wide-01-ready');

  // ================= bench opens without clipping =================
  await tapEl('#subBtn');
  await page.waitForSelector('#sheet.show');
  await page.waitForTimeout(150);
  const sheet = await page.evaluate(() => { const s = document.getElementById('sheet'); return { sh: s.scrollHeight, ch: s.clientHeight, sw: s.scrollWidth, cw: s.clientWidth }; });
  const sheetBtns = await boxes('#sheet button');
  const sheetText = await boxes('#sheet h2, #sheet h3, #sheet .mob, #sheet .note');
  check('bench sheet: content fits without scrolling', sheet.sh <= sheet.ch + 1 && sheet.sw <= sheet.cw + 1, JSON.stringify(sheet));
  check('bench sheet: all bench cards, role buttons and CANCEL fully on screen', sheetBtns.length === 8 && sheetBtns.every(inView), sheetBtns.length + ' buttons; off-screen: ' + sheetBtns.filter((b) => !inView(b)).length);
  check('bench sheet: no button or heading clips its own text', [...sheetBtns, ...sheetText].every((b) => !b.clipped), 'clipped: ' + [...sheetBtns, ...sheetText].filter((b) => b.clipped).length);
  check('bench sheet: every button at least 72 px tall', sheetBtns.every((b) => b.h >= 72), JSON.stringify(sheetBtns.map((b) => Math.round(b.h))));
  await shot('wide-02-bench-open');
  await tapEl('#sheetClose');
  await page.waitForFunction(() => !document.getElementById('sheet').classList.contains('show'));
  check('bench sheet closes and the match is still waiting', (await dbg(() => window.__soDebug.phase)) === 'idle');

  // ================= one complete point, court taps only =================
  const courtTapsOnly = [];
  await tapCourt(null); courtTapsOnly.push('start');
  await page.waitForFunction(() => window.__soDebug.phase === 'windup' || window.__soDebug.phase === 'ring');
  check('court tap starts the rally (Mob serves, we receive)', (await dbg(() => window.__soDebug.stage)) === 'receive');
  // Assist cue is 1.5x slower than Standard on the same seed.
  const recvMs = await dbg(() => window.__soDebug.match.rally.receiveMs);
  const stdMs = SO.beginRally(SO.newMatch(OPP, 3, 'standard')).receiveMs;
  check('Assist receive cue is slower (1.5x the Standard cue on this seed)', Math.abs(recvMs - stdMs * 1.5) <= 1, `${recvMs} ms vs ${stdMs} ms`);
  await page.waitForFunction(() => window.__soDebug.tapNow === true, null, { polling: 'raf', timeout: 20000 });
  const sig = await page.evaluate(() => { const e = document.getElementById('tapnow'); const r = e.getBoundingClientRect(); const cv = document.getElementById('cv').getBoundingClientRect(); return { text: e.innerText, shown: getComputedStyle(e).display !== 'none', h: r.height, inCourt: r.left >= cv.left && r.right <= cv.right && r.bottom <= cv.bottom, go: document.getElementById('go').innerText }; });
  check('Assist: clear on-court TAP NOW while the tap would score', sig.shown && sig.text === 'TAP NOW' && sig.h >= 60 && sig.inCourt && sig.go === 'TAP NOW', JSON.stringify(sig));
  const early = await dbg(() => window.__soDebug.msToContact());
  check('TAP NOW appears well before contact (wider window gives a lead)', early >= 150, Math.round(early) + ' ms before contact');
  await shot('wide-03-receive-tap-now');
  await waitContact(); await tapCourt(null); courtTapsOnly.push('receive');

  let guard = 0, spikeChecked = false;
  while (guard++ < 6) {
    await page.waitForFunction(() => { const d = window.__soDebug; return d.phase === 'idle' || (d.phase === 'ring' && (d.stage === 'spike' || d.stage === 'receive')); }, null, { timeout: 20000 });
    const st = await dbg(() => ({ phase: window.__soDebug.phase, stage: window.__soDebug.stage }));
    if (st.phase === 'idle') break;
    if (st.stage === 'receive') { await waitContact(); await tapCourt(null); courtTapsOnly.push('receive'); continue; }
    // spike: lanes on screen; aim the court tap at the open lane
    if (!spikeChecked) {
      const lanes = await boxes('.lane');
      check('spike lane buttons easy to reach (3 lanes, >=120 px, lower part of screen, on screen)', lanes.length === 3 && lanes.every(easy), JSON.stringify(lanes.map(reach)));
    }
    const open = await dbg(() => { const rl = window.__soDebug.match.rally; return [0, 1, 2].find((l) => l !== rl.block && l !== rl.dig); });
    const pt = await dbg((l) => window.__soDebug.courtPoint(l), open);
    const mapped = await dbg(([x, y]) => window.__soDebug.laneAtClient(x, y), [pt.x, pt.y]);
    if (!spikeChecked) check('a court tap over a lane aims at that lane', mapped === open, `lane ${open} -> ${mapped}`);
    await page.waitForFunction(() => window.__soDebug.tapNow === true, null, { polling: 'raf', timeout: 20000 });
    if (!spikeChecked) {
      check('Assist: TAP A LANE NOW during the spike, and the lanes pulse', (await page.innerText('#tapnow')) === 'TAP A LANE NOW' && (await dbg(() => document.getElementById('controls').classList.contains('now'))));
      await shot('wide-04-spike-aim');
      spikeChecked = true;
    }
    await waitContact(); await tapXY(pt.x, pt.y); courtTapsOnly.push('spike:' + open);
  }
  await page.waitForFunction(() => window.__soDebug.shown.you + window.__soDebug.shown.opp === 1, null, { timeout: 15000 });
  const sc1 = await dbg(() => ({ ...window.__soDebug.shown }));
  check('complete point played with court taps only, scoreboard updated', sc1.you + sc1.opp === 1 && courtTapsOnly.some((t) => t.startsWith('spike:')), `${courtTapsOnly.join(' > ')} => ${sc1.you}-${sc1.opp}`);
  check('court-tap point scored for Graveyard Shift (tapped at contact, open lane)', sc1.you === 1, JSON.stringify(sc1));
  await shot('wide-05-point-scored');
  await waitPhase('idle');

  // ================= our serve: serve lanes reach, court-tap serve =================
  if ((await dbg(() => window.__soDebug.match.server)) === 'you') {
    await tapCourt(null);
    await page.waitForFunction(() => window.__soDebug.stage === 'serve' && window.__soDebug.phase === 'ring', null, { timeout: 15000 });
    const sl = await boxes('.lane');
    check('serve lane buttons easy to reach (3 lanes, >=120 px, lower part of screen, on screen)', sl.length === 3 && sl.every(easy), JSON.stringify(sl.map(reach)));
    await shot('wide-06-serve-aim');
    const away = await dbg(() => { const rl = window.__soDebug.match.rally; return [0, 1, 2].find((l) => l !== rl.recvLane); });
    await page.waitForFunction(() => window.__soDebug.tapNow === true, null, { polling: 'raf', timeout: 20000 });
    await waitContact(); await tapCourt(away);
    await page.waitForFunction(() => window.__soDebug.phase !== 'ring' || window.__soDebug.stage !== 'serve', null, { timeout: 15000 });
    const sv = await dbg(() => ({ phase: window.__soDebug.phase, stage: window.__soDebug.stage, served: window.__soDebug.pulses.filter((p) => p === 'lane').length }));
    check('court-tap serve accepted (serve resolved, the tapped lane pulsed)', sv.served >= 1 && !(sv.phase === 'ring' && sv.stage === 'serve'), JSON.stringify(sv));
  } else check('our serve follows our point', false, 'server is not you');
  await ctx.close();

  // ================= Standard timing is still available on the wide screen =================
  ({ ctx, page } = await open({ width: VW, height: VH }, false));
  await page.fill('#seedIn', String(OPP));
  await page.touchscreen.tap(...Object.values(await page.evaluate(() => { const r = document.querySelector('#timing [data-mode="standard"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })));
  await page.touchscreen.tap(...Object.values(await page.evaluate(() => { const r = document.getElementById('quick').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })));
  await page.waitForFunction(() => window.__soDebug.phase === 'idle');
  check('STANDARD toggle starts a Standard-timing match', (await page.evaluate(() => window.__soDebug.match.mode)) === 'standard' && (await page.innerText('#modeLbl')) === 'STANDARD TIMING');
  const p1 = await page.evaluate(() => { const r = window.__soDebug.courtPoint(null); return [r.x, r.y]; });
  await page.touchscreen.tap(p1[0], p1[1]);
  await page.waitForFunction(() => window.__soDebug.phase === 'ring', null, { timeout: 15000 });
  check('Standard cue length unchanged', (await page.evaluate(() => window.__soDebug.match.rally.receiveMs)) === stdMs);
  await page.waitForFunction(() => window.__soDebug.tapNow === true, null, { polling: 'raf', timeout: 15000 });
  check('Standard: no on-court Assist badge (button still reads TAP NOW)', (await page.evaluate(() => getComputedStyle(document.getElementById('tapnow')).display)) === 'none' && (await page.innerText('#go')) === 'TAP NOW');
  await ctx.close();
  ({ ctx, page } = await open({ width: VW, height: VH }, false, URL0 + '?timing=standard'));
  check('?timing=standard makes Standard the default on a wide screen', (await page.evaluate(() => document.querySelector('#timing [data-mode="standard"]').getAttribute('aria-pressed'))) === 'true');
  await ctx.close();

  // ================= phone portrait spot check (the full phone suite is verify-browser.mjs) =================
  ({ ctx, page } = await open({ width: 390, height: 844 }, true));
  check('phone portrait: Standard is the default', (await page.evaluate(() => document.querySelector('#timing [data-mode="standard"]').getAttribute('aria-pressed'))) === 'true');
  const pc = await page.evaluate(() => [...document.querySelectorAll('#overlay button')].map((b) => { const r = b.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, r.height]; }));
  check('phone portrait: start card buttons inside 390x844', pc.every(([l, t, r, b, h]) => l >= 0 && t >= 0 && r <= 390 && b <= 844 && h >= 48), JSON.stringify(pc.map((x) => x.map(Math.round))));
  await page.screenshot({ path: join(shots, 'wide-07-phone-start-390x844.png') });
  await page.tap('#quick');
  await page.waitForFunction(() => window.__soDebug.phase === 'idle');
  const lay = await page.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); const a = r('#app'), c = r('#controls'), v = r('#cv'); return { app: a.width, ctlTop: c.top, ctlBottom: c.bottom, cvBottom: v.bottom, scroll: document.documentElement.scrollWidth > innerWidth }; });
  check('phone portrait: single column layout kept (controls below the court, inside the screen)', lay.app <= 430 && lay.ctlTop >= lay.cvBottom - 1 && lay.ctlBottom <= 844 && !lay.scroll, JSON.stringify(lay));
  await page.screenshot({ path: join(shots, 'wide-08-phone-ready-390x844.png') });
  await ctx.close();

  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  console.log('FAIL  run aborted: ' + (e && e.message ? e.message.split('\n')[0] : e));
  results.push({ name: 'aborted', ok: false });
  try { await page.screenshot({ path: join(shots, 'wide-99-failure.png') }); } catch {}
} finally {
  await browser.close(); server.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  process.exitCode = failed ? 1 : 0;
}
