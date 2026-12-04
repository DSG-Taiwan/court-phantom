'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const SO = require('../game.js');

// Receiving-side match: the opponent owns the first serve (the seeded opener is overridden here).
// Most rule tests run Quick Play (first to 3) with the opponent serving first; the seeded opener is overridden here.
const mk = (seed = 1031, server = 'opp', target = SO.QUICK_TARGET) => { const m = SO.newMatch(seed, target); m.server = server; return m; };
const openLane = (rl) => [0, 1, 2].find((l) => l !== rl.block && l !== rl.dig);

// Drive a whole match with a fixed policy so runs are comparable.
function play(seed, pol, server = 'opp', target = SO.QUICK_TARGET) {
  const m = mk(seed, server, target);
  let guard = 0;
  while (!m.winner && guard++ < 50) {
    SO.beginRally(m);
    let r = m.rally.stage === 'serve'
      ? SO.resolveServe(m, pol.serveLane ? pol.serveLane(m.rally) : 1, pol.serve ? pol.serve(m) : 0)
      : SO.resolveReceive(m, pol.receive(m));
    if (r.continues && r.stage === 'serve') r = SO.resolveReceive(m, pol.receive(m));
    while (!r.pointTo) {
      const rl = m.rally;
      r = SO.resolveSpike(m, pol.lane(rl), pol.spike(m));
      if (r.continues) r = SO.resolveReceive(m, pol.receive(m));
    }
  }
  return m;
}

// Delta that grades as 'good' (just outside the perfect window) for a given multiplier.
const goodDelta = (mult) => Math.round(SO.PERFECT_MS * mult) + 5;

// Start a rally and get to the spike stage with a given receive delta.
function toSpike(m, delta = 0) {
  SO.beginRally(m);
  const r = SO.resolveReceive(m, delta);
  assert.equal(r.pointTo, null);
  return m.rally;
}

test('judge grades by window and reports side', () => {
  assert.deepEqual(SO.judge(0, 1), { grade: 'perfect', side: 'late' });
  assert.equal(SO.judge(-90, 1).grade, 'perfect');
  assert.equal(SO.judge(-91, 1).grade, 'good');
  assert.equal(SO.judge(190, 1).grade, 'good');
  assert.deepEqual(SO.judge(-191, 1), { grade: 'miss', side: 'early' });
  assert.equal(SO.judge(Infinity, 1).grade, 'miss');
});

test('timing windows keep the generous 90 / 190 ms base', () => {
  assert.equal(SO.PERFECT_MS, 90);
  assert.equal(SO.GOOD_MS, 190);
});

test('type advantage widens and narrows the timing window', () => {
  assert.equal(SO.advantage('sun', 'root'), 1);
  assert.equal(SO.advantage('root', 'sun'), -1);
  assert.equal(SO.advantage('sun', 'sun'), 0);
  const base = { receiver: 'mossy', setter: 'nyx', hitter: 'pip' };
  const root = { receiver: 'gourdon', setter: 'gourdon', hitter: 'gourdon' };
  const sun = { receiver: 'wrapt', setter: 'wrapt', hitter: 'wrapt' };
  // Pip (sun) hitter vs root blocker is wider than vs sun blocker
  assert.ok(SO.lineupMults(base, root).spike > SO.lineupMults(base, sun).spike);
  // Mossy (root) receiver: root neutral 1.1, sun beats root so narrower
  assert.ok(Math.abs(SO.lineupMults(base, root).recv - 1.1) < 1e-9);
  assert.ok(SO.lineupMults(base, sun).recv < 1.1);
});

test('monster tells differ and all reach contact at x=1', () => {
  for (const mo of SO.MONSTERS) assert.equal(SO.tellState(mo.tell, 1).p, 1);
  assert.equal(SO.tellState('swell', 0.5).p, 0.5);
  assert.equal(SO.tellState('feint', 0.55).p, SO.tellState('feint', 0.65).p);
  assert.equal(SO.tellState('flicker', 0.5).visible, false);
  assert.equal(SO.tellState('flicker', 0.2).visible, true);
  let prev = 0;
  for (let x = 0; x <= 1.0001; x += 0.01) { const p = SO.tellState('feint', x).p; assert.ok(p >= prev - 1e-9); prev = p; }
});

