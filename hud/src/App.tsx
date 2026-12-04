/**
 * Court Phantom — one possession, built for a first-time tester.
 *
 * One instruction always sits with the next action:
 *   1. "Choose where the serve will land."          six labelled zones (or tap a receiver on court)
 *   2. "Run the rally, or preview a sub first."      Run rally  |  Preview a sub
 *   3. result                                        Replay with a sub  |  Replay  |  Choose another zone
 *   4. bench opens on the best fit, same serve       Preview this sub -> "Preview · no sub used"
 *   5. preview rally                                 Run preview rally
 *   6. compare                                       Confirm substitution ("Uses your last sub." then asks once more)
 *
 * Saved state: only our match is persisted (IndexedDB). Previews, rallies and replays never write it.
 * Midnight Mob makes its own sub between rallies; a replay restores its starting snapshot.
 */
import { useState, useCallback, useEffect, useMemo } from "react";
import { useDualMatch } from "./hooks/useDualMatch";
import { DualCourtSVG, type Preview } from "./components/DualCourtSVG";
import { BenchColumn, BenchSection, type BenchGhost } from "./components/Benches";
import { TeamBenchSheet, ConfirmSub, REASON_PLAIN, type BenchEntry } from "./components/BenchPanel";
import { ConfirmToast } from "./components/ConfirmToast";
import { RestartButton, RestartConfirm, RestartError } from "./components/RestartDemo";
import { Scoreboard, ActionBar, ZoneGrid, MobMove, RallyCard, CompareList, type Act, type CompareRow } from "./components/GamePanels";
import {
  AWAY_SNAPSHOT, HOME_PLAYER_NAMES, AWAY_PLAYER_NAMES, HOME_BENCH_CANDIDATES, AWAY_BENCH_CANDIDATES,
} from "./engine/fixture2";
import { ZONE_KEYS, ZONE_SLOT, ZONE_LABEL, winChance, seedForPossession, other, type ZoneKey, type Setup } from "./engine/rallySim";
import { applySwap, chooseMobSub, describeSub } from "./engine/bench";
import { planRally, scoreAfter, SCORE_BASE } from "./engine/rally";
import { BENCH_INFO, type Lineup, type Side } from "./engine/roster";
import { RevisionMismatchError, type BenchPanel } from "./engine/dualMatch";
import type { Slot } from "./engine/types";

