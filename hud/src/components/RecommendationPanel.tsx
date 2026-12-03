/**
 * Court Phantom — RecommendationPanel
 *
 * Displays:
 *   - Hold card (always first, contract §Hold exactly once)
 *   - Per-candidate swap cards: legal (A preview) and blocked (B blocked)
 *   - Win-probability delta bar for legal moves
 *   - Cap-cost banner for sub-15 legal entries
 *   - Block reason badge for ineligible candidates
 *   - Confirm button (legal selected only); Preview is read-only until confirm
 *
 * Respects prefers-reduced-motion via prop.
 */

import React from "react";
import type { ResultSetEntry, EligibilityResult } from "../engine/types";
import type { PlayerProjection } from "../engine/types";

export interface RecommendationPanelProps {
  resultSet: ResultSetEntry[];
  playerNames: Record<string, string>;
  projections: PlayerProjection[];
  winProbabilityBase: number;
  substitutionCount: number;
  substitutionCap: number;
  /** Currently selected swap player id, or null */
  selectedPlayerId: string | null;
  onSelect: (playerId: string | null) => void;
  onConfirm: (playerId: string) => void | Promise<void>;
  confirmedPlayerId: string | null;
  reducedMotion: boolean;
  currentRevision: string;
  confirming?: boolean;
}

const REASON_LABELS: Record<string, string> = {
  wrong_slot_reentry:           "Wrong slot re-entry",
  cap_exceeded:                 "Cap reached",
  barred:                       "On court / barred",
  libero_conflict:              "Libero conflict",
  consecutive_request_pending:  "Request pending",
  invalid_timing:               "Closed window",
  invalid_player:               "Invalid player",
};

