/* Side-Out Challenge UI: canvas drawing, input, flow. Logic lives in game.js.
   The logic result is known the instant you tap; the UI then plays the ball and players
   (pass, set, spike, block, dig, return) and only updates the scoreboard when the ball has landed. */
(function () {
  'use strict';
  const SO = window.SideOut;
  const $ = (id) => document.getElementById(id);
  const cv = $('cv'), ctx = cv.getContext('2d');
  const W = 360, H = 460;
  let scale = 1, ox = 0, oy = 0;

  // ---------- court geometry (logical px; y grows toward the viewer) ----------
  const FAR_Y = 80, NET_Y = 232, NEAR_Y = 440;
  const half = (y) => 100 + 0.1944 * (y - FAR_Y);
  const laneEdge = (y, k) => 180 + (k - 1.5) * 2 * half(y) / 3;
  const laneX = (y, l) => laneEdge(y, l + 0.5);
  const farX = (y, l) => 180 + (laneX(y, l) - 180) * 0.85; // far team stands slightly inboard so plates stay inside the lines
  const depth = (y) => (y - FAR_Y) / (NEAR_Y - FAR_Y);
  const sc = (y) => 0.38 + 0.5 * depth(y);
  const HOME = { receiver: [180, 398], setter: [120, 272], hitter: [256, 330] };
  const NET_H = 73;                              // top tape: 2.43 m, about 1.35 x a standing player (~30 px per metre here)
  const NET_BAND = 30;                           // the mesh is only 1 m tall, so it hangs 1.43 m above the floor
  const NET_TOP = NET_Y - NET_H;                 // top tape
  const FAR_BACK = 112, FAR_FRONT = 150;         // far team rows: receiver at the back, setter and hitter at the net
  const ATTACK_FAR = 186, ATTACK_NEAR = 288;     // 3 m lines
  const RCONTACT = { x: 180, y: 398, z: 42 };   // where your receiver meets the serve
  const HCONTACT = { x: 256, y: 330, z: 88 };   // where your hitter meets the set
  const HAPEX = { x: 256, y: 330, z: 125 };     // top of the set
  const SCONTACT = { x: 180, y: 398, z: 66 };   // where your server meets the ball
  const SAPEX = { x: 180, y: 398, z: 160 };     // top of your serve toss
  const ROLE_COLOR = { receiver: '#6ec6ff', setter: '#ffd24d', hitter: '#ff6a8a' };
  const ROLE_LETTER = { receiver: 'R', setter: 'S', hitter: 'H' };
  const ROLE_WORD = { receiver: 'receiver', setter: 'setter', hitter: 'hitter' };
  const TEAM = SO.TEAMS;
  const HOME_NAME = TEAM.you.name, AWAY_NAME = TEAM.opp.name;
  // Original crests: a lantern-lit tombstone shield for Graveyard Shift, a crescent-and-bat badge for Midnight Mob.
  const CREST = {
    you: '<svg viewBox="0 0 40 44" aria-hidden="true"><path d="M20 2 L37 8 V22 C37 33 29 40 20 42 C11 40 3 33 3 22 V8 Z" fill="#2a160c" stroke="#ff9f1c" stroke-width="2.5"/><path d="M12 36 V21 C12 13 28 13 28 21 V36 Z" fill="#b9b2c9"/><path d="M19 19 h2 v4 h4 v2 h-4 v7 h-2 v-7 h-4 v-2 h4 z" fill="#4a4258"/><path d="M6 36 q3 -4 5 0 q3 -4 5 0 q4 -4 8 0 q3 -4 5 0 q3 -4 5 0 v2 H6 z" fill="#4f8a2a"/><circle cx="31" cy="12" r="4" fill="#ffcf5a"/><circle cx="31" cy="12" r="6.5" fill="#ffcf5a" opacity=".25"/></svg>',
    opp: '<svg viewBox="0 0 40 44" aria-hidden="true"><circle cx="20" cy="22" r="18.5" fill="#1d0f38" stroke="#b98cff" stroke-width="2.5"/><circle cx="23" cy="17" r="9" fill="#ffe9a8"/><circle cx="27" cy="14" r="8" fill="#1d0f38"/><path d="M6 30 q5 -6 9 -1 q2 -4 5 -1 q3 -3 5 1 q4 -5 9 1 q-6 0 -8 5 q-2 -3 -4 0 q-2 -3 -4 0 q-3 -5 -12 -5 z" fill="#b98cff"/></svg>',
  };
  // Swap player-facing "you / them" wording for the team names.
  const tt = (s) => String(s)
    .replace(/Your point, you serve again\./g, HOME_NAME + ' point. ' + HOME_NAME + ' keep the serve.')
    .replace(/Their point and their serve\./g, AWAY_NAME + ' point and the serve.')
    .replace(/Side-out to them\./g, 'Side out to ' + AWAY_NAME + '.')
    .replace(/Your point!/g, HOME_NAME + ' point!')
    .replace(/Their point\./g, AWAY_NAME + ' point.');

  // ---------- state ----------
  let match = null, seed = 1031;
  // phase: idle | windup | ring | play | over
  let phase = 'idle', stage = 'receive', t0 = 0, T = 0, windupStart = 0, windupDur = 0;
  let shown = { you: 0, opp: 0 };
  let uiOpp = null;            // opponent lineup as currently drawn (lags the logic during a counter)
  let ball = { x: 180, y: 112, z: 40 }, src = { x: 180, y: 112, z: 40 };
  let blockAt = null, digAt = null, aimShow = false, pickedLane = null;
  let tweens = [], timers = [], parts = [], marks = [];
  let units = {}, selBench = null;
  let shake = 0, flash = 0, hurt = 0, lastT = 0;

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const r = cv.getBoundingClientRect();
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
    scale = Math.min(cv.width / W, cv.height / H);
    ox = (cv.width - W * scale) / 2; oy = (cv.height - H * scale) / 2;
  }
  window.addEventListener('resize', resize);
  if (window.ResizeObserver) new ResizeObserver(resize).observe(cv);

  // ---------- timing mode ----------
  // Assist is the default on wide screens (interactive boards, landscape tablets, desktops); Standard on phones.
  // ?timing=assist|standard in the URL overrides the default. The start card toggle overrides both.
  const WIDE_MQ = '(min-aspect-ratio: 5/4) and (min-width: 900px)';
  function defaultTiming() {
    const q = new URLSearchParams(location.search).get('timing');
    if (q === 'assist' || q === 'standard') return q;
    return window.matchMedia && window.matchMedia(WIDE_MQ).matches ? 'assist' : 'standard';
  }
  let timing = defaultTiming();

  // ---------- audio / haptics ----------
  let ac = null;
  function beep(freq, dur, type, vol) {
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type || 'square'; o.frequency.value = freq;
      g.gain.value = vol || 0.05; g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
      o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + dur);
    } catch (e) { /* audio optional */ }
  }
  const buzz = (p) => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} };
  const sfxLog = [], pulseLog = [], fxLog = [];
  /** Distinct sound for each big outcome; visuals never depend on it. */
  function cue(kind) {
    sfxLog.push(kind);
    if (kind === 'ace') { [784, 988, 1319, 1568].forEach((f, i) => later(() => beep(f, 0.14, 'triangle', 0.06), i * 70)); buzz([20, 40, 20, 40, 60]); }
    else if (kind === 'stuff') { beep(110, 0.28, 'square', 0.08); beep(62, 0.4, 'sawtooth', 0.08); buzz([90]); }
    else if (kind === 'kill') { [523, 659, 784].forEach((f) => beep(f, 0.26, 'sawtooth', 0.035)); later(() => beep(1046, 0.12, 'square', 0.04), 90); buzz([30, 30, 70]); }
  }
  /** A deliberate tap: a short haptic pulse where the device supports it, plus a visible ring on the control. */
  function tapPulse(el) {
    buzz(10);
    pulseLog.push(el && el.id ? el.id : el ? el.className.split(' ')[0] : 'tap');
    if (!el) return;
    el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse');
    later(() => el.classList.remove('pulse'), 320);
  }
  let fx = [], tint = null;
  const STAMP = { ace: ['ACE!', 'Untouched serve'], kill: ['KILL!', 'Clean into the floor'], stuff: ['STUFF BLOCK!', 'Sent straight back'] };
  /** Ace, clean kill and stuff block each get their own stamp, court effect, screen tint, sound and haptic. */
  function boom(kind, x, y) {
    fx.push({ kind, x, y, t: 0 }); fxLog.push(kind);
    const s = $('stamp');
    s.className = ''; void s.offsetWidth;
    s.innerHTML = STAMP[kind][0] + '<small>' + STAMP[kind][1] + '</small>';
    s.className = kind;
    tint = { ace: [255, 210, 77], kill: [157, 255, 106], stuff: [255, 60, 90] }[kind].concat([0.32]);
    if (kind === 'stuff') shake = 12; else if (kind === 'kill') shake = 7; else shake = 4;
    burst(x, y, { ace: '#ffd24d', kill: '#9dff6a', stuff: '#ff4d6d' }[kind], 36);
    cue(kind);
  }
  function drawFx(dt) {
    fx = fx.filter((f) => f.t < 1.2);
    fx.forEach((f) => {
      f.t += dt; const a = Math.max(0, 1 - f.t / 1.2);
      ctx.save(); ctx.globalAlpha = a;
      if (f.kind === 'ace') { // gold starburst at the landing spot
        ctx.strokeStyle = '#ffd24d'; ctx.lineWidth = 3;
        for (let i = 0; i < 14; i++) { const ang = i * Math.PI / 7, r0 = 8 + 30 * f.t, r1 = 20 + 90 * f.t; ctx.beginPath(); ctx.moveTo(f.x + Math.cos(ang) * r0, f.y + Math.sin(ang) * r0 * 0.5); ctx.lineTo(f.x + Math.cos(ang) * r1, f.y + Math.sin(ang) * r1 * 0.5); ctx.stroke(); }
        ctx.beginPath(); ctx.ellipse(f.x, f.y, 10 + 80 * f.t, (10 + 80 * f.t) * 0.45, 0, 0, 7); ctx.stroke();
      } else if (f.kind === 'kill') { // green crater and floor cracks
        ctx.strokeStyle = '#9dff6a'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.ellipse(f.x, f.y, 10 + 60 * f.t, (10 + 60 * f.t) * 0.35, 0, 0, 7); ctx.stroke();
        ctx.lineWidth = 2;
        for (let i = 0; i < 7; i++) { const ang = i * 0.9 + 0.3, l = 14 + 34 * Math.min(1, f.t * 3); ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x + Math.cos(ang) * l * 0.6, f.y + Math.sin(ang) * l * 0.2 + 2); ctx.lineTo(f.x + Math.cos(ang + 0.25) * l, f.y + Math.sin(ang + 0.25) * l * 0.35); ctx.stroke(); }
      } else { // stuff: red wall flash over the block and shock arcs rolling back to our side
        const nb = netBox();
        ctx.fillStyle = 'rgba(255,60,90,0.35)'; ctx.fillRect(f.x - 30, nb.tapeTop - 46, 60, 46);
        ctx.strokeStyle = '#ff4d6d'; ctx.lineWidth = 4;
        for (let k = 0; k < 3; k++) { const rr = 14 + 70 * Math.max(0, f.t - k * 0.12); ctx.beginPath(); ctx.ellipse(f.x, f.y, rr, rr * 0.5, 0, 0.15, Math.PI - 0.15); ctx.stroke(); }
        ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(f.x - 12, f.y - 12); ctx.lineTo(f.x + 12, f.y + 12); ctx.moveTo(f.x + 12, f.y - 12); ctx.lineTo(f.x - 12, f.y + 12); ctx.stroke();
      }
      ctx.restore();
    });
  }

  // ---------- helpers ----------
  const later = (fn, ms) => { timers.push(setTimeout(fn, ms)); };
  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; tweens = []; };
  const roleOf = (map, id) => SO.ROLES.find((r) => map[r] === id);

  function burst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, s = 60 + Math.random() * 200;
      parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: 0.7 + Math.random() * 0.4, c: color });
    }
  }

  // ---------- ball flights ----------
  // spinMode: 'none' (held, toss), 'float' (serves: no rotation), 'soft' (pass, set, dig), 'roll' (spikes: fast topspin).
  let spinMode = 'none', roll = 0, rollDir = 0;
  function setSpin(mode) { spinMode = mode; }
  function fly(to, dur, arc, next) {
    const a = { x: ball.x, y: ball.y, z: ball.z };
    if (spinMode === 'roll' || spinMode === 'soft') rollDir = Math.atan2((to.y - to.z) - (a.y - a.z), to.x - a.x); // panels roll along the flight; a float keeps its face
    tweens.push({
      t0: null, dur,
      fn: (u) => { ball.x = a.x + (to.x - a.x) * u; ball.y = a.y + (to.y - a.y) * u; ball.z = a.z + (to.z - a.z) * u + arc * 4 * u * (1 - u); },
      done: next,
    });
  }
  function bounce(color, next) {
    marks.push({ x: ball.x, y: ball.y, life: 1.4, c: color || '#ffffff' });
    beep(240, 0.08, 'triangle', 0.06);
    fly({ x: ball.x, y: ball.y, z: 0 }, 240, 16, next);
  }

  // ---------- units (3 monsters, 5 kids; kids on the bench wait off-screen) ----------
  function unitFor(kind, id) { const k = kind + id; return units[k] || (units[k] = { kind, id, x: -70, y: 360, want: 0, up: 0, tag: '' }); }
  function targetOf(u) {
    if (u.kind === 'p') {
      const role = roleOf(match.you, u.id);
      return role ? HOME[role] : [-70, 360];
    }
    const role = roleOf(uiOpp, u.id);
    if (!role) return [430, FAR_BACK];
    const f = farLanes();
    if (role === 'receiver') return [farX(FAR_BACK, f.receiver), FAR_BACK];
    if (role === 'hitter') return [farX(FAR_FRONT, f.hitter), FAR_FRONT];
    return [farX(FAR_FRONT, f.setter), FAR_FRONT];
  }
  /** Lane (0..2) each far-side role stands in. The block lane takes the hitter, a known dig lane takes the receiver, the setter gets the third. */
  function farLanes() {
    let h, r, s;
    if (blockAt != null) { h = blockAt; r = digAt != null ? digAt : (h === 1 ? 0 : 1); }
    else { r = digAt != null ? digAt : 1; }
    const rest = [0, 1, 2].filter((l) => l !== h && l !== r);
    if (h == null) { s = rest[0]; h = rest[1]; } else s = rest[0];
    return { receiver: r, setter: s, hitter: h };
  }

  function allUnits() {
    SO.PLAYERS.forEach((p) => unitFor('p', p.id));
    SO.MONSTERS.forEach((m) => unitFor('m', m.id));
    return Object.values(units);
  }
  function snapUnits() {
    allUnits().forEach((u) => { const t = targetOf(u); u.x = t[0]; u.y = t[1]; u.want = 0; u.up = 0; });
  }
  const unitOf = (kind, id) => unitFor(kind, id);
  function lift(u, ms) { u.want = 1; later(() => { u.want = 0; }, ms || 450); }

  // ---------- HUD ----------
  const windowMs = (v) => Math.round(SO.GOOD_MS * SO.modeOf(match).window * v);
  function ringOnScreen() { return stage === 'receive' && (phase === 'windup' || phase === 'ring'); }

  // Wide screens use a fixed bottom dock; it always carries one short instruction above the active controls.
  const isWide = () => !!(window.matchMedia && window.matchMedia(WIDE_MQ).matches);
  function promptText() {
    if (phase === 'over') return '';
    if (ringOnScreen()) return 'Tap when the ring lights up.';
    if (phase === 'play' && pickedLane != null) return 'Watch the ball';
    if (stage === 'serve' && aimShow) return 'Serve: choose a lane';
    if (stage === 'spike' && aimShow) return 'Spike: tap an open lane as the ring closes';
    if (!isWide() || !match) return '';
    if (phase === 'idle') return match.server === 'you' ? 'Your serve. Press SERVE.' : 'Their serve. Press RECEIVE.';
    if (phase === 'play') return 'Watch the ball';
    return '';
  }

  let tapNow = false;
  function goLabel() {
    const mine = match.server === 'you';
    if (phase === 'idle') return mine ? 'SERVE' : 'RECEIVE';
    if (ringOnScreen()) return tapNow ? 'TAP NOW' : 'TAP';
    return '\u2026';
  }

  function renderHud() {
    $('sYou').textContent = shown.you;
    $('sOpp').textContent = shown.opp;
    $('seedLbl').textContent = 'seed ' + match.seed;
    $('lenLbl').textContent = match.target === SO.QUICK_TARGET ? 'QUICK PLAY · TO 3' : 'FIRST TO ' + match.target;
    $('modeLbl').textContent = match.mode === 'assist' ? 'ASSIST TIMING' : 'STANDARD TIMING';
    $('modeLbl').className = match.mode;
    $('tYou').classList.toggle('serving', match.server === 'you');
    $('tOpp').classList.toggle('serving', match.server === 'opp');
    const pips = (n, max, who) => '<span>SUBS</span>' + Array.from({ length: max }, (_, i) => '<i class="' + (i < n ? 'on' : '') + '"></i>').join('') + '<span class="sr" style="position:absolute;left:-999px">' + who + ' subs left ' + n + '</span>';
    $('pipsYou').innerHTML = pips(match.subsLeft, SO.MAX_SUBS, HOME_NAME);
    $('pipsOpp').innerHTML = pips(match.oppSubsLeft, SO.OPP_SUBS, AWAY_NAME);
    const pt = promptText();
    $('prompt').textContent = pt;
    const ctl = $('controls');
    ctl.classList.toggle('recv', ringOnScreen());
    ctl.classList.toggle('hasprompt', !!pt);
    const canSub = phase === 'idle' && match.subsLeft > 0 && !match.winner;
    $('subBtn').disabled = !canSub;
    $('subCount').textContent = match.subsLeft ? `${match.subsLeft} left` : 'none left';
    const go = $('go');
    go.disabled = phase === 'play' || phase === 'over';
    go.className = ringOnScreen() ? (tapNow ? 'tap now' : 'tap') : '';
    go.textContent = goLabel();
    const aim = aimShow && (stage === 'spike' || stage === 'serve');
    ctl.classList.toggle('aim', aim);
    // The one timing cue lives on the active control in the dock (TAP NOW button, or the lit lane row).
    ctl.classList.toggle('now', tapNow);
    ctl.classList.toggle('assist', match.mode === 'assist');
    ctl.classList.toggle('between', phase === 'idle' && !match.winner);
    if (aim) renderLanes();
  }

  function renderLanes() {
    const live = phase === 'ring' || phase === 'windup';
    document.querySelectorAll('.lane').forEach((b) => {
      const l = Number(b.dataset.lane);
      let cls = 'lane', txt = 'Open?';
      if (l === blockAt) { cls += ' block'; txt = 'BLOCK'; }
      else if (digAt != null && l === digAt) { cls += ' dig'; txt = stage === 'serve' ? 'RECEIVER' : 'DIGGER'; }
      else if (scoutedDig) txt = 'Open';
      else cls += ' unk';
      b.className = cls; b.querySelector('small').textContent = txt;
      b.disabled = !live;
    });
  }
  let scoutedDig = false;

  function say(call, text) { $('call').textContent = call || ''; $('say').textContent = text || ''; }
  function showGrade(text, sub, color) {
    const g = $('grade');
    g.style.color = color; g.innerHTML = `${text}<small>${sub || ''}</small>`;
    g.classList.remove('pop'); void g.offsetWidth; g.classList.add('pop');
  }

  // ---------- flow ----------
  function startMatch(s, target, mode) {
    clearTimers();
    seed = Number(s) | 0;
    if (mode === 'assist' || mode === 'standard') timing = mode;
    tapNow = false;
    match = SO.newMatch(seed, target || SO.DEFAULT_TARGET, timing);
    fx = []; tint = null; $('stamp').className = ''; setSpin('none');
    uiOpp = { ...match.opp };
    phase = 'idle'; stage = 'receive'; parts = []; marks = []; units = {};
    blockAt = digAt = null; aimShow = false; scoutedDig = false; pickedLane = null;
    shown = { you: 0, opp: 0 };
    snapUnits(); resetBall();
    $('overlay').classList.remove('show'); $('sheet').classList.remove('show');
    sayOwner(true);
    renderHud();
  }

  let rallyServer = null;
  function sayOwner(first) {
    const mine = match.server === 'you';
    const who = mine ? SO.playerAt(match, 'receiver').name : SO.monsterById(match.opp.receiver).name;
    const team = mine ? HOME_NAME : AWAY_NAME;
    if (first || rallyServer == null) say('', who + ' is serving.');
    else if (rallyServer !== match.server) {
      say('SIDE OUT', 'Side out! ' + team + ' win the serve. ' + who + ' is serving.');
      const el = $(mine ? 'tYou' : 'tOpp'); el.classList.remove('srvflip'); void el.offsetWidth; el.classList.add('srvflip');
    } else say('', team + ' keep the serve. ' + who + ' is serving.');
  }

  function serverUnit() { return match.server === 'you' ? unitOf('p', match.you.receiver) : unitOf('m', uiOpp.receiver); }

  /** Where the ball rests before a serve: beside the server's hand, off the face and the nameplate. */
  function restPos() {
    const s = serverUnit();
    return match.server === 'you' ? { x: s.x + 38, y: s.y, z: 34 } : { x: s.x + 34, y: s.y, z: 46 }; // held up beside the server, above the neighbours' nameplates
  }
  function resetBall() {
    const p = restPos();
    ball = { ...p }; src = { ...p };
  }

  function serve() {
    if (phase !== 'idle') return false;
    uiOpp = { ...match.opp };
    const rl = SO.beginRally(match);
    if (!rl) return false;
    $('sheet').classList.remove('show');
    stage = rl.stage; blockAt = digAt = null; scoutedDig = false; aimShow = false; pickedLane = null;
    rallyServer = match.server;
    resetBall();
    setSpin(rl.serving ? 'none' : 'float'); // their serve floats in; our toss is still
    if (rl.serving) { startServeWindup(); return true; }
    startReceiveWindup(700);
    return true;
  }

  function startServeWindup() {
    const rl = match.rally;
    tapNow = false;
    stage = 'serve'; T = rl.serveMs;
    digAt = rl.recvLane; scoutedDig = true; aimShow = true; // their receiver stands in plain sight
    say('', `${SO.playerAt(match, 'receiver').name} is serving. Aim away from ${SO.monsterById(match.opp.receiver).name}.`);
    phase = 'windup'; windupStart = performance.now(); windupDur = 700; t0 = windupStart + 700;
    renderHud();
    later(() => { phase = 'ring'; renderHud(); }, 700);
  }

  function startReceiveWindup(ms) {
    const rl = match.rally;
    tapNow = false;
    stage = 'receive'; T = rl.receiveMs;
    phase = 'windup'; windupStart = performance.now(); windupDur = ms; t0 = windupStart + ms;
    renderHud();
    later(() => { phase = 'ring'; renderHud(); }, ms);
  }

  function startSpikeWindup() {
    const rl = match.rally;
    tapNow = false;
    stage = 'spike'; T = rl.spikeMs;
    say('SPIKE: AIM', blockAt != null ? 'Pick a lane and tap on gold or green. Red is the block.' : 'Pick a lane.');
    phase = 'windup'; windupStart = performance.now(); windupDur = 350; t0 = windupStart + 350;
    renderHud();
    later(() => { phase = 'ring'; renderHud(); }, 350);
  }

  function tap(lane) {
    if (phase !== 'ring') return false;
    const now = performance.now();
    if (now < t0) return false;
    resolve(now - (t0 + T), lane);
    return true;
  }

  function gradeFx(res, delta, x, y) {
    const ms = Number.isFinite(delta) ? `${delta >= 0 ? '+' : ''}${Math.round(delta)}ms ${delta < 0 ? 'early' : 'late'}` : 'no tap';
    const txt = { perfect: 'PERFECT!', good: 'GOOD', miss: res.side === 'early' ? 'TOO EARLY' : 'TOO LATE' }[res.grade];
    const col = { perfect: '#9dff6a', good: '#ffd24d', miss: '#ff4d6d' }[res.grade];
    showGrade(txt, ms, col);
    if (res.grade === 'perfect') { burst(x, y, '#9dff6a', 40); shake = 8; buzz(30); beep(880, 0.15, 'square'); beep(1320, 0.2, 'triangle'); }
    else if (res.grade === 'good') { burst(x, y, '#ffd24d', 18); shake = 3; buzz(15); beep(660, 0.12, 'square'); }
    else { hurt = 1; buzz([60, 30, 60]); beep(130, 0.3, 'sawtooth', 0.07); }
  }

  function resolve(delta, lane) {
    if (stage === 'serve') {
      const picked = lane == null ? 1 : lane;
      const res = SO.resolveServe(match, picked, delta);
      if (!res) return;
      phase = 'play'; pickedLane = picked;
      gradeFx(res, delta, SCONTACT.x, SCONTACT.y - SCONTACT.z);
      renderHud();
      playServe(res, !Number.isFinite(delta));
    } else if (stage === 'receive') {
      const res = SO.resolveReceive(match, delta);
      if (!res) return;
      phase = 'play';
      gradeFx(res, delta, RCONTACT.x, RCONTACT.y - RCONTACT.z);
      renderHud();
      playReceive(res);
    } else {
      const whiff = !Number.isFinite(delta);
      const picked = lane == null ? 1 : lane;
      const res = SO.resolveSpike(match, picked, delta);
      if (!res) return;
      phase = 'play'; pickedLane = picked;
      gradeFx(res, delta, HCONTACT.x, HCONTACT.y - HCONTACT.z);
      renderHud();
      playSpike(res, whiff);
    }
  }

  // ----- receive: ball to the setter, set arcs to the hitter -----
  function playReceive(res) {
    const rid = match.you.receiver;
    const ru = unitOf('p', rid);
    lift(ru, 350);
    if (res.pointTo) {
      const early = res.side === 'early';
      const where = early ? { x: 214, y: 372, z: 0 } : { x: 150, y: 430, z: 0 };
      const second = res.reason === 'return_miss';
      say(second ? 'RETURN MISSED' : 'SERVE MISSED', early ? 'You swung early. The ball drops in front of you.' : 'Too late. The ball gets past you.');
      fly(where, 400, 12, () => bounce('#ff4d6d', () => afterPoint(res)));
      return;
    }
    const perfect = res.grade === 'perfect';
    setSpin('soft');
    const setter = SO.playerAt(match, 'setter'), hitter = SO.playerAt(match, 'hitter');
    stage = 'spike'; aimShow = true;
    blockAt = res.scout.block;
    if (res.scout.dig != null) { digAt = res.scout.dig; scoutedDig = true; }
    const sp = { x: HOME.setter[0] + (perfect ? 0 : 22), y: HOME.setter[1] + (perfect ? 0 : 8), z: perfect ? 86 : 70 };
    say('PASS', perfect ? `Perfect pass to ${setter.name}. You can see where their digger will stand.` : `Pass to ${setter.name} is a little loose. You can see their block.`);
    renderHud();
    fly(sp, 650, perfect ? 50 : 95, () => {
      say('SET', `${setter.name} sets it high for ${hitter.name}.`);
      lift(unitOf('p', match.you.setter), 400);
      fly(HAPEX, 850, 22, () => startSpikeWindup());
    });
  }

  // ----- spike: block, dig, open court, errors, or a return over the net -----
  const OUT_TEXT = {
    kill: ['OPEN LANE', 'The ball hits the floor. Your point!'],
    smash: ['SMASH!', 'Hit so hard the digger cannot keep it up. Your point!'],
    placed: ['PLACED', 'The digger is a step late. Your point!'],
    wipe: ['BLOCKED OUT', 'It goes off their hands and out. Your point!'],
    stuff: ['STUFFED!', 'The block slams it back at you. Their point.'],
    net: ['INTO THE NET', 'Too early, the spike hits the tape. Their point.'],
    out: ['LONG', 'Too late, it sails out. Their point.'],
    receive_miss: ['SERVE MISSED', 'The ball hits the floor. Side-out to them.'],
    return_miss: ['RETURN MISSED', 'The ball hits the floor. Their point.'],
    whiff: ['NO SWING', 'You never hit it. Their point.'],
    ace: ['ACE!', 'It lands before they can touch it. Your point, you serve again.'],
    serve_net: ['SERVE IN THE NET', 'Too early. Their point and their serve.'],
    serve_out: ['SERVE LONG', 'Too late, it sails out. Their point and their serve.'],
    dug_final: ['DUG AGAIN', 'They dig it, set it and counter-spike. Their point.'],
    tip_final: ['BLOCK TIP', 'They keep it alive, set it and counter-spike. Their point.'],
  };

  function playSpike(res, whiff) {
    const hitU = unitOf('p', match.you.hitter), blkU = unitOf('m', uiOpp.hitter), digU = unitOf('m', uiOpp.receiver);
    lift(hitU, 600); lift(blkU, 650);
    digAt = res.dig; scoutedDig = true; // the digger reads the swing and slides over
    const lane = res.lane;
    const bx = farX(FAR_FRONT, res.block), digPos = { x: farX(FAR_BACK, res.dig), y: FAR_BACK };
    const hands = { x: bx, y: FAR_FRONT, z: 58 };
    const T0 = OUT_TEXT;
    const finish = (key) => { const t = T0[key]; say(t[0], t[1]); };
    const o = whiff ? 'whiff' : res.outcome;
    setSpin(whiff ? 'soft' : 'roll'); // a struck spike rolls fast over the top
    if (whiff) {
      say('NO SWING', 'You never hit it.');
      fly({ x: HCONTACT.x - 6, y: HCONTACT.y + 10, z: 0 }, 400, 20, () => bounce('#ff4d6d', () => afterPoint(res, 'whiff')));
      return;
    }
    const landOpp = (dx, dy) => ({ x: laneX(108, lane) + dx, y: 108 + dy, z: 0 });
    switch (o) {
      case 'kill': {
        const t = landOpp(0, 0);
        say('SPIKE', 'Straight into the open lane...');
        lift(digU, 600);
        fly({ x: t.x, y: t.y, z: 0 }, 360, 42, () => { boom('kill', t.x, t.y); bounce('#9dff6a', () => afterPoint(res)); });
        break;
      }
      case 'smash': {
        say('SPIKE', 'Right at the digger...');
        lift(digU, 700);
        fly({ x: digPos.x + 10, y: digPos.y - 10, z: 18 }, 300, 36, () => {
          fly({ x: digPos.x + 6, y: 96, z: 0 }, 260, 10, () => { boom('kill', ball.x, ball.y); bounce('#9dff6a', () => afterPoint(res)); });
        });
        break;
      }
      case 'placed': {
        say('SPIKE', 'The digger lunges...');
        lift(digU, 700);
        const t = { x: laneX(158, lane), y: 158 };
        fly({ x: t.x, y: t.y, z: 0 }, 340, 50, () => { burst(t.x, t.y, '#ffd24d', 24); bounce('#ffd24d', () => afterPoint(res)); });
        break;
      }
      case 'wipe': {
        say('SPIKE', 'Straight into the block...');
        fly(hands, 240, 20, () => {
          const outX = bx < 180 ? 4 : 356;
          fly({ x: outX, y: 150, z: 0 }, 420, 40, () => { burst(ball.x, ball.y, '#9dff6a', 30); bounce('#9dff6a', () => afterPoint(res)); });
        });
        break;
      }
      case 'stuff': {
        say('SPIKE', 'Straight into the block...');
        fly(hands, 240, 20, () => {
          boom('stuff', ball.x, ball.y - ball.z);
          fly({ x: laneX(268, lane), y: 268, z: 0 }, 420, 84, () => { burst(ball.x, ball.y, '#ff4d6d', 24); bounce('#ff4d6d', () => afterPoint(res)); });
        });
        break;
      }
      case 'net': {
        fly({ x: laneX(NET_Y, lane), y: NET_Y, z: 16 }, 230, 4, () => {
          shake = 4;
          fly({ x: ball.x, y: 262, z: 0 }, 280, 10, () => bounce('#ff4d6d', () => afterPoint(res)));
        });
        break;
      }
      case 'out': {
        fly({ x: laneX(52, lane), y: 52, z: 0 }, 420, 30, () => bounce('#ff4d6d', () => afterPoint(res)));
        break;
      }
      case 'dug':
      case 'tip': {
        const dug = o === 'dug';
        say('SPIKE', dug ? 'The digger dives...' : 'The block gets a hand on it...');
        const spot = dug ? { x: digPos.x, y: digPos.y, z: 20 } : hands;
        fly(spot, 300, 36, () => {
          buzz(25); setSpin('soft');
          if (dug) lift(digU, 500);
          const up = { x: spot.x, y: spot.y, z: dug ? 80 : 100 };
          fly(up, 320, 25, () => continueRally(res, dug));
        });
        break;
      }
      case 'dug_final':
      case 'tip_final': {
        const dug = o === 'dug_final';
        const spot = dug ? { x: digPos.x, y: digPos.y, z: 20 } : hands;
        const setU = unitOf('m', uiOpp.setter), hitU2 = unitOf('m', uiOpp.hitter);
        fly(spot, 300, 36, () => {
          say(T0[o][0], 'They keep it up...');
          fly({ x: setU.x, y: setU.y, z: 80 }, 380, 40, () => {
            lift(setU, 350);
            fly({ x: hitU2.x, y: hitU2.y, z: 110 }, 380, 40, () => {
              lift(hitU2, 500);
              fly({ x: 176, y: 372, z: 0 }, 320, 28, () => { shake = 6; burst(ball.x, ball.y, '#ff4d6d', 24); bounce('#ff4d6d', () => afterPoint(res)); });
            });
          });
        });
        break;
      }
      default:
        afterPoint(res);
    }
    void finish;
  }

  function playServe(res, whiff) {
    const srvU = unitOf('p', match.you.receiver), recvU = unitOf('m', uiOpp.receiver);
    lift(srvU, 500);
    const lane = res.lane;
    const out = res.outcome;
    setSpin('float'); // a float serve: the panels hold still in flight
    if (whiff) {
      say('NO SWING', 'You let the toss fall.');
      fly({ x: SCONTACT.x, y: SCONTACT.y + 12, z: 0 }, 400, 20, () => bounce('#ff4d6d', () => afterPoint(res, 'serve_out')));
      return;
    }
    if (out === 'serve_net') {
      fly({ x: laneX(NET_Y, lane), y: NET_Y, z: 14 }, 520, 40, () => {
        shake = 4; fly({ x: ball.x, y: 262, z: 0 }, 280, 10, () => bounce('#ff4d6d', () => afterPoint(res)));
      });
      return;
    }
    if (out === 'serve_out') {
      fly({ x: laneX(46, lane), y: 46, z: 0 }, 650, 90, () => bounce('#ff4d6d', () => afterPoint(res)));
      return;
    }
    const land = { x: laneX(108, lane), y: 108, z: 0 };
    if (out === 'ace') {
      say('SERVE', 'Over the net...');
      if (lane !== res.recvLane) { digAt = res.recvLane; lift(recvU, 600); }
      fly(lane === res.recvLane ? { x: land.x + 14, y: 96, z: 0 } : land, 650, 80, () => { boom('ace', ball.x, ball.y); bounce('#9dff6a', () => afterPoint(res)); });
      return;
    }
    // returned: their receiver slides to the ball, bumps it up, and it comes back over the net
    say('SERVE', 'Over the net... their receiver gets under it.');
    digAt = lane;
    fly({ x: farX(FAR_BACK, lane), y: FAR_BACK, z: 22 }, 650, 80, () => {
      buzz(25); lift(recvU, 500);
      fly({ x: ball.x, y: ball.y, z: 84 }, 300, 25, () => continueRally(res, true, 'SERVE RETURNED! RECEIVE IT', 'They kept it up and sent it back over the net. Receive it, then set and spike.'));
    });
  }

  function continueRally(res, dug, callText, sayText) {
    const rl = match.rally;
    stage = 'receive'; aimShow = false; blockAt = null; digAt = null; scoutedDig = false;
    src = { x: ball.x, y: ball.y, z: ball.z };
    setSpin('soft');
    say(callText || (dug ? 'DUGGED! RECEIVE AGAIN' : 'BLOCK TIP! RECEIVE AGAIN'), sayText || 'It comes back over the net. Receive it, then set and spike again.');
    renderHud();
    later(() => startReceiveWindup(450), 1100);
    void rl;
  }

  function afterPoint(res, special) {
    aimShow = false;
    shown = { ...res.score };
    const mine = res.pointTo === 'you';
    const t = special ? OUT_TEXT[special] : OUT_TEXT[res.reason];
    const call = (mine ? TEAM.you.short : TEAM.opp.short) + ' POINT';
    say(call, t ? tt(t[1]) : (mine ? HOME_NAME : AWAY_NAME) + ' point.');
    if (mine) { burst(180, 120, '#ff9f1c', 30); beep(740, 0.12); }
    renderHud();
    later(() => {
      if (match.winner) return endMatch();
      phase = 'idle'; stage = 'receive'; blockAt = digAt = null; scoutedDig = false;
      uiOpp = { ...match.opp };
      resetBall();
      sayOwner(false);
      renderHud();
    }, 1700);
  }

  const startCard = () => startCardHTML;
  let startCardHTML = '';
  function lenText(m) { return m.target === SO.QUICK_TARGET ? 'Quick Play · first to 3' : 'First to ' + m.target; }
  function endMatch() {
    phase = 'over'; renderHud();
    const w = match.winner, won = w === 'you';
    const ov = $('overlay');
    ov.innerHTML = '<div class="card result"><div class="crestBig">' + CREST[w] + '</div>'
      + '<h1 class="' + (won ? 'home' : 'away') + '">' + TEAM[w].short + '<br>WIN!</h1>'
      + '<div class="final"><span class="home">' + CREST.you + '<b>' + HOME_NAME + '</b><em>' + match.score.you + '</em></span>'
      + '<span class="away">' + CREST.opp + '<b>' + AWAY_NAME + '</b><em>' + match.score.opp + '</em></span></div>'
      + '<div class="stats">' + lenText(match) + ' · seed ' + match.seed + ' · ' + (match.mode === 'assist' ? 'Assist' : 'Standard') + ' timing<br>Subs used: ' + HOME_NAME + ' ' + (SO.MAX_SUBS - match.subsLeft) + '/' + SO.MAX_SUBS + ' · ' + AWAY_NAME + ' ' + (SO.OPP_SUBS - match.oppSubsLeft) + '/' + SO.OPP_SUBS + '</div>'
      + '<button id="again" type="button">REMATCH · SAME SEED</button>'
      + '<button id="newseed" class="alt" type="button">NEW SEED</button>'
      + '<button id="menu" class="alt" type="button">CHANGE LENGTH</button></div>';
    ov.classList.add('show');
    const target = match.target, s0 = match.seed;
    $('again').onclick = () => { tapPulse($('again')); startMatch(s0, target); };
    $('newseed').onclick = () => startMatch((Math.random() * 99999) | 0, target);
    $('menu').onclick = () => { ov.innerHTML = startCard(); wireStart(s0); };
    if (won) { beep(660, .15); later(() => beep(880, .15), 150); later(() => beep(1320, .3), 300); }
  }

  // ---------- substitutions ----------
  function openSheet() {
    if (phase !== 'idle' || match.subsLeft <= 0 || match.winner) return;
    if (!match.bench.includes(selBench)) selBench = match.bench[0];
    renderSheet();
    $('sheet').classList.add('show');
  }
  function closeSheet() { $('sheet').classList.remove('show'); }

  function answerLine(pc, inP) {
    if (!pc) return '';
    if (pc.answer) {
      const mi = SO.monsterById(pc.in), mo = SO.monsterById(pc.out);
      return AWAY_NAME + ' answer: ' + mi.name + ' (' + mi.type + ') in for ' + mo.name + '.';
    }
    if (pc.why === 'already_beats') return AWAY_NAME + ' stay put: ' + SO.monsterById(pc.current).name + ' already beats ' + inP.name + '.';
    if (pc.why === 'no_subs') return AWAY_NAME + ' are out of subs: no answer.';
    return AWAY_NAME + ' have no bench answer.';
  }

  function renderSheet() {
    const inP = SO.playerById(selBench);
    const mobBench = match.oppBench.map((id) => { const mo = SO.monsterById(id); return mo.name + ' ' + mo.type; }).join(', ');
    const note = AWAY_NAME + ' answer every sub the same way: if the monster in that role does not already beat your new player, the first bench monster that does comes in.';
    const pct = (v) => (v >= 1 ? '+' : '\u2212') + Math.abs(Math.round((v - 1) * 100)) + '%';
    const cards = match.bench.map((id) => {
      const p = SO.playerById(id);
      return '<button type="button" class="bc ' + (id === selBench ? 'sel' : '') + '" data-id="' + id + '"><b>' + p.name + '</b><span>' + p.type + ' \u00b7 ' + p.blurb + '</span><span class="st">Receive ' + pct(p.receive) + ' \u00b7 Set ' + pct(p.set) + ' \u00b7 Spike ' + pct(p.spike) + '</span></button>';
    }).join('');
    const rows = SO.ROLES.map((role) => {
      const out = SO.playerAt(match, role);
      const pv = SO.previewSwap(match, selBench, role);
      const pc = SO.previewCounter(match, selBench, role);
      const key = role === 'receiver' ? 'recv' : 'spike';
      const target = { ...match.you, [role]: selBench };
      const after = pc && pc.answer ? windowMs(SO.lineupMults(target, pc.opp, null)[key]) : pv.after;
      const what = role === 'receiver' ? 'Receive' : 'Spike';
      const line = what + ' window \u00b1' + pv.after + ' ms (now \u00b1' + pv.before + ')' + (role === 'setter' ? ' from the set' : '');
      const ans = answerLine(pc, inP) + (pc && pc.answer ? ' Then \u00b1' + after + ' ms.' : '');
      return '<button type="button" class="rb ' + (pv.better ? 'good' : 'bad') + '" data-role="' + role + '"><b>' + inP.name + ' for ' + out.name + ' \u00b7 ' + SO.ROLE_LABEL[role] + '</b><span class="fx">' + pv.text + '</span><span>' + line + '</span><span class="ans">' + ans + '</span></button>';
    }).join('');
    $('sheet').innerHTML = '<h2>SUBSTITUTION \u00b7 ' + match.subsLeft + ' left</h2>'
      + '<div class="mob"><b>' + AWAY_NAME + '</b> subs left: ' + match.oppSubsLeft + '/' + SO.OPP_SUBS + ' \u00b7 bench: ' + mobBench + '</div>'
      + '<div class="note">' + note + '</div>'
      + '<h3>1 \u00b7 Who comes in?</h3><div class="benchRow">' + cards + '</div>'
      + '<h3>2 \u00b7 Whose spot do they take?</h3><div class="roleCol" style="flex-direction:column">' + rows + '</div>'
      + '<button type="button" id="sheetClose">CANCEL</button>';
    $('sheet').querySelectorAll('.bc').forEach((b) => { b.onclick = () => { tapPulse(b); selBench = b.dataset.id; renderSheet(); }; });
    $('sheet').querySelectorAll('.rb').forEach((b) => { b.onclick = () => { tapPulse(b); doSwap(selBench, b.dataset.role); }; });
    $('sheetClose').onclick = closeSheet;
  }

  function doSwap(id, role) {
    const r = SO.swap(match, id, role);
    if (!r.ok) return;
    closeSheet();
    const inP = SO.playerById(id), outP = SO.playerById(r.out);
    const e = r.effect;
    phase = 'play';
    beep(520, 0.1, 'triangle');
    say(HOME_NAME.toUpperCase() + ' SUB', inP.name + ' replaces ' + outP.name + ' at ' + SO.ROLE_LABEL[role] + '. ' + e.text + ': \u00b1' + e.after + ' ms (was \u00b1' + e.before + ').');
    renderHud();
    if (r.counter) {
      later(() => {
        const mi = SO.monsterById(r.counter.in), mo = SO.monsterById(r.counter.out);
        uiOpp = { ...match.opp }; // the bench monster walks on from the right, the replaced one walks off
        flash = 1; buzz([40, 40, 40]); beep(180, 0.3, 'sawtooth', 0.07);
        showGrade('MOB SUB!', mi.name + ' beats ' + inP.type, '#b98cff');
        const mu = SO.lineupMults(match.you, match.opp, null);
        say(AWAY_NAME.toUpperCase() + ' SUB', mi.name + ' (' + mi.type + ') replaces ' + mo.name + ' at ' + SO.ROLE_LABEL[role] + ' to face ' + inP.name + '. ' + AWAY_NAME + ' subs left: ' + match.oppSubsLeft + '. Your windows: receive \u00b1' + windowMs(mu.recv) + ', spike \u00b1' + windowMs(mu.spike) + ' ms.');
        renderHud();
      }, 1200);
      later(() => { phase = 'idle'; renderHud(); }, 3600);
    } else {
      later(() => { say(AWAY_NAME.toUpperCase() + ' STAY PUT', answerLine({ answer: false, why: r.noCounter, current: match.opp[role] }, inP)); }, 1200);
      later(() => { phase = 'idle'; renderHud(); }, 2800);
    }
  }

  // ---------- drawing ----------
  function drawMonster(mon, p, t, s, up, still) {
    const bob = still ? 0 : Math.sin(t / 380) * 4;
    ctx.save(); ctx.scale(s, s); ctx.translate(0, bob - up * 30);
    if (mon.id === 'gourdon') {
      const g = 1 + p * 0.25;
      ctx.scale(g, g);
      ctx.fillStyle = '#ff7a00'; ctx.beginPath(); ctx.ellipse(0, 0, 58, 50, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#c24e00'; ctx.lineWidth = 3;
      [-30, -12, 12, 30].forEach((dx) => { ctx.beginPath(); ctx.ellipse(dx * 0.9, 0, 10, 48, 0, 0, 7); ctx.stroke(); });
      ctx.fillStyle = '#4a7a1a'; ctx.fillRect(-6, -62, 12, 16);
      ctx.fillStyle = `rgba(255,${230 - p * 120},60,1)`;
      ctx.beginPath(); ctx.moveTo(-34, -14); ctx.lineTo(-14, -14); ctx.lineTo(-24, -34); ctx.fill();
      ctx.beginPath(); ctx.moveTo(34, -14); ctx.lineTo(14, -14); ctx.lineTo(24, -34); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-30, 14);
      for (let i = 0; i < 7; i++) ctx.lineTo(-30 + i * 10, 14 + (i % 2 ? 14 : 0));
      ctx.lineTo(30, 14); ctx.fill();
    } else if (mon.id === 'vesper') {
      const flap = Math.sin(t / 90) * (0.3 + p * 0.5);
      ctx.fillStyle = '#4b2a7a';
      [-1, 1].forEach((d) => {
        ctx.save(); ctx.scale(d * 0.7, 1); ctx.rotate(-flap);
        ctx.beginPath(); ctx.moveTo(18, -6); ctx.quadraticCurveTo(80, -70, 110, -10);
        ctx.quadraticCurveTo(92, 0, 84, 16); ctx.quadraticCurveTo(66, 4, 54, 22); ctx.quadraticCurveTo(38, 8, 18, 20);
        ctx.fill(); ctx.restore();
      });
      ctx.fillStyle = '#2a1346'; ctx.beginPath(); ctx.ellipse(0, 6, 28, 38, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-22, -22); ctx.lineTo(-16, -52); ctx.lineTo(-6, -28); ctx.fill();
      ctx.beginPath(); ctx.moveTo(22, -22); ctx.lineTo(16, -52); ctx.lineTo(6, -28); ctx.fill();
      ctx.fillStyle = '#ff4d6d'; ctx.beginPath(); ctx.arc(-10, -8, 5 + p * 2, 0, 7); ctx.arc(10, -8, 5 + p * 2, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillRect(-8, 8, 4, 8); ctx.fillRect(4, 8, 4, 8);
    } else if (mon.id === 'wrapt') {
      ctx.translate(0, p * 14);
      ctx.fillStyle = '#e9dcb8'; ctx.beginPath(); ctx.roundRect(-34, -52, 68, 104, 24); ctx.fill();
      ctx.strokeStyle = '#b8a577'; ctx.lineWidth = 4;
      for (let i = -40; i < 50; i += 16) { ctx.beginPath(); ctx.moveTo(-34, i); ctx.lineTo(34, i + 8 + Math.sin(t / 300 + i) * 3); ctx.stroke(); }
      ctx.fillStyle = '#1a0c30'; ctx.fillRect(-28, -30, 56, 18);
      ctx.fillStyle = '#9dff6a'; ctx.beginPath(); ctx.arc(-12, -21, 5 + p * 3, 0, 7); ctx.arc(12, -21, 5 + p * 3, 0, 7); ctx.fill();
      ctx.strokeStyle = '#e9dcb8'; ctx.lineWidth = 12; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-34, 0); ctx.lineTo(-52 - p * 6, -30 + p * 50); ctx.moveTo(34, 0); ctx.lineTo(52 + p * 6, -30 + p * 50); ctx.stroke();
    } else if (mon.id === 'ghoulia') { // zombie: hunched, arms out front, mismatched eyes
      ctx.translate(0, p * 8);
      ctx.fillStyle = '#6a5a8a'; ctx.beginPath(); ctx.roundRect(-28, -8, 56, 56, 14); ctx.fill();
      ctx.strokeStyle = '#4a3d66'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-28, 40); ctx.lineTo(-18, 30); ctx.lineTo(-8, 44); ctx.lineTo(4, 32); ctx.lineTo(16, 46); ctx.lineTo(28, 34); ctx.stroke();
      ctx.strokeStyle = '#7fae6a'; ctx.lineWidth = 12; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-26, 2); ctx.lineTo(-44, -18 + p * 12); ctx.moveTo(26, 2); ctx.lineTo(44, -18 + p * 12); ctx.stroke();
      ctx.fillStyle = '#8fc277'; ctx.beginPath(); ctx.ellipse(0, -30, 26, 24, 0.08, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-10, -34, 8 + p * 2, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(11, -31, 4, 0, 7); ctx.fill();
      ctx.fillStyle = '#1a0c30'; ctx.beginPath(); ctx.arc(-9, -33, 3, 0, 7); ctx.arc(11, -31, 2, 0, 7); ctx.fill();
      ctx.strokeStyle = '#2b3a20'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-12, -18); ctx.lineTo(12, -16); for (let i = -10; i <= 10; i += 5) { ctx.moveTo(i, -21); ctx.lineTo(i + 1, -13); } ctx.stroke();
    } else if (mon.id === 'fang') { // werewolf: ears, snout, claws up
      ctx.translate(0, p * 10);
      ctx.fillStyle = '#7a5232'; ctx.beginPath(); ctx.ellipse(0, 8, 34, 42, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#b08a62'; ctx.beginPath(); ctx.ellipse(0, 14, 18, 26, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#7a5232'; ctx.lineWidth = 12; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-30, -4); ctx.lineTo(-44, -28 + p * 8); ctx.moveTo(30, -4); ctx.lineTo(44, -28 + p * 8); ctx.stroke();
      ctx.fillStyle = '#fff'; [-1, 1].forEach((d) => { for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(d * (40 + k * 4), -32 + p * 8); ctx.lineTo(d * (42 + k * 4), -44 + p * 8); ctx.lineTo(d * (44 + k * 4), -32 + p * 8); ctx.fill(); } });
      ctx.fillStyle = '#8a5f3a'; ctx.beginPath(); ctx.ellipse(0, -36, 27, 23, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-24, -44); ctx.lineTo(-16, -72); ctx.lineTo(-6, -52); ctx.fill(); ctx.beginPath(); ctx.moveTo(24, -44); ctx.lineTo(16, -72); ctx.lineTo(6, -52); ctx.fill();
      ctx.fillStyle = '#c9a27a'; ctx.beginPath(); ctx.ellipse(0, -27, 12, 9, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#1a0c30'; ctx.beginPath(); ctx.ellipse(0, -31, 5, 3.5, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#ffd24d'; ctx.beginPath(); ctx.ellipse(-11, -42, 5, 4 + p, 0, 0, 7); ctx.ellipse(11, -42, 5, 4 + p, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#1a0c30'; ctx.fillRect(-12, -45, 2, 7); ctx.fillRect(10, -45, 2, 7);
    } else if (mon.id === 'hexa') { // spider: eight legs, six red eyes
      ctx.strokeStyle = '#2b2236'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (let i = 0; i < 4; i++) [-1, 1].forEach((d) => { const fl = Math.sin(t / 120 + i) * 3; ctx.beginPath(); ctx.moveTo(d * 14, -10 + i * 7); ctx.lineTo(d * (40 + i * 3), -36 + i * 10 + fl - p * 6); ctx.lineTo(d * (52 + i * 2), 14 + i * 8); ctx.stroke(); });
      ctx.fillStyle = '#1e1628'; ctx.beginPath(); ctx.ellipse(0, 16, 28, 28, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#e53b5a'; ctx.beginPath(); ctx.moveTo(-7, 6); ctx.lineTo(7, 6); ctx.lineTo(-7, 26); ctx.lineTo(7, 26); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#2b2236'; ctx.beginPath(); ctx.ellipse(0, -22, 20, 16, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#ff4d6d'; [[-9, -28], [0, -30], [9, -28], [-6, -20], [6, -20], [0, -17]].forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x, y, 3 + p, 0, 7); ctx.fill(); });
    } else if (mon.id === 'grimm') { // reaper: hooded cloak, glowing eyes, bony hands
      ctx.fillStyle = '#15101f';
      ctx.beginPath(); ctx.moveTo(0, -66); ctx.quadraticCurveTo(32, -60, 34, -20); ctx.lineTo(38, 46);
      for (let i = 0; i < 6; i++) ctx.lineTo(38 - (i + 0.5) * 12.6, 46 + (i % 2 ? -8 : 4));
      ctx.lineTo(-38, 46); ctx.lineTo(-34, -20); ctx.quadraticCurveTo(-32, -60, 0, -66); ctx.fill();
      ctx.fillStyle = '#05030a'; ctx.beginPath(); ctx.ellipse(0, -34, 16, 20, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#7df9ff'; ctx.beginPath(); ctx.arc(-6, -36, 3 + p * 2, 0, 7); ctx.arc(6, -36, 3 + p * 2, 0, 7); ctx.fill();
      ctx.fillStyle = '#e8e4d8'; [-1, 1].forEach((d) => { ctx.beginPath(); ctx.arc(d * 30, 2 - p * 10, 6, 0, 7); ctx.fill(); ctx.fillRect(d * 30 - 4, -6 - p * 10, 2, 6); ctx.fillRect(d * 30 + 2, -6 - p * 10, 2, 6); });
    }
    if (up > 0.05) { // raised hands
      ctx.fillStyle = '#f4f0ff'; ctx.strokeStyle = '#2a1346'; ctx.lineWidth = 3;
      [-34, 34].forEach((dx) => { ctx.beginPath(); ctx.arc(dx, -78 - up * 10, 13, 0, 7); ctx.fill(); ctx.stroke(); });
    }
    ctx.restore();
  }

  const SKIN = '#ffe0bd';
  const KIT = { // sleeve, leg and hand colours per costume
    mossy: { sleeve: '#7a9a3a', leg: '#5a4a2a', hand: '#e8c98a', w: 7 },
    nyx: { sleeve: '#6a4bc4', leg: '#2d1b4e', hand: SKIN, w: 7 },
    pip: { sleeve: '#e2452f', leg: '#9a2418', hand: '#ffc7b0', w: 7 },
    bramble: { sleeve: '#4a4a5a', leg: '#2e2e3a', hand: '#9bd67a', w: 9 },
    zip: { sleeve: '#1b1424', leg: '#1b1424', hand: '#efe6f5', w: 7 },
    bones: { sleeve: '#f4f1e8', leg: '#141018', hand: '#f4f1e8', w: 4.5 },
    wisp: { sleeve: '#eef2ff', leg: null, hand: '#eef2ff', w: 9 },
  };
  /** Arm polylines (shoulder, elbow, hand) for a stance; u is contact progress 0..1. */
  function armsFor(pose, u) {
    switch (pose) {
      case 'receiver': // forearm platform low in front, lifting through the pass
        return [[[-14, 4], [-9, 18 - u * 6], [-2, 27 - u * 15]], [[14, 4], [9, 18 - u * 6], [2, 27 - u * 15]]];
      case 'setter': // hands framed above the forehead, pushing up on the set
        return [[[-14, 4], [-18, -14 - u * 6], [-7, -38 - u * 12]], [[14, 4], [18, -14 - u * 6], [7, -38 - u * 12]]];
      case 'hitter': // reach arm up, hitting arm cocked back, then whipping through
        return [[[-14, 4], [-22, -12], [-18, -34 + u * 16]], [[14, 4], [26 - u * 14, -14 - u * 12], [20 - u * 12, -38 - u * 10]]];
      case 'serve': // toss arm up, hitting arm drawn back
        return [[[-14, 4], [-16, -14], [-10, -36]], [[14, 4], [26, -8], [24 - u * 8, -30 - u * 12]]];
      case 'hold': // right arm is drawn in screen space out to the ball
        return [[[-14, 4], [-20, 18], [-19, 28]], null];
      default:
        return [[[-14, 4], [-20, 18], [-19, 28]], [[14, 4], [20, 18], [19, 28]]];
    }
  }
  function poly(pts, w, color) { ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke(); }
  function legsFor(pose, u) {
    if (pose === 'receiver') return [[[-7, 34], [-15, 38], [-14, 45]], [[7, 34], [15, 38], [14, 45]]]; // wide, knees bent
    if (pose === 'hitter' && u > 0.1) return [[[-6, 30], [-10, 37], [-5, 42]], [[6, 30], [10, 36], [6, 41]]]; // tucked in the jump
    if (pose === 'hitter') return [[[-6, 30], [-9, 38], [-11, 45]], [[6, 30], [9, 37], [12, 44]]]; // approach step
    return [[[-6, 30], [-6, 38], [-7, 45]], [[6, 30], [6, 38], [7, 45]]];
  }

  function drawKid(pl, t, s, up, pose, still) {
    const kit = KIT[pl.id] || KIT.mossy;
    const lift = pose === 'hitter' ? up * 34 : pose === 'setter' ? up * 6 : pose === 'serve' ? up * 10 : 0;
    const crouch = pose === 'receiver' ? 5 : 0;
    ctx.save(); ctx.scale(s, s); ctx.translate(0, (still ? 0 : Math.sin(t / 300) * 1.5) - lift + crouch);
    const id = pl.id;
    // back layer: legs, cape, tail
    if (kit.leg) legsFor(pose, up).forEach((l) => poly(l.map(([x, y]) => [x, y - crouch]), id === 'bones' ? 6 : 7, kit.leg));
    if (id === 'bones') legsFor(pose, up).forEach((l) => poly(l.map(([x, y]) => [x, y - crouch]), 2, '#f4f1e8'));
    if (id === 'zip') { ctx.fillStyle = '#c0162c'; ctx.beginPath(); ctx.moveTo(-13, -4); ctx.lineTo(-26, 36); ctx.lineTo(26, 36); ctx.lineTo(13, -4); ctx.fill(); ctx.fillStyle = '#120c1a'; ctx.beginPath(); ctx.moveTo(-13, -4); ctx.lineTo(-29, 38); ctx.lineTo(-18, 34); ctx.lineTo(-13, 10); ctx.moveTo(13, -4); ctx.lineTo(29, 38); ctx.lineTo(18, 34); ctx.lineTo(13, 10); ctx.fill(); }
    if (id === 'pip') { ctx.strokeStyle = '#e2452f'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(10, 26); ctx.quadraticCurveTo(30, 32, 26, 14); ctx.stroke(); ctx.fillStyle = '#e2452f'; ctx.beginPath(); ctx.moveTo(26, 8); ctx.lineTo(31, 16); ctx.lineTo(21, 15); ctx.fill(); }
    // torso
    if (id === 'wisp') {
      ctx.fillStyle = '#eef2ff'; ctx.beginPath(); ctx.moveTo(-17, -16); ctx.quadraticCurveTo(-18, 30, -20, 42);
      for (let i = 0; i < 5; i++) ctx.quadraticCurveTo(-16 + i * 8, 48 + (i % 2 ? -5 : 4) + Math.sin(t / 160 + i) * 1.5, -12 + i * 8, 42);
      ctx.quadraticCurveTo(18, 30, 17, -16); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c9d4f0'; ctx.fillRect(-14, 20, 28, 2);
    } else if (id === 'nyx') {
      ctx.fillStyle = '#6a4bc4'; ctx.beginPath(); ctx.moveTo(-12, -4); ctx.lineTo(12, -4); ctx.lineTo(19, 34); ctx.lineTo(-19, 34); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#8fa8ff'; ctx.fillRect(-12, 10, 24, 3);
    } else if (id === 'bones') {
      ctx.fillStyle = '#141018'; ctx.beginPath(); ctx.roundRect(-13, -4, 26, 36, 8); ctx.fill();
      ctx.strokeStyle = '#f4f1e8'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(0, 28);
      [4, 10, 16].forEach((y) => { ctx.moveTo(-9, y); ctx.quadraticCurveTo(0, y - 4, 9, y); }); ctx.stroke();
    } else if (id === 'bramble') {
      ctx.fillStyle = '#4a4a5a'; ctx.beginPath(); ctx.roundRect(-18, -4, 36, 38, 6); ctx.fill();
      ctx.fillStyle = '#2e2e3a'; ctx.beginPath(); ctx.moveTo(-4, -4); ctx.lineTo(0, 16); ctx.lineTo(4, -4); ctx.fill();
    } else {
      const col = { mossy: '#7a9a3a', pip: '#e2452f', zip: '#1b1424' }[id] || pl.color;
      ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(-14, -4, 28, 36, 9); ctx.fill();
      if (id === 'mossy') { ctx.strokeStyle = '#4f6b22'; ctx.lineWidth = 2; ctx.beginPath(); [-6, 6].forEach((x) => { ctx.moveTo(x, -4); ctx.lineTo(x, 32); }); [8, 20].forEach((y) => { ctx.moveTo(-14, y); ctx.lineTo(14, y); }); ctx.stroke(); ctx.strokeStyle = '#e6c25a'; ctx.lineWidth = 2; ctx.beginPath(); [-6, -2, 2, 6].forEach((x) => { ctx.moveTo(x, -6); ctx.lineTo(x * 1.4, 0); }); ctx.stroke(); }
      if (id === 'zip') { ctx.fillStyle = '#f2eef8'; ctx.beginPath(); ctx.moveTo(-5, -4); ctx.lineTo(0, 12); ctx.lineTo(5, -4); ctx.fill(); ctx.fillStyle = '#c0162c'; ctx.beginPath(); ctx.moveTo(-4, -2); ctx.lineTo(0, 1); ctx.lineTo(4, -2); ctx.lineTo(4, 3); ctx.lineTo(0, 1); ctx.lineTo(-4, 3); ctx.fill(); }
    }
    // head and headgear
    const face = { mossy: '#e8c98a', bramble: '#9bd67a', zip: '#efe6f5', bones: '#f4f1e8', pip: '#ffc7b0', wisp: '#eef2ff' }[id] || SKIN;
    if (id === 'bramble') { ctx.fillStyle = face; ctx.beginPath(); ctx.roundRect(-14, -32, 28, 30, 6); ctx.fill(); ctx.fillStyle = '#141018'; ctx.beginPath(); ctx.moveTo(-15, -35); ctx.lineTo(15, -35); ctx.lineTo(15, -26); for (let i = 0; i < 6; i++) ctx.lineTo(15 - (i + 0.5) * 5, -26 + (i % 2 ? -3 : 2)); ctx.lineTo(-15, -26); ctx.fill(); ctx.fillStyle = '#9a9aa8'; ctx.fillRect(-19, -10, 5, 4); ctx.fillRect(14, -10, 5, 4); ctx.strokeStyle = '#2b3a20'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-8, -22); ctx.lineTo(4, -22); for (let x = -6; x <= 2; x += 4) { ctx.moveTo(x, -24); ctx.lineTo(x, -20); } ctx.stroke(); }
    else if (id !== 'wisp') { ctx.fillStyle = face; ctx.beginPath(); ctx.arc(0, -16, id === 'bones' ? 16 : 15, 0, 7); ctx.fill(); }
    if (id === 'mossy') { ctx.fillStyle = '#c9a052'; ctx.beginPath(); ctx.ellipse(0, -27, 24, 5, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.roundRect(-11, -42, 22, 16, 4); ctx.fill(); ctx.fillStyle = '#b0302a'; ctx.fillRect(-11, -31, 22, 3); ctx.strokeStyle = '#7a5a2a'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-6, -8); for (let x = -4; x <= 6; x += 2) ctx.lineTo(x, x % 4 ? -10 : -7); ctx.stroke(); }
    if (id === 'nyx') { ctx.fillStyle = '#141018'; ctx.fillRect(-15, -22, 4, 16); ctx.fillRect(11, -22, 4, 16); ctx.fillStyle = '#2d1b4e'; ctx.beginPath(); ctx.ellipse(0, -28, 23, 5, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.moveTo(-11, -29); ctx.quadraticCurveTo(-2, -48, 3, -64); ctx.quadraticCurveTo(8, -58, 16, -60); ctx.quadraticCurveTo(8, -50, 11, -29); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#8fa8ff'; ctx.fillRect(-10, -34, 20, 3); }
    if (id === 'pip') { ctx.fillStyle = '#e2452f'; ctx.beginPath(); ctx.arc(0, -19, 16, Math.PI, 0); ctx.fill(); ctx.fillStyle = '#fff1c9'; ctx.beginPath(); ctx.moveTo(-11, -30); ctx.quadraticCurveTo(-16, -40, -12, -48); ctx.lineTo(-5, -33); ctx.fill(); ctx.beginPath(); ctx.moveTo(11, -30); ctx.quadraticCurveTo(16, -40, 12, -48); ctx.lineTo(5, -33); ctx.fill(); }
    if (id === 'zip') { ctx.fillStyle = '#141018'; ctx.beginPath(); ctx.arc(0, -18, 15.5, Math.PI, 0); ctx.lineTo(0, -24); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#120c1a'; ctx.beginPath(); ctx.moveTo(-10, -6); ctx.lineTo(-22, -30); ctx.lineTo(-14, -18); ctx.fill(); ctx.beginPath(); ctx.moveTo(10, -6); ctx.lineTo(22, -30); ctx.lineTo(14, -18); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillRect(-4, -9, 2, 4); ctx.fillRect(2, -9, 2, 4); }
    if (id === 'wisp') { ctx.fillStyle = '#eef2ff'; ctx.beginPath(); ctx.arc(0, -16, 17, Math.PI, 0); ctx.fill(); }
    // eyes
    if (id === 'bones') { ctx.fillStyle = '#141018'; ctx.beginPath(); ctx.ellipse(-6, -18, 4.5, 5, 0, 0, 7); ctx.ellipse(6, -18, 4.5, 5, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(-2, -9); ctx.lineTo(2, -9); ctx.fill(); ctx.fillRect(-6, -5, 12, 1.5); }
    else if (id === 'wisp') { ctx.fillStyle = '#141018'; ctx.beginPath(); ctx.ellipse(-6, -16, 3.5, 5.5, 0, 0, 7); ctx.ellipse(6, -16, 3.5, 5.5, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.ellipse(0, -6, 3, 3.5, 0, 0, 7); ctx.fill(); }
    else { ctx.fillStyle = '#1a0c30'; ctx.fillRect(-8, -19, 4, 5); ctx.fillRect(4, -19, 4, 5); }
    // front layer: arms in the role's stance
    armsFor(pose, up).forEach((arm) => { if (!arm) return; poly(arm, kit.w, kit.sleeve); const h = arm[arm.length - 1]; ctx.fillStyle = kit.hand; ctx.beginPath(); ctx.arc(h[0], h[1], 3.6, 0, 7); ctx.fill(); });
    ctx.restore();
  }

  function tagFor(u) {
    if (u.kind === 'p') {
      const role = roleOf(match.you, u.id);
      return role ? { role, name: SO.playerById(u.id).name } : null;
    }
    const role = roleOf(uiOpp, u.id);
    return { role, name: SO.monsterById(u.id).name };
  }

  function drawTag(x, y, tag) {
    const label = tag.name;
    ctx.font = '800 11px "Trebuchet MS",system-ui,sans-serif';
    const w = ctx.measureText(label).width + 22;
    ctx.fillStyle = '#140a24cc';
    ctx.beginPath(); ctx.roundRect(x - w / 2, y, w, 15, 7); ctx.fill();
    ctx.fillStyle = ROLE_COLOR[tag.role];
    ctx.beginPath(); ctx.arc(x - w / 2 + 8, y + 7.5, 6, 0, 7); ctx.fill();
    ctx.fillStyle = '#140a24'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 9px "Trebuchet MS",system-ui,sans-serif';
    ctx.fillText(ROLE_LETTER[tag.role], x - w / 2 + 8, y + 8);
    ctx.fillStyle = '#fff'; ctx.font = '800 11px "Trebuchet MS",system-ui,sans-serif';
    ctx.fillText(label, x + 7, y + 8);
  }

  /** Top edge of a unit's head (screen px). */
  function headTop(u) { const s = sc(u.y); return u.y - 50 * s - 62 * s * (u.kind === 'm' ? 0.78 : 0.95); }
  /** Nameplate top. Near team and far back row: under the feet. Far front row: above the head, clear of the net. */
  function tagTop(u) {
    if (u.kind === 'm' && roleOf(uiOpp, u.id) !== 'receiver') return headTop(u) - 19;
    return u.y + 10 * sc(u.y) + 4;
  }

  /** The server holds the ball still before a serve. */
  function isHolder(u) { return phase === 'idle' && match && serverUnit() === u; }
  function poseOf(u) {
    const role = roleOf(match.you, u.id);
    if (!role) return 'bench';
    if (role === 'receiver' && match.server === 'you') {
      if (phase === 'idle') return 'hold';
      if (stage === 'serve' || (match.rally && match.rally.serving && !match.rally.served && phase === 'play' && pickedLane != null && stage === 'serve')) return 'serve';
    }
    return role;
  }
  const MON_ARM = { gourdon: '#4a7a1a', vesper: '#4b2a7a', wrapt: '#e9dcb8', ghoulia: '#7fae6a', fang: '#7a5232', hexa: '#2b2236', grimm: '#15101f' };
  /** Screen-space arm from the server's shoulder to a palm under the ball. */
  function handAnchor() {
    const u = serverUnit(), s = sc(u.y), p = restPos(), r = 11 + 7 * depth(p.y);
    const shoulder = u.kind === 'p' ? { x: u.x + 14 * s * 1.05, y: u.y - 42 * s + 4 * s * 1.05 } : { x: u.x + 26 * s * 0.78, y: u.y - 50 * s - 4 * s * 0.78 };
    return { shoulder, palm: { x: p.x, y: p.y - p.z + r * 0.85 }, r };
  }
  function drawHand() {
    if (phase !== 'idle' || !match) return;
    const u = serverUnit(), { shoulder, palm, r } = handAnchor();
    const kid = u.kind === 'p';
    const col = kid ? (KIT[u.id] || KIT.mossy).sleeve : MON_ARM[u.id] || '#555';
    const hand = kid ? (KIT[u.id] || KIT.mossy).hand : u.id === 'grimm' ? '#e8e4d8' : col;
    const w = Math.max(2.5, (kid ? 7 : 9) * sc(u.y));
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(shoulder.x, shoulder.y); ctx.quadraticCurveTo((shoulder.x + palm.x) / 2, palm.y + 4, palm.x - r * 0.3, palm.y); ctx.stroke();
    ctx.fillStyle = hand; ctx.beginPath(); ctx.ellipse(palm.x, palm.y, r * 0.75, r * 0.32, 0, 0, Math.PI); ctx.fill(); // cupped palm under the ball
  }

  function plateBox(u) {
    ctx.font = '800 11px "Trebuchet MS",system-ui,sans-serif';
    const name = u.kind === 'm' ? SO.monsterById(u.id).name : SO.playerById(u.id).name;
    const w = ctx.measureText(name).width + 22, top = tagTop(u);
    return { l: u.x - w / 2, r: u.x + w / 2, t: top, b: top + 15 };
  }

  function drawUnit(u, now, tellActor, tellP) {
    const s = sc(u.y);
    ctx.fillStyle = '#00000055';
    ctx.beginPath(); ctx.ellipse(u.x, u.y + 2, 26 * s, 8 * s, 0, 0, 7); ctx.fill();
    ctx.save(); ctx.translate(u.x, u.y - (u.kind === 'm' ? 50 : 42) * s);
    const still = isHolder(u);
    if (u.kind === 'm') drawMonster(SO.monsterById(u.id), u.id === tellActor ? tellP : 0, now, s * 0.78, u.up, still);
    else drawKid(SO.playerById(u.id), now, s * 1.05, u.up, poseOf(u), still);
    ctx.restore();
  }

  function drawCourt() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#1a0c30'); g.addColorStop(0.45, '#3a1b5e'); g.addColorStop(1, '#241038');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(318, 36, 18, 0, 7); ctx.fill();
    ctx.fillStyle = '#2a1346'; ctx.beginPath(); ctx.arc(326, 31, 16, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff8'; for (let i = 0; i < 20; i++) ctx.fillRect((i * 97) % W, (i * 53) % 60, 2, 2);
    // floor
    ctx.fillStyle = '#6b3a14';
    ctx.beginPath(); ctx.moveTo(180 - half(FAR_Y), FAR_Y); ctx.lineTo(180 + half(FAR_Y), FAR_Y); ctx.lineTo(180 + half(NEAR_Y), NEAR_Y); ctx.lineTo(180 - half(NEAR_Y), NEAR_Y); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#ffd9a0'; ctx.lineWidth = 3; ctx.stroke();
    // 3 m attack lines on both sides, and the centre line under the net
    ctx.strokeStyle = '#ffd9a0cc'; ctx.lineWidth = 2;
    [ATTACK_FAR, ATTACK_NEAR, NET_Y].forEach((y) => { ctx.beginPath(); ctx.moveTo(180 - half(y), y); ctx.lineTo(180 + half(y), y); ctx.stroke(); });
    ctx.strokeStyle = '#ffd9a022'; ctx.lineWidth = 1;
    [NEAR_Y - 2].forEach((y) => { ctx.beginPath(); ctx.moveTo(180 - half(y), y); ctx.lineTo(180 + half(y), y); ctx.stroke(); });
  }

  let laneTags = [];
  function drawLanes(now) {
    laneTags = [];
    if (!aimShow) return;
    for (let l = 0; l < 3; l++) {
      let fill = 'rgba(255,227,138,0.12)', tag = '?', tc = '#ffe38a';
      if (l === blockAt) { fill = 'rgba(255,77,109,0.30)'; tag = 'BLOCK'; tc = '#ff8fa3'; }
      else if (digAt != null && l === digAt && scoutedDig) { fill = 'rgba(110,198,255,0.28)'; tag = stage === 'serve' ? 'RECV' : 'DIG'; tc = '#a9dcff'; }
      else if (scoutedDig) { fill = 'rgba(157,255,106,0.16)'; tag = 'OPEN'; tc = '#b6ff8a'; }
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(laneEdge(84, l), 84); ctx.lineTo(laneEdge(84, l + 1), 84);
      ctx.lineTo(laneEdge(228, l + 1), 228); ctx.lineTo(laneEdge(228, l), 228); ctx.closePath(); ctx.fill();
      if (phase === 'play' && pickedLane === l) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke(); }
      laneTags.push({ tag, tc, l });
    }
    void now;
  }

  function drawLaneTags() {
    laneTags.forEach(({ tag, tc, l }) => {
      ctx.font = '900 13px "Trebuchet MS"'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeStyle = '#000'; ctx.strokeText(tag, laneX(NET_Y - 24, l), NET_Y - 24);
      ctx.fillStyle = tc; ctx.fillText(tag, laneX(NET_Y - 24, l), NET_Y - 24);
    });
  }

  const TAPE_H = 6, POST_W = 3;
  function netBox() {
    const hw = half(NET_Y);
    const nx0 = 180 - hw, nx1 = 180 + hw;      // mesh runs sideline to sideline
    const px0 = nx0 - 7, px1 = nx1 + 7;        // posts just outside the lines
    const tapeTop = NET_TOP - TAPE_H / 2;      // the posts end exactly here
    return { nx0, nx1, px0, px1, tapeTop, tapeL: px0 - POST_W / 2, tapeR: px1 + POST_W / 2, postTop: tapeTop, bot: NET_TOP + NET_BAND, floor: NET_Y };
  }

  function drawNet() {
    const { nx0, nx1, px0, px1, tapeTop, tapeL, tapeR, postTop, bot, floor } = netBox();
    const top = NET_TOP;
    // posts: slim poles from the floor to just above the tape
    [px0, px1].forEach((x) => {
      ctx.fillStyle = '#00000044'; ctx.beginPath(); ctx.ellipse(x, floor + 1, 6, 2.5, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#b9b0d0'; ctx.fillRect(x - POST_W / 2, postTop, POST_W, floor - postTop);
      ctx.fillStyle = '#e8e2f5'; ctx.fillRect(x - POST_W / 2, postTop, 1, floor - postTop);
    });
    // black netting with a light backing so it reads against the dark court
    ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fillRect(nx0, top, nx1 - nx0, bot - top);
    ctx.strokeStyle = 'rgba(8,4,20,0.95)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = nx0; x <= nx1 + 0.1; x += 6) { ctx.moveTo(x, top); ctx.lineTo(x, bot); }
    for (let y = top; y <= bot + 0.1; y += 6) { ctx.moveTo(nx0, y); ctx.lineTo(nx1, y); }
    ctx.stroke();
    // white tape on top, white band along the bottom edge
    ctx.fillStyle = '#ffffff'; ctx.fillRect(tapeL, tapeTop, tapeR - tapeL, TAPE_H);
    ctx.fillStyle = '#e8e2f5'; ctx.fillRect(px0, bot - 1, px1 - px0, 2);
    // thin side bands and antennae (red and white rods) over the sidelines
    [nx0, nx1].forEach((x) => {
      ctx.fillStyle = '#ffffff'; ctx.fillRect(x - 1, top, 2, bot - top);
      for (let k = 0; k < 5; k++) { ctx.fillStyle = k % 2 ? '#ffffff' : '#e53b5a'; ctx.fillRect(x - 1, tapeTop - (k + 1) * 4, 2, 4); }
    });
    // faint centre-line shadow where the court meets under the net
    ctx.fillStyle = '#00000030'; ctx.fillRect(nx0, floor, nx1 - nx0, 2);
  }

  function ringCenter() {
    const c = stage === 'spike' ? HCONTACT : stage === 'serve' ? SCONTACT : RCONTACT;
    return { x: c.x, y: c.y - c.z };
  }
  // The receive ring is centred on the receiver (RCONTACT is the receiver's own spot), never on the ball.
  function ringTell() { return stage === 'spike' ? match.rally.spikeTell : stage === 'serve' ? match.rally.serveTell : match.rally.receiveTell; }

  let trail = [], lastBall = null;
  // Panel edges as longitudes (angle around the ball); unequal widths so it never reads as a wheel or a beach ball.
  const PANEL_EDGES = [0, 0.95, 1.55, 2.6, 3.3, 4.25, 4.85, 5.75];
  const PANEL_COLORS = ['#f6f2e9', '#3d63b8', '#f6f2e9', '#e2b44a', '#f6f2e9', '#3d63b8', '#f6f2e9', '#e2b44a'];
  const RATE = { none: 0, float: 0, soft: 0.35, roll: 2.4 };
  function drawBall() {
    const d = depth(Math.min(NEAR_Y, Math.max(FAR_Y, ball.y)));
    const r = 11 + 7 * d;
    const by = ball.y - ball.z, bx = ball.x;
    if (lastBall) roll += Math.hypot(bx - lastBall.x, by - lastBall.y) / r * RATE[spinMode];
    lastBall = { x: bx, y: by };
    const last = trail[trail.length - 1];
    if (phase !== 'idle' && phase !== 'windup' && (!last || Math.hypot(last.x - bx, last.y - by) > 5)) { trail.push({ x: bx, y: by, r }); if (trail.length > 6) trail.shift(); }
    if (phase === 'idle' || phase === 'windup' || phase === 'over') trail = [];
    trail.forEach((q, k) => { ctx.globalAlpha = 0.04 + 0.1 * (k / trail.length); ctx.fillStyle = '#efe9dc'; ctx.beginPath(); ctx.arc(q.x, q.y, q.r * (0.45 + 0.4 * k / trail.length), 0, 7); ctx.fill(); });
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#00000066';
    ctx.beginPath(); ctx.ellipse(bx, ball.y + 1, r * (1 - Math.min(0.5, ball.z / 360)), r * 0.38, 0, 0, 7); ctx.fill();
    ctx.save(); ctx.translate(bx, by);
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.clip(); // panels never leave the ball
    ctx.rotate(rollDir + 0.5); // seams lean a little so the ball reads round, not striped
    const vis = (a) => Math.max(-Math.PI / 2, Math.min(Math.PI / 2, a));
    const lon = (a, y) => r * Math.sin(a) * Math.sqrt(Math.max(0, 1 - (y * y) / (r * r))); // longitude on a sphere seen side-on
    const N = PANEL_EDGES.length;
    for (let k = 0; k < N; k++) {
      // wrap each panel into [-PI, PI) around the current roll angle and draw only what faces us
      let a0 = PANEL_EDGES[k] + roll, a1 = (k + 1 < N ? PANEL_EDGES[k + 1] : 2 * Math.PI) + roll;
      const shift = Math.floor((a0 + Math.PI) / (2 * Math.PI)) * 2 * Math.PI; a0 -= shift; a1 -= shift;
      [[a0, a1], [a0 - 2 * Math.PI, a1 - 2 * Math.PI]].forEach(([p0, p1]) => {
        const c0 = vis(p0), c1 = vis(p1);
        if (c1 <= c0) return;
        ctx.fillStyle = PANEL_COLORS[k];
        ctx.beginPath();
        for (let i = 0; i <= 12; i++) { const y = -r + (2 * r * i) / 12; ctx.lineTo(lon(c1, y), y); }
        for (let i = 12; i >= 0; i--) { const y = -r + (2 * r * i) / 12; ctx.lineTo(lon(c0, y), y); }
        ctx.closePath(); ctx.fill();
        // seam along the panel's leading edge
        if (p0 > -Math.PI / 2 && p0 < Math.PI / 2) { ctx.strokeStyle = 'rgba(40,32,60,0.45)'; ctx.lineWidth = 1; ctx.beginPath(); for (let i = 0; i <= 12; i++) { const y = -r + (2 * r * i) / 12; ctx.lineTo(lon(p0, y), y); } ctx.stroke(); }
      });
    }
    ctx.restore();
    // matte shading: soft falloff to the rim, no specular highlight
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.2, 0, 0, r);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.75, 'rgba(30,22,50,0.06)'); g.addColorStop(1, 'rgba(30,22,50,0.2)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
    ctx.strokeStyle = '#3a3350'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.stroke();
    ctx.restore();
  }

  function drawRing(now) {
    if (phase !== 'ring' && phase !== 'windup') return;
    const c = ringCenter();
    let st = { p: 0, visible: true };
    if (phase === 'ring') st = SO.tellState(ringTell(), (now - t0) / T);
    const R = 30 + (1 - st.p) * 80;
    const grade = phase === 'ring' ? SO.judge(now - t0 - T, match.rally.mult).grade : 'miss';
    const cue = grade === 'perfect' ? '#9dff6a' : grade === 'good' ? '#ffd24d' : '#ffffff99';
    ctx.lineWidth = 4; ctx.strokeStyle = cue;
    ctx.beginPath(); ctx.arc(c.x, c.y, 30, 0, 7); ctx.stroke();
    ctx.fillStyle = grade === 'miss' ? '#ffffff11' : cue + '55'; ctx.fill();
    if (phase === 'ring' && st.visible) {
      ctx.lineWidth = 6; ctx.strokeStyle = ringTell() === 'feint' && st.p === 0.3 ? '#ff4d6d' : '#ffb347';
      ctx.beginPath(); ctx.arc(c.x, c.y, R, 0, 7); ctx.stroke();
    }
    return st;
  }

  function holdBall(now) {
    if (phase === 'ring') {
      const x = (now - t0) / T;
      const st = SO.tellState(ringTell(), x);
      const from = stage === 'spike' ? HAPEX : stage === 'serve' ? SAPEX : src, to = stage === 'spike' ? HCONTACT : stage === 'serve' ? SCONTACT : RCONTACT;
      const arc = stage === 'spike' || stage === 'serve' ? 0 : (match.rally.attack ? 40 : 70);
      const p = st.p;
      ball.x = from.x + (to.x - from.x) * p; ball.y = from.y + (to.y - from.y) * p;
      ball.z = from.z + (to.z - from.z) * p + arc * 4 * p * (1 - p);
    } else if (phase === 'windup') {
      const from = stage === 'spike' ? HAPEX : stage === 'serve' ? SCONTACT : src;
      ball.x = from.x; ball.y = from.y; ball.z = from.z;
      if (stage === 'serve') { const u = Math.min(1, (now - windupStart) / windupDur); ball.x = src.x + (SCONTACT.x - src.x) * u; ball.z = src.z + u * (SAPEX.z - src.z); } // toss rises out of the hand, no spin
      if (stage === 'receive' && match.rally && !match.rally.attack) {
        const u = Math.min(1, (now - windupStart) / windupDur);
        ball.z = src.z + Math.sin(u * Math.PI) * 46; // serve toss
      }
    } else if (phase === 'idle') {
      const p = restPos();
      ball.x = p.x; ball.y = p.y; ball.z = p.z;
    }
  }

  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - (lastT || now)) / 1000)); lastT = now;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.setTransform(scale, 0, 0, scale, ox, oy);
    if (shake > 0.2) { ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake); shake *= 0.9; }
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
    drawCourt();
    if (match) {
      // tweens
      const running = tweens; tweens = [];
      const keep = [];
      running.forEach((tw) => {
        if (tw.t0 == null) tw.t0 = now;
        const u = Math.min(1, (now - tw.t0) / tw.dur);
        tw.fn(u);
        if (u >= 1) { if (tw.done) tw.done(); } else keep.push(tw);
      });
      tweens = keep.concat(tweens);
      holdBall(now);
      // units glide to their targets
      const k = 1 - Math.exp(-dt * 8);
      const list = allUnits();
      list.forEach((u) => {
        const t = targetOf(u);
        u.x += (t[0] - u.x) * k; u.y += (t[1] - u.y) * k; u.up += (u.want - u.up) * (1 - Math.exp(-dt * 16));
      });
      drawLanes(now);
      let tellActor = null, tellP = 0;
      if (match.rally && (phase === 'ring' || phase === 'windup')) {
        tellActor = stage === 'spike' ? uiOpp.hitter : stage === 'serve' ? null : uiOpp.receiver;
        if (phase === 'ring') tellP = SO.tellState(ringTell(), (now - t0) / T).p;
      }
      const vis = list.filter((u) => u.x > -50 && !(u.kind === 'p' && !roleOf(match.you, u.id) && u.x < -10));
      const far = vis.filter((u) => u.kind === 'm').sort((a, b) => a.y - b.y);
      const near = vis.filter((u) => u.kind === 'p').sort((a, b) => a.y - b.y);
      far.forEach((u) => drawUnit(u, now, tellActor, tellP));
      drawNet();
      near.forEach((u) => drawUnit(u, now, tellActor, tellP));
      [...far, ...near].forEach((u) => { const tg = tagFor(u); if (tg && tg.role) drawTag(u.x, tagTop(u), tg); });
      drawLaneTags();
      drawHand();
      drawFx(dt);
      marks = marks.filter((m) => m.life > 0);
      marks.forEach((m) => { m.life -= dt; ctx.globalAlpha = Math.max(0, Math.min(1, m.life)); ctx.strokeStyle = m.c; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(m.x, m.y, 8 + (1.4 - m.life) * 22, 3 + (1.4 - m.life) * 8, 0, 0, 7); ctx.stroke(); });
      ctx.globalAlpha = 1;
      drawRing(now);
      drawBall();
      if (phase === 'ring' && now > t0 + T + SO.GOOD_MS * match.rally.mult) resolve(Infinity, null);
      const live = phase === 'ring' && !!match.rally && SO.judge(now - t0 - T, match.rally.mult).grade !== 'miss';
      if (live !== tapNow) { tapNow = live; renderHud(); }
    }
    parts = parts.filter((q) => q.life > 0);
    parts.forEach((q) => { q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 300 * dt; q.life -= dt; ctx.globalAlpha = Math.max(0, q.life); ctx.fillStyle = q.c; ctx.fillRect(q.x, q.y, 5, 5); });
    ctx.globalAlpha = 1;
    ctx.restore();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (hurt > 0.02) { ctx.fillStyle = `rgba(255,40,80,${hurt * 0.35})`; ctx.fillRect(0, 0, cv.width, cv.height); hurt *= 0.92; }
    if (flash > 0.02) { ctx.fillStyle = `rgba(255,255,255,${flash * 0.4})`; ctx.fillRect(0, 0, cv.width, cv.height); flash *= 0.9; }
    if (tint && tint[3] > 0.01) { ctx.fillStyle = `rgba(${tint[0]},${tint[1]},${tint[2]},${tint[3]})`; ctx.fillRect(0, 0, cv.width, cv.height); tint[3] *= 0.92; }
    requestAnimationFrame(frame);
  }

  // ---------- wiring ----------
  // Inside the court and the control dock only: no browser context menu (long-press or right-click), and only a
  // primary, left-button-or-touch press counts as a game input. The rest of the page keeps normal browser behaviour.
  ['stage', 'controls'].forEach((id) => $(id).addEventListener('contextmenu', (e) => e.preventDefault()));
  // Some touch drivers send one physical tap twice (a touch and a synthesized mouse press a few ms apart).
  // Presses closer together than this count once. A human double tap is well over 50 ms apart.
  const DUP_MS = 50;
  let lastPress = -Infinity;
  /** True if this pointerdown should drive the game: primary pointer, main button, not a driver duplicate. */
  function gameInput(e) {
    e.preventDefault();
    if (e.button !== 0 || e.isPrimary === false) return false; // right-click (real or synthesized), pen barrel, second finger
    if (e.timeStamp - lastPress < DUP_MS) return false;
    lastPress = e.timeStamp;
    return true;
  }
  const act = () => (phase === 'idle' ? serve() : stage === 'receive' ? tap() : tap(1));
  $('go').addEventListener('pointerdown', (e) => { if (!gameInput(e)) return; if (act()) tapPulse($('go')); });
  document.querySelectorAll('.lane').forEach((b) => b.addEventListener('pointerdown', (e) => { if (!gameInput(e)) return; if (tap(Number(b.dataset.lane))) tapPulse(b); }));
  // Court taps: anywhere on the court receives; while aiming a serve or spike, the lane under the finger is the aim.
  function toLogical(clientX, clientY) {
    const r = cv.getBoundingClientRect(), dpr = cv.width / Math.max(1, r.width);
    return { x: ((clientX - r.left) * dpr - ox) / scale, y: ((clientY - r.top) * dpr - oy) / scale };
  }
  function laneAt(x, y) {
    const yy = Math.max(84, Math.min(NEAR_Y, y));
    return x < laneEdge(yy, 1) ? 0 : x < laneEdge(yy, 2) ? 1 : 2;
  }
  cv.addEventListener('pointerdown', (e) => {
    if (!gameInput(e)) return;
    if (phase === 'idle' && !$('sheet').classList.contains('show')) { if (serve()) tapPulse($('go')); return; }
    if (phase !== 'ring') return;
    if (stage === 'receive') { if (tap()) tapPulse($('go')); return; }
    const p = toLogical(e.clientX, e.clientY), lane = laneAt(p.x, p.y);
    if (tap(lane)) tapPulse(document.querySelector('.lane[data-lane="' + lane + '"]'));
  });
  $('subBtn').addEventListener('click', () => { if (phase === 'idle' && match.subsLeft > 0 && !match.winner) { tapPulse($('subBtn')); openSheet(); } });
  window.addEventListener('keydown', (e) => {
    const lanes = { ArrowLeft: 0, a: 0, '1': 0, ArrowDown: 1, s: 1, '2': 1, ArrowRight: 2, d: 2, '3': 2 };
    if (e.code === 'Space') { e.preventDefault(); if (act()) tapPulse($('go')); }
    else if (e.key in lanes && (stage === 'spike' || stage === 'serve') && phase === 'ring') { e.preventDefault(); tap(lanes[e.key]); }
  });
  function wireStart(seedValue) {
    document.querySelectorAll('.crest').forEach((el) => { el.innerHTML = CREST[el.dataset.team]; });
    if (seedValue != null) $('seedIn').value = seedValue;
    const paintTiming = () => document.querySelectorAll('#timing button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === timing)));
    document.querySelectorAll('#timing button').forEach((b) => { b.onclick = () => { tapPulse(b); timing = b.dataset.mode; paintTiming(); }; });
    paintTiming();
    $('start').onclick = () => { tapPulse($('start')); startMatch($('seedIn').value, SO.DEFAULT_TARGET, timing); };
    $('quick').onclick = () => { tapPulse($('quick')); startMatch($('seedIn').value, SO.QUICK_TARGET, timing); };
  }
  startCardHTML = $('overlay').innerHTML;
  wireStart();

  // test hook for browser-driven checks
  window.__soDebug = {
    get match() { return match; }, get phase() { return phase; }, get stage() { return stage; },
    get shown() { return shown; }, get blockAt() { return blockAt; }, get digAt() { return digAt; },
    get uiOpp() { return uiOpp; }, get owner() { return match.server; },
    prompt() { return $('prompt').textContent; },
    get sfx() { return sfxLog.slice(); }, get pulses() { return pulseLog.slice(); }, get fxLog() { return fxLog.slice(); },
    ballState() { return { roll, spinMode, rollDir, x: ball.x, y: ball.y, z: ball.z }; },
    poses() { const o = {}; SO.ROLES.forEach((r) => { const id = match.you[r]; o[id] = poseOf(unitOf('p', id)); }); return o; },
    hand() { const h = handAnchor(); const b = { x: ball.x, y: ball.y - ball.z }; return { palm: h.palm, ballBottom: { x: b.x, y: b.y + h.r }, r: h.r, gap: Math.abs(h.palm.y - (b.y + h.r * 0.85)) + Math.abs(h.palm.x - b.x) }; },
    get tapNow() { return tapNow; },
    idleLayout() {
      const s = serverUnit(), p = restPos(), sS = sc(s.y);
      const r = 11 + 7 * depth(p.y), ms = sc(s.y) * 0.78;
      ctx.font = '800 11px "Trebuchet MS",system-ui,sans-serif';
      const name = match.server === 'you' ? SO.playerAt(match, 'receiver').name : SO.monsterById(uiOpp.receiver).name;
      const tw = ctx.measureText(name).width + 22, cy = s.y - 50 * sS;
      const ballBox = { l: p.x - r, r: p.x + r, t: p.y - p.z - r, b: p.y - p.z + r };
      const face = match.server === 'you' ? { l: s.x - 20 * sS, r: s.x + 20 * sS, t: cy - 30 * sS, b: cy + 6 * sS } : { l: s.x - 40 * ms, r: s.x + 40 * ms, t: cy - 40 * ms, b: cy + 28 * ms };
      const plate = { l: s.x - tw / 2, r: s.x + tw / 2, t: s.y + 10 * sS + 4, b: s.y + 10 * sS + 19 };
      const hit = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
      const onCourt = Object.values(units).filter((u) => u.kind === 'm' ? !!roleOf(uiOpp, u.id) : !!roleOf(match.you, u.id));
      const overlapsAnyPlate = onCourt.some((u) => hit(ballBox, plateBox(u)));
      return { ball: ballBox, face, plate, overlapsFace: hit(ballBox, face), overlapsPlate: overlapsAnyPlate, spinning: false };
    },
    pose(b, d) { blockAt = b; digAt = d; scoutedDig = d != null; },
    farFormation() {
      ctx.font = '800 11px "Trebuchet MS",system-ui,sans-serif';
      const wing = { gourdon: 60 * 1.25, vesper: 77 * 0.7, wrapt: 62, ghoulia: 50, fang: 50, hexa: 58, grimm: 40 };
      return SO.MONSTERS.filter((mo) => roleOf(uiOpp, mo.id)).map((mo) => {
        const u = units['m' + mo.id], s = sc(u.y), w = wing[mo.id] * s * 0.78;
        const tagW = ctx.measureText(mo.name).width + 22, tTop = tagTop(u), tagBottom = tTop + 15;
        const hx = Math.max(w, tagW / 2), yRef = Math.max(FAR_Y, Math.min(tTop, headTop(u)));
        return { id: mo.id, role: roleOf(uiOpp, mo.id), x: u.x, y: u.y, l: u.x - hx, r: u.x + hx, sideL: 180 - half(yRef), sideR: 180 + half(yRef), tagTop: tTop, tagBottom, headTop: headTop(u), netTop: NET_TOP };
      });
    },
    netGeometry() { const nb = netBox(); return { postTop: nb.postTop, tapeTop: nb.tapeTop, tapeL: nb.tapeL, tapeR: nb.tapeR, postL: nb.px0 - POST_W / 2, postR: nb.px1 + POST_W / 2, top: NET_TOP, floor: NET_Y, height: NET_H, band: NET_BAND, gap: NET_Y - (NET_TOP + NET_BAND), playerHeight: Math.round(92 * sc(NET_Y)), posts: true }; },
    msToContact() { return phase === 'ring' || phase === 'windup' ? t0 + T - performance.now() : null; },
    get timing() { return timing; },
    /** Viewport (CSS px) point at the centre of a far-court lane, or of the near court when lane is null. */
    courtPoint(lane) {
      const r = cv.getBoundingClientRect(), dpr = cv.width / Math.max(1, r.width);
      const lx = lane == null ? RCONTACT.x : laneX(160, lane), ly = lane == null ? 360 : 160;
      return { x: r.left + (ox + lx * scale) / dpr, y: r.top + (oy + ly * scale) / dpr };
    },
    laneAtClient(cx, cy) { const p = toLogical(cx, cy); return laneAt(p.x, p.y); },
    tap, serve, startMatch, boom,
  };

  match = SO.newMatch(seed); uiOpp = { ...match.opp }; snapUnits(); resetBall(); resize(); renderHud();
  say('', 'Press PLAY to start.');
  requestAnimationFrame(frame);
})();
