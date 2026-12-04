/* Side-Out Challenge: pure game logic (no DOM). Works in browser (window.SideOut) and Node (require).
   3v3 monster volleyball. Each side has a receiver, a setter and a hitter.
   One rally: opponent serves -> you receive (timing) -> pass to setter -> set arcs to hitter
   -> you pick a lane and time the spike -> opponent block / dig / open court.
   A dug or tipped spike comes back over the net for one more exchange. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SideOut = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEFAULT_TARGET = 7; // standard match: first to 7
  const QUICK_TARGET = 3;   // Quick Play: first to 3
  const WIN_SCORE = QUICK_TARGET; // kept for older callers; matches now carry their own target
  const MAX_SUBS = 2;       // Graveyard Shift substitutions per match
  const OPP_SUBS = 2;       // Midnight Mob substitutions per match (its visible budget)
  const MAX_ATTACKS = 2; // your spikes per rally (the second one is final)
  const TEAMS = {
    you: { name: 'Graveyard Shift', short: 'GRAVEYARD SHIFT', color: '#ff9f1c' },
    opp: { name: 'Midnight Mob', short: 'MIDNIGHT MOB', color: '#b98cff' },
  };
  const ROLES = ['receiver', 'setter', 'hitter'];
  const ROLE_LABEL = { receiver: 'Receiver', setter: 'Setter', hitter: 'Hitter' };
  const BEATS = { sun: 'root', root: 'moon', moon: 'sun' }; // key beats value

  // receive / set / spike are multipliers that only apply while the player holds that role.
  const PLAYERS = [
    { id: 'mossy', name: 'Mossy', type: 'root', color: '#6bd36b', receive: 1.10, set: 0.95, spike: 0.95, blurb: 'Sure hands' },
    { id: 'nyx', name: 'Nyx', type: 'moon', color: '#8fa8ff', receive: 0.95, set: 1.10, spike: 1.00, blurb: 'Soft sets' },
    { id: 'pip', name: 'Pip', type: 'sun', color: '#ffb02e', receive: 0.95, set: 1.00, spike: 1.10, blurb: 'Quick arm' },
    { id: 'bramble', name: 'Bramble', type: 'sun', color: '#ff7a5c', receive: 1.30, set: 0.90, spike: 0.90, blurb: 'Big mitts: receive' },
    { id: 'zip', name: 'Zip', type: 'moon', color: '#5fd4e8', receive: 0.90, set: 0.95, spike: 1.30, blurb: 'Rocket arm: spike' },
    { id: 'bones', name: 'Bones', type: 'root', color: '#e8e4d8', receive: 1.00, set: 1.30, spike: 0.90, blurb: 'Precise sets' },
    { id: 'wisp', name: 'Wisp', type: 'moon', color: '#d9e6ff', receive: 1.15, set: 1.05, spike: 0.95, blurb: 'Floaty all-rounder' },
  ];
  const START_YOU = { receiver: 'mossy', setter: 'nyx', hitter: 'pip' };
  const START_BENCH = ['bramble', 'zip', 'bones', 'wisp'];

  // tell: how the approach ring behaves. speed: base ms from ring start to contact.
  // dig: how well this monster digs when it plays the receiver role.
  const MONSTERS = [
    { id: 'gourdon', name: 'Gourdon', type: 'root', tell: 'swell', speed: 1150, dig: 0.25,
      hint: 'Swells steadily. Tap when the ring closes.' },
    { id: 'vesper', name: 'Vesper', type: 'moon', tell: 'flicker', speed: 950, dig: 0.35,
      hint: 'Ring blinks out twice. Keep the beat.' },
    { id: 'wrapt', name: 'Wrapt', type: 'sun', tell: 'feint', speed: 1050, dig: 0.3,
      hint: 'Stalls mid-wind-up, then lunges.' },
    // Midnight Mob bench, in the fixed order its counter searches.
    { id: 'ghoulia', name: 'Ghoulia', type: 'root', tell: 'swell', speed: 1250, dig: 0.4,
      hint: 'Slow, steady swell.' },
    { id: 'fang', name: 'Fang', type: 'sun', tell: 'feint', speed: 900, dig: 0.3,
      hint: 'Stalls, then lunges fast.' },
    { id: 'hexa', name: 'Hexa', type: 'moon', tell: 'flicker', speed: 1000, dig: 0.45,
      hint: 'Ring blinks out twice.' },
    { id: 'grimm', name: 'Grimm', type: 'sun', tell: 'swell', speed: 1000, dig: 0.35,
      hint: 'Steady, but quick.' },
  ];
  const START_OPP = ['gourdon', 'vesper', 'wrapt'];
  const START_OPP_BENCH = ['ghoulia', 'fang', 'hexa', 'grimm'];

  // Timing modes. Assist (the wide-screen demo default) slows every cue and widens every window. It draws no extra
  // random numbers, so a seed plays the same rally plan in either mode, only slower and more forgiving.
  const MODES = { standard: { time: 1, window: 1 }, assist: { time: 1.5, window: 1.6 } };
  const modeOf = (m) => (m && Object.prototype.hasOwnProperty.call(MODES, m.mode) ? MODES[m.mode] : MODES.standard);

  const PERFECT_MS = 90;
  const GOOD_MS = 190;

  function hashSeed(seed, n) {
    let h = (Number(seed) | 0) ^ Math.imul((n | 0) + 1, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return (h ^ (h >>> 16)) >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rngFor = (seed, n) => mulberry32(hashSeed(seed, n));
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  /** +1 if a's type beats b's, -1 if b's beats a's, else 0. */
  function advantage(aType, bType) {
    if (BEATS[aType] === bType) return 1;
    if (BEATS[bType] === aType) return -1;
    return 0;
  }

  function playerById(id) { return PLAYERS.find((p) => p.id === id); }
  function monsterById(id) { return MONSTERS.find((m) => m.id === id); }

  /** delta = tapTime - contactTime in ms. */
  function judge(delta, mult) {
    const d = Number(delta);
    if (!Number.isFinite(d)) return { grade: 'miss', side: 'late' };
    const side = d < 0 ? 'early' : 'late';
    const a = Math.abs(d);
    if (a <= PERFECT_MS * mult) return { grade: 'perfect', side };
    if (a <= GOOD_MS * mult) return { grade: 'good', side };
    return { grade: 'miss', side };
  }

  /** Displayed ring progress p (1 = contact) and visibility for tell at x in [0,1]. */
  function tellState(tell, x) {
    x = Math.min(1, Math.max(0, x));
    if (tell === 'flicker') {
      const hidden = (x > 0.4 && x < 0.65) || (x > 0.78 && x < 0.9);
      return { p: x, visible: !hidden };
    }
    if (tell === 'feint') {
      let p;
      if (x < 0.5) p = x * 0.6;
      else if (x < 0.7) p = 0.3;
      else p = 0.3 + ((x - 0.7) / 0.3) * 0.7;
      return { p, visible: true };
    }
    return { p: x, visible: true };
  }

  // ---------- lineup maths (pure, so the UI can preview a sub before making it) ----------
  /** Timing multipliers for a hypothetical lineup. recvGrade lets a perfect pass sweeten the set. */
  function lineupMults(you, opp, recvGrade) {
    const r = playerById(you.receiver), s = playerById(you.setter), h = playerById(you.hitter);
    const oR = monsterById(opp.receiver), oS = monsterById(opp.setter), oH = monsterById(opp.hitter);
    const recv = r.receive * (1 + 0.25 * advantage(r.type, oR.type));
    let setQ = s.set * (1 + 0.1 * advantage(s.type, oS.type));
    if (recvGrade === 'perfect') setQ *= 1.08;
    const spikePower = h.spike;
    const spike = clamp(spikePower * (1 + 0.25 * advantage(h.type, oH.type)) * clamp(setQ, 0.85, 1.2), 0.6, 1.6);
    return { recv, setQ, spike, spikePower };
  }

  function newMatch(seed, target, mode) {
    seed = Number(seed) | 0;
    mode = Object.prototype.hasOwnProperty.call(MODES, mode) ? mode : 'standard';
    target = Number.isInteger(target) && target > 0 && target <= 25 ? target : DEFAULT_TARGET;
    const rng = rngFor(seed, -1);
    const ids = START_OPP.slice(); // same shuffle as before, so existing seeds keep their opening lineup
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    const server = rng() < 0.5 ? 'you' : 'opp'; // seeded opener: who owns service for the first rally
    const m = {
      seed,
      target,
      mode,
      score: { you: 0, opp: 0 },
      you: { ...START_YOU },
      bench: START_BENCH.slice(),
      opp: { receiver: ids[0], setter: ids[1], hitter: ids[2] },
      oppBench: START_OPP_BENCH.slice(),
      subsLeft: MAX_SUBS,
      oppSubsLeft: OPP_SUBS,
      opener: server,
      server,
      rallyIndex: 0,
      rally: null,
      winner: null,
      log: [],
    };
    m.log.push({ type: 'start', seed, target, opp: { ...m.opp }, server });
    return m;
  }

  const playerAt = (m, role) => playerById(m.you[role]);
  const monsterAt = (m, role) => monsterById(m.opp[role]);
  const mults = (m, recvGrade) => lineupMults(m.you, m.opp, recvGrade);

  /** What a sub would do to the timing window for the role it fills (ms either side of contact). */
  function previewSwap(m, playerId, role) {
    const target = { ...m.you, [role]: playerId };
    const a = mults(m, null), b = lineupMults(target, m.opp, null);
    const key = { receiver: 'recv', setter: 'spike', hitter: 'spike' }[role];
    const w = GOOD_MS * modeOf(m).window;
    const before = Math.round(w * a[key]), after = Math.round(w * b[key]);
    const inP = playerById(playerId), outP = playerAt(m, role);
    let text;
    if (role === 'receiver') text = after > before ? 'Easier receive' : after < before ? 'Harder receive' : 'Same receive';
    else if (role === 'setter') text = after > before ? 'Better sets, wider spike timing' : after < before ? 'Worse sets, tighter spike timing' : 'Same sets';
    else {
      const powerUp = inP.spike > outP.spike, powerDown = inP.spike < outP.spike;
      text = powerUp ? 'Stronger spike: fewer digs, breaks blocks' : powerDown ? 'Weaker spike: more digs, blocks hold' : 'Same spike';
    }
    return { role, before, after, better: after > before || (role === 'hitter' && inP.spike > outP.spike), text, spikePower: inP.spike };
  }

  /**
   * Midnight Mob's deterministic answer to a sub of `playerId` into `role`.
   * Rule: if it has subs left and the monster already in that role does not beat the new player,
   * it sends in the first bench monster (fixed bench order) whose type beats them. Otherwise no answer.
   */
  function previewCounter(m, playerId, role) {
    const np = playerById(playerId);
    if (!np || !ROLES.includes(role)) return null;
    if (m.oppSubsLeft <= 0) return { answer: false, why: 'no_subs' };
    const cur = monsterAt(m, role);
    if (advantage(cur.type, np.type) === 1) return { answer: false, why: 'already_beats', current: cur.id };
    const inId = m.oppBench.find((id) => advantage(monsterById(id).type, np.type) === 1);
    if (!inId) return { answer: false, why: 'no_match' };
    const opp = { ...m.opp, [role]: inId };
    return { answer: true, role, out: cur.id, in: inId, opp };
  }

  /** Sub a bench player into a named role. Midnight Mob may answer from its own bench. */
  function swap(m, playerId, role) {
    if (m.winner) return { ok: false, reason: 'match_over' };
    if (m.rally) return { ok: false, reason: 'mid_rally' };
    if (m.subsLeft <= 0) return { ok: false, reason: 'no_subs' };
    if (!playerById(playerId)) return { ok: false, reason: 'unknown_player' };
    if (!ROLES.includes(role)) return { ok: false, reason: 'unknown_role' };
    if (ROLES.some((r) => m.you[r] === playerId)) return { ok: false, reason: 'already_active' };
    if (!m.bench.includes(playerId)) return { ok: false, reason: 'not_on_bench' };
    const effect = previewSwap(m, playerId, role);
    const out = m.you[role];
    m.you[role] = playerId;
    m.bench = m.bench.map((id) => (id === playerId ? out : id));
    m.subsLeft -= 1;
    m.log.push({ type: 'swap', role, out, in: playerId });
    let counter = null;
    const pc = previewCounter(m, playerId, role);
    if (pc && pc.answer) {
      m.opp[role] = pc.in;
      m.oppBench = m.oppBench.map((id) => (id === pc.in ? pc.out : id));
      m.oppSubsLeft -= 1;
      counter = { role, out: pc.out, in: pc.in, from: pc.out, to: pc.in, oppSubsLeft: m.oppSubsLeft };
      m.log.push({ type: 'counter', role, out: pc.out, in: pc.in });
    }
    return { ok: true, role, out, in: playerId, effect, counter, noCounter: counter ? null : (pc && pc.why) };
  }

  /** Start a rally. Every timing and lane comes from seed + rally index only. */
  function beginRally(m) {
    if (m.winner || m.rally) return null;
    const r = rngFor(m.seed, m.rallyIndex);
    const server = monsterAt(m, 'receiver'), hitMon = monsterAt(m, 'hitter');
    const mu = mults(m, null);
    const md = modeOf(m);
    const attacks = [];
    for (let a = 0; a < MAX_ATTACKS; a++) {
      const receiveMs = Math.round(server.speed * (a ? 0.85 : 1) * (0.9 + 0.2 * r()));
      const spikeMs = Math.round(hitMon.speed * 0.9 * (0.9 + 0.2 * r()));
      const block = Math.floor(r() * 3);
      const dig = (block + 1 + Math.floor(r() * 2)) % 3;
      attacks.push({ receiveMs: Math.round(receiveMs * md.time), spikeMs: Math.round(spikeMs * md.time), block, dig, digRoll: r(), blockRoll: r() });
    }
    // Serve-side rolls come after the rally rolls so receiving rallies keep their old values.
    const serveMs = Math.round(1000 * md.time * (0.9 + 0.2 * r()));
    const recvLane = Math.floor(r() * 3);
    const aceRoll = r();
    const serving = m.server === 'you';
    m.rally = {
      index: m.rallyIndex, attack: 0, stage: serving ? 'serve' : 'receive', serving, served: false,
      serveMs, recvLane, aceRoll, serveTell: 'swell',
      attacks, receiveMs: attacks[0].receiveMs, spikeMs: attacks[0].spikeMs,
      receiveTell: server.tell, spikeTell: hitMon.tell,
      serverId: server.id, setterId: monsterAt(m, 'setter').id, blockerId: hitMon.id,
      recvMult: mu.recv * md.window, mult: mu.recv * md.window,
      receiveGrade: null, setQ: null, spikeMult: null, block: null, dig: null,
    };
    return m.rally;
  }

  function endRally(m, pointTo, info) {
    m.score[pointTo] += 1;
    m.rallyIndex += 1;
    m.server = pointTo; // the point winner serves next (a receiving-side win flips service)
    const res = { ...info, pointTo, score: { ...m.score }, nextServer: pointTo };
    m.log.push({ type: 'point', ...res });
    m.rally = null;
    if (m.score[pointTo] >= m.target) { m.winner = pointTo; res.winner = pointTo; }
    return res;
  }

  /** Your serve: pick a lane (0..2) and time it. Their receiver's lane decides ace or return. */
  function resolveServe(m, lane, delta) {
    const rl = m.rally;
    if (!rl || rl.stage !== 'serve') return null;
    if (![0, 1, 2].includes(lane)) return null;
    const j = judge(delta, rl.recvMult);
    const base = { stage: 'serve', ...j, lane, recvLane: rl.recvLane };
    if (j.grade === 'miss') {
      const outcome = j.side === 'early' ? 'serve_net' : 'serve_out';
      return { ...base, outcome, continues: false, ...endRally(m, 'opp', { reason: outcome, grade: 'miss', side: j.side }) };
    }
    const onReceiver = lane === rl.recvLane;
    let ace;
    if (j.grade === 'perfect') ace = onReceiver ? rl.aceRoll < 0.3 : true;
    else ace = onReceiver ? false : rl.aceRoll < 0.4;
    if (ace) return { ...base, outcome: 'ace', continues: false, ...endRally(m, 'you', { reason: 'ace', grade: j.grade, side: j.side }) };
    // They get it up and send it back: the normal rally takes over, with you receiving.
    rl.stage = 'receive'; rl.served = true; rl.attack = 0;
    rl.receiveMs = rl.attacks[1].receiveMs;
    rl.mult = rl.recvMult;
    return { ...base, outcome: 'return', pointTo: null, continues: true };
  }

  function resolveReceive(m, delta) {
    const rl = m.rally;
    if (!rl || rl.stage !== 'receive') return null;
    const j = judge(delta, rl.recvMult);
    if (j.grade === 'miss') {
      return { stage: 'receive', ...j, attack: rl.attack, ...endRally(m, 'opp', {
        reason: rl.attack || rl.served ? 'return_miss' : 'receive_miss', grade: 'miss', side: j.side }) };
    }
    const at = rl.attacks[rl.attack];
    const mu = mults(m, j.grade);
    rl.receiveGrade = j.grade;
    rl.setQ = mu.setQ; rl.spikeMult = mu.spike * modeOf(m).window;
    rl.block = at.block; rl.dig = at.dig;
    rl.spikeMs = at.spikeMs;
    rl.mult = rl.spikeMult;
    rl.stage = 'spike';
    // A perfect pass lets you see where the digger will stand; a good one only shows the block.
    return { stage: 'receive', ...j, attack: rl.attack, pointTo: null, setQ: mu.setQ, spikeMult: mu.spike,
      scout: { block: at.block, dig: j.grade === 'perfect' ? at.dig : null } };
  }

  function resolveSpike(m, lane, delta) {
    const rl = m.rally;
    if (!rl || rl.stage !== 'spike') return null;
    if (![0, 1, 2].includes(lane)) return null;
    const j = judge(delta, rl.spikeMult);
    const at = rl.attacks[rl.attack];
    const last = rl.attack >= MAX_ATTACKS - 1;
    const power = playerAt(m, 'hitter').spike;
    const base = { stage: 'spike', ...j, lane, attack: rl.attack, block: rl.block, dig: rl.dig };
    const defense = lane === rl.block ? 'block' : lane === rl.dig ? 'dig' : 'open';
    let outcome, pointTo = null, ret = false;
    if (j.grade === 'miss') {
      outcome = j.side === 'early' ? 'net' : 'out'; pointTo = 'opp';
    } else if (defense === 'open') {
      outcome = 'kill'; pointTo = 'you';
    } else if (defense === 'dig') {
      const chance = clamp(monsterAt(m, 'receiver').dig * 2 * (1 - 2 * (power - 1)), 0.1, 0.85);
      if (j.grade === 'perfect') { outcome = 'smash'; pointTo = 'you'; }
      else if (at.digRoll < chance) { outcome = 'dug'; ret = true; }
      else { outcome = 'placed'; pointTo = 'you'; }
    } else {
      const wipe = clamp(0.35 + 2 * (power - 1), 0.1, 0.9);
      if (j.grade === 'perfect') {
        if (at.blockRoll < wipe) { outcome = 'wipe'; pointTo = 'you'; } else { outcome = 'tip'; ret = true; }
      } else { outcome = 'stuff'; pointTo = 'opp'; }
    }
    if (ret && last) { pointTo = 'opp'; ret = false; outcome = outcome === 'dug' ? 'dug_final' : 'tip_final'; }
    if (ret) {
      rl.attack += 1; rl.stage = 'receive'; rl.receiveGrade = null;
      rl.receiveMs = rl.attacks[rl.attack].receiveMs;
      rl.mult = rl.recvMult;
      return { ...base, defense, outcome, pointTo: null, continues: true };
    }
    return { ...base, defense, outcome, continues: false, ...endRally(m, pointTo, {
      reason: outcome, grade: j.grade, side: j.side }) };
  }

  return {
    WIN_SCORE, DEFAULT_TARGET, QUICK_TARGET, MAX_SUBS, OPP_SUBS, TEAMS, MAX_ATTACKS, ROLES, ROLE_LABEL,
    MODES, modeOf, PERFECT_MS, GOOD_MS, PLAYERS, MONSTERS, START_OPP_BENCH,
    hashSeed, mulberry32, rngFor, advantage, lineupMults, judge, tellState,
    newMatch, swap, previewSwap, previewCounter, beginRally, resolveServe, resolveReceive, resolveSpike,
    playerAt, monsterAt, playerById, monsterById,
  };
});
