/**
 * Court Phantom — panels around the court. No match logic here; everything is passed in.
 * Guide rail (Aim -> Choose -> Simulate -> Replay), scoreboard, who-serves toggle, lane picker,
 * Midnight Mob's move, call summary, rally result with phase chips, and the compare matrix.
 */
import { ZONE_KEYS, ZONE_LABEL, type ZoneKey } from "../engine/rallySim";
import type { Side } from "../engine/roster";
import type { MobPlan } from "../engine/bench";
import type { RallyPlan, Score } from "../engine/rally";
import { TEAM_NAME } from "../engine/fixture2";

export type Guide = "aim" | "choose" | "simulate" | "replay";
const pct = (n: number) => `${Math.round(n * 100)}%`;

const STEPS: { key: Guide; n: number; name: string }[] = [
  { key: "aim", n: 1, name: "Aim" }, { key: "choose", n: 2, name: "Choose" },
  { key: "simulate", n: 3, name: "Simulate" }, { key: "replay", n: 4, name: "Replay" },
];
const PROMPT: Record<Guide, string> = {
  aim: "Aim the serve, then see how your lineup handles it. Tap a lane below, or tap a ghost on the court.",
  choose: "Choose: Hold, or tap one of your ghosts to read its sub card. Midnight Mob will make its own sub.",
  simulate: "Watch the rally. The ball leaves the server's hand and the ghosts react to what really happens.",
  replay: "Replay the same seed, or change the setup. A replay never spends a sub or adds a second point.",
};

export function GuideRail({ guide }: { guide: Guide }) {
  const idx = STEPS.findIndex((x) => x.key === guide);
  return (
    <div data-testid="guide" data-guide={guide}>
      <ol style={{ display: "flex", gap: 6, listStyle: "none", marginBottom: 6 }}>
        {STEPS.map((s, i) => {
          const on = s.key === guide;
          return (
            <li key={s.key} data-step={s.key} aria-current={on ? "step" : undefined} style={{
              flex: 1, textAlign: "center", padding: "6px 2px", borderRadius: 8, fontSize: 12, fontWeight: 700,
              color: on ? "#1e1b4b" : i < idx ? "#a5b4fc" : "#64748b",
              background: on ? "linear-gradient(135deg,#c4b5fd,#7dd3fc)" : "rgba(15,23,42,0.8)",
              border: `1px solid ${on ? "#c4b5fd" : "#1e293b"}`,
            }}>{s.n} {s.name}</li>
          );
        })}
      </ol>
      <div data-testid="guide-prompt" style={{ padding: "8px 10px", fontSize: 12.5, lineHeight: 1.4, color: "#c7d2fe",
        background: "rgba(99,102,241,0.10)", border: "1px solid rgba(129,140,248,0.28)", borderRadius: 8 }}>{PROMPT[guide]}</div>
    </div>
  );
}

export function Scoreboard({ score, popSide, reducedMotion }: { score: Score; popSide: Side | null; reducedMotion: boolean }) {
  const cell = (side: Side, label: string) => (
    <div style={{ textAlign: "center", minWidth: 64 }}>
      <div style={{ fontSize: 10, letterSpacing: 1.5, color: "#94a3b8", fontWeight: 700 }}>{label}</div>
      <div data-testid={`score-${side}`} className={popSide === side && !reducedMotion ? "cp-pop" : undefined}
        style={{ fontSize: 30, fontWeight: 900, color: popSide === side ? "#fde68a" : "#e2e8f0", lineHeight: 1.1 }}>{score[side]}</div>
    </div>
  );
  return (
    <div data-testid="scoreboard" style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 14, padding: "6px 10px" }}>
      {cell("home", "US")}
      <div style={{ fontSize: 11, color: "#475569", textAlign: "center" }}>SET 3<br />seeded</div>
      {cell("away", "MIDNIGHT MOB")}
    </div>
  );
}

export function ServeToggle({ serving, onChange }: { serving: Side; onChange: (s: Side) => void }) {
  const opt = (s: Side, label: string) => (
    <button key={s} onClick={() => onChange(s)} aria-pressed={serving === s} style={{
      flex: 1, padding: "7px 4px", fontSize: 12.5, fontWeight: serving === s ? 800 : 600, cursor: "pointer",
      color: serving === s ? "#fef9c3" : "#94a3b8", background: serving === s ? "rgba(250,204,21,0.10)" : "#0a0d1d",
      border: `1.5px solid ${serving === s ? "#facc15" : "#1e293b"}`, borderRadius: 9,
    }}>{label}</button>
  );
  return (
    <div data-testid="serve-toggle" style={{ display: "flex", gap: 6 }}>
      {opt("away", "Midnight Mob serves")}{opt("home", "We serve")}
    </div>
  );
}

