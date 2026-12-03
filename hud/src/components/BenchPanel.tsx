/**
 * Court Phantom — BenchPanel
 *
 * Bottom sheet showing eligible replacements for the tapped slot on either team.
 * Displays:
 *   - Team + slot header
 *   - Hold option
 *   - Each bench candidate: eligible (green) or blocked (red with plain reason)
 *   - For eligible: projected odds change, cap-cost note, Preview / Confirm buttons
 *   - For opponent eligible: Preview counter / Commit counter buttons
 *   - Blocked: one-line plain-language explanation
 *
 * Preview is always pure — it calls onPreview(pid) which never mutates state.
 * Confirm calls onCommit(pid) which is async for home, sync for away.
 */

import React from "react";
import type { EligibilityResult } from "../engine/types";
import type { BenchPanel as BenchPanelData } from "../engine/dualMatch";

const REASON_PLAIN: Record<string, string> = {
  wrong_slot_reentry:          "Already played a different slot this set — can't re-enter here.",
  cap_exceeded:                "No subs left for this team.",
  barred:                      "Currently on court.",
  libero_conflict:             "Libero rule blocks this move.",
  consecutive_request_pending: "Must wait for the next rally.",
  invalid_timing:              "Substitution window is closed.",
  invalid_player:              "Not on the roster.",
};

interface OddsBarProps {
  base: number;
  after: number;
  reducedMotion: boolean;
  label?: string;
}
function OddsBar({ base, after, reducedMotion, label }: OddsBarProps) {
  const delta = after - base;
  const basePct = Math.round(base * 100);
  const afterPct = Math.round(after * 100);
  const isPos = delta > 0;
  return (
    <div style={{ marginBottom: 6 }}>
      <div style={{ display:"flex", justifyContent:"space-between", fontSize:11, color:"#94a3b8", marginBottom:2 }}>
        <span>{label ?? "Side-out estimate"}</span>
        <span style={{ color: isPos ? "#22c55e" : delta < 0 ? "#ef4444" : "#94a3b8", fontWeight:700 }}>
          {afterPct}% ({isPos?"+":""}{Math.round(delta*100)}pp)
        </span>
      </div>
      <div style={{ position:"relative", height:5, background:"#0f172a", borderRadius:3, overflow:"hidden" }}>
        <div style={{ position:"absolute", left:0, top:0, width:`${basePct}%`, height:"100%",
          background:"#334155", transition: reducedMotion ? "none" : "width .4s ease" }} />
        <div style={{ position:"absolute", left:`${Math.min(basePct,afterPct)}%`, top:0,
          width:`${Math.abs(Math.round(delta*100))}%`, height:"100%",
          background: isPos ? "#22c55e" : "#ef4444",
          transition: reducedMotion ? "none" : "width .5s ease .1s" }} />
      </div>
      <div style={{ fontSize:10, color:"#475569", marginTop:2 }}>
        estimate — fixture projection
      </div>
    </div>
  );
}

export interface BenchPanelProps {
  panel: BenchPanelData;
  playerNames: Record<string, string>;
  side: "home" | "away";
  baseOdds: number;
  oddsWithPlayer: (pid: string) => number;
  oddsCountered?: (pid: string) => number;
  onClose: () => void;
  onPreview: (pid: string) => void;
  onCommit: (pid: string) => void;
  previewedPid: string | null;
  committedPid: string | null;
  committing: boolean;
  reducedMotion: boolean;
  confirmLabel?: string;
}

