/**
 * Court Phantom — App: one playable haunted possession, for either team serving.
 *
 *   1 Aim      pick who serves and which lane. A small marker shows the lane; the receiver and odds change.
 *   2 Choose   Hold or read a sub card (what changes next rally, what you give up). Preview or confirm.
 *              Midnight Mob makes its own sub between rallies, even if we hold.
 *   3 Simulate the server's hand launches the ball; the rally runs on seeded dice.
 *   4 Replay   same seed, same result. No sub is spent and no second point is awarded.
 *
 * Saved state: only our match is persisted (IndexedDB). Preview, simulate and replay never write it.
 */
import { useState, useCallback, useEffect, useMemo } from "react";
import { useDualMatch } from "./hooks/useDualMatch";
import { DualCourtSVG, type BenchGhost, type Preview } from "./components/DualCourtSVG";
import { BenchPanelSheet } from "./components/BenchPanel";
import { ConfirmToast } from "./components/ConfirmToast";
import {
  GuideRail, Scoreboard, ServeToggle, LanePicker, MobMove, CallSummary, RallyCard, CompareMatrix,
  type Guide, type CompareRow,
} from "./components/GamePanels";
import {
  AWAY_SNAPSHOT, HOME_PLAYER_NAMES, AWAY_PLAYER_NAMES, HOME_BENCH_CANDIDATES, AWAY_BENCH_CANDIDATES,
  TEAM_NAME, TEAM_SHORT,
} from "./engine/fixture2";
import { ZONE_KEYS, ZONE_SLOT, ZONE_LABEL, winChance, seedForPossession, other, type ZoneKey, type Setup } from "./engine/rallySim";
import { applySwap, chooseMobSub, describeSub, type SubCard } from "./engine/bench";
import { planRally, scoreAfter, SCORE_BASE } from "./engine/rally";
import { BENCH_INFO, type Lineup, type Side } from "./engine/roster";
import { RevisionMismatchError } from "./engine/dualMatch";
import type { BenchPanel, TeamSnapshot } from "./engine/dualMatch";
import type { Slot } from "./engine/types";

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

const subLabel = (side: Side, s: TeamSnapshot) => {
  const left = s.substitutionCap - s.substitutionCount;
  return `${TEAM_SHORT[side]} ${s.substitutionCount}/${s.substitutionCap} · ${left === 0 ? "no subs left" : `${left} sub${left === 1 ? "" : "s"} left`}`;
};
const NAMES = { home: HOME_PLAYER_NAMES, away: AWAY_PLAYER_NAMES };