export function LanePicker({ current, onChange, chances, receivers, serving, reducedMotion }: {
  current: ZoneKey; onChange: (z: ZoneKey) => void; chances: Record<ZoneKey, number>;
  receivers: Record<ZoneKey, string>; serving: Side; reducedMotion: boolean;
}) {
  return (
    <div>
      <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>
        Aim at a lane. The number is our chance to win the rally, an estimate.
        {serving === "home" ? " You are aiming at Midnight Mob." : ""}
      </div>
      <div style={{ display: "flex", gap: 6 }}>
        {ZONE_KEYS.map((z) => {
          const on = z === current;
          return (
            <button key={z} onClick={() => onChange(z)} aria-pressed={on} style={{
              flex: 1, padding: "8px 4px", cursor: "pointer", textAlign: "center", fontSize: 12,
              background: on ? "rgba(251,146,60,0.14)" : "#0a0d1d", border: `1.5px solid ${on ? "#fb923c" : "#1e293b"}`,
              borderRadius: 9, color: on ? "#fdba74" : "#94a3b8", fontWeight: on ? 800 : 600,
              transition: reducedMotion ? "none" : "border-color .15s, background .15s",
            }}>
              {ZONE_LABEL[z]}
              <div style={{ fontSize: 10.5, color: on ? "#fed7aa" : "#64748b", fontWeight: 600 }}>{receivers[z]}</div>
              <div style={{ fontSize: 12, marginTop: 1, color: on ? "#fff7ed" : "#cbd5e1" }}>{pct(chances[z])} est.</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Midnight Mob makes its own sub between rallies. Shown before you simulate. */
export function MobMove({ plan, on, onToggle, committed }: { plan: MobPlan | null; on: boolean; onToggle: () => void; committed: boolean }) {
  return (
    <div data-testid="mob-move" data-planned={plan ? plan.pid : "none"} style={{
      padding: "9px 10px", borderRadius: 10, background: "rgba(249,115,22,0.07)", border: "1px solid rgba(249,115,22,0.3)",
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: 1.2, color: "#fb923c", textTransform: "uppercase" }}>Midnight Mob's move</div>
        {!committed && (
          <button onClick={onToggle} aria-pressed={on} aria-label="Coach what-if: let Midnight Mob sub or hold"
            style={{ minHeight: 32, padding: "3px 10px", fontSize: 11, fontWeight: 700, cursor: "pointer", borderRadius: 8,
              background: "transparent", color: "#fdba74", border: "1px solid rgba(249,115,22,0.4)" }}>
            {on ? "Coach view: make Mob hold" : "Coach view: let Mob sub"}
          </button>
        )}
      </div>
      {plan && on ? (
        <>
          <div data-testid="mob-move-line" style={{ fontSize: 13, fontWeight: 800, color: "#ffedd5", marginTop: 4 }}>
            {committed ? "Brought on" : "Will bring on"} {plan.name} for {plan.outName} (slot {plan.slot}), whatever we do.
          </div>
          <div style={{ fontSize: 11.5, color: "#fdba74" }}>{plan.weakness}</div>
          <div style={{ fontSize: 12, color: "#e2e8f0", marginTop: 3 }}>{plan.card.nextRally}</div>
          <div style={{ fontSize: 11.5, color: "#fde68a" }}>They give up: {plan.card.giveUp}</div>
        </>
      ) : (
        <div style={{ fontSize: 12, color: "#cbd5e1", marginTop: 4 }}>
          {plan ? "Coach view: Midnight Mob holds in this scenario." : "Midnight Mob holds. No legal sub closes a gap for this rally."}
        </div>
      )}
    </div>
  );
}

export function CallSummary({ ours, theirs }: { ours: string; theirs: string }) {
  return (
    <div data-testid="call-summary" style={{ fontSize: 11.5, color: "#cbd5e1", padding: "6px 10px",
      background: "rgba(15,23,42,0.8)", border: "1px solid #1e293b", borderRadius: 8 }}>
      <b style={{ color: "#7dd3fc" }}>You:</b> {ours} &nbsp;·&nbsp; <b style={{ color: "#fdba74" }}>Mob:</b> {theirs}
    </div>
  );
}

export function RallyCard({ plan, done, onReplay, onChange, reducedMotion }: {
  plan: RallyPlan; done: boolean; onReplay: () => void; onChange: () => void; reducedMotion: boolean;
}) {
  if (!done) {
    return (
      <div data-testid="rally-running" role="status" aria-live="polite" style={{ padding: 14, textAlign: "center", color: "#c7d2fe",
        fontSize: 13, fontWeight: 700, background: "rgba(99,102,241,0.10)", border: "1.5px solid #6366f1", borderRadius: 12 }}>
        {reducedMotion ? "Resolving the rally…" : "The server winds up…"}
      </div>
    );
  }
  const win = plan.winner === "home", tint = win ? "#22c55e" : "#ef4444";
  return (
    <div data-testid="rally-card" data-winner={plan.winner} style={{ padding: "14px 14px 12px", borderRadius: 12,
      background: win ? "rgba(34,197,94,0.08)" : "rgba(239,68,68,0.08)", border: `1.5px solid ${tint}` }}>
      <div data-testid="rally-point" style={{ fontSize: 18, fontWeight: 900, textAlign: "center", color: win ? "#bbf7d0" : "#fecaca" }}>
        Point to {win ? "us" : TEAM_NAME.away} <span style={{ fontSize: 13 }}>+1</span>
      </div>
      <div data-testid="rally-line" style={{ fontSize: 13.5, color: "#e2e8f0", textAlign: "center", margin: "6px 0 8px", fontWeight: 600 }}>{plan.description}</div>
      <ol data-testid="rally-chips" style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 3, marginBottom: 8 }}>
        {plan.chips.map((c, i) => (
          <li key={i} style={{ fontSize: 12, display: "flex", gap: 6, color: "#cbd5e1" }}>
            <span style={{ minWidth: 52, fontWeight: 800, color: c.good ? "#86efac" : "#fca5a5" }}>{c.phase}</span><span>{c.text}</span>
          </li>
        ))}
      </ol>
      <div data-testid="rally-why" style={{ display: "none" }}>{plan.why}</div>
      <div data-testid="rally-seed" style={{ fontSize: 10.5, color: "#64748b", textAlign: "center", marginBottom: 10 }}>
        Seeded outcome · seed {plan.seed} · our win chance {pct(plan.winChance)} is an estimate
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={onReplay} aria-label="Replay this serve with the same seed" style={{ flex: 3, padding: "10px 0", cursor: "pointer",
          fontWeight: 800, fontSize: 13, background: "rgba(99,102,241,0.18)", border: "1.5px solid #6366f1", borderRadius: 9, color: "#c7d2fe" }}>
          ↺ Replay this serve · same seed</button>
        <button onClick={onChange} aria-label="Change the setup" style={{ flex: 2, padding: "10px 0", cursor: "pointer",
          fontWeight: 700, fontSize: 13, background: "#0a0d1d", border: "1.5px solid #334155", borderRadius: 9, color: "#cbd5e1" }}>Change setup</button>
      </div>
    </div>
  );
}

export interface CompareRow { label: string; cells: { chance: number; won: boolean }[]; active: boolean }
export function CompareMatrix({ rows, cols, lane }: { rows: CompareRow[]; cols: string[]; lane: string }) {
  return (
    <div data-testid="compare" style={{ padding: "8px 10px", background: "#070a16", border: "1px solid #1e293b", borderRadius: 10 }}>
      <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 5 }}>Same lane ({lane}), same dice. ✓ we win, ✗ they win. Chances are estimates.</div>
      <table style={{ width: "100%", fontSize: 12, borderCollapse: "collapse" }}>
        <thead><tr><th style={{ textAlign: "left", color: "#64748b", fontWeight: 600 }} />{cols.map((c) => <th key={c} style={{ color: "#64748b", fontWeight: 600, textAlign: "right" }}>{c}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} data-active={r.active} style={{ color: r.active ? "#bae6fd" : "#cbd5e1", fontWeight: r.active ? 800 : 500 }}>
              <td style={{ padding: "3px 0" }}>{r.active ? "▸ " : ""}{r.label}</td>
              {r.cells.map((c, i) => <td key={i} style={{ textAlign: "right" }}>{pct(c.chance)} {c.won ? "✓" : "✗"}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
