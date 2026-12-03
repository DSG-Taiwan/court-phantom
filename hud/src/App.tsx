/**
 * Court Phantom — App: one playable haunted possession.
 *
 *   1 Aim      tap a zone; the trail and reticle move, the receiver and odds change
 *   2 Choose   Hold, preview a legal swap, preview their counter (previews never save)
 *   3 Simulate the ball flies from their server to the receiver; the ghost saves or takes the hit
 *   4 Replay   same seed, same result; spends no sub and awards no second point
 *
 * Saved state: only my side is persisted (IndexedDB). Preview, simulate and replay never write.
 * Score is derived from a fixed base plus this rally's point, so it cannot double count.
 */

import { useState, useCallback, useEffect, useMemo } from "react";
import { useDualMatch } from "./hooks/useDualMatch";
import { DualCourtSVG, type BenchGhost } from "./components/DualCourtSVG";
import { BenchPanelSheet } from "./components/BenchPanel";
import { ConfirmToast } from "./components/ConfirmToast";
import {
  GuideRail, Scoreboard, ZoneSelector, OddsStrip, CallSummary, RallyCard, CompareStrip, type Guide,
} from "./components/GamePanels";
import {
  ZONE_MATCHUPS, DEFAULT_ZONE, HOME_PLAYER_NAMES, AWAY_PLAYER_NAMES, type ZoneKey,
} from "./engine/fixture2";
import { RevisionMismatchError } from "./engine/dualMatch";
import { lineupStateOf, oddsFor, planRally, scoreAfter, SCORE_BASE } from "./engine/rally";
import type { Slot } from "./engine/types";
import type { BenchPanel } from "./engine/dualMatch";

/** Both teams' bench candidates in this fixture play for slot 4. */
const SWAP_SLOT: Slot = 4;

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

