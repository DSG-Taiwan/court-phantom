// Wide-screen (interactive board) check for Side-Out Challenge: 1920x1080 Chromium with touch emulation.
// Local only: serves the four game files in-process on 127.0.0.1 and uses the Playwright already under ../hud/node_modules.
// Run: node tests/verify-wide.mjs   (screenshots go to tests/shots/wide-*.png)
// Covers the bottom dock: SERVE / RECEIVE / TAP NOW share one centred slot, LEFT / MIDDLE / RIGHT replace the main
// button in that slot, SUBS sits at the dock edge between rallies, one instruction above the active controls, one
// timing cue. Plays full points on the dock alone (Assist and Standard) and by court taps, and records where every
// tap landed. Also checks the bench sheet, the timing defaults and a phone-portrait (390x844) spot check.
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
// Seed where Midnight Mob serves first: the point starts with a receive, then a spike; after our point we serve.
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
let ctx, page;
async function open(viewport, mobile, url = URL0) {
  ctx = await browser.newContext({ viewport, deviceScaleFactor: mobile ? 2 : 1, hasTouch: true, isMobile: mobile });
  page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
}
const dbg = (fn, arg) => page.evaluate(fn, arg);
const shot = (n) => page.screenshot({ path: join(shots, n + '.png') });
const waitPhase = (p, ms = 20000) => page.waitForFunction((p) => window.__soDebug.phase === p, p, { timeout: ms });
const box = (sel) => page.evaluate((s) => { const e = document.querySelector(s); const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height, shown: cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 }; }, sel);
const boxes = (sel) => page.$$eval(sel, (els) => els.map((e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height, clipped: e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1 }; }));
const inView = (b) => b.l >= 0 && b.t >= 0 && b.r <= VW + 0.5 && b.b <= VH + 0.5;
const R = (b) => ({ l: Math.round(b.l), t: Math.round(b.t), w: Math.round(b.w), h: Math.round(b.h) });
const sameBox = (a, b, tol = 2) => Math.abs(a.l - b.l) <= tol && Math.abs(a.r - b.r) <= tol && Math.abs(a.t - b.t) <= tol && Math.abs(a.b - b.b) <= tol;
const inside = (p, b) => p.x >= b.l && p.x <= b.r && p.y >= b.t && p.y <= b.b;
const sized = (b) => inView(b) && b.h >= 72 && b.h <= 88 && b.w >= 120;
const tapXY = (x, y) => page.touchscreen.tap(Math.round(x), Math.round(y));
const centre = (b) => ({ x: b.l + b.w / 2, y: b.t + b.h / 2 });
async function tapSel(sel) { const c = centre(await box(sel)); await tapXY(c.x, c.y); return c; }
async function tapCourt(lane) { const p = await dbg((l) => window.__soDebug.courtPoint(l), lane); await tapXY(p.x, p.y); return p; }
const waitContact = () => page.waitForFunction(() => { const m = window.__soDebug.msToContact(); return window.__soDebug.phase === 'ring' && m !== null && m <= 0; }, null, { polling: 'raf', timeout: 20000 });
const waitNow = () => page.waitForFunction(() => window.__soDebug.tapNow === true, null, { polling: 'raf', timeout: 20000 });
const promptNow = () => page.evaluate(() => { const p = document.getElementById('prompt'); const r = p.getBoundingClientRect(); return { text: p.textContent, shown: getComputedStyle(p).visibility !== 'hidden' && getComputedStyle(p).display !== 'none', l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; });
const lanesBox = async () => { const ls = await boxes('.lane'); const o = { l: Math.min(...ls.map((b) => b.l)), r: Math.max(...ls.map((b) => b.r)), t: Math.min(...ls.map((b) => b.t)), b: Math.max(...ls.map((b) => b.b)), each: ls }; o.w = o.r - o.l; o.h = o.b - o.t; return o; };
// One timing cue: only the active dock control is lit. No on-court badge exists, the status line stays put.
const cueState = () => page.evaluate(() => {
  const ctl = document.getElementById('controls'), go = document.getElementById('go');
  const goShown = getComputedStyle(go).display !== 'none';
  const lanesShown = getComputedStyle(document.getElementById('lanes')).display !== 'none';
  return { badge: !!document.getElementById('tapnow'), ctlNow: ctl.classList.contains('now'), goNow: go.classList.contains('now'), goShown, lanesShown, goText: go.innerText,
    goAnim: getComputedStyle(go).animationName, laneAnim: getComputedStyle(document.querySelector('.lane')).animationName, banner: getComputedStyle(document.getElementById('banner')).visibility };
});

/**
 * Play one full point. how = 'dock' (dock controls only) or 'court' (court taps only).
 * Returns every tap position with its phase, so the caller can check the hand returns to the same area.
 */
async function playPoint(how, first, mainBox, label) {
  const taps = [];
  const before = await dbg(() => window.__soDebug.shown.you + window.__soDebug.shown.opp);
  const serving = (await dbg(() => window.__soDebug.match.server)) === 'you';
  taps.push({ phase: serving ? 'serve-start' : 'receive-start', ...(how === 'dock' ? await tapSel('#go') : await tapCourt(null)) });
  await page.waitForFunction(() => window.__soDebug.phase !== 'idle');
  if (first) {
    const sub = await box('#subBtn');
    check(`${label}: SUBS steps out of the dock once the rally starts`, !sub.shown);
  }
  let guard = 0, spikeChecked = false, recvChecked = false;
  while (guard++ < 8) {
    await page.waitForFunction(() => { const d = window.__soDebug; return d.phase === 'idle' || d.phase === 'over' || d.phase === 'ring'; }, null, { timeout: 20000 });
    const st = await dbg(() => ({ phase: window.__soDebug.phase, stage: window.__soDebug.stage }));
    if (st.phase !== 'ring') break;
    if (st.stage === 'receive') {
      await waitNow();
      if (first && !recvChecked) {
        recvChecked = true;
        const g = await box('#go'), p = await promptNow(), c = await cueState();
        check(`${label}: TAP NOW is the main button, in the same slot as RECEIVE`, sameBox(g, mainBox) && c.goText === 'TAP NOW', JSON.stringify(R(g)));
        check(`${label}: one instruction directly above the active control`, p.shown && p.text === 'Tap when the ring lights up.' && p.b <= g.t + 0.5 && g.t - p.b <= 24 && Math.abs(centre(p).x - centre(g).x) <= 2, p.text);
        check(`${label}: one timing cue (lit TAP NOW button; no court badge; status line and button steady)`, !c.badge && c.goNow && c.goShown && !c.lanesShown && c.goAnim === 'none' && c.banner === 'visible', JSON.stringify(c));
        await shot('wide-03-receive-tap-now' + (how === 'court' ? '-court' : ''));
      }
      await waitContact();
      taps.push({ phase: 'receive', ...(how === 'dock' ? await tapSel('#go') : await tapCourt(null)) });
      continue;
    }
    // serve or spike: aim
    const lb = await lanesBox();
    const lane = await dbg(() => { const d = window.__soDebug, rl = d.match.rally; return d.stage === 'serve' ? [0, 1, 2].find((l) => l !== rl.recvLane) : [0, 1, 2].find((l) => l !== rl.block && l !== rl.dig); });
    if (first && !spikeChecked) {
      spikeChecked = true;
      const p = await promptNow(), go = await box('#go');
      check(`${label}: ${st.stage} lanes replace the main button in the same slot`, sameBox(lb, mainBox) && !go.shown && lb.each.length === 3, JSON.stringify({ lanes: R(lb), main: R(mainBox) }));
      check(`${label}: each ${st.stage} lane 72-88 px tall and on screen`, lb.each.every(sized), JSON.stringify(lb.each.map((b) => [Math.round(b.w), Math.round(b.h)])));
      check(`${label}: ${st.stage} instruction sits above the lanes`, p.shown && /lane/i.test(p.text) && p.b <= lb.t + 0.5 && lb.t - p.b <= 24, p.text);
      await waitNow();
      const c = await cueState();
      check(`${label}: ${st.stage} cue is the lit lane row only (no badge, no flashing)`, !c.badge && c.ctlNow && c.lanesShown && c.laneAnim === 'none' && c.banner === 'visible', JSON.stringify(c));
      await shot(`wide-04-${st.stage}-aim` + (how === 'court' ? '-court' : ''));
    }
    await waitContact();
    taps.push({ phase: st.stage, ...(how === 'dock' ? await tapSel(`.lane[data-lane="${lane}"]`) : await tapCourt(lane)) });
  }
  await page.waitForFunction((n) => window.__soDebug.shown.you + window.__soDebug.shown.opp === n + 1, before, { timeout: 15000 });
  await page.waitForFunction(() => window.__soDebug.phase === 'idle' || window.__soDebug.phase === 'over', null, { timeout: 15000 });
  return { taps, score: await dbg(() => ({ ...window.__soDebug.shown })) };
}
const spread = (taps) => Math.round(Math.max(...taps.flatMap((a) => taps.map((b) => Math.hypot(a.x - b.x, a.y - b.y)))));
const tapList = (taps) => taps.map((t) => `${t.phase}@${Math.round(t.x)},${Math.round(t.y)}`).join(' > ');

try {
  // ================= start card: Assist is the default on a wide screen =================
  await open({ width: VW, height: VH }, false);
  const card = await page.evaluate(() => [...document.querySelectorAll('#timing button')].map((b) => ({ mode: b.dataset.mode, on: b.getAttribute('aria-pressed') })));
  check('wide start card: ASSIST selected by default, STANDARD available', card.find((c) => c.mode === 'assist').on === 'true' && card.find((c) => c.mode === 'standard').on === 'false', JSON.stringify(card));
  const cardBtns = await boxes('#overlay button');
  check('start card buttons on screen and at least 72 px tall', cardBtns.every((b) => inView(b) && b.h >= 72), JSON.stringify(cardBtns.map((b) => Math.round(b.h))));
  await shot('wide-00-start-card');
  await page.fill('#seedIn', String(OPP));
  await tapSel('#quick');
  await waitPhase('idle');
  check('match runs in Assist timing; scoreboard says so', (await dbg(() => window.__soDebug.match.mode)) === 'assist' && (await page.innerText('#modeLbl')) === 'ASSIST TIMING');

  // ================= the dock between rallies =================
  const cv = await box('#cv'), dock = await box('#controls'), main = await box('#go'), sub = await box('#subBtn'), pr = await promptNow();
  const courtMid = (await dbg(() => window.__soDebug.courtPoint(null))).x;
  check('court on top, dock below it across the bottom', dock.t >= cv.b - 1 && dock.b <= VH + 0.5, JSON.stringify({ court: R(cv), dock: R(dock) }));
  check('main button centred under the court', Math.abs(centre(main).x - courtMid) <= 4 && Math.abs(centre(main).x - VW / 2) <= 4, `button centre ${Math.round(centre(main).x)}, court centre ${Math.round(courtMid)}`);
  check('main button (RECEIVE) 72-88 px tall, at least 300 px wide, on screen', sized(main) && main.w >= 300 && (await page.innerText('#go')) === 'RECEIVE', JSON.stringify(R(main)));
  check('SUBS shown at the left edge of the dock between rallies, level with the main button', sub.shown && sub.r <= main.l && Math.abs(sub.t - main.t) <= 1 && Math.abs(sub.b - main.b) <= 1 && sized(sub), JSON.stringify(R(sub)));
  check('one short instruction above the main button between rallies', pr.shown && pr.text === 'Their serve. Press RECEIVE.' && pr.b <= main.t + 0.5 && Math.abs(centre(pr).x - centre(main).x) <= 2, pr.text);
  check('no page scroll at 1920x1080', !(await dbg(() => document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight)));
  await shot('wide-01-ready');

  // ================= bench opens without clipping =================
  await tapSel('#subBtn');
  await page.waitForSelector('#sheet.show');
  await page.waitForTimeout(150);
  const sheet = await page.evaluate(() => { const s = document.getElementById('sheet'); return { sh: s.scrollHeight, ch: s.clientHeight, sw: s.scrollWidth, cw: s.clientWidth }; });
  const sheetBtns = await boxes('#sheet button');
  const sheetText = await boxes('#sheet h2, #sheet h3, #sheet .mob, #sheet .note');
  check('bench sheet: content fits without scrolling', sheet.sh <= sheet.ch + 1 && sheet.sw <= sheet.cw + 1, JSON.stringify(sheet));
  check('bench sheet: all bench cards, role buttons and CANCEL fully on screen', sheetBtns.length === 8 && sheetBtns.every(inView), sheetBtns.length + ' buttons');
  check('bench sheet: no button or heading clips its own text', [...sheetBtns, ...sheetText].every((b) => !b.clipped));
  await shot('wide-02-bench-open');
  await tapSel('#sheetClose');
  await page.waitForFunction(() => !document.getElementById('sheet').classList.contains('show'));

  // ================= full rally on the dock only (Assist): receive point, then our serve point =================
  const p1 = await playPoint('dock', true, main, 'Assist dock');
  check('Assist dock: full point played on the dock alone, scoreboard updated', p1.score.you + p1.score.opp === 1, `${tapList(p1.taps)} => ${p1.score.you}-${p1.score.opp}`);
  check('Assist dock: every tap landed inside the one main slot', p1.taps.every((t) => inside(t, main)), `spread ${spread(p1.taps)} px`);
  await shot('wide-05-point-scored');
  if ((await dbg(() => window.__soDebug.match.server)) === 'you') {
    check('between rallies the main button reads SERVE in the same slot', sameBox(await box('#go'), main) && (await page.innerText('#go')) === 'SERVE' && (await box('#subBtn')).shown);
    const p2 = await playPoint('dock', true, main, 'Assist dock serve');
    const all = [...p1.taps, ...p2.taps];
    check('Assist dock: our serve rally also played from the same slot', p2.taps.every((t) => inside(t, main)), tapList(p2.taps));
    check('stand in one spot: every tap across both rallies within one 600x80 slot', all.every((t) => inside(t, main)) && spread(all) <= Math.hypot(main.w, main.h), `${all.length} taps, max distance ${spread(all)} px`);
  } else check('our serve follows our point', false, 'the receive point was lost, so no serve rally');
  await ctx.close();

  // ================= court taps still work as an extra input =================
  await open({ width: VW, height: VH }, false);
  await page.fill('#seedIn', String(OPP)); await tapSel('#quick'); await waitPhase('idle');
  const c1 = await playPoint('court', false, main, 'Court taps');
  check('court taps alone still play a full point (start, receive, spike)', c1.score.you + c1.score.opp === 1 && c1.taps.some((t) => t.phase === 'spike'), `${tapList(c1.taps)} => ${c1.score.you}-${c1.score.opp}`);
  await ctx.close();

  // ================= Standard timing on the wide screen: same dock, full point =================
  await open({ width: VW, height: VH }, false);
  await page.fill('#seedIn', String(OPP));
  await tapSel('#timing [data-mode="standard"]');
  await tapSel('#quick');
  await waitPhase('idle');
  check('STANDARD toggle starts a Standard-timing match', (await dbg(() => window.__soDebug.match.mode)) === 'standard' && (await page.innerText('#modeLbl')) === 'STANDARD TIMING');
  const stdMs = SO.beginRally(SO.newMatch(OPP, 3, 'standard')).receiveMs, asMs = SO.beginRally(SO.newMatch(OPP, 3, 'assist')).receiveMs;
  const sMain = await box('#go');
  check('Standard uses the same dock slot', sameBox(sMain, main));
  await tapSel('#go');
  await waitPhase('ring');
  check('Standard cue length unchanged (Assist is 1.5x)', (await dbg(() => window.__soDebug.match.rally.receiveMs)) === stdMs, `${stdMs} ms vs Assist ${asMs} ms`);
  await waitContact(); await tapSel('#go');
  let g = 0;
  while (g++ < 8) {
    await page.waitForFunction(() => { const d = window.__soDebug; return d.phase === 'idle' || d.phase === 'over' || d.phase === 'ring'; }, null, { timeout: 20000 });
    const st = await dbg(() => ({ phase: window.__soDebug.phase, stage: window.__soDebug.stage }));
    if (st.phase !== 'ring') break;
    if (st.stage === 'receive') { await waitContact(); await tapSel('#go'); continue; }
    const lane = await dbg(() => { const rl = window.__soDebug.match.rally; return [0, 1, 2].find((l) => l !== rl.block && l !== rl.dig); });
    await waitContact(); await tapSel(`.lane[data-lane="${lane}"]`);
  }
  await page.waitForFunction(() => window.__soDebug.shown.you + window.__soDebug.shown.opp === 1, null, { timeout: 15000 });
  check('Standard dock: full point played on the dock alone', true, JSON.stringify(await dbg(() => window.__soDebug.shown)));
  await ctx.close();
  await open({ width: VW, height: VH }, false, URL0 + '?timing=standard');
  check('?timing=standard makes Standard the default on a wide screen', (await page.evaluate(() => document.querySelector('#timing [data-mode="standard"]').getAttribute('aria-pressed'))) === 'true');
  await ctx.close();

  // ================= phone portrait spot check (the full phone suite is verify-browser.mjs) =================
  await open({ width: 390, height: 844 }, true);
  check('phone portrait: Standard is the default', (await page.evaluate(() => document.querySelector('#timing [data-mode="standard"]').getAttribute('aria-pressed'))) === 'true');
  await page.tap('#quick');
  await page.waitForFunction(() => window.__soDebug.phase === 'idle');
  const lay = await page.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); const a = r('#app'), c = r('#controls'), v = r('#cv'); return { app: a.width, ctlTop: c.top, ctlBottom: c.bottom, cvBottom: v.bottom, scroll: document.documentElement.scrollWidth > innerWidth, prompt: document.getElementById('prompt').textContent, subs: getComputedStyle(document.getElementById('subBtn')).display }; });
  check('phone portrait: single column, controls below the court, no idle instruction, SUBS beside the button', lay.app <= 430 && lay.ctlTop >= lay.cvBottom - 1 && lay.ctlBottom <= 844 && !lay.scroll && lay.prompt === '' && lay.subs !== 'none', JSON.stringify(lay));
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
