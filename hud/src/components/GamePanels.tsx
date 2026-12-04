/**
 * Court Phantom — HTML panels around the court. Crisp text, no match logic; everything is passed in.
 *   Scoreboard   bordered, two matching team columns: name, score, serving marker, subs left
 *   ActionBar    ONE instruction, with the next action right under it
 *   ZoneGrid     six labelled zones laid out like the receiving half, with a clear selected state
 *   MobMove      Midnight Mob's own sub decision
 *   RallyCard    the point, one line, the phases
 *   CompareList  same serve, same dice: Hold vs each legal sub
 */
import type { ReactNode } from "react";
import { ZONE_SLOT, ZONE_NAME, type ZoneKey } from "../engine/rallySim";
import type { Side } from "../engine/roster";
import type { MobPlan } from "../engine/bench";
import type { RallyPlan, Score } from "../engine/rally";
import { TEAM_NAME } from "../engine/fixture2";

const pct = (n: number) => `${Math.round(n * 100)}%`;

// ── Scoreboard ───────────────────────────────────────────────────────────────
export function Scoreboard({ score, serving, subs, popSide, reducedMotion }: {
  score: Score; serving: Side; subs: Record<Side, { used: number; cap: number }>;
  popSide: Side | null; reducedMotion: boolean;
}) {
  const team = (side: Side) => {
    const left = subs[side].cap - subs[side].used;
    return (
      <div data-testid={`team-${side}`} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 15, fontWeight: 800, color: side === "home" ? "#bae6fd" : "#fed7aa", whiteSpace: "nowrap" }}>
          <span aria-hidden style={{ width: 9, height: 9, borderRadius: 9, background: side === "home" ? "#38bdf8" : "#f97316" }} />
          {TEAM_NAME[side]}
        </div>
        <div data-testid={`score-${side}`} className={popSide === side && !reducedMotion ? "cp-pop" : undefined}
          style={{ fontSize: 34, fontWeight: 900, lineHeight: 1.05, color: popSide === side ? "#fde68a" : "#f8fafc", fontVariantNumeric: "tabular-nums" }}>
          {score[side]}
        </div>
        <div style={{ fontSize: 14, color: left === 0 ? "#fca5a5" : "#cbd5e1" }}>
          {left === 0 ? "No subs left" : `${left} sub${left === 1 ? "" : "s"} left`}
        </div>
        <div style={{ fontSize: 13, fontWeight: 800, color: "#fde047", visibility: serving === side ? "visible" : "hidden" }}>● Serving</div>
      </div>
    );
  };
  return (
    <div data-testid="scoreboard" style={{
      display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", gap: 10, width: "min(100%, 580px)",
      padding: "10px 14px", background: "#0b1020", border: "2px solid #64748b", borderRadius: 12,
    }}>
      {team("home")}
      <div style={{ textAlign: "center", fontSize: 14, color: "#94a3b8", fontWeight: 700 }}>Set 3</div>
      {team("away")}
    </div>
  );
}

// ── One instruction, with its next action ───────────────────────────────────
export interface Act { label: string; onClick: () => void; testId?: string; aria?: string }
export function ActionBar({ instruction, primary, secondary = [], children }: {
  instruction: string; primary?: Act; secondary?: Act[]; children?: ReactNode;
}) {
  return (
    <section data-testid="action-bar" aria-label="Next step" style={{
      padding: "12px 12px", background: "#0b1020", border: "1.5px solid #4c1d95", borderRadius: 12,
      display: "flex", flexDirection: "column", gap: 10,
    }}>
      <div data-testid="instruction" role="status" aria-live="polite" style={{ fontSize: 17, fontWeight: 700, color: "#f5f3ff", lineHeight: 1.35 }}>
        {instruction}
      </div>
      {children}
      {(primary || secondary.length > 0) && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {primary && (
            <button data-testid={primary.testId} onClick={primary.onClick} aria-label={primary.aria} style={{
              flex: "2 1 180px", cursor: "pointer", fontWeight: 800, fontSize: 16, color: "#fff", border: "none", borderRadius: 10,
              background: "linear-gradient(135deg,#6d28d9,#0284c7)", padding: "10px 12px",
            }}>{primary.label}</button>
          )}
          {secondary.map((s) => (
            <button key={s.label} data-testid={s.testId} onClick={s.onClick} aria-label={s.aria} style={{
              flex: "1 1 130px", cursor: "pointer", fontWeight: 700, fontSize: 15, color: "#e2e8f0",
              background: "#111827", border: "1.5px solid #475569", borderRadius: 10, padding: "10px 12px",
            }}>{s.label}</button>
          ))}
        </div>
      )}
    </section>
  );
}