/** Same breakpoint as the two-column layout in index.css. */
const WIDE = "(min-width: 900px)";
function useMedia(query: string): boolean {
  const mq = typeof window !== "undefined" ? window.matchMedia(query) : null;
  const [on, setOn] = useState(() => mq?.matches ?? false);
  useEffect(() => {
    if (!mq) return;
    const h = (e: MediaQueryListEvent) => setOn(e.matches);
    mq.addEventListener("change", h);
    setOn(mq.matches);
    return () => mq.removeEventListener("change", h);
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps
  return on;
}

function useReducedMotion(): boolean {
  const mq = typeof window !== "undefined" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  const [reduced, setReduced] = useState(() => mq?.matches ?? false);
  useEffect(() => {
    if (!mq) return;
    const h = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", h);
    setReduced(mq.matches);
    return () => mq.removeEventListener("change", h);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return reduced;
}

const NAMES = { home: HOME_PLAYER_NAMES, away: AWAY_PLAYER_NAMES };
const CANDS = { home: HOME_BENCH_CANDIDATES, away: AWAY_BENCH_CANDIDATES };
const zoneOf = (slot: Slot) => `slot${slot}` as ZoneKey;

export default function App() {
  const rm = useReducedMotion();
  const wide = useMedia(WIDE);
  const { loadStatus, homeSnap, awaySnap, confirmedHomeSwap, openBenchPanel, previewSwap, commitHomeSwap, commitAwaySwap, resetAwayForReplay, restartDemo } = useDualMatch();

  const [serving, setServing] = useState<Side>("away");
  const [zone, setZone] = useState<ZoneKey | null>(null);
  const [mode, setMode] = useState<"plan" | "simulate">("plan");
  const [sheet, setSheet] = useState<{ side: Side } | null>(null);
  const [homePick, setHomePick] = useState<{ pid: string; slot: Slot } | null>(null);
  const [mobOn, setMobOn] = useState(true);
  const [mobCommitted, setMobCommitted] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [commitError, setCommitError] = useState<string | null>(null);
  const [runId, setRunId] = useState(0);
  const [doneRun, setDoneRun] = useState<number | null>(null);
  const [ranWith, setRanWith] = useState<{ pid: string | null } | null>(null);
  const [restartAsk, setRestartAsk] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [restartFailed, setRestartFailed] = useState(false);

  // ── Lineups ───────────────────────────────────────────────────────────────
  const homeCommit = homeSnap.history.length > 14 ? homeSnap.history[14]! : null;   // the one new saved record
  const homeLive = homeSnap.lineup as Lineup;
  const awayBase = AWAY_SNAPSHOT.lineup as Lineup;
  const homeLineup = useMemo(() => (homePick && !homeCommit ? applySwap(homeLive, homePick.slot, homePick.pid) : homeLive), [homeLive, homePick, homeCommit]);
  const mobFor = useCallback((z: ZoneKey, h: Lineup) => {
    const p = mobOn ? chooseMobSub(serving, z, h, seedForPossession(serving, z)) : null;
    return { plan: p, lineup: p ? applySwap(awayBase, p.slot, p.pid) : awayBase };
  }, [mobOn, serving, awayBase]);

  const mobPlanRaw = useMemo(() => (zone ? chooseMobSub(serving, zone, homeLineup, seedForPossession(serving, zone)) : null), [zone, serving, homeLineup]);
  const mobActive = mobOn && !!mobPlanRaw;
  const awayLineup = mobActive ? applySwap(awayBase, mobPlanRaw!.slot, mobPlanRaw!.pid) : awayBase;
  const plan = useMemo(() => (zone ? planRally(serving, zone, homeLineup, awayLineup) : null), [zone, serving, homeLineup, awayLineup]);
  const rallyDone = mode === "simulate" && doneRun === runId;
  const score = rallyDone && plan ? scoreAfter(SCORE_BASE, plan.winner) : SCORE_BASE;   // derived, never accumulated
  const receiving = other(serving);

  // ── Zone chances and receivers, same dice per zone ────────────────────────
  const zones = useMemo(() => {
    const chances = {} as Record<ZoneKey, number>, receivers = {} as Record<ZoneKey, string>;
    for (const z of ZONE_KEYS) {
      const al = mobFor(z, homeLineup).lineup;
      chances[z] = winChance({ serving, zone: z, home: homeLineup, away: al, seed: "" }, "home");
      const id = (receiving === "home" ? homeLineup : al)[ZONE_SLOT[z]]!;
      receivers[z] = NAMES[receiving][id] ?? id;
    }
    return { chances, receivers };
  }, [serving, receiving, homeLineup, mobFor]);

  // ── Bench entries (cards), from the engine's slot-specific eligibility ───
  const entriesFor = useCallback((side: Side): BenchEntry[] => {
    const cands = CANDS[side];
    const setup: Setup | null = zone ? { serving, zone, home: side === "home" ? homeLive : homeLineup, away: side === "home" ? awayLineup : awayBase, seed: "" } : null;
    const out: BenchEntry[] = [];
    for (const pid of [...new Set(cands.map((c) => c.player_id))]) {
      const res = cands.filter((c) => c.player_id === pid).map((c) => {
        const panel: BenchPanel = openBenchPanel(side, c.proposed_slot);
        const r = panel.results.find((x) => x.action === "swap" && x.player_id === pid) as Extract<BenchPanel["results"][number], { action: "swap" }>;
        return { slot: c.proposed_slot as Slot, outgoing: panel.outgoing, r };
      });
      const onCourt = Object.values(side === "home" ? homeSnap.lineup : awaySnap.lineup).includes(pid);
      const pick = res.find((x) => x.r.eligible) ?? res.find((x) => x.r.reason === "barred") ?? res[0]!;
      if (onCourt) pick.r = { ...pick.r, eligible: false, reason: "barred" };
      const outName = NAMES[side][pick.outgoing] ?? pick.outgoing;
      const blockedNotes = res.filter((x) => x !== pick && !x.r.eligible && x.r.reason !== "barred")
        .map((x) => `Can't replace ${NAMES[side][x.outgoing] ?? x.outgoing} in slot ${x.slot}: ${REASON_PLAIN[x.r.reason]?.toLowerCase().replace(/\.$/, "") ?? x.r.reason}.`);
      out.push({
        pid, name: NAMES[side][pid] ?? pid, title: BENCH_INFO[pid]?.title ?? "",
        slot: pick.slot, outName, eligible: pick.r.eligible, reason: pick.r.reason, blockedNotes,
        card: pick.r.eligible && setup ? describeSub(setup, side, pick.slot, pid, pick.r.subs_remaining_after) : undefined,
        remainingAfter: pick.r.subs_remaining_after,
      });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openBenchPanel, zone, serving, homeLive, homeLineup, awayLineup, awayBase, homeSnap.revision, awaySnap.revision]);
  const homeEntries = useMemo(() => entriesFor("home"), [entriesFor]);
  const awayEntries = useMemo(() => entriesFor("away"), [entriesFor]);
  const legalHome = homeEntries.filter((e) => e.eligible && e.card);
  const bestFit = legalHome.slice().sort((a, b) => b.card!.after - a.card!.after)[0] ?? null;
  const pickEntry = homePick ? homeEntries.find((e) => e.pid === homePick.pid) ?? null : null;

  /** One fixed slot per bench player, in roster order, so the row never reflows. */
  const benchGhosts = (side: Side, entries: BenchEntry[], previewed: string | null): BenchGhost[] => {
    const snap = side === "home" ? homeSnap : awaySnap;
    return entries.map((e) => {
      if (Object.values(snap.lineup).includes(e.pid)) {
        const entry = [...snap.history].reverse().find((h) => h.player_in === e.pid);
        const outId = entry?.player_out ?? "";
        return { id: outId, name: NAMES[side][outId] ?? outId, role: "subbed out", out: true };
      }
      return { id: e.pid, name: e.name, role: e.title, blocked: !e.eligible, previewed: previewed === e.pid };
    });
  };

  // ── Handlers ──────────────────────────────────────────────────────────────
  const chooseZone = useCallback((z: ZoneKey) => {
    resetAwayForReplay(); setMobCommitted(false);
    setZone(z); setMode("plan"); setSheet(null); setRanWith(null);
  }, [resetAwayForReplay]);
  /**
   * Restart: the original scenario is saved first. Only when that save succeeds is the screen reset
   * (Midnight Mob serving, no zone, no preview, no rally, no Mob sub). A failed save keeps the match.
   */
  const doRestart = useCallback(async () => {
    setRestarting(true); setRestartFailed(false);
    try {
      await restartDemo();
      setServing("away"); setZone(null); setMode("plan"); setSheet(null); setHomePick(null);
      setMobOn(true); setMobCommitted(false); setCommitError(null); setRanWith(null); setDoneRun(null);
      setRestartAsk(false);
    } catch {
      setRestartAsk(false); setRestartFailed(true);
    } finally {
      setRestarting(false);
    }
  }, [restartDemo]);
  const chooseServing = useCallback((s: Side) => {
    resetAwayForReplay(); setMobCommitted(false);
    setServing(s); setZone(null); setMode("plan"); setSheet(null); setRanWith(null);
  }, [resetAwayForReplay]);
  const handleTap = useCallback((side: Side, slot: Slot) => {
    if (mode === "simulate" && !rallyDone) return;
    if (side === receiving) chooseZone(zoneOf(slot));
    else setSheet({ side });
  }, [mode, rallyDone, receiving, chooseZone]);

  const startRun = useCallback(() => {
    if (!zone) return;
    resetAwayForReplay();
    if (mobActive && mobPlanRaw) { commitAwaySwap(mobPlanRaw.pid, mobPlanRaw.slot, mobPlanRaw.outgoing); setMobCommitted(true); } else setMobCommitted(false);
    setSheet(null); setCommitError(null); setMode("simulate"); setRanWith({ pid: homeCommit ? null : homePick?.pid ?? null }); setRunId((r) => r + 1);
  }, [zone, resetAwayForReplay, commitAwaySwap, mobActive, mobPlanRaw, homePick, homeCommit]);
  const onRallyDone = useCallback(() => setDoneRun(runId), [runId]);

  const backToPlan = useCallback(() => { resetAwayForReplay(); setMobCommitted(false); setMode("plan"); }, [resetAwayForReplay]);
  const replayWithSub = useCallback(() => { backToPlan(); setSheet({ side: "home" }); }, [backToPlan]);
  const anotherZone = useCallback(() => { backToPlan(); setZone(null); setSheet(null); setRanWith(null); }, [backToPlan]);

  const previewEntry = useCallback((e: BenchEntry) => {
    if (!previewSwap("home", e.pid, e.slot, homeLive[e.slot]!).eligibility.eligible) return;
    setHomePick({ pid: e.pid, slot: e.slot });
  }, [previewSwap, homeLive]);
  const clearPreview = useCallback(() => { setHomePick(null); }, []);

  const confirmEntry = useCallback(async (e: BenchEntry) => {
    if (committing) return;
    setCommitting(true); setCommitError(null);
    try {
      await commitHomeSwap(e.pid, e.slot);
      setHomePick(null); setSheet(null); backToPlan(); setRanWith(null);
    } catch (err) {
      setCommitError(err instanceof RevisionMismatchError ? "Already applied: revision mismatch." : String(err));
    } finally { setCommitting(false); }
  }, [committing, commitHomeSwap, backToPlan]);

  // ── Compare: Hold and each legal sub, on the same serve and dice ──────────
  const compare = useMemo((): CompareRow[] => {
    if (!zone || !rallyDone) return [];
    const opts: { label: string; lineup: Lineup; pid: string | null }[] = [];
    if (homeCommit) opts.push({ label: `Home with ${HOME_PLAYER_NAMES[homeCommit.player_in]} (sub made)`, lineup: homeLive, pid: null });
    else {
      opts.push({ label: "Home holds", lineup: homeLive, pid: null });
      for (const e of legalHome) opts.push({ label: `Home with ${e.name}`, lineup: applySwap(homeLive, e.slot, e.pid), pid: e.pid });
    }
    return opts.map((o) => {
      const p = planRally(serving, zone, o.lineup, mobFor(zone, o.lineup).lineup);
      return { label: o.label, won: p.winner === "home", chance: p.winChance, active: (ranWith?.pid ?? null) === o.pid, tested: true };
    });
  }, [zone, rallyDone, homeCommit, homeLive, legalHome, serving, mobFor, ranWith]);

  if (loadStatus === "loading") return <div style={{ minHeight: "100dvh", display: "grid", placeItems: "center", color: "#94a3b8", fontSize: 16 }}>Loading match…</div>;

  // ── What to say, and what to offer, right now ─────────────────────────────
  let instruction = "Choose where the serve will land.";
  let primary: Act | undefined;
  let secondary: Act[] = [];
  let showZones = mode === "plan";
  let confirmHere: BenchEntry | null = null;
  const previewOn = !!homePick && !homeCommit;
  const usedSub = (ranWith?.pid ?? null) !== null;
  if (mode === "plan" && zone) {
    if (previewOn) {
      instruction = `Preview · no sub used. Run the same serve with ${pickEntry?.name} to compare with Home holding.`;
      primary = { label: "Run preview rally", onClick: startRun, testId: "run-preview", aria: "Run preview rally" };
      secondary = [{ label: "Clear preview", onClick: clearPreview, testId: "clear-preview" }];
    } else {
      instruction = homeCommit ? `Substitution made: ${HOME_PLAYER_NAMES[homeCommit.player_in]} is in for Home. Run the rally with the new lineup.` : "Run the rally, or preview a sub first.";
      primary = { label: "Run rally", onClick: startRun, testId: "run-rally", aria: "Run rally" };
      if (!homeCommit) secondary = [{ label: "Preview a sub", onClick: () => setSheet({ side: "home" }), testId: "preview-a-sub" }];
    }
  } else if (mode === "simulate" && !rallyDone) {
    instruction = "Watch the serve.";
    showZones = false;
  } else if (mode === "simulate" && rallyDone) {
    showZones = false;
    if (usedSub && pickEntry) {
      instruction = "Compare the two results below. Confirming makes the sub real.";
      confirmHere = pickEntry;
      secondary = [
        { label: "Replay", onClick: startRun, testId: "replay" },
        { label: "Back to Hold", onClick: () => { clearPreview(); backToPlan(); setRanWith(null); }, testId: "back-to-hold" },
        { label: "Choose another zone", onClick: anotherZone, testId: "another-zone" },
      ];
    } else if (!homeCommit && legalHome.length) {
      instruction = "Same serve, same dice: see what a sub would change.";
      primary = { label: "Replay with a sub", onClick: replayWithSub, testId: "replay-with-sub" };
      secondary = [{ label: "Replay", onClick: startRun, testId: "replay" }, { label: "Choose another zone", onClick: anotherZone, testId: "another-zone" }];
    } else {
      instruction = "Replay this serve, or choose another zone.";
      primary = { label: "Replay", onClick: startRun, testId: "replay" };
      secondary = [{ label: "Choose another zone", onClick: anotherZone, testId: "another-zone" }];
    }
  }

  const aim = zone ? { side: receiving, slot: ZONE_SLOT[zone] } : null;
  const previews: { home?: Preview; away?: Preview } = {};
  if (previewOn) previews.home = { slot: homePick!.slot, pid: homePick!.pid, name: HOME_PLAYER_NAMES[homePick!.pid]!, note: "Preview · no sub used" };
  if (mobActive && !mobCommitted) previews.away = { slot: mobPlanRaw!.slot, pid: mobPlanRaw!.pid, name: mobPlanRaw!.name, note: "Mob's planned sub" };
  const lineupLabel = homeCommit ? `Home with ${HOME_PLAYER_NAMES[homeCommit.player_in]} · substitution made`
    : ranWith?.pid ? `Home with ${HOME_PLAYER_NAMES[ranWith.pid]} · preview, no sub used` : "Home holds";

  const bench = {
    home: { ghosts: benchGhosts("home", homeEntries, homePick?.pid ?? null), used: homeSnap.substitutionCount, cap: homeSnap.substitutionCap },
    away: { ghosts: benchGhosts("away", awayEntries, mobActive && !mobCommitted ? mobPlanRaw!.pid : null), used: awaySnap.substitutionCount, cap: awaySnap.substitutionCap },
  };

  return (
    <div style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "8px 14px", borderBottom: "1px solid #1e293b", background: "#05070f", minHeight: 56 }}>
        <div>
          <div style={{ fontWeight: 900, fontSize: 19, color: "#ede9fe" }}>👻 Court Phantom</div>
          <div style={{ fontSize: 13, color: "#94a3b8" }}>Serve-receive simulator · estimates from fixture ratings</div>
        </div>
        <div role="group" aria-label="Who serves" style={{ display: "flex", gap: 6 }}>
          {(["away", "home"] as Side[]).map((s) => (
            <button key={s} onClick={() => chooseServing(s)} aria-pressed={serving === s} style={{
              padding: "6px 12px", fontSize: 15, fontWeight: 800, cursor: "pointer", borderRadius: 9,
              color: serving === s ? "#fef9c3" : "#cbd5e1", background: serving === s ? "#3a2f05" : "#0b1020",
              border: `1.5px solid ${serving === s ? "#facc15" : "#334155"}`,
            }}>{s === "away" ? "Midnight Mob serves" : "Home serves"}</button>
          ))}
        </div>
      </header>

      <div className="cp-layout">
        <section className="cp-courtcol" aria-label="Court">
          {/* the scoreboard is centred over the court itself: on wide screens a spacer matches the bench column */}
          <div className="cp-scorerow">
            {wide && <div className="cp-bench-spacer" aria-hidden />}
            <div className="cp-score-slot">
              <Scoreboard score={score} serving={serving} popSide={rallyDone && plan ? plan.winner : null} reducedMotion={rm}
                subs={{ home: { used: homeSnap.substitutionCount, cap: homeSnap.substitutionCap }, away: { used: awaySnap.substitutionCount, cap: awaySnap.substitutionCap } }} />
            </div>
          </div>
          <div className="cp-courtrow">
            {wide && <BenchColumn bench={bench} />}
            <DualCourtSVG
              homeSnap={homeSnap} awaySnap={awaySnap} names={NAMES} serving={serving} aim={aim} previews={previews}
              committed={{ home: homeCommit ? (homeCommit.slot as Slot) : undefined, away: mobCommitted && mobPlanRaw ? mobPlanRaw.slot : undefined }}
              reducedMotion={rm} rally={mode === "simulate" && plan ? { runId, active: true, plan } : null}
              onRallyDone={onRallyDone} onPlayerTap={handleTap} />
          </div>
        </section>

        <aside className="cp-sidecol" aria-label="Controls">
          <ActionBar instruction={instruction} primary={primary} secondary={secondary}>
            {showZones && !zone && (
              <ZoneGrid receiving={receiving} current={zone} onChange={chooseZone} chances={zones.chances} receivers={zones.receivers} reducedMotion={rm} />
            )}
            {confirmHere && (
              <ConfirmSub entry={confirmHere} committing={committing} onConfirm={confirmEntry} />
            )}
          </ActionBar>
          {/* secondary action: always here, below the main rally controls, in setup, after a result and with no subs left */}
          <RestartButton onClick={() => { setRestartFailed(false); setRestartAsk(true); }} disabled={restarting || committing || loadStatus !== "ready"} />
          {restartFailed && <RestartError busy={restarting} onRetry={doRestart} onDismiss={() => setRestartFailed(false)} />}
          {commitError && <div role="alert" style={{ padding: "8px 10px", fontSize: 15, color: "#fecaca", background: "#2a0a0d", border: "1px solid #ef4444", borderRadius: 10 }}>⚠ {commitError}</div>}

          {mode === "simulate" && plan && <RallyCard plan={plan} done={rallyDone} reducedMotion={rm} lineupLabel={lineupLabel} />}
          {compare.length > 0 && zone && <CompareList rows={compare} zoneLabel={ZONE_LABEL[zone]} />}

          {showZones && zone && (
            <section aria-label="Change zone" style={{ padding: "10px 12px", background: "#0b1020", border: "1.5px solid #334155", borderRadius: 12 }}>
              <ZoneGrid receiving={receiving} current={zone} onChange={chooseZone} chances={zones.chances} receivers={zones.receivers} reducedMotion={rm} />
            </section>
          )}
          {zone && <MobMove plan={mobPlanRaw} on={mobOn} onToggle={mode === "plan" ? () => setMobOn((v) => !v) : undefined} committed={mobCommitted} onOpenBench={() => setSheet({ side: "away" })} />}

          {!wide && <BenchSection bench={bench} />}
          <div style={{ fontSize: 13, color: "#94a3b8", textAlign: "center" }}>Estimates come from fixture ratings · simulation only · not a full NCAA rules engine</div>
        </aside>
      </div>

      {sheet && (
        <>
          <div className="cp-scrim" onClick={() => setSheet(null)} />
          <TeamBenchSheet
            side={sheet.side} teamName={sheet.side === "home" ? "Home" : "Midnight Mob"}
            entries={sheet.side === "home" ? homeEntries : awayEntries}
            focusPid={sheet.side === "home" ? bestFit?.pid ?? null : null}
            previewPid={sheet.side === "home" && previewOn ? homePick!.pid : null}
            committedPid={sheet.side === "home" ? homeCommit?.player_in ?? null : mobCommitted ? mobPlanRaw?.pid ?? null : null}
            mobPlanPid={sheet.side === "away" && mobActive && !mobCommitted ? mobPlanRaw!.pid : null}
            committing={committing} reducedMotion={rm}
            onClose={() => setSheet(null)} onPreview={previewEntry} onClearPreview={clearPreview} onRunPreview={startRun} onConfirm={confirmEntry} />
        </>
      )}

      {restartAsk && <RestartConfirm busy={restarting} onYes={doRestart} onCancel={() => setRestartAsk(false)} />}
      <ConfirmToast result={confirmedHomeSwap} playerName={homeCommit ? (HOME_PLAYER_NAMES[homeCommit.player_in] ?? "") : ""} reducedMotion={rm} />
    </div>
  );
}