export const BenchPanelSheet: React.FC<BenchPanelProps> = ({
  panel, playerNames, side,
  baseOdds, oddsWithPlayer, oddsCountered,
  onClose, onPreview, onCommit,
  previewedPid, committedPid, committing,
  reducedMotion,
  confirmLabel,
}) => {
  const swaps = panel.results.filter((r): r is EligibilityResult => r.action === "swap");
  const hold  = panel.results.find((r) => r.action === "hold");
  const outgoingName = playerNames[panel.outgoing] ?? panel.outgoing;

  const teamLabel = side === "home" ? "Your team" : "Opponent";
  const slotLabel = `Slot ${panel.slot}`;

  return (
    <div className="cp-sheet" style={S.sheet} role="dialog" aria-label={`${teamLabel} bench panel`}>
      {/* Header */}
      <div style={S.sheetHeader}>
        <div>
          <div style={{ fontSize:13, fontWeight:700, color:"#e2e8f0" }}>
            {teamLabel} · {slotLabel}
          </div>
          <div style={{ fontSize:11, color:"#64748b", marginTop:2 }}>
            {outgoingName} is on court · tap a replacement or Hold
          </div>
        </div>
        <button onClick={onClose} style={S.closeBtn} aria-label="Close">✕</button>
      </div>

      {/* Hold option */}
      {hold && (
        <div style={S.holdRow}>
          <span style={{ fontSize:16 }}>⏸</span>
          <div>
            <div style={{ fontWeight:700, fontSize:12, color:"#e2e8f0" }}>Hold</div>
            <div style={{ fontSize:11, color:"#94a3b8" }}>Keep the current lineup</div>
          </div>
        </div>
      )}

      {/* Candidates */}
      {swaps.map((r) => {
        const pid = r.player_id;
        const name = playerNames[pid] ?? pid;
        const isPreviewed = previewedPid === pid;
        const isCommitted = committedPid === pid;
        const eligible = r.eligible;
        const after = eligible ? oddsWithPlayer(pid) : baseOdds;
        const countered = oddsCountered ? oddsCountered(pid) : undefined;

        return (
          <div key={pid} style={{
            ...S.candidateCard,
            borderColor: isCommitted ? "#22c55e" : isPreviewed ? "#6366f1" : eligible ? "#334155" : "#1e293b",
            background: isCommitted ? "rgba(34,197,94,0.07)" : isPreviewed ? "rgba(99,102,241,0.1)" : eligible ? "#1e293b" : "#0f172a",
            opacity: eligible ? 1 : 0.7,
            transition: reducedMotion ? "none" : "border-color .2s, background .2s",
          }}>
            {/* Name + status */}
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:6 }}>
              <span style={{ fontWeight:700, fontSize:13, color: eligible ? "#e2e8f0" : "#64748b" }}>
                {name}
              </span>
              {isCommitted && <span style={S.badgeGreen}>✓ {side==="away"?"Committed":"Confirmed"}</span>}
              {!isCommitted && eligible && <span style={S.badgeBlue}>{isPreviewed?"Previewed":"Available"}</span>}
              {!eligible && <span style={S.badgeRed}>Blocked</span>}
            </div>

            {/* Blocked reason */}
            {!eligible && (
              <div style={{ fontSize:11, color:"#94a3b8", marginBottom:4 }}>
                {REASON_PLAIN[r.reason] ?? r.reason}
              </div>
            )}

            {/* Odds bar */}
            {eligible && (
              <OddsBar base={baseOdds} after={after}
                reducedMotion={reducedMotion}
                label={side==="home" ? "Our side-out" : "Their side-out"} />
            )}

            {/* Countered odds note */}
            {eligible && countered !== undefined && (
              <div style={{ fontSize:11, color:"#f97316", marginBottom:6 }}>
                If they counter: {Math.round(countered * 100)}% side-out
                ({countered > after ? "+" : ""}{Math.round((countered - after)*100)}pp)
              </div>
            )}

            {/* Cap cost */}
            {eligible && r.cap_cost_note && (
              <div style={S.capBanner}>⚠ Last sub of the set.</div>
            )}

            {/* Sub count preview */}
            {eligible && !isCommitted && (
              <div style={{ fontSize:10, color:"#64748b", marginBottom:6 }}>
                After this sub: {r.sub_count_after} used · {r.subs_remaining_after} remaining
              </div>
            )}

            {/* Action buttons */}
            {eligible && !isCommitted && (
              <div style={{ display:"flex", gap:8 }}>
                <button
                  style={{ ...S.btnSecondary, flex:1,
                    background: isPreviewed ? "rgba(99,102,241,0.2)" : "transparent" }}
                  onClick={() => onPreview(isPreviewed ? "" : pid)}>
                  {isPreviewed ? "Clear preview" : "Preview"}
                </button>
                <button
                  style={{ ...S.btnPrimary, flex:1,
                    opacity: committing ? 0.6 : 1,
                    cursor: committing ? "wait" : "pointer" }}
                  disabled={committing}
                  onClick={() => onCommit(pid)}>
                  {committing ? "Saving…" : (confirmLabel ?? (side==="away" ? "Commit counter" : "Confirm sub"))}
                </button>
              </div>
            )}
          </div>
        );
      })}

      {swaps.length === 0 && (
        <div style={{ padding:16, color:"#475569", fontSize:12, textAlign:"center" }}>
          No bench players available for this slot.
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const S: Record<string, React.CSSProperties> = {
  // Position, size and the tablet docking live in index.css (.cp-sheet).
  sheet: {
    overflowY:"auto",
    background:"#0b1020", borderTop:"1.5px solid #1e293b",
    padding:"16px 14px 32px",
    zIndex:50,
    boxShadow:"0 -8px 32px rgba(0,0,0,0.6)",
  },
  sheetHeader: {
    display:"flex", justifyContent:"space-between", alignItems:"flex-start",
    marginBottom:12,
  },
  closeBtn: {
    background:"none", border:"none", color:"#64748b",
    fontSize:18, cursor:"pointer", padding:"0 4px", lineHeight:1,
  },
  holdRow: {
    display:"flex", alignItems:"center", gap:10,
    padding:"10px 12px", marginBottom:8,
    background:"#0a0f1e", border:"1px solid #1e293b", borderRadius:8,
  },
  candidateCard: {
    padding:"12px 12px", border:"1.5px solid",
    borderRadius:10, marginBottom:8, userSelect:"none",
  },
  badgeGreen: {
    fontSize:10, fontWeight:700, color:"#22c55e",
    background:"rgba(34,197,94,0.1)", padding:"2px 7px",
    borderRadius:20, border:"1px solid rgba(34,197,94,0.3)",
  },
  badgeBlue: {
    fontSize:10, fontWeight:700, color:"#818cf8",
    background:"rgba(99,102,241,0.1)", padding:"2px 7px",
    borderRadius:20, border:"1px solid rgba(99,102,241,0.3)",
  },
  badgeRed: {
    fontSize:10, fontWeight:700, color:"#f87171",
    background:"rgba(239,68,68,0.08)", padding:"2px 7px",
    borderRadius:20, border:"1px solid rgba(239,68,68,0.3)",
  },
  capBanner: {
    padding:"5px 8px", marginBottom:8,
    background:"rgba(234,179,8,0.07)",
    border:"1px solid rgba(234,179,8,0.3)",
    borderRadius:6, fontSize:11, color:"#fde047",
  },
  btnPrimary: {
    padding:"8px 0",
    background:"linear-gradient(135deg,#4f46e5,#7c3aed)",
    border:"none", borderRadius:7,
    color:"#fff", fontWeight:700, fontSize:12, cursor:"pointer",
  },
  btnSecondary: {
    padding:"8px 0",
    border:"1px solid #334155",
    borderRadius:7, color:"#94a3b8",
    fontWeight:600, fontSize:12, cursor:"pointer",
  },
};