export default function App() {
  const rm = useReducedMotion();
  const { loadStatus, homeSnap, awaySnap, confirmedHomeSwap, openBenchPanel, previewSwap, commitHomeSwap, commitAwaySwap, resetAwayForReplay } = useDualMatch();

  const [mode, setMode] = useState<"plan" | "simulate">("plan");
  const [guide, setGuide] = useState<Guide>("aim");
  const [serving, setServing] = useState<Side>("away");
  const [zone, setZone] = useState<ZoneKey>("slot4");
  const [benchPanel, setBenchPanel] = useState<BenchPanel | null>(null);
  const [homePick, setHomePick] = useState<{ pid: string; slot: Slot } | null>(null);
  const [mobOn, setMobOn] = useState(true);
  const [mobCommitted, setMobCommitted] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [commitError, setCommitError] = useState<string | null>(null);
  const [runId, setRunId] = useState(0);
  const [doneRun, setDoneRun] = useState<number | null>(null);

  // ── Lineups the simulation will use ───────────────────────────────────────
  const homeCommit = homeSnap.history.length > 14 ? homeSnap.history[14]! : null;   // the one new saved record
  const homeLive = homeSnap.lineup as Lineup;
  const awayBase = AWAY_SNAPSHOT.lineup as Lineup;
  const homeLineup = useMemo(
    () => (homePick && !homeCommit ? applySwap(homeLive, homePick.slot, homePick.pid) : homeLive),
    [homeLive, homePick, homeCommit],
  );
  const seed = seedForPossession(serving, zone);
  const mobPlan = useMemo(() => chooseMobSub(serving, zone, homeLineup, seed), [serving, zone, homeLineup, seed]);
  const mobActive = mobOn && !!mobPlan;
  const awayLineup = mobActive ? applySwap(awayBase, mobPlan!.slot, mobPlan!.pid) : awayBase;
  const plan = useMemo(() => planRally(serving, zone, homeLineup, awayLineup), [serving, zone, homeLineup, awayLineup]);

  const rallyDone = mode === "simulate" && doneRun === runId;
  const score = rallyDone ? scoreAfter(SCORE_BASE, plan.winner) : SCORE_BASE;   // derived, never accumulated

  // ── Lane picker: our chance and the receiver for each lane, same dice ─────
  const lanes = useMemo(() => {
    const chances = {} as Record<ZoneKey, number>, receivers = {} as Record<ZoneKey, string>;
    for (const z of ZONE_KEYS) {
      const mp = chooseMobSub(serving, z, homeLineup, seedForPossession(serving, z));
      const al = mobOn && mp ? applySwap(awayBase, mp.slot, mp.pid) : awayBase;
      chances[z] = winChance({ serving, zone: z, home: homeLineup, away: al, seed: "" }, "home");
      const recvSide = other(serving);
      const id = (recvSide === "home" ? homeLineup : al)[ZONE_SLOT[z]]!;
      receivers[z] = NAMES[recvSide][id] ?? id;
    }
    return { chances, receivers };
  }, [serving, homeLineup, mobOn, awayBase]);

  // ── Bench ghosts for the sidelines, from the engine's slot-specific eligibility ──
  const bench = useMemo(() => {
    const build = (side: Side, cands: { player_id: string; proposed_slot: Slot }[], previewed: string | null): BenchGhost[] => {
      const out: BenchGhost[] = [];
      for (const pid of [...new Set(cands.map((c) => c.player_id))]) {
        const rs = cands.filter((c) => c.player_id === pid).flatMap((c) =>
          openBenchPanel(side, c.proposed_slot).results.filter((r) => r.action === "swap" && r.player_id === pid) as { eligible: boolean; reason: string }[]);
        if (rs.some((r) => r.reason === "barred")) continue;   // already on court
        out.push({ id: pid, name: NAMES[side][pid] ?? pid, role: BENCH_INFO[pid]?.title ?? "", blocked: rs.every((r) => !r.eligible), previewed: previewed === pid });
      }
      return out;
    };
    return {
      home: build("home", HOME_BENCH_CANDIDATES, homePick?.pid ?? null),
      away: build("away", AWAY_BENCH_CANDIDATES, null),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openBenchPanel, homeSnap.revision, awaySnap.revision, homePick]);

  // ── Sub cards for whichever bench panel is open ───────────────────────────
  const cards = useMemo(() => {
    const out: Record<string, SubCard> = {};
    if (!benchPanel) return out;
    const mine = benchPanel.side === "home";
    const setup: Setup = { serving, zone, home: mine ? homeLive : homeLineup, away: mine ? awayLineup : awayBase, seed };
    for (const r of benchPanel.results) {
      if (r.action !== "swap" || !r.eligible) continue;
      out[r.player_id] = describeSub(setup, benchPanel.side, benchPanel.slot, r.player_id, r.subs_remaining_after);
    }
    return out;
  }, [benchPanel, serving, zone, homeLive, homeLineup, awayLineup, awayBase, seed]);

  // ── Handlers ──────────────────────────────────────────────────────────────
  const handleLane = useCallback((z: ZoneKey) => { setZone(z); setBenchPanel(null); setGuide("choose"); }, []);
  const handleServing = useCallback((s: Side) => { setServing(s); setBenchPanel(null); setGuide("choose"); }, []);
  const handleTap = useCallback((side: Side, slot: Slot) => {
    if (mode === "simulate") return;
    setBenchPanel(openBenchPanel(side, slot)); setGuide("choose");
  }, [mode, openBenchPanel]);

  const handlePreview = useCallback((pid: string) => {
    if (!benchPanel || benchPanel.side !== "home") return;
    if (!pid) { setHomePick(null); return; }
    if (!previewSwap("home", pid, benchPanel.slot, benchPanel.outgoing).eligibility.eligible) return;
    setHomePick({ pid, slot: benchPanel.slot });
  }, [benchPanel, previewSwap]);

  const handleCommit = useCallback(async (pid: string) => {
    if (!benchPanel || benchPanel.side !== "home" || committing) return;
    setCommitting(true); setCommitError(null);
    try { await commitHomeSwap(pid, benchPanel.slot); setHomePick(null); setBenchPanel(null); }
    catch (e) { setCommitError(e instanceof RevisionMismatchError ? "Already applied: revision mismatch." : String(e)); }
    finally { setCommitting(false); }
  }, [benchPanel, committing, commitHomeSwap]);

  const handleHold = useCallback(() => { setBenchPanel(null); setHomePick(null); setGuide("choose"); }, []);

  /** Start a run from the starting snapshot. Midnight Mob spends its sub here, once, and a replay restarts from scratch. */
  const startRun = useCallback(() => {
    resetAwayForReplay();
    if (mobActive && mobPlan) { commitAwaySwap(mobPlan.pid, mobPlan.slot, mobPlan.outgoing); setMobCommitted(true); }
    else setMobCommitted(false);
    setBenchPanel(null); setCommitError(null); setMode("simulate"); setGuide("simulate"); setRunId((r) => r + 1);
  }, [resetAwayForReplay, commitAwaySwap, mobActive, mobPlan]);

  const handleRallyDone = useCallback(() => { setDoneRun(runId); setGuide("replay"); }, [runId]);
  const handleChangeSetup = useCallback(() => { resetAwayForReplay(); setMobCommitted(false); setMode("plan"); setGuide("choose"); }, [resetAwayForReplay]);

  // ── Compare: every option we could take now, against Mob holding or subbing, on the same dice ──
  const compare = useMemo(() => {
    if (!rallyDone) return null;
    const cols = mobPlan ? ["Mob holds", "Mob subs"] : ["Mob holds"];
    const opts: { label: string; lineup: Lineup; active: boolean }[] = [];
    if (homeCommit) {
      opts.push({ label: `${HOME_PLAYER_NAMES[homeCommit.player_in]} (confirmed)`, lineup: homeLive, active: true });
    } else {
      opts.push({ label: "Hold", lineup: homeLive, active: !homePick });
      for (const slot of [4, 2] as Slot[]) {
        for (const r of openBenchPanel("home", slot).results) {
          if (r.action === "swap" && r.eligible) {
            opts.push({ label: `${HOME_PLAYER_NAMES[r.player_id]} at slot ${slot}`, lineup: applySwap(homeLive, slot, r.player_id),
              active: homePick?.pid === r.player_id && homePick.slot === slot });
          }
        }
      }
    }
    const rows: CompareRow[] = opts.map((o) => ({
      label: o.label, active: o.active,
      cells: cols.map((_, ci) => {
        const al = ci === 1 && mobPlan ? applySwap(awayBase, mobPlan.slot, mobPlan.pid) : awayBase;
        const p = planRally(serving, zone, o.lineup, al);
        return { chance: p.winChance, won: p.winner === "home" };
      }),
    }));
    return { rows, cols };
  }, [rallyDone, mobPlan, homeCommit, homeLive, homePick, openBenchPanel, serving, zone, awayBase]);

  if (loadStatus === "loading") {
    return <div style={{ minHeight: "100dvh", display: "grid", placeItems: "center", color: "#64748b", fontSize: 13 }}>Loading match…</div>;
  }

  const aim = { side: other(serving), slot: ZONE_SLOT[zone] };
  const previews: { home?: Preview; away?: Preview } = {};
  if (homePick && !homeCommit) previews.home = { slot: homePick.slot, pid: homePick.pid, name: HOME_PLAYER_NAMES[homePick.pid]! };
  if (mobActive && !mobCommitted) previews.away = { slot: mobPlan!.slot, pid: mobPlan!.pid, name: mobPlan!.name };
  const ours = homeCommit ? `${HOME_PLAYER_NAMES[homeCommit.player_in]} confirmed (saved)`
    : homePick ? `${HOME_PLAYER_NAMES[homePick.pid]} preview (not saved)` : "Hold";
  const theirs = mobCommitted ? `${mobPlan!.name} subbed in (their sub spent)`
    : mobActive ? `${mobPlan!.name} will sub in (not spent yet)` : "holds";
  const receiverName = lanes.receivers[zone];

  return (
    <div style={{ minHeight: "100dvh", display: "flex", flexDirection: "column", fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px",
        borderBottom: "1px solid #1e293b", background: "rgba(5,7,15,0.92)", minHeight: 62 }}>
        <div>
          <div style={{ fontWeight: 900, fontSize: 18, letterSpacing: 0.4, color: "#e9d5ff" }}>👻 Court Phantom</div>
          <div style={{ fontSize: 10.5, color: "#64748b" }}>Us vs {TEAM_NAME.away} · simulation · fixture estimates</div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div data-testid="revision" style={{ fontSize: 10, color: "#94a3b8", background: "#111827", padding: "2px 8px", borderRadius: 20, fontFamily: "monospace" }}>{homeSnap.revision}</div>
          {rm && <div style={{ fontSize: 10, color: "#64748b", marginTop: 2 }}>reduced motion</div>}
        </div>
      </header>

      <div className="cp-layout">
        <section className="cp-courtcol" aria-label="Court">
          <Scoreboard score={score} popSide={rallyDone ? plan.winner : null} reducedMotion={rm} />
          <DualCourtSVG
            homeSnap={homeSnap} awaySnap={awaySnap} names={NAMES} serving={serving} aim={aim}
            previews={previews}
            committed={{ home: homeCommit ? (homeCommit.slot as Slot) : undefined, away: mobCommitted && mobPlan ? mobPlan.slot : undefined }}
            bench={bench}
            subLabels={{ home: subLabel("home", homeSnap), away: subLabel("away", awaySnap) }}
            reducedMotion={rm}
            rally={mode === "simulate" ? { runId, active: true, plan } : null}
            onRallyDone={handleRallyDone} onPlayerTap={handleTap} />
        </section>

        <aside className="cp-sidecol" aria-label="Controls">
          <GuideRail guide={guide} />

          {mode === "plan" && (
            <>
              <ServeToggle serving={serving} onChange={handleServing} />
              <LanePicker current={zone} onChange={handleLane} chances={lanes.chances} receivers={lanes.receivers} serving={serving} reducedMotion={rm} />
              <div data-testid="receiver-callout" style={{ padding: "7px 10px", fontSize: 12, background: "rgba(251,146,60,0.08)", border: "1px solid rgba(251,146,60,0.28)", borderRadius: 8 }}>
                <b style={{ color: "#fb923c" }}>↗ {ZONE_LABEL[zone]}</b>
                <span style={{ color: "#cbd5e1", marginLeft: 8 }}>{receiverName} takes the serve</span>
              </div>
              <MobMove plan={mobPlan} on={mobOn} onToggle={() => setMobOn((v) => !v)} committed={false} />
              <CallSummary ours={ours} theirs={theirs} />
              {commitError && <div role="alert" style={{ padding: "7px 10px", fontSize: 12, color: "#fecaca", background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 8 }}>⚠ {commitError}</div>}
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={handleHold} aria-label="Hold — keep current lineup" style={{ flex: 1, cursor: "pointer", fontWeight: 800, fontSize: 14, color: "#cbd5e1", background: "#0a0d1d", border: "1.5px solid #334155", borderRadius: 10 }}>⏸ Hold</button>
                <button onClick={startRun} aria-label="Simulate the serve" style={{ flex: 2, cursor: "pointer", fontWeight: 800, fontSize: 14, color: "#fff", border: "none", borderRadius: 10, background: "linear-gradient(135deg,#6d28d9,#0ea5e9)" }}>▶ Simulate serve</button>
              </div>
            </>
          )}

          {mode === "simulate" && (
            <>
              <RallyCard plan={plan} done={rallyDone} reducedMotion={rm} onReplay={startRun} onChange={handleChangeSetup} />
              {compare && <CompareMatrix rows={compare.rows} cols={compare.cols} lane={ZONE_LABEL[zone]} />}
              <MobMove plan={mobPlan} on={mobOn} onToggle={() => {}} committed={mobCommitted} />
              <CallSummary ours={ours} theirs={theirs} />
            </>
          )}
          <div style={{ fontSize: 10.5, color: "#475569", textAlign: "center", padding: "0 6px" }}>Estimates are fixture values · simulation only · not a full NCAA rules engine</div>
        </aside>
      </div>

      {benchPanel && (
        <>
          <div className="cp-scrim" onClick={() => setBenchPanel(null)} />
          <BenchPanelSheet panel={benchPanel} names={NAMES[benchPanel.side]} side={benchPanel.side} teamName={benchPanel.side === "home" ? "Your team" : TEAM_NAME.away}
            cards={cards} mobPlanPid={benchPanel.side === "away" && mobActive && mobPlan!.slot === benchPanel.slot ? mobPlan!.pid : null}
            onClose={() => setBenchPanel(null)} onPreview={handlePreview} onCommit={handleCommit}
            previewedPid={benchPanel.side === "home" && homePick?.slot === benchPanel.slot ? homePick.pid : null}
            committedPid={benchPanel.side === "home" && homeCommit?.slot === benchPanel.slot ? homeCommit.player_in : null}
            committing={committing} reducedMotion={rm} />
        </>
      )}

      <ConfirmToast result={confirmedHomeSwap} playerName={homeCommit ? (HOME_PLAYER_NAMES[homeCommit.player_in] ?? "") : ""} reducedMotion={rm} />
    </div>
  );
}