test('each side fields a receiver, setter and hitter; opponent has three distinct monsters', () => {
  const m = mk();
  assert.deepEqual(Object.keys(m.you), ['receiver', 'setter', 'hitter']);
  assert.equal(new Set(Object.values(m.opp)).size, 3);
  assert.equal(m.bench.length, 4);
  assert.equal(new Set([...Object.values(m.you), ...m.bench]).size, 7);
  assert.equal(m.oppBench.length, 4);
  assert.equal(new Set([...Object.values(m.opp), ...m.oppBench]).size, 7);
});

test('same seed gives identical lineup and rally rolls; seeds differ', () => {
  const a = mk(), b = mk();
  assert.deepEqual(a.opp, b.opp);
  assert.deepEqual(SO.beginRally(a), SO.beginRally(b));
  const rl = a.rally;
  for (const at of rl.attacks) {
    assert.ok(at.receiveMs > 0 && at.spikeMs > 0);
    assert.notEqual(at.block, at.dig);
  }
  let differ = false;
  for (let s = 0; s < 6 && !differ; s++) {
    const x = mk(), y = SO.newMatch(7 + s);
    differ = JSON.stringify(SO.beginRally(x)) !== JSON.stringify(SO.beginRally(y));
  }
  assert.ok(differ);
});

test('same-seed rematch with same inputs reproduces the same match', () => {
  const pol = {
    receive: (m) => (m.rallyIndex % 2 ? 0 : 40),
    lane: (rl) => (rl.attack + 1) % 3,
    spike: (m) => (m.rallyIndex % 3 ? 20 : 150),
  };
  const one = play(1031, pol), two = play(1031, pol);
  assert.deepEqual(one.log, two.log);
  assert.deepEqual(one.score, two.score);
});

test('receive miss gives opponent the point and ends the rally', () => {
  const m = mk();
  SO.beginRally(m);
  const r = SO.resolveReceive(m, 500);
  assert.equal(r.pointTo, 'opp');
  assert.equal(r.reason, 'receive_miss');
  assert.deepEqual(m.score, { you: 0, opp: 1 });
  assert.equal(m.rally, null);
});

test('a good receive moves to the spike stage; stages are enforced', () => {
  const m = mk();
  SO.beginRally(m);
  assert.equal(SO.resolveSpike(m, 1, 0), null); // cannot spike before the pass
  const r = SO.resolveReceive(m, 100);
  assert.equal(r.pointTo, null);
  assert.equal(m.rally.stage, 'spike');
  assert.equal(SO.resolveReceive(m, 0), null);
  assert.equal(SO.resolveSpike(m, 5, 0), null); // bad lane
});

test('perfect pass scouts block and dig; good pass scouts block only', () => {
  const a = mk(); SO.beginRally(a);
  const pa = SO.resolveReceive(a, 0);
  assert.equal(pa.scout.block, a.rally.block);
  assert.equal(pa.scout.dig, a.rally.dig);
  const b = mk(); SO.beginRally(b);
  const gb = SO.resolveReceive(b, goodDelta(b.rally.recvMult));
  assert.equal(gb.grade, 'good');
  assert.equal(gb.scout.dig, null);
  assert.equal(gb.scout.block, b.rally.block);
  assert.ok(pa.setQ > gb.setQ, 'perfect pass sweetens the set');
});

test('spike into the open lane scores; mistimed spike is an error', () => {
  const m = mk();
  const rl = toSpike(m);
  const res = SO.resolveSpike(m, openLane(rl), 0);
  assert.equal(res.pointTo, 'you');
  assert.equal(res.defense, 'open');
  assert.equal(res.outcome, 'kill');
  const m2 = mk(); toSpike(m2);
  assert.equal(SO.resolveSpike(m2, 1, -999).outcome, 'net');
  const m3 = mk(); toSpike(m3);
  const e = SO.resolveSpike(m3, 1, 999);
  assert.equal(e.outcome, 'out');
  assert.equal(e.pointTo, 'opp');
});

