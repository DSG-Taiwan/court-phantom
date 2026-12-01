/**
 * Court Phantom — App
 *
 * Single-screen seeded tablet coach view.
 *
 * Layout (portrait tablet):
 *   Header — title, profile badge, revision
 *   ServeTargetBanner
 *   CourtSVG — six-zone court, ghost preview, phantom trail
 *   RecommendationPanel — Hold, Passer A (legal), Passer B (blocked)
 *   ConfirmToast
 *
 * Contract invariants upheld here:
 *   - Preview (selecting a card) never calls confirmSwap — it only sets local UI state.
 *   - confirmSwap is called once, from the Confirm button inside RecommendationPanel.
 *   - Hold is never selectable (the engine always emits it; we only display it).
 *   - Timing and consecutive-request banners would disable confirm; fixture seeds both false.
 */

import React, { useState, useCallback } from "react";
import { CourtSVG } from "./components/Court";
import { RecommendationPanel } from "./components/RecommendationPanel";
import { ServeTargetBanner } from "./components/ServeTargetBanner";
import { ConfirmToast } from "./components/ConfirmToast";
import { useMatchState } from "./hooks/useMatchState";
import {
  PLAYER_NAMES,
  PLAYER_PROJECTIONS,
  SERVE_TARGET,
} from "./engine/fixture";
import { RevisionMismatchError } from "./engine/matchState";

// Detect reduced motion once — stable across the session.
const prefersReducedMotion =
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function App() {
  const { snapshot, resultSet, confirmedSwap, confirmSwap } = useMatchState();

  // Local UI state — selecting a candidate for preview. Never touches match state.
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [confirmedPlayerId, setConfirmedPlayerId] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const handleSelect = useCallback((pid: string | null) => {
    if (confirmedPlayerId) return; // lock selection after confirm
    setSelectedPlayerId(pid);
    setConfirmError(null);
  }, [confirmedPlayerId]);

  const handleConfirm = useCallback((pid: string) => {
    try {
      confirmSwap(snapshot.revision, pid);
      setConfirmedPlayerId(pid);
      setSelectedPlayerId(null);
      setConfirmError(null);
    } catch (err) {
      if (err instanceof RevisionMismatchError) {
        setConfirmError("Stale revision — this substitution was already applied.");
      } else {
        setConfirmError(String(err));
      }
    }
  }, [confirmSwap, snapshot.revision]);

  // Ghost: show the selected player hovering over the target slot as a preview.
  // This is purely visual; the lineup in matchState is unchanged until confirm.
  const ghostPlayerId = selectedPlayerId ?? null;

  // Show trail only when a player is selected and unconfirmed.
  const showTrail = !!selectedPlayerId && !confirmedPlayerId;

  return (
    <div style={styles.root}>
      {/* Header */}
      <header style={styles.header}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 22 }}>👻</span>
          <div>
            <div style={{ fontWeight: 800, fontSize: 17, color: "#e2e8f0", letterSpacing: 0.3 }}>
              Court Phantom
            </div>
            <div style={{ fontSize: 10, color: "#475569", letterSpacing: 0.5 }}>
              NCAA Women's DI · Regular Season
            </div>
          </div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={styles.revBadge}>{snapshot.revision}</div>
          {prefersReducedMotion && (
            <div style={{ fontSize: 9, color: "#475569", marginTop: 2 }}>reduced motion</div>
          )}
        </div>
      </header>

      <main style={styles.main}>
        {/* Serve target */}
        <ServeTargetBanner
          description={SERVE_TARGET.description}
          targetZone={SERVE_TARGET.targetZone}
        />

        {/* Court */}
        <div style={{ marginTop: 10 }}>
          <CourtSVG
            lineup={snapshot.lineup}
            playerNames={PLAYER_NAMES}
            targetSlot={snapshot.targetSlot as 1|2|3|4|5|6}
            ghostPlayerId={confirmedPlayerId ? null : ghostPlayerId}
            serveTargetZone="right-back"
            servingSlot={1}
            showTrail={showTrail}
            reducedMotion={prefersReducedMotion}
            confirmed={!!confirmedPlayerId}
          />
        </div>

        {/* Error banner */}
        {confirmError && (
          <div style={styles.errorBanner} role="alert">
            ⚠ {confirmError}
          </div>
        )}

        {/* Recommendations */}
        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 11, color: "#475569", marginBottom: 6, letterSpacing: 0.5, textTransform: "uppercase" }}>
            Substitution options — slot {snapshot.targetSlot}
          </div>
          <RecommendationPanel
            resultSet={resultSet}
            playerNames={PLAYER_NAMES}
            projections={PLAYER_PROJECTIONS}
            winProbabilityBase={0.54}
            substitutionCount={snapshot.substitutionCount}
            substitutionCap={snapshot.substitutionCap}
            selectedPlayerId={selectedPlayerId}
            onSelect={handleSelect}
            onConfirm={handleConfirm}
            confirmedPlayerId={confirmedPlayerId}
            reducedMotion={prefersReducedMotion}
            currentRevision={snapshot.revision}
          />
        </div>

        {/* Footer note */}
        <div style={styles.footer}>
          Projections are fixture values · simulation only · not a full NCAA rules engine
        </div>
      </main>

      <ConfirmToast
        result={confirmedSwap}
        playerName={confirmedPlayerId ? (PLAYER_NAMES[confirmedPlayerId] ?? confirmedPlayerId) : ""}
        reducedMotion={prefersReducedMotion}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles: Record<string, React.CSSProperties> = {
  root: {
    minHeight: "100dvh",
    background: "#0f172a",
    color: "#e2e8f0",
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    display: "flex",
    flexDirection: "column",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "14px 16px 10px",
    borderBottom: "1px solid #1e293b",
    background: "#0a0f1e",
    flexShrink: 0,
  },
  revBadge: {
    fontSize: 10, fontWeight: 600,
    color: "#64748b", background: "#1e293b",
    padding: "2px 8px", borderRadius: 20,
    fontFamily: "monospace",
  },
  main: {
    flex: 1,
    padding: "12px 14px 20px",
    maxWidth: 480,
    width: "100%",
    margin: "0 auto",
    boxSizing: "border-box",
  },
  errorBanner: {
    marginTop: 8,
    padding: "8px 12px",
    background: "rgba(239,68,68,0.1)",
    border: "1px solid rgba(239,68,68,0.3)",
    borderRadius: 8,
    color: "#fca5a5",
    fontSize: 12,
  },
  footer: {
    marginTop: 20,
    textAlign: "center",
    fontSize: 10,
    color: "#1e3a5f",
    padding: "0 10px",
  },
};