// ── Six zones, laid out the way the receiving half looks from the coach's seat ──
const ROWS: Record<Side, ZoneKey[][]> = {
  home: [["slot4", "slot3", "slot2"], ["slot5", "slot6", "slot1"]],   // we receive: front row nearer the net
  away: [["slot1", "slot6", "slot5"], ["slot2", "slot3", "slot4"]],   // they receive: their front row is the lower row
};

export function ZoneGrid({ receiving, current, onChange, chances, receivers, reducedMotion }: {
  receiving: Side; current: ZoneKey | null; onChange: (z: ZoneKey) => void;
  chances: Record<ZoneKey, number>; receivers: Record<ZoneKey, string>; reducedMotion: boolean;
}) {
  const netFirst = receiving === "home";
  const net = <div aria-hidden style={{ gridColumn: "1 / -1", height: 3, borderRadius: 2, background: "#67e8f9", opacity: 0.6, margin: "1px 0" }} />;
  return (
    <div role="group" aria-label={`Where the serve lands, on ${TEAM_NAME[receiving]}'s side`} data-testid="zone-grid">
      <div style={{ fontSize: 14, color: "#cbd5e1", marginBottom: 6 }}>
        Serve lands on <b style={{ color: "#f1f5f9" }}>{TEAM_NAME[receiving]}'s side</b>.
        Each zone shows who receives and Home's estimated chance to win the rally.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
        {netFirst && net}
        {ROWS[receiving].flat().map((z) => {
          const on = z === current;
          return (
            <button key={z} onClick={() => onChange(z)} aria-pressed={on} data-zone={z}
              aria-label={`Zone ${ZONE_SLOT[z]}, ${ZONE_NAME[z].toLowerCase()}. ${receivers[z]} receives. Home chance ${pct(chances[z])}, estimated.${on ? " Selected." : ""}`}
              style={{
                cursor: "pointer", textAlign: "left", padding: "8px 9px", borderRadius: 10, minHeight: 74,
                background: on ? "#3b1d0a" : "#0b1020", border: `2px solid ${on ? "#fb923c" : "#334155"}`,
                boxShadow: on ? "inset 0 0 0 1px #fb923c" : "none",
                transition: reducedMotion ? "none" : "border-color .15s, background .15s",
              }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 4 }}>
                <span style={{ fontSize: 15, fontWeight: 800, color: on ? "#fff7ed" : "#f1f5f9" }}>Zone {ZONE_SLOT[z]}</span>
                {on && <span style={{ fontSize: 13, fontWeight: 800, color: "#fdba74" }}>✓ Selected</span>}
              </div>
              <div style={{ fontSize: 14, color: on ? "#fed7aa" : "#cbd5e1" }}>{ZONE_NAME[z]}</div>
              <div style={{ fontSize: 14, color: "#e2e8f0", display: "flex", justifyContent: "space-between", gap: 4 }}>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{receivers[z]}</span>
                <b style={{ color: on ? "#fff7ed" : "#f8fafc" }}>{pct(chances[z])}</b>
              </div>
            </button>
          );
        })}
        {!netFirst && net}
      </div>
    </div>
  );
}

// ── Midnight Mob's own move ──────────────────────────────────────────────────
export function MobMove({ plan, on, onToggle, committed, onOpenBench }: {
  plan: MobPlan | null; on: boolean; onToggle?: () => void; committed: boolean; onOpenBench: () => void;
}) {
  return (
    <section data-testid="mob-move" data-planned={plan ? plan.pid : "none"} aria-label="Midnight Mob's move" style={{
      padding: "10px 12px", borderRadius: 12, background: "#160c05", border: "1.5px solid #9a3412",
    }}>
      <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: 0.8, color: "#fdba74", textTransform: "uppercase" }}>Midnight Mob's move</div>
      {plan && on ? (
        <>
          <div data-testid="mob-move-line" style={{ fontSize: 15, fontWeight: 800, color: "#ffedd5", marginTop: 3 }}>
            {committed ? "Brought on" : "Will bring on"} {plan.name} for {plan.outName} (slot {plan.slot}), whatever Home does.
          </div>
          <div style={{ fontSize: 14, color: "#fed7aa" }}>{plan.weakness}</div>
          <div style={{ fontSize: 14, color: "#f1f5f9", marginTop: 2 }}>Next rally: {plan.card.nextRally}</div>
        </>
      ) : (
        <div style={{ fontSize: 15, color: "#f1f5f9", marginTop: 3 }}>
          {plan ? "Coach view: Midnight Mob holds this time." : "Midnight Mob holds. No legal sub fixes a weakness for this serve."}
        </div>
      )}
      <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
        <button onClick={onOpenBench} style={smallBtn}>See Midnight Mob's bench</button>
        {plan && onToggle && !committed && (
          <button onClick={onToggle} aria-pressed={!on} aria-label="Coach view: let Midnight Mob sub or hold" style={smallBtn}>
            {on ? "Coach view: make them hold" : "Coach view: let them sub"}
          </button>
        )}
      </div>
    </section>
  );
}
const smallBtn = {
  minHeight: 44, padding: "6px 12px", fontSize: 14, fontWeight: 700, cursor: "pointer", borderRadius: 9,
  background: "transparent", color: "#fed7aa", border: "1.5px solid #9a3412",
} as const;

