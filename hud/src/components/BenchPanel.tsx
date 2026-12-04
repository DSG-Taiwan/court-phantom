/**
 * Court Phantom — a team's bench, as a sheet. One card per bench player.
 *
 * Each card leads with what changes in the NEXT RALLY, then what you GIVE UP. Blocked players keep
 * their plain-language reason. For our side the card walks the comparison:
 *
 *   Preview this sub  ->  "Preview · no sub used"  ->  Run preview rally
 *                                                   ->  Confirm substitution  (shows "Uses your last sub." first,
 *                                                                              then asks once more before saving)
 * Midnight Mob's sheet is read-only: Mob picks its own subs between rallies.
 */
import { useState } from "react";
import type { SubCard } from "../engine/bench";
import type { Side } from "../engine/roster";
import type { Slot } from "../engine/types";

export const REASON_PLAIN: Record<string, string> = {
  wrong_slot_reentry: "Already played a different slot this set, so can't re-enter there.",
  cap_exceeded: "No subs left for this team.",
  barred: "Already on court.",
  libero_conflict: "Libero rule blocks this move.",
  consecutive_request_pending: "Must wait for the next rally.",
  invalid_timing: "Substitution window is closed.",
  invalid_player: "Not on the roster.",
};

export interface BenchEntry {
  pid: string; name: string; title: string;
  slot: Slot; outName: string;
  eligible: boolean; reason?: string;
  /** Other slots this player cannot take, in plain language. */
  blockedNotes: string[];
  card?: SubCard;
  remainingAfter: number;
}

export interface TeamBenchSheetProps {
  side: Side; teamName: string; entries: BenchEntry[];
  focusPid: string | null; previewPid: string | null; committedPid: string | null;
  mobPlanPid?: string | null;
  committing: boolean; reducedMotion: boolean;
  onClose: () => void;
  onPreview: (e: BenchEntry) => void;
  onClearPreview: () => void;
  onRunPreview: () => void;
  onConfirm: (e: BenchEntry) => void;
}

const pct = (n: number) => `${Math.round(n * 100)}%`;
export const costLine = (remainingAfter: number) =>
  remainingAfter === 0 ? "Uses your last sub." : `Uses 1 sub. ${remainingAfter} left after this.`;