test('good spike into a block is stuffed; the opponent scores', () => {
  const m = mk();
  const rl = toSpike(m);
  const res = SO.resolveSpike(m, rl.block, goodDelta(rl.spikeMult));
  assert.equal(res.defense, 'block');
  assert.equal(res.outcome, 'stuff');
  assert.equal(res.pointTo, 'opp');
});

test('perfect spike into a block either wipes it out or tips back for another exchange', () => {
  const m = mk();
  const rl = toSpike(m);
  rl.attacks[0].blockRoll = 0; // wipe
  assert.equal(SO.resolveSpike(m, rl.block, 0).outcome, 'wipe');
  const n = mk();
  const rn = toSpike(n);
  rn.attacks[0].blockRoll = 0.999; // tip
  const t = SO.resolveSpike(n, rn.block, 0);
  assert.equal(t.outcome, 'tip');
  assert.equal(t.continues, true);
  assert.equal(t.pointTo, null);
});

test('dug spike returns over the net: a second receive and spike, then the rally is final', () => {
  const m = mk();
  const rl = toSpike(m);
  rl.attacks[0].digRoll = 0; // force dig
  const d = SO.resolveSpike(m, rl.dig, goodDelta(rl.spikeMult));
  assert.equal(d.outcome, 'dug');
  assert.equal(d.continues, true);
  assert.deepEqual(m.score, { you: 0, opp: 0 });
  assert.equal(m.rally.stage, 'receive');
  assert.equal(m.rally.attack, 1);
  assert.equal(m.rally.receiveMs, m.rally.attacks[1].receiveMs);
  // missing the second receive is a return_miss
  const lost = SO.resolveReceive(m, 900);
  assert.equal(lost.reason, 'return_miss');
  assert.equal(lost.pointTo, 'opp');
  // dug again on the final attack gives the point away
  const n = mk();
  const r1 = toSpike(n);
  r1.attacks[0].digRoll = 0;
  SO.resolveSpike(n, r1.dig, goodDelta(r1.spikeMult));
  SO.resolveReceive(n, 0);
  const r2 = n.rally;
  r2.attacks[1].digRoll = 0;
  const fin = SO.resolveSpike(n, r2.dig, goodDelta(r2.spikeMult));
  assert.equal(fin.outcome, 'dug_final');
  assert.equal(fin.pointTo, 'opp');
  assert.equal(n.rally, null);
});

test('perfect spike beats a dig; good spike past the digger scores on a high roll', () => {
  const m = mk();
  const rl = toSpike(m);
  rl.attacks[0].digRoll = 0;
  const p = SO.resolveSpike(m, rl.dig, 0);
  assert.equal(p.outcome, 'smash');
  assert.equal(p.pointTo, 'you');
  const n = mk();
  const rn = toSpike(n);
  rn.attacks[0].digRoll = 0.999;
  assert.equal(SO.resolveSpike(n, rn.dig, goodDelta(rn.spikeMult)).outcome, 'placed');
});

test('first to three wins and ends the match', () => {
  const win = play(1031, { receive: () => 0, lane: openLane, spike: () => 0 });
  assert.equal(win.winner, 'you');
  assert.deepEqual(win.score, { you: 3, opp: 0 });
  assert.equal(SO.beginRally(win), null);
  const lose = play(1031, { receive: () => 999, lane: () => 1, spike: () => 0 });
  assert.equal(lose.winner, 'opp');
  assert.equal(lose.score.opp, 3);
});

test('swap puts a named bench player into a named role and benches the one replaced', () => {
  const m = mk();
  assert.equal(SO.swap(m, 'ghost', 'receiver').reason, 'unknown_player');
  assert.equal(SO.swap(m, 'bramble', 'libero').reason, 'unknown_role');
  assert.equal(SO.swap(m, 'pip', 'receiver').reason, 'already_active');
  SO.beginRally(m);
  assert.equal(SO.swap(m, 'bramble', 'receiver').reason, 'mid_rally');
  SO.resolveReceive(m, 500);
  const r = SO.swap(m, 'bramble', 'receiver');
  assert.equal(r.ok, true);
  assert.equal(r.out, 'mossy');
  assert.equal(m.you.receiver, 'bramble');
  assert.ok(m.bench.includes('mossy') && !m.bench.includes('bramble'));
  assert.equal(m.subsLeft, 1);
  assert.equal(SO.swap(m, 'mossy', 'receiver').ok, true);
  assert.equal(SO.swap(m, 'bramble', 'hitter').reason, 'no_subs');
});

