/**
 * Court Phantom — bench sheet for one tapped slot, either team.
 *
 * Each eligible player is a SUB CARD that leads with what changes in the next rally, then
 * what the sub gives up. Blocked players keep their plain-language reason.
 * Our side: Preview and Confirm. Midnight Mob's side is read-only: Mob decides its own subs.
 */
import type { EligibilityResult } from "../engine/types";
import type { BenchPanel as BenchPanelData } from "../engine/dualMatch";
import type { SubCard } from "../engine/bench";
import type { Side } from "../engine/roster";
import { BENCH_INFO } from "../engine/roster";

const REASON_PLAIN: Record<string, string> = {
  wrong_slot_reentry:          "Already played a different slot this set, so can't re-enter here.",
  cap_exceeded:                "No subs left for this team.",
  barred:                      "Already on court.",
  libero_conflict:             "Libero rule blocks this move.",
  consecutive_request_pending: "Must wait for the next rally.",
  invalid_timing:              "Substitution window is closed.",
  invalid_player:              "Not on the roster.",
};

export interface BenchPanelProps {
  panel: BenchPanelData;
  names: Record<string, string>;
  side: Side;
  teamName: string;
  /** Sub card for each eligible candidate. */
  cards: Record<string, SubCard | undefined>;
  /** Midnight Mob's own planned sub, highlighted in its panel. */
  mobPlanPid?: string | null;
  onClose: () => void;
  onPreview: (pid: string) => void;
  onCommit: (pid: string) => void;
  previewedPid: string | null;
  committedPid: string | null;
  committing: boolean;
  reducedMotion: boolean;
}

const pct = (n: number) => `${Math.round(n * 100)}%`;

export function BenchPanelSheet({
  panel, names, side, teamName, cards, mobPlanPid, onClose, onPreview, onCommit,
  previewedPid, committedPid, committing, reducedMotion,
}: BenchPanelProps) {
  const swaps = panel.results.filter((r): r is EligibilityResult => r.action === "swap");
  const mine = side === "home";
  const outName = names[panel.outgoing] ?? panel.outgoing;

  return (
    <div className="cp-sheet" style={S.sheet} role="dialog" aria-label={`${teamName} bench`}>
      <div style={S.head}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 800, color: "#e2e8f0" }}>{teamName} · slot {panel.slot}</div>
          <div style={{ fontSize: 11.5, color: "#94a3b8", marginTop: 2 }}>
            {outName} is on court.{mine ? " Hold, or pick a replacement." : " Midnight Mob picks its own subs between rallies."}
          </div>
        </div>
        <button onClick={onClose} style={S.close} aria-label="Close">✕</button>
      </div>

      <div style={S.hold}>
        <span style={{ fontSize: 16 }}>⏸</span>
        <div><b style={{ fontSize: 12.5 }}>Hold</b><div style={{ fontSize: 11, color: "#94a3b8" }}>Keep {outName} in slot {panel.slot}.</div></div>
      </div>

      {swaps.map((r) => {
        const pid = r.player_id;
        const info = BENCH_INFO[pid];
        const card = cards[pid];
        const previewed = previewedPid === pid, committed = committedPid === pid;
        const isPlan = mobPlanPid === pid;
        return (
          <div key={`${pid}-${r.swap.slot}`} data-testid={`subcard-${pid}`} data-eligible={r.eligible} style={{
            ...S.card, opacity: r.eligible ? 1 : 0.78,
            borderColor: committed ? "#22c55e" : previewed || isPlan ? "#818cf8" : r.eligible ? "#334155" : "#1e293b",
            background: committed ? "rgba(34,197,94,0.07)" : previewed || isPlan ? "rgba(99,102,241,0.10)" : r.eligible ? "#101728" : "#0a0f1e",
            transition: reducedMotion ? "none" : "border-color .2s, background .2s",
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
              <div>
                <span style={{ fontWeight: 800, fontSize: 14, color: r.eligible ? "#f1f5f9" : "#94a3b8" }}>{names[pid] ?? pid}</span>
                {info && <span style={{ fontSize: 11.5, color: "#a5b4fc", marginLeft: 8 }}>{info.title}</span>}
              </div>
              {committed ? <span style={S.green}>✓ Confirmed</span>
                : isPlan ? <span style={S.violet}>Mob's plan</span>
                : r.eligible ? <span style={S.violet}>{previewed ? "Previewed" : "Available"}</span>
                : <span style={S.red}>Blocked</span>}
            </div>

            {!r.eligible && (
              <div style={{ fontSize: 12, color: "#cbd5e1", marginTop: 6 }}>{REASON_PLAIN[r.reason] ?? r.reason}</div>
            )}

            {r.eligible && card && (
              <>
                <div style={S.label}>Next rally</div>
                <div data-testid="subcard-next" style={{ fontSize: 13, fontWeight: 700, color: card.helps ? "#bbf7d0" : "#cbd5e1", lineHeight: 1.35 }}>
                  {card.nextRally}
                </div>
                <div style={{ fontSize: 11.5, color: "#94a3b8", marginTop: 3 }}>
                  {mine ? "Our" : "Their"} chance to win it: {pct(card.before)} → <b style={{ color: card.after >= card.before ? "#86efac" : "#fca5a5" }}>{pct(card.after)}</b> · estimate
                </div>
                <div style={S.label}>{mine ? "You give up" : "They give up"}</div>
                <div data-testid="subcard-giveup" style={{ fontSize: 12.5, color: "#fde68a", lineHeight: 1.35 }}>{card.giveUp}</div>
              </>
            )}

            {r.eligible && mine && !committed && (
              <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                <button style={{ ...S.secondary, flex: 1, background: previewed ? "rgba(99,102,241,0.2)" : "transparent" }}
                  onClick={() => onPreview(previewed ? "" : pid)}>{previewed ? "Clear preview" : "Preview"}</button>
                <button style={{ ...S.primary, flex: 1, opacity: committing ? 0.6 : 1 }} disabled={committing} onClick={() => onCommit(pid)}>
                  {committing ? "Saving…" : "Confirm sub"}
                </button>
              </div>
            )}
          </div>
        );
      })}

      {swaps.length === 0 && <div style={{ padding: 14, color: "#64748b", fontSize: 12.5, textAlign: "center" }}>No bench player is built for this slot.</div>}
    </div>
  );
}

