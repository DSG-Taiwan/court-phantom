// Input-hygiene check for Side-Out Challenge at 1920x1080 with touch emulation (Chromium).
// Local only; uses the Playwright already under ../hud/node_modules. Run: node tests/verify-input.mjs
// Proves, inside the court and the control dock: the browser context menu is suppressed (right-click and long-press),
// a right-click (real or synthesized) is not a game input, rapid taps and long-presses trigger one game action each,
// a driver-duplicated press counts once, and outside the game area the context menu is left alone.
// Long-press is a CDP touchStart held for 900 ms. Headless Chromium may not raise its own contextmenu for that,
// so the board's long-press menu request is also sent explicitly. Not a substitute for a real Promethean panel.
import { createRequire } from 'node:module';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const require = createRequire(import.meta.url);
const { chromium } = require(join(root, '..', 'hud', 'node_modules', 'playwright'));
const SO = require(join(root, 'game.js'));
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

const results = [];
const check = (name, ok, detail = '') => { results.push({ ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`); };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, hasTouch: true, isMobile: false });
// Record every contextmenu that reaches the window, and whether the game cancelled it.
await ctx.addInitScript(() => {
  window.__cm = [];
  window.addEventListener('contextmenu', (e) => { const t = e.target; window.__cm.push({ on: t.id || t.className || t.tagName, prevented: e.defaultPrevented }); });
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const cdp = await ctx.newCDPSession(page);
await page.goto(`http://127.0.0.1:${server.address().port}/`);

const dbg = (fn, arg) => page.evaluate(fn, arg);
const centreOf = async (sel) => { const b = await page.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
const courtPt = (lane) => dbg((l) => window.__soDebug.courtPoint(l), lane);
const actions = () => dbg(() => window.__soDebug.pulses.length);
const cmLog = () => dbg(() => window.__cm.slice());
const clearCm = () => dbg(() => { window.__cm = []; });
const state = () => dbg(() => ({ phase: window.__soDebug.phase, stage: window.__soDebug.stage, score: { ...window.__soDebug.match.score }, rally: window.__soDebug.match.rallyIndex }));
const waitContact = () => page.waitForFunction(() => { const m = window.__soDebug.msToContact(); return window.__soDebug.phase === 'ring' && m !== null && m <= 0; }, null, { polling: 'raf', timeout: 20000 });
const waitRing = (stage) => page.waitForFunction((s) => window.__soDebug.phase === 'ring' && window.__soDebug.stage === s, stage, { timeout: 20000 });
const settle = () => page.waitForTimeout(120);

async function rightClick(p) { await page.mouse.click(p.x, p.y, { button: 'right' }); await settle(); }
/** Long-press as the board does it: touch held 900 ms, plus the long-press contextmenu the board's browser would raise. */
async function longPress(p) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: Math.round(p.x), y: Math.round(p.y) }] });
  await page.waitForTimeout(900);
  await page.evaluate(({ x, y }) => { const el = document.elementFromPoint(x, y); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 })); }, p);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await settle();
}
async function rapid(p, n = 4) { for (let i = 0; i < n; i++) await page.touchscreen.tap(Math.round(p.x), Math.round(p.y)); await settle(); }
const allPrevented = (log) => log.length > 0 && log.every((c) => c.prevented);
const openLane = () => dbg(() => { const rl = window.__soDebug.match.rally; return window.__soDebug.stage === 'serve' ? [0, 1, 2].find((l) => l !== rl.recvLane) : [0, 1, 2].find((l) => l !== rl.block && l !== rl.dig); });