test('sub previews say what improves: Bramble eases receive, Zip strengthens the spike', () => {
  const m = mk();
  const rec = SO.previewSwap(m, 'bramble', 'receiver');
  assert.ok(rec.after > rec.before);
  assert.match(rec.text, /Easier receive/);
  const hit = SO.previewSwap(m, 'zip', 'hitter');
  assert.ok(hit.after > hit.before);
  assert.match(hit.text, /Stronger spike/);
  const bad = SO.previewSwap(m, 'zip', 'receiver');
  assert.ok(bad.after < bad.before);
  assert.match(bad.text, /Harder receive/);
});

test('a stronger hitter lowers dig chance: same roll is dug by Mossy but placed past by Zip', () => {
  const weak = mk();
  weak.you.hitter = 'mossy'; weak.you.receiver = 'pip';
  const rw = toSpike(weak);
  rw.attacks[0].digRoll = 0.5;
  assert.equal(SO.resolveSpike(weak, rw.dig, goodDelta(rw.spikeMult)).outcome, 'dug');
  const strong = mk();
  strong.you.hitter = 'zip'; strong.you.receiver = 'pip';
  const rs = toSpike(strong);
  rs.attacks[0].digRoll = 0.5;
  assert.equal(SO.resolveSpike(strong, rs.dig, goodDelta(rs.spikeMult)).outcome, 'placed');
});
test('Midnight Mob answers a sub from its bench: first bench monster that beats the new player, same role', () => {
  // Seed 1031 opens with Gourdon (root) at receiver; Bramble (sun) beats root, so Gourdon does not beat Bramble.
  const m = mk();
  assert.equal(m.opp.receiver, 'gourdon');
  const pv = SO.previewCounter(m, 'bramble', 'receiver');
  assert.equal(pv.answer, true);
  assert.equal(pv.in, 'hexa');          // moon beats sun; Hexa is the first moon in bench order
  assert.equal(pv.out, 'gourdon');
  const r = SO.swap(m, 'bramble', 'receiver');
  assert.deepEqual({ role: r.counter.role, out: r.counter.out, in: r.counter.in }, { role: 'receiver', out: 'gourdon', in: 'hexa' });
  assert.equal(m.opp.receiver, 'hexa');
  assert.ok(m.oppBench.includes('gourdon') && !m.oppBench.includes('hexa'));
  assert.equal(m.oppSubsLeft, SO.OPP_SUBS - 1);
  assert.equal(new Set([...Object.values(m.opp), ...m.oppBench]).size, 7);
  assert.equal(SO.advantage(SO.monsterAt(m, 'receiver').type, 'sun'), 1);
  // the preview predicted exactly what happened
  assert.deepEqual(pv.opp, m.opp);
});

test('the counter is deterministic: same seed and same subs give the same answers', () => {
  const run = () => { const m = mk(1031); const a = SO.swap(m, 'bramble', 'receiver'); const b = SO.swap(m, 'zip', 'hitter'); return JSON.stringify([a.counter, b.counter, m.opp, m.oppBench, m.log]); };
  assert.equal(run(), run());
});

test('Midnight Mob spends its visible budget and then stops answering', () => {
  const m = mk();
  SO.swap(m, 'bramble', 'receiver');      // answered by Hexa
  const r2 = SO.swap(m, 'bones', 'setter'); // Bones is root; sun beats root -> Fang is first sun on the bench
  assert.equal(r2.counter.in, 'fang');
  assert.equal(m.oppSubsLeft, 0);
  // our own budget is spent too, so check the rule directly
  m.subsLeft = 1;
  const pv = SO.previewCounter(m, 'zip', 'hitter');
  assert.deepEqual(pv, { answer: false, why: 'no_subs' });
  const r3 = SO.swap(m, 'zip', 'hitter');
  assert.equal(r3.counter, null); assert.equal(r3.noCounter, 'no_subs');
  assert.equal(m.log.filter((e) => e.type === 'counter').length, 2);
});