const S: Record<string, React.CSSProperties> = {
  sheet: { overflowY: "auto", background: "#0b1020", borderTop: "1.5px solid #1e293b", padding: "16px 14px 32px", zIndex: 50, boxShadow: "0 -8px 32px rgba(0,0,0,0.6)" },
  head: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 },
  close: { background: "none", border: "none", color: "#94a3b8", fontSize: 18, cursor: "pointer", padding: "0 6px", lineHeight: 1 },
  hold: { display: "flex", alignItems: "center", gap: 10, padding: "9px 12px", marginBottom: 8, background: "#070a16", border: "1px solid #1e293b", borderRadius: 8 },
  card: { padding: "12px", border: "1.5px solid", borderRadius: 10, marginBottom: 8 },
  label: { fontSize: 10, fontWeight: 800, letterSpacing: 1.2, textTransform: "uppercase", color: "#64748b", margin: "9px 0 2px" },
  green: { fontSize: 10, fontWeight: 700, color: "#22c55e", background: "rgba(34,197,94,0.1)", padding: "2px 7px", borderRadius: 20, border: "1px solid rgba(34,197,94,0.3)" },
  violet: { fontSize: 10, fontWeight: 700, color: "#a5b4fc", background: "rgba(99,102,241,0.1)", padding: "2px 7px", borderRadius: 20, border: "1px solid rgba(99,102,241,0.3)" },
  red: { fontSize: 10, fontWeight: 700, color: "#f87171", background: "rgba(239,68,68,0.08)", padding: "2px 7px", borderRadius: 20, border: "1px solid rgba(239,68,68,0.3)" },
  primary: { padding: "9px 0", background: "linear-gradient(135deg,#4f46e5,#7c3aed)", border: "none", borderRadius: 8, color: "#fff", fontWeight: 800, fontSize: 12.5, cursor: "pointer" },
  secondary: { padding: "9px 0", border: "1px solid #334155", borderRadius: 8, color: "#cbd5e1", fontWeight: 700, fontSize: 12.5, cursor: "pointer" },
};