export function ConfirmSub({ entry, committing, onConfirm, compact }: {
  entry: BenchEntry; committing: boolean; onConfirm: (e: BenchEntry) => void; compact?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  const cost = costLine(entry.remainingAfter);
  if (!asking) {
    return (
      <div style={{ flex: compact ? "1 1 160px" : undefined }}>
        <button data-testid="confirm-sub" onClick={() => setAsking(true)} style={{ ...S.secondary, width: "100%" }}>
          Confirm substitution
        </button>
        <div data-testid="confirm-cost" style={{ fontSize: 14, color: "#fde68a", marginTop: 4, fontWeight: 700 }}>{cost}</div>
      </div>
    );
  }
  return (
    <div data-testid="confirm-ask" role="alertdialog" aria-label="Confirm substitution" style={{ flex: "1 1 100%", padding: 10, borderRadius: 10, background: "#2a1d05", border: "1.5px solid #f59e0b" }}>
      <div style={{ fontSize: 15, fontWeight: 800, color: "#fef3c7" }}>
        {cost} Put {entry.name} in for {entry.outName}?
      </div>
      <div style={{ fontSize: 14, color: "#fde68a", marginTop: 2 }}>This is saved to the match. It can't be undone this set.</div>
      <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
        <button data-testid="confirm-yes" disabled={committing} onClick={() => onConfirm(entry)} style={{ ...S.danger, flex: 2 }}>
          {committing ? "Saving…" : entry.remainingAfter === 0 ? "Yes, use my last sub" : "Yes, make the sub"}
        </button>
        <button onClick={() => setAsking(false)} style={{ ...S.secondary, flex: 1 }}>Cancel</button>
      </div>
    </div>
  );
}

export function TeamBenchSheet(p: TeamBenchSheetProps) {
  const mine = p.side === "home";
  return (
    <div className="cp-sheet" style={S.sheet} role="dialog" aria-label={`${p.teamName} bench`}>
      <div style={S.head}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 800, color: "#f8fafc" }}>{p.teamName} bench</div>
          <div style={{ fontSize: 14, color: "#cbd5e1", marginTop: 2 }}>
            {mine ? "Preview a sub to replay the same serve with it. Previews never use a sub." : "Read only. Midnight Mob picks its own subs between rallies."}
          </div>
        </div>
        <button onClick={p.onClose} style={S.close} aria-label="Close">✕</button>
      </div>

      {p.entries.map((e) => {
        const previewed = p.previewPid === e.pid, committed = p.committedPid === e.pid, focus = p.focusPid === e.pid;
        const isPlan = p.mobPlanPid === e.pid;
        const c = e.card;
        return (
          <article key={e.pid} data-testid={`subcard-${e.pid}`} data-eligible={e.eligible} data-focus={focus} style={{
            ...S.card,
            borderColor: committed ? "#22c55e" : previewed || isPlan ? "#a5b4fc" : focus ? "#fb923c" : e.eligible ? "#475569" : "#334155",
            background: committed ? "#052e1a" : previewed ? "#1e1b4b" : "#0f172a",
            transition: p.reducedMotion ? "none" : "border-color .2s, background .2s",
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
              <div>
                <span style={{ fontWeight: 800, fontSize: 17, color: e.eligible ? "#f8fafc" : "#cbd5e1" }}>{e.name}</span>
                <span style={{ fontSize: 14, color: "#c7d2fe", marginLeft: 8 }}>{e.title}</span>
              </div>
              {committed ? <span style={S.green}>✓ Substitution made</span>
                : previewed ? <span data-testid="preview-badge" style={S.violet}>Preview · no sub used</span>
                : isPlan ? <span style={S.violet}>Mob's plan</span>
                : !e.eligible ? <span style={S.red}>Can't enter</span>
                : focus ? <span style={S.orange}>Best fit for this serve</span> : null}
            </div>
            <div style={{ fontSize: 14, color: "#e2e8f0", marginTop: 2 }}>
              {e.eligible ? `Replaces ${e.outName} in slot ${e.slot}.` : REASON_PLAIN[e.reason ?? ""] ?? e.reason}
            </div>
            {e.blockedNotes.map((n) => <div key={n} style={{ fontSize: 14, color: "#cbd5e1" }}>{n}</div>)}

            {e.eligible && c && (
              <>
                <div style={S.label}>Next rally</div>
                <div data-testid="subcard-next" style={{ fontSize: 15, fontWeight: 700, color: c.helps ? "#bbf7d0" : "#e2e8f0" }}>{c.nextRally}</div>
                <div style={{ fontSize: 14, color: "#cbd5e1", marginTop: 2 }}>
                  {mine ? "Home's" : "Midnight Mob's"} chance to win it: {pct(c.before)} → <b style={{ color: c.after >= c.before ? "#86efac" : "#fca5a5" }}>{pct(c.after)}</b> (estimate)
                </div>
                <div style={S.label}>{mine ? "Home gives up" : "Midnight Mob gives up"}</div>
                <div data-testid="subcard-giveup" style={{ fontSize: 15, color: "#fde68a" }}>{c.giveUp}</div>
              </>
            )}

            {mine && e.eligible && !committed && (
              <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap", alignItems: "flex-start" }}>
                {!previewed ? (
                  <button data-testid="preview-sub" onClick={() => p.onPreview(e)} style={{ ...S.primary, flex: "1 1 100%" }}>Preview this sub</button>
                ) : (
                  <>
                    <button data-testid="run-preview" onClick={p.onRunPreview} style={{ ...S.primary, flex: "1 1 160px" }}>Run preview rally</button>
                    <ConfirmSub entry={e} committing={p.committing} onConfirm={p.onConfirm} compact />
                    <button onClick={p.onClearPreview} style={{ ...S.link, flex: "1 1 100%" }}>Clear preview (back to Hold)</button>
                  </>
                )}
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}

const S: Record<string, React.CSSProperties> = {
  sheet: { overflowY: "auto", background: "#0b1020", borderTop: "1.5px solid #334155", padding: "16px 14px 32px", zIndex: 50, boxShadow: "0 -8px 32px rgba(0,0,0,0.6)" },
  head: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12, gap: 8 },
  close: { background: "none", border: "none", color: "#cbd5e1", fontSize: 22, cursor: "pointer", padding: "0 6px", lineHeight: 1, minWidth: 44 },
  card: { padding: 12, border: "1.5px solid", borderRadius: 12, marginBottom: 10 },
  label: { fontSize: 12, fontWeight: 800, letterSpacing: 1.1, textTransform: "uppercase", color: "#94a3b8", margin: "10px 0 2px" },
  green: { fontSize: 13, fontWeight: 800, color: "#86efac", padding: "2px 8px", borderRadius: 20, border: "1px solid #22c55e" },
  violet: { fontSize: 13, fontWeight: 800, color: "#c7d2fe", padding: "2px 8px", borderRadius: 20, border: "1px solid #818cf8" },
  orange: { fontSize: 13, fontWeight: 800, color: "#fdba74", padding: "2px 8px", borderRadius: 20, border: "1px solid #fb923c" },
  red: { fontSize: 13, fontWeight: 800, color: "#fca5a5", padding: "2px 8px", borderRadius: 20, border: "1px solid #ef4444" },
  primary: { padding: "10px 12px", background: "linear-gradient(135deg,#6d28d9,#0284c7)", border: "none", borderRadius: 10, color: "#fff", fontWeight: 800, fontSize: 16, cursor: "pointer" },
  secondary: { padding: "10px 12px", background: "#111827", border: "1.5px solid #64748b", borderRadius: 10, color: "#f1f5f9", fontWeight: 800, fontSize: 15, cursor: "pointer" },
  danger: { padding: "10px 12px", background: "#b45309", border: "none", borderRadius: 10, color: "#fff", fontWeight: 800, fontSize: 15, cursor: "pointer" },
  link: { background: "none", border: "none", color: "#c7d2fe", fontSize: 14, fontWeight: 700, cursor: "pointer", textDecoration: "underline" },
};