try {
  // ---------- outside the game area the browser keeps its menu ----------
  await clearCm();
  await page.evaluate(() => document.querySelector('#overlay .card h1').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
  check('start card (outside court and dock): contextmenu left to the browser', (await cmLog()).every((c) => !c.prevented) && (await cmLog()).length === 1);
  await page.fill('#seedIn', String(OPP));
  await page.touchscreen.tap(...Object.values(await centreOf('#quick')));
  await page.waitForFunction(() => window.__soDebug.phase === 'idle');
  await clearCm();
  await rightClick(await centreOf('#board'));
  check('scoreboard (outside court and dock): right-click menu left to the browser', (await cmLog()).length === 1 && !(await cmLog())[0].prevented);

  // ---------- idle: right-clicks are not game inputs, and raise no menu ----------
  for (const [name, pt] of [['RECEIVE button', await centreOf('#go')], ['court', await courtPt(null)], ['SUBS button', await centreOf('#subBtn')], ['dock background', { x: 1920 / 2 + 500, y: 1040 }]]) {
    await clearCm(); const a0 = await actions(), s0 = await state();
    await rightClick(pt);
    const s1 = await state(), sheet = await dbg(() => document.getElementById('sheet').classList.contains('show'));
    check(`idle right-click on ${name}: menu suppressed, no game action`, allPrevented(await cmLog()) && (await actions()) === a0 && s1.phase === 'idle' && s1.rally === s0.rally && !sheet, JSON.stringify(await cmLog()));
  }

  // ---------- SUBS: rapid taps open the sheet once; long-press raises no menu ----------
  await rapid(await centreOf('#subBtn'));
  check('SUBS rapid taps: sheet open, one action', (await dbg(() => document.getElementById('sheet').classList.contains('show'))) && (await dbg(() => window.__soDebug.pulses.filter((p) => p === 'subBtn').length)) === 1);
  await page.touchscreen.tap(...Object.values(await centreOf('#sheetClose')));
  await page.waitForFunction(() => !document.getElementById('sheet').classList.contains('show'));
  await clearCm(); await longPress(await centreOf('#subBtn'));
  check('SUBS long-press: menu suppressed', allPrevented(await cmLog()));
  if (await dbg(() => document.getElementById('sheet').classList.contains('show'))) { await page.touchscreen.tap(...Object.values(await centreOf('#sheetClose'))); await page.waitForFunction(() => !document.getElementById('sheet').classList.contains('show')); }

  // ---------- RECEIVE: long-press starts the rally exactly once ----------
  await clearCm(); let a0 = await actions();
  await longPress(await centreOf('#go'));
  check('RECEIVE long-press: menu suppressed, rally started once', allPrevented(await cmLog()) && (await actions()) === a0 + 1 && (await state()).phase !== 'idle', `actions +${(await actions()) - a0}`);

  // ---------- receive ring: right-click ignored, rapid taps = one receive ----------
  await waitRing('receive');
  await clearCm(); a0 = await actions();
  await rightClick(await centreOf('#go'));
  check('receive: right-click on TAP is ignored (no receive, menu suppressed)', (await state()).stage === 'receive' && (await actions()) === a0 && allPrevented(await cmLog()));
  await waitContact();
  a0 = await actions();
  await rapid(await centreOf('#go'), 4);
  const afterRecv = await state();
  check('receive: 4 rapid taps on TAP NOW = exactly one receive', (await actions()) === a0 + 1 && afterRecv.stage === 'spike', `actions +${(await actions()) - a0}, stage ${afterRecv.stage}`);

  // ---------- spike ring: right-click on lane and court ignored, long-press on a lane = one spike ----------
  await waitRing('spike');
  const lane = await openLane();
  for (const [name, pt] of [['lane button', await centreOf(`.lane[data-lane="${lane}"]`)], ['court lane', await courtPt(lane)]]) {
    await clearCm(); a0 = await actions();
    await rightClick(pt);
    check(`spike: right-click on ${name} is ignored (no spike, menu suppressed)`, (await state()).phase === 'ring' && (await actions()) === a0 && allPrevented(await cmLog()));
  }
  await waitContact();
  await clearCm(); a0 = await actions();
  await longPress(await centreOf(`.lane[data-lane="${lane}"]`));
  check('spike: long-press on an open lane = exactly one spike, menu suppressed', (await actions()) === a0 + 1 && (await state()).phase !== 'ring' && allPrevented(await cmLog()), `actions +${(await actions()) - a0}`);
  await page.waitForFunction(() => window.__soDebug.shown.you + window.__soDebug.shown.opp === 1, null, { timeout: 15000 });
  await page.waitForFunction(() => window.__soDebug.phase === 'idle', null, { timeout: 15000 });
  check('the point completed and scored once', JSON.stringify((await state()).score) === '{"you":1,"opp":0}', JSON.stringify((await state()).score));

  // ---------- SERVE from the court: rapid taps start once; serve lanes: rapid taps resolve once ----------
  a0 = await actions();
  await rapid(await courtPt(null), 4);
  check('court: 4 rapid taps between rallies start the serve once', (await actions()) === a0 + 1, `actions +${(await actions()) - a0}`);
  await waitRing('serve');
  const sl = await openLane();
  await clearCm(); const aLong = await actions(); await longPress(await courtPt(sl === 0 ? 1 : 0));
  // the long-press above lands at once (touchStart), so it may already be the serve; only count from here if not
  const servedByLong = (await state()).stage !== 'serve' || (await state()).phase !== 'ring';
  if (!servedByLong) {
    await waitContact(); a0 = await actions();
    await rapid(await centreOf(`.lane[data-lane="${sl}"]`), 4);
    check('serve: 4 rapid taps on a lane = exactly one serve', (await actions()) === a0 + 1, `actions +${(await actions()) - a0}`);
  } else check('serve: long-press on a court lane = exactly one serve, menu suppressed', (await actions()) === aLong + 1 && allPrevented(await cmLog()), `actions +${(await actions()) - aLong}`);

  // ---------- driver duplicate: a touch and a synthesized mouse press 0-10 ms apart count once ----------
  await page.waitForFunction(() => window.__soDebug.phase === 'idle' || window.__soDebug.phase === 'over', null, { timeout: 20000 });
  if ((await state()).phase === 'idle') {
    a0 = await actions();
    await page.evaluate(() => {
      const go = document.getElementById('go');
      go.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: 'touch', pointerId: 7 }));
      go.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: 'mouse', pointerId: 1 }));
    });
    await settle();
    check('a driver-duplicated press (touch + mouse together) counts once', (await actions()) === a0 + 1, `actions +${(await actions()) - a0}`);
    // a second finger landing while the first is down is not an extra game input
    await page.waitForFunction(() => window.__soDebug.phase === 'ring', null, { timeout: 20000 });
    a0 = await actions();
    await page.evaluate(() => document.getElementById('cv').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: false, button: 0, pointerType: 'touch', pointerId: 9 })));
    await settle();
    check('a non-primary touch (second finger or palm) is not a game input', (await actions()) === a0);
  }
  // keyboard context-menu key inside the dock is also suppressed
  await clearCm();
  await page.evaluate(() => document.getElementById('subBtn').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
  check('keyboard/menu-key contextmenu inside the dock is suppressed', allPrevented(await cmLog()));
  // CSS: touch-action manipulation on every dock control; the court canvas stays fully game-owned
  const ta = await dbg(() => ({ controls: ['go', 'subBtn'].map((id) => getComputedStyle(document.getElementById(id)).touchAction).concat([...document.querySelectorAll('.lane')].map((b) => getComputedStyle(b).touchAction)), court: getComputedStyle(document.getElementById('cv')).touchAction }));
  check('touch-action: manipulation on SERVE/RECEIVE, SUBS and all lanes; court canvas none', ta.controls.every((v) => v === 'manipulation') && ta.court === 'none', JSON.stringify(ta));
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  console.log('FAIL  run aborted: ' + (e && e.message ? e.message.split('\n')[0] : e));
  results.push({ ok: false });
} finally {
  await browser.close(); server.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} input checks passed`);
  process.exitCode = failed ? 1 : 0;
}