test('no answer is spent when the monster in that role already beats the new player', () => {
  for (let s = 0; s < 200; s++) {
    const m = SO.newMatch(s, 3);
    if (SO.advantage(SO.monsterAt(m, 'receiver').type, 'sun') === 1) {
      const r = SO.swap(m, 'bramble', 'receiver');
      assert.equal(r.counter, null);
      assert.equal(r.noCounter, 'already_beats');
      assert.equal(m.oppSubsLeft, SO.OPP_SUBS);
      return;
    }
  }
  assert.fail('no seed found');
});

test('a sub changes the window the next rally uses', () => {
  const m = mk();
  const before = SO.beginRally(m).recvMult;
  SO.resolveReceive(m, 999);
  SO.swap(m, 'bramble', 'receiver');
  const after = SO.beginRally(m).recvMult;
  assert.notEqual(before, after);
});

const goodServe = (rl) => Math.round(SO.PERFECT_MS * rl.recvMult) + 5;
const notRecv = (rl) => [0, 1, 2].find((l) => l !== rl.recvLane);

test('seeded opener is deterministic and varies by seed; a rematch resets ownership to it', () => {
  const seen = new Set();
  for (let s = 0; s < 40; s++) { const a = SO.newMatch(s), b = SO.newMatch(s); assert.equal(a.server, b.server); assert.equal(a.opener, a.server); seen.add(a.server); }
  assert.equal(seen.size, 2);
  const m = SO.newMatch(1031); const opener = m.server;
  m.server = opener === 'you' ? 'opp' : 'you'; // pretend play flipped it
  assert.equal(SO.newMatch(1031).server, opener);
});

test('receiving-side win flips service to you; serving-side win keeps it', () => {
  const m = mk(1031, 'opp');
  toSpike(m);
  assert.equal(SO.resolveSpike(m, openLane(m.rally), 0).nextServer, 'you');
  assert.equal(m.server, 'you');
  SO.beginRally(m);
  assert.equal(m.rally.stage, 'serve');
  assert.equal(SO.resolveServe(m, notRecv(m.rally), 0).outcome, 'ace');
  assert.equal(m.server, 'you'); // retained after winning on serve
  const o = mk(1031, 'opp'); SO.beginRally(o); SO.resolveReceive(o, 999);
  assert.equal(o.server, 'opp'); // their serving-side win keeps service with them
});

test('losing your own serve hands service to them', () => {
  const m = mk(1031, 'you'); SO.beginRally(m);
  const r = SO.resolveServe(m, 1, -999);
  assert.equal(r.outcome, 'serve_net'); assert.equal(r.pointTo, 'opp'); assert.equal(m.server, 'opp');
  const n = mk(1031, 'you'); SO.beginRally(n);
  assert.equal(SO.resolveServe(n, 1, 999).outcome, 'serve_out');
});

test('serve stage is enforced and validates the lane', () => {
  const m = mk(1031, 'you'); SO.beginRally(m);
  assert.equal(SO.resolveReceive(m, 0), null);
  assert.equal(SO.resolveSpike(m, 1, 0), null);
  assert.equal(SO.resolveServe(m, 7, 0), null);
  const o = mk(1031, 'opp'); SO.beginRally(o);
  assert.equal(SO.resolveServe(o, 1, 0), null);
});

test('serve into their receiver is returned and flows into the normal rally', () => {
  const m = mk(1031, 'you'); const rl = SO.beginRally(m);
  const r = SO.resolveServe(m, rl.recvLane, goodServe(rl));
  assert.equal(r.outcome, 'return'); assert.equal(r.continues, true); assert.equal(r.pointTo, null);
  assert.deepEqual(m.score, { you: 0, opp: 0 });
  assert.equal(m.rally.stage, 'receive'); assert.equal(m.rally.served, true);
  assert.equal(m.rally.receiveMs, m.rally.attacks[1].receiveMs);
  assert.equal(SO.resolveReceive(m, 0).pointTo, null); assert.equal(m.rally.stage, 'spike');
  const sp = SO.resolveSpike(m, openLane(m.rally), 0);
  assert.equal(sp.pointTo, 'you'); assert.equal(m.server, 'you');
  const n = mk(1031, 'you'); const rn = SO.beginRally(n);
  SO.resolveServe(n, rn.recvLane, goodServe(rn));
  const lost = SO.resolveReceive(n, 999);
  assert.equal(lost.reason, 'return_miss'); assert.equal(n.server, 'opp');
});