export const RecommendationPanel: React.FC<RecommendationPanelProps> = ({
  resultSet,
  playerNames,
  projections,
  winProbabilityBase,
  substitutionCount,
  substitutionCap,
  selectedPlayerId,
  onSelect,
  onConfirm,
  confirmedPlayerId,
  reducedMotion,
  currentRevision,
  confirming = false,
}) => {
  const hold = resultSet.find((r) => r.action === "hold");
  const swapResults = resultSet.filter(
    (r): r is EligibilityResult => r.action === "swap"
  );

  const projMap = new Map(projections.map((p) => [p.player_id, p]));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "0 4px" }}>

      {/* Sub counter */}
      <div style={styles.counter}>
        <span style={{ color: "#94a3b8", fontSize: 12 }}>Subs used</span>
        <span style={{ color: substitutionCount >= substitutionCap ? "#ef4444" : "#e2e8f0", fontWeight: 700, fontSize: 14 }}>
          {substitutionCount} / {substitutionCap}
        </span>
      </div>

      {/* Hold card */}
      {hold && (
        <div style={styles.holdCard}>
          <span style={{ fontSize: 18 }}>⏸</span>
          <div>
            <div style={{ fontWeight: 700, color: "#e2e8f0", fontSize: 13 }}>Hold</div>
            <div style={{ color: "#94a3b8", fontSize: 11 }}>No substitution — maintain current lineup</div>
          </div>
        </div>
      )}

      {/* Swap candidate cards */}
      {swapResults.map((result) => {
        const pid = result.player_id;
        const name = playerNames[pid] ?? pid;
        const proj = projMap.get(pid);
        const isLegal = result.eligible;
        const isSelected = selectedPlayerId === pid;
        const isConfirmed = confirmedPlayerId === pid;
        const delta = isLegal && proj ? proj.win_probability_with - winProbabilityBase : null;

        return (
          <div
            key={pid}
            onClick={() => isLegal && !isConfirmed ? onSelect(isSelected ? null : pid) : undefined}
            style={{
              ...styles.card,
              borderColor: isConfirmed
                ? "#22c55e"
                : isSelected
                  ? "#6366f1"
                  : isLegal
                    ? "#334155"
                    : "#1e293b",
              background: isConfirmed
                ? "rgba(34,197,94,0.08)"
                : isSelected
                  ? "rgba(99,102,241,0.12)"
                  : isLegal
                    ? "#1e293b"
                    : "#0f172a",
              cursor: isLegal && !isConfirmed ? "pointer" : "default",
              opacity: isLegal ? 1 : 0.65,
              transition: reducedMotion ? "none" : "border-color 0.2s, background 0.2s",
            }}
            role={isLegal && !isConfirmed ? "button" : undefined}
            tabIndex={isLegal && !isConfirmed ? 0 : undefined}
            aria-pressed={isSelected}
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === " ") && isLegal && !isConfirmed) {
                onSelect(isSelected ? null : pid);
              }
            }}
          >
            {/* Player name + status */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <span style={{ fontWeight: 700, fontSize: 14, color: isLegal ? "#e2e8f0" : "#64748b" }}>
                {name}
              </span>
              {isConfirmed && (
                <span style={styles.badgeGreen}>✓ Confirmed</span>
              )}
              {!isConfirmed && isLegal && (
                <span style={styles.badgeBlue}>{isSelected ? "Selected" : "Available"}</span>
              )}
              {!isLegal && (
                <span style={styles.badgeRed}>{REASON_LABELS[result.reason] ?? result.reason}</span>
              )}
            </div>

            {/* Win probability delta bar */}
            {isLegal && delta !== null && (
              <WinProbBar
                base={winProbabilityBase}
                withPlayer={proj!.win_probability_with}
                reducedMotion={reducedMotion}
              />
            )}

            {/* Cap cost banner */}
            {isLegal && result.cap_cost_note && (
              <div style={styles.capBanner}>
                ⚠ {result.cap_cost_note}
              </div>
            )}

            {/* Rotation cost note */}
            {isLegal && proj?.rotation_cost_note && !result.cap_cost_note && (
              <div style={{ ...styles.capBanner, borderColor: "#7c3aed", color: "#c4b5fd" }}>
                ↻ {proj.rotation_cost_note}
              </div>
            )}

            {/* Sub count preview */}
            {isLegal && (
              <div style={{ marginTop: 6, fontSize: 11, color: "#64748b" }}>
                After this sub: {result.sub_count_after} used, {result.subs_remaining_after} remaining
              </div>
            )}

            {/* Confirm button */}
            {isSelected && !isConfirmed && (
              <button
                style={{
                  ...styles.confirmButton,
                  opacity: confirming ? 0.6 : 1,
                  cursor: confirming ? "wait" : "pointer",
                }}
                disabled={confirming}
                onClick={(e) => {
                  e.stopPropagation();
                  void onConfirm(pid);
                }}
                aria-label={`Confirm substitution: ${name} enters slot ${result.swap.slot}`}
              >
                {confirming ? "Saving…" : "Confirm substitution"}
              </button>
            )}

            {/* Revision label */}
            {isSelected && !isConfirmed && (
              <div style={{ fontSize: 10, color: "#334155", marginTop: 4 }}>
                revision: {currentRevision}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

// ---------------------------------------------------------------------------
// WinProbBar
// ---------------------------------------------------------------------------

interface WinProbBarProps {
  base: number;
  withPlayer: number;
  reducedMotion: boolean;
}

const WinProbBar: React.FC<WinProbBarProps> = ({ base, withPlayer, reducedMotion }) => {
  const delta = withPlayer - base;
  const pct = Math.round(withPlayer * 100);
  const basePct = Math.round(base * 100);
  const isPositive = delta > 0;

  return (
    <div style={{ marginBottom: 6 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#94a3b8", marginBottom: 3 }}>
        <span>Win probability</span>
        <span style={{ color: isPositive ? "#22c55e" : "#ef4444", fontWeight: 700 }}>
          {pct}% ({isPositive ? "+" : ""}{Math.round(delta * 100)}pp)
        </span>
      </div>
      <div style={{ position: "relative", height: 6, background: "#0f172a", borderRadius: 3, overflow: "hidden" }}>
        {/* Base bar */}
        <div style={{
          position: "absolute", left: 0, top: 0,
          width: `${basePct}%`, height: "100%",
          background: "#334155",
          transition: reducedMotion ? "none" : "width 0.4s ease",
        }} />
        {/* Delta bar */}
        <div style={{
          position: "absolute", left: `${basePct}%`, top: 0,
          width: `${Math.abs(Math.round(delta * 100))}%`, height: "100%",
          background: isPositive ? "#22c55e" : "#ef4444",
          transition: reducedMotion ? "none" : "width 0.5s ease 0.1s",
        }} />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "#475569", marginTop: 2 }}>
        <span>base {basePct}%</span>
        <span style={{ fontStyle: "italic", color: "#334155" }}>fixture projection</span>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles: Record<string, React.CSSProperties> = {
  counter: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "6px 10px",
    background: "#0f172a",
    borderRadius: 6,
    border: "1px solid #1e293b",
  },
  holdCard: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "10px 12px",
    background: "#0f172a",
    border: "1px solid #1e293b",
    borderRadius: 8,
  },
  card: {
    padding: "12px 14px",
    border: "1.5px solid",
    borderRadius: 10,
    userSelect: "none",
  },
  badgeGreen: {
    fontSize: 10, fontWeight: 700, color: "#22c55e",
    background: "rgba(34,197,94,0.12)",
    padding: "2px 7px", borderRadius: 20,
    border: "1px solid rgba(34,197,94,0.3)",
  },
  badgeBlue: {
    fontSize: 10, fontWeight: 700, color: "#818cf8",
    background: "rgba(99,102,241,0.12)",
    padding: "2px 7px", borderRadius: 20,
    border: "1px solid rgba(99,102,241,0.3)",
  },
  badgeRed: {
    fontSize: 10, fontWeight: 700, color: "#f87171",
    background: "rgba(239,68,68,0.1)",
    padding: "2px 7px", borderRadius: 20,
    border: "1px solid rgba(239,68,68,0.3)",
  },
  capBanner: {
    marginTop: 8, padding: "6px 8px",
    background: "rgba(234,179,8,0.08)",
    border: "1px solid rgba(234,179,8,0.3)",
    borderRadius: 6, fontSize: 11,
    color: "#fde047", lineHeight: 1.4,
  },
  confirmButton: {
    marginTop: 10, width: "100%", padding: "9px 0",
    background: "linear-gradient(135deg, #4f46e5, #7c3aed)",
    border: "none", borderRadius: 8,
    color: "#fff", fontWeight: 700, fontSize: 13,
    cursor: "pointer", letterSpacing: 0.3,
  },
};