export default function App() {
  const rm = useReducedMotion();
  const {
    loadStatus, homeSnap, awaySnap, confirmedHomeSwap,
    openBenchPanel, previewSwap, commitHomeSwap, commitAwaySwap, resetAwayForReplay,
  } = useDualMatch();

  // ── Plan state (previews are local; nothing here is saved) ────────────────
  const [mode, setMode] = useState<"plan" | "simulate">("plan");
  const [guide, setGuide] = useState<Guide>("aim");
  const [zone, setZone] = useState<ZoneKey>(DEFAULT_ZONE);
  const [benchPanel, setBenchPanel] = useState<BenchPanel | null>(null);
  const [homePreviewed, setHomePreviewed] = useState<string | null>(null);
  const [awayCounterPid, setAwayCounterPid] = useState<string | null>(null);
  const [awayCommitted, setAwayCommitted] = useState<string | null>(null);
  const [committing, setCommitting] = useState(false);
  const [commitError, setCommitError] = useState<string | null>(null);

  // ── Rally run state ───────────────────────────────────────────────────────
  const [runId, setRunId] = useState(0);
  const [doneRun, setDoneRun] = useState<number | null>(null);

  // Derived from the saved match, so a reload (offline recovery) still shows the committed swap.
  const homeCommitted: string | null = homeSnap.history.length > 14 ? (homeSnap.lineup[SWAP_SLOT] ?? null) : null;

  // ── What the simulation will use ──────────────────────────────────────────
  const swapActive = homeCommitted === "p_A" || homePreviewed === "p_A";
  const counterActive = !!awayCommitted || !!awayCounterPid;
  const lineupState = lineupStateOf(swapActive, counterActive);

  const zm = ZONE_MATCHUPS[zone];
  const receiverSlot = zm.receiverSlot as Slot;
  const receiverName =
    swapActive && receiverSlot === SWAP_SLOT
      ? HOME_PLAYER_NAMES["p_A"]!
      : (HOME_PLAYER_NAMES[homeSnap.lineup[receiverSlot]] ?? homeSnap.lineup[receiverSlot]!);

  const plan = useMemo(() => planRally(zone, lineupState, receiverName), [zone, lineupState, receiverName]);
  const rallyDone = mode === "simulate" && doneRun === runId;
  // Derived, never accumulated: replaying cannot award the point twice.
  const score = rallyDone ? scoreAfter(SCORE_BASE, plan.winner) : SCORE_BASE;

  // ── Handlers ──────────────────────────────────────────────────────────────
  const handleZoneChange = useCallback((z: ZoneKey) => {
    setZone(z); setBenchPanel(null); setGuide("choose");
  }, []);

  const handlePlayerTap = useCallback((side: "home" | "away", slot: Slot) => {
    if (mode === "simulate") return;
    setBenchPanel(openBenchPanel(side, slot));
    setGuide("choose");
  }, [mode, openBenchPanel]);

  const handlePreview = useCallback((pid: string) => {
    if (!benchPanel) return;
    if (pid) {
      // Engine check on a scratch copy; neither live match is touched.
      if (!previewSwap(benchPanel.side, pid, benchPanel.slot, benchPanel.outgoing).eligibility.eligible) return;
    }
    if (benchPanel.side === "home") setHomePreviewed(pid || null);
    else setAwayCounterPid(pid || null);
  }, [benchPanel, previewSwap]);

  const handleCommit = useCallback(async (pid: string) => {
    if (!benchPanel) return;
    if (benchPanel.side === "home") {
      if (committing) return;
      setCommitting(true); setCommitError(null);
      try {
        await commitHomeSwap(pid);
        setHomePreviewed(null); setBenchPanel(null);
      } catch (e) {
        setCommitError(e instanceof RevisionMismatchError ? "Already applied: revision mismatch." : String(e));
      } finally { setCommitting(false); }
    } else {
      try {
        commitAwaySwap(pid, benchPanel.slot, benchPanel.outgoing); // spends their sub only
        setAwayCommitted(pid); setAwayCounterPid(null); setBenchPanel(null);
      } catch (e) { setCommitError(String(e)); }
    }
  }, [benchPanel, committing, commitHomeSwap, commitAwaySwap]);

  const handleHold = useCallback(() => {
    setBenchPanel(null); setHomePreviewed(null); setAwayCounterPid(null); setGuide("choose");
  }, []);

  const handleSimulate = useCallback(() => {
    setBenchPanel(null); setMode("simulate"); setGuide("simulate"); setRunId((r) => r + 1);
  }, []);

  const handleRallyDone = useCallback(() => {
    setDoneRun(runId); setGuide("replay");
  }, [runId]);

  // Replay: restore the starting snapshot (a committed counter becomes a preview again,
  // their sub count comes back), keep every choice, run the same seed. The saved match is not touched.
  const handleReplay = useCallback(() => {
    resetAwayForReplay();
    if (awayCommitted) setAwayCounterPid(awayCommitted);
    setAwayCommitted(null); setCommitError(null); setBenchPanel(null);
    setGuide("simulate"); setRunId((r) => r + 1);
  }, [resetAwayForReplay, awayCommitted]);

  const handleChangeSetup = useCallback(() => {
    resetAwayForReplay();
    if (awayCommitted) setAwayCounterPid(awayCommitted);
    setAwayCommitted(null); setMode("plan"); setGuide("choose");
  }, [resetAwayForReplay, awayCommitted]);

  // ── Bench ghosts, read from the engine so blocked players show as blocked ──
  const homeBench = useMemo<BenchGhost[]>(() => benchGhosts(openBenchPanel("home", SWAP_SLOT), HOME_PLAYER_NAMES, homePreviewed),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [openBenchPanel, homeSnap.revision, homePreviewed]);
  const awayBench = useMemo<BenchGhost[]>(() => benchGhosts(openBenchPanel("away", SWAP_SLOT), AWAY_PLAYER_NAMES, awayCounterPid),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [openBenchPanel, awaySnap.revision, awayCounterPid]);

  if (loadStatus === "loading") {
    return <div style={{ minHeight: "100dvh", display: "grid", placeItems: "center", color: "#64748b", fontSize: 13 }}>Loading match…</div>;
  }

  const popSide = rallyDone ? plan.winner : null;
  const oursText = homeCommitted ? "swap confirmed (saved)" : homePreviewed ? "swap preview (not saved)" : "Hold";
  const theirsText = awayCommitted ? "counter committed (their sub spent)" : awayCounterPid ? "counter preview (not spent)" : "no counter";

  return (
    <div style={{ minHeight: "100dvh", display: "flex", flexDirection: "column", fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>
      <header style={{
        display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px",
        borderBottom: "1px solid #1e293b", background: "rgba(5,7,15,0.92)", minHeight: 62,
      }}>
        <div>
          <div style={{ fontWeight: 900, fontSize: 18, letterSpacing: 0.4, color: "#e9d5ff" }}>👻 Court Phantom</div>
          <div style={{ fontSize: 10.5, color: "#64748b" }}>NCAA Women's DI · simulation · fixture estimates</div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div data-testid="revision" style={{ fontSize: 10, color: "#94a3b8", background: "#111827", padding: "2px 8px", borderRadius: 20, fontFamily: "monospace" }}>
            {homeSnap.revision}
          </div>
          {rm && <div style={{ fontSize: 10, color: "#64748b", marginTop: 2 }}>reduced motion</div>}
        </div>
      </header>

      <div className="cp-layout">
        <section className="cp-courtcol" aria-label="Court">
          <div style={{ marginBottom: 8 }}><Scoreboard score={score} popSide={popSide} reducedMotion={rm} /></div>
          <DualCourtSVG
            homeSnap={homeSnap} awaySnap={awaySnap}
            homePlayerNames={HOME_PLAYER_NAMES} awayPlayerNames={AWAY_PLAYER_NAMES}
            homeTargetSlot={receiverSlot} homeGhostSlot={SWAP_SLOT} awayServingSlot={1}
            homeGhostPlayerId={homeCommitted ? null : homePreviewed}
            homeGhostName={homePreviewed ? HOME_PLAYER_NAMES[homePreviewed] : undefined}
            homeConfirmed={!!homeCommitted}
            awayGhostSlot={awayCommitted ? null : (awayCounterPid ? SWAP_SLOT : null)}
            awayGhostPlayerId={awayCommitted ? null : awayCounterPid}
            awayGhostName={awayCounterPid ? AWAY_PLAYER_NAMES[awayCounterPid] : undefined}
            awayConfirmed={!!awayCommitted}
            homeBench={homeBench} awayBench={awayBench}
            reducedMotion={rm}
            rally={mode === "simulate" ? { runId, active: true, plan } : null}
            onRallyDone={handleRallyDone}
            onPlayerTap={handlePlayerTap}
          />
        </section>

        <aside className="cp-sidecol" aria-label="Controls">
          <GuideRail guide={guide} />

          {mode === "plan" && (
            <>
              <ZoneSelector current={zone} onChange={handleZoneChange} state={lineupState} reducedMotion={rm} />
              <div data-testid="receiver-callout" style={{
                padding: "7px 10px", fontSize: 12, background: "rgba(251,146,60,0.08)",
                border: "1px solid rgba(251,146,60,0.28)", borderRadius: 8,
              }}>
                <b style={{ color: "#fb923c" }}>↗ {zm.label}</b>
                <span style={{ color: "#cbd5e1", marginLeft: 8 }}>
                  {receiverName} takes the serve{swapActive && receiverSlot === SWAP_SLOT ? " (after swap)" : ""}
                </span>
              </div>
              <OddsStrip zone={zone} state={lineupState} swapActive={swapActive} counterActive={counterActive} />
              <CallSummary ours={oursText} theirs={theirsText} />
              {commitError && <div role="alert" style={{ padding: "7px 10px", fontSize: 12, color: "#fecaca", background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 8 }}>⚠ {commitError}</div>}
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={handleHold} aria-label="Hold — keep current lineup" style={{
                  flex: 1, cursor: "pointer", fontWeight: 800, fontSize: 14, color: "#cbd5e1",
                  background: "#0a0d1d", border: "1.5px solid #334155", borderRadius: 10,
                }}>⏸ Hold</button>
                <button onClick={handleSimulate} aria-label="Simulate the serve" style={{
                  flex: 2, cursor: "pointer", fontWeight: 800, fontSize: 14, color: "#fff", border: "none", borderRadius: 10,
                  background: "linear-gradient(135deg,#6d28d9,#0ea5e9)",
                }}>▶ Simulate serve</button>
              </div>
            </>
          )}

          {mode === "simulate" && (
            <>
              <RallyCard plan={plan} running={true} done={rallyDone} reducedMotion={rm}
                onReplay={handleReplay} onChange={handleChangeSetup} />
              {rallyDone && <CompareStrip zone={zone} state={lineupState} />}
              <CallSummary ours={oursText} theirs={theirsText} />
            </>
          )}

          <div style={{ fontSize: 10.5, color: "#475569", textAlign: "center", padding: "0 6px" }}>
            Estimates are fixture values · simulation only · not a full NCAA rules engine
          </div>
        </aside>
      </div>

      {benchPanel && (
        <>
          <div className="cp-scrim" onClick={() => setBenchPanel(null)} />
          <BenchPanelSheet
            panel={benchPanel}
            playerNames={benchPanel.side === "home" ? HOME_PLAYER_NAMES : AWAY_PLAYER_NAMES}
            side={benchPanel.side}
            baseOdds={benchPanel.side === "home" ? oddsFor(zone, "base") : 1 - oddsFor(zone, "base")}
            oddsWithPlayer={(pid) =>
              benchPanel.side === "home"
                ? (pid === "p_A" ? oddsFor(zone, "withA") : oddsFor(zone, "base"))
                : (pid === "o_PASS" ? 1 - oddsFor(zone, swapActive ? "countered" : "heldCountered") : 1 - oddsFor(zone, "base"))
            }
            oddsCountered={benchPanel.side === "home"
              ? (pid) => (pid === "p_A" ? oddsFor(zone, "countered") : oddsFor(zone, "heldCountered"))
              : undefined}
            onClose={() => setBenchPanel(null)}
            onPreview={handlePreview}
            onCommit={handleCommit}
            previewedPid={benchPanel.side === "home" ? homePreviewed : awayCounterPid}
            committedPid={benchPanel.side === "home" ? homeCommitted : awayCommitted}
            committing={committing}
            reducedMotion={rm}
            confirmLabel={benchPanel.side === "away" ? "Commit counter-sub" : undefined}
          />
        </>
      )}

      <ConfirmToast
        result={confirmedHomeSwap}
        playerName={homeCommitted ? (HOME_PLAYER_NAMES[homeCommitted] ?? homeCommitted) : ""}
        reducedMotion={rm}
      />
    </div>
  );
}

/** Bench strip entries from the engine's slot-specific eligibility. Players already on court are not on the bench. */
function benchGhosts(panel: BenchPanel, names: Record<string, string>, previewed: string | null): BenchGhost[] {
  return panel.results
    .filter((r): r is Extract<typeof r, { action: "swap" }> => r.action === "swap")
    .filter((r) => r.reason !== "barred")
    .map((r) => ({ id: r.player_id, name: names[r.player_id] ?? r.player_id, blocked: !r.eligible, previewed: previewed === r.player_id }));
}