test('serve outcomes: perfect open lane aces; good open lane follows the roll', () => {
  const m = mk(1031, 'you'); const rl = SO.beginRally(m);
  assert.equal(SO.resolveServe(m, notRecv(rl), 0).outcome, 'ace');
  const n = mk(1031, 'you'); const rn = SO.beginRally(n); rn.aceRoll = 0.1;
  assert.equal(SO.resolveServe(n, notRecv(rn), goodServe(rn)).outcome, 'ace');
  const o = mk(1031, 'you'); const ro = SO.beginRally(o); ro.aceRoll = 0.9;
  assert.equal(SO.resolveServe(o, notRecv(ro), goodServe(ro)).outcome, 'return');
  const p = mk(1031, 'you'); const rp = SO.beginRally(p); rp.aceRoll = 0.1;
  assert.equal(SO.resolveServe(p, rp.recvLane, 0).outcome, 'ace');
});

test('same-seed rematch with serving rallies reproduces the same match', () => {
  const pol = { receive: () => 20, lane: (rl) => (rl.attack + 1) % 3, spike: (m) => (m.rallyIndex % 2 ? 10 : 150), serveLane: (rl) => rl.recvLane, serve: (m) => (m.rallyIndex % 2 ? 30 : -120) };
  const a = play(1031, pol, 'you'), b = play(1031, pol, 'you');
  assert.deepEqual(a.log, b.log);
  assert.equal(a.winner, b.winner);
});

test('first to three still wins when you serve first', () => {
  const win = play(1031, { receive: () => 0, lane: openLane, spike: () => 0, serveLane: notRecv, serve: () => 0 }, 'you');
  assert.equal(win.winner, 'you'); assert.deepEqual(win.score, { you: 3, opp: 0 });
});

test('first to 7 is the default; Quick Play is first to 3', () => {
  assert.equal(SO.DEFAULT_TARGET, 7);
  assert.equal(SO.QUICK_TARGET, 3);
  assert.equal(SO.newMatch(1031).target, 7);
  assert.equal(SO.newMatch(1031, 3).target, 3);
  assert.equal(SO.newMatch(1031, 0).target, 7);
  assert.equal(SO.newMatch(1031, 'x').target, 7);
});

test('a seven-point match ends at 7, not 3', () => {
  const pol = { receive: () => 0, lane: openLane, spike: () => 0, serveLane: notRecv, serve: () => 0 };
  const m = play(1031, pol, 'opp', 7);
  assert.equal(m.winner, 'you');
  assert.deepEqual(m.score, { you: 7, opp: 0 });
  const lose = play(1031, { receive: () => 999, lane: () => 1, spike: () => 0 }, 'opp', 7);
  assert.deepEqual(lose.score, { you: 0, opp: 7 });
  // one point short is not a win
  const m6 = mk(1031, 'opp', 7); m6.score.you = 5; SO.beginRally(m6); SO.resolveReceive(m6, 0);
  const r = SO.resolveSpike(m6, openLane(m6.rally), 0);
  assert.equal(r.score.you, 6); assert.equal(m6.winner, null);
});

test('rematch with the same seed and length replays the same seven-point match', () => {
  const pol = { receive: (m) => (m.rallyIndex % 3 ? 15 : 160), lane: (rl) => (rl.attack + rl.index) % 3, spike: (m) => (m.rallyIndex % 2 ? 10 : 150), serveLane: (rl) => (rl.index % 2 ? rl.recvLane : notRecv(rl)), serve: () => 20 };
  const a = SO.newMatch(1031, 7), b = SO.newMatch(1031, 7);
  assert.deepEqual(a, b);
  const one = play(1031, pol, 'opp', 7), two = play(1031, pol, 'opp', 7);
  assert.deepEqual(one.log, two.log);
  assert.equal(one.target, 7);
});