// ── The rally result ─────────────────────────────────────────────────────────
const LABEL_COLOR: Record<string, string> = { save: "#67e8f9", impact: "#fca5a5" };
export function RallyCard({ plan, done, reducedMotion, lineupLabel }: { plan: RallyPlan; done: boolean; reducedMotion: boolean; lineupLabel: string }) {
  if (!done) {
    return (
      <div data-testid="rally-running" style={{ padding: 14, textAlign: "center", color: "#e0e7ff", fontSize: 16, fontWeight: 700,
        background: "#0b1020", border: "1.5px solid #6366f1", borderRadius: 12 }}>
        {reducedMotion ? "Resolving the rally…" : "The server winds up…"}
      </div>
    );
  }
  const win = plan.winner === "home";
  return (
    <section data-testid="rally-card" data-winner={plan.winner} aria-label="Rally result" style={{ padding: "12px 14px", borderRadius: 12,
      background: win ? "#052e1a" : "#2a0a0d", border: `1.5px solid ${win ? "#22c55e" : "#ef4444"}` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div style={{ fontSize: 13, fontWeight: 800, color: "#cbd5e1", letterSpacing: 0.6, textTransform: "uppercase" }}>{lineupLabel}</div>
        <span data-testid="rally-label" style={{ fontSize: 15, fontWeight: 900, letterSpacing: 1, padding: "2px 10px", borderRadius: 8,
          color: LABEL_COLOR[plan.finish], border: `1.5px solid ${LABEL_COLOR[plan.finish]}`, background: "#070a16" }}>{plan.label}</span>
      </div>
      <div data-testid="rally-point" style={{ fontSize: 20, fontWeight: 900, color: win ? "#bbf7d0" : "#fecaca" }}>
        Point to {TEAM_NAME[plan.winner]} · +1
      </div>
      <div data-testid="rally-line" style={{ fontSize: 16, color: "#f8fafc", fontWeight: 700, margin: "4px 0 8px" }}>{plan.description}</div>
      <ol data-testid="rally-chips" style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 3 }}>
        {plan.chips.map((c, i) => (
          <li key={i} style={{ fontSize: 14, display: "flex", gap: 8, color: "#e2e8f0" }}>
            <span style={{ minWidth: 64, fontWeight: 800, color: c.good ? "#86efac" : "#fca5a5" }}>{c.phase}</span><span>{c.text}</span>
          </li>
        ))}
      </ol>
      <div data-testid="rally-seed" style={{ fontSize: 13, color: "#94a3b8", marginTop: 8 }}>
        Seed {plan.seed} · Home win chance {pct(plan.winChance)} is an estimate
      </div>
    </section>
  );
}

// ── Same serve, same dice ────────────────────────────────────────────────────
export interface CompareRow { label: string; won: boolean; chance: number; active: boolean; tested: boolean }
export function CompareList({ rows, zoneLabel }: { rows: CompareRow[]; zoneLabel: string }) {
  return (
    <section data-testid="compare" aria-label="Compare" style={{ padding: "10px 12px", background: "#0b1020", border: "1.5px solid #334155", borderRadius: 12 }}>
      <div style={{ fontSize: 15, fontWeight: 800, color: "#f1f5f9" }}>Same serve, same dice</div>
      <div style={{ fontSize: 13, color: "#94a3b8", marginBottom: 6 }}>{zoneLabel}. Chances are estimates.</div>
      {rows.map((r) => (
        <div key={r.label} data-active={r.active} data-won={r.won} style={{
          display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "5px 8px", borderRadius: 8, fontSize: 15,
          background: r.active ? "#172554" : "transparent", color: r.active ? "#e0f2fe" : "#e2e8f0", fontWeight: r.active ? 800 : 600,
        }}>
          <span>{r.label}</span>
          <span style={{ whiteSpace: "nowrap" }}>
            <span style={{ color: r.won ? "#86efac" : "#fca5a5" }}>{r.won ? "✓ Home point" : "✗ Mob point"}</span>
            <span style={{ color: "#94a3b8", marginLeft: 8, fontWeight: 600 }}>{pct(r.chance)}</span>
          </span>
        </div>
      ))}
    </section>
  );
}