// ---------- timing modes: Assist (wide-screen demo default) vs Standard ----------
test('newMatch defaults to standard; assist is opt-in; unknown modes fall back to standard', () => {
  assert.equal(SO.newMatch(1031).mode, 'standard');
  assert.equal(SO.newMatch(1031, 3, 'assist').mode, 'assist');
  assert.equal(SO.newMatch(1031, 3, 'turbo').mode, 'standard');
  assert.equal(SO.newMatch(1031, 3, '__proto__').mode, 'standard');
  assert.equal(SO.newMatch(1031, 3).target, 3);
});

test('assist slows every cue by 1.5x and widens every window by 1.6x, same seeded plan', () => {
  for (const seed of [1031, 0, 7, 42]) {
    const s = SO.newMatch(seed, 3), a = SO.newMatch(seed, 3, 'assist');
    const rs = SO.beginRally(s), ra = SO.beginRally(a);
    assert.equal(ra.serving, rs.serving);
    assert.ok(Math.abs(ra.serveMs - rs.serveMs * 1.5) <= 2, 'serve cue');
    rs.attacks.forEach((at, i) => {
      assert.ok(Math.abs(ra.attacks[i].receiveMs - at.receiveMs * 1.5) <= 1, 'receive cue');
      assert.ok(Math.abs(ra.attacks[i].spikeMs - at.spikeMs * 1.5) <= 1, 'spike cue');
      assert.equal(ra.attacks[i].block, at.block); assert.equal(ra.attacks[i].dig, at.dig);
      assert.equal(ra.attacks[i].digRoll, at.digRoll);
    });
    assert.equal(ra.recvLane, rs.recvLane); assert.equal(ra.aceRoll, rs.aceRoll);
    assert.ok(Math.abs(ra.recvMult - rs.recvMult * 1.6) < 1e-9, 'receive window');
  }
});

test('assist spike window is 1.6x standard and a tap that misses in standard lands in assist', () => {
  const s = SO.newMatch(1031, 3), a = SO.newMatch(1031, 3, 'assist');
  s.server = a.server = 'opp';
  SO.beginRally(s); SO.beginRally(a);
  const late = Math.round(SO.GOOD_MS * s.rally.recvMult) + 20; // just outside the standard receive window
  assert.equal(SO.resolveReceive(s, late).grade, 'miss');
  assert.notEqual(SO.resolveReceive(a, late).grade, 'miss');
  const s2 = SO.newMatch(1031, 3), a2 = SO.newMatch(1031, 3, 'assist');
  s2.server = a2.server = 'opp';
  SO.beginRally(s2); SO.beginRally(a2);
  SO.resolveReceive(s2, 0); SO.resolveReceive(a2, 0);
  assert.ok(Math.abs(a2.rally.spikeMult - s2.rally.spikeMult * 1.6) < 1e-9);
  assert.equal(a2.rally.mult, a2.rally.spikeMult);
});

test('assist rematch on the same seed with the same taps replays exactly', () => {
  const run = () => {
    const m = SO.newMatch(1031, 3, 'assist'); let g = 0;
    while (!m.winner && g++ < 60) {
      const rl = SO.beginRally(m);
      if (rl.stage === 'serve') { const r = SO.resolveServe(m, (rl.recvLane + 1) % 3, 0); if (!r.continues) continue; }
      while (m.rally) {
        if (m.rally.stage === 'receive') { if (SO.resolveReceive(m, 30).pointTo) break; }
        else { const at = m.rally; const lane = [0, 1, 2].find((l) => l !== at.block && l !== at.dig); SO.resolveSpike(m, lane, 30); }
      }
    }
    return m;
  };
  const x = run(), y = run();
  assert.deepEqual(x.log, y.log); assert.deepEqual(x.score, y.score); assert.ok(x.winner);
});

test('sub preview windows include the assist widening', () => {
  const s = SO.newMatch(1031, 3), a = SO.newMatch(1031, 3, 'assist');
  const ps = SO.previewSwap(s, 'bramble', 'receiver'), pa = SO.previewSwap(a, 'bramble', 'receiver');
  assert.ok(Math.abs(pa.after - ps.after * 1.6) <= 1 && Math.abs(pa.before - ps.before * 1.6) <= 1);
});
