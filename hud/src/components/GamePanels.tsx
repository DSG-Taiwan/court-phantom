/**
 * Court Phantom — small panels around the court:
 * guide rail (Aim -> Choose -> Simulate -> Replay), scoreboard, zone selector,
 * odds strip, rally result card and the compare table.
 * No match logic here. Everything is passed in.
 */
import { ZONE_KEYS, ZONE_MATCHUPS, type LineupState, type ZoneKey } from "../engine/fixture2";
import { oddsFor, type RallyPlan, type Score } from "../engine/rally";

export type Guide = "aim" | "choose" | "simulate" | "replay";

const STEPS: { key: Guide; n: number; name: string }[] = [
  { key: "aim", n: 1, name: "Aim" },
  { key: "choose", n: 2, name: "Choose" },
  { key: "simulate", n: 3, name: "Simulate" },
  { key: "replay", n: 4, name: "Replay" },
];

const PROMPT: Record<Guide, string> = {
  aim: "Aim the serve, then see how your lineup handles it. Tap a zone below, or tap a ghost on the court.",
  choose: "Choose: Hold, or tap your slot 4 ghost to preview a swap. Tap their slot 4 ghost to preview a counter.",
  simulate: "Watch the serve. Your receiver reacts to the real rally verdict.",
  replay: "Replay the same seed, or change the setup. A replay never spends a sub or adds a second point.",
};

export function GuideRail({ guide }: { guide: Guide }) {
  return (
    <div data-testid="guide" data-guide={guide}>
      <ol style={{ display: "flex", gap: 6, listStyle: "none", marginBottom: 6 }}>
        {STEPS.map((s) => {
          const active = s.key === guide;
          const idx = STEPS.findIndex((x) => x.key === guide);
          const past = STEPS.findIndex((x) => x.key === s.key) < idx;
          return (
            <li key={s.key} aria-current={active ? "step" : undefined} data-step={s.key}
              style={{
                flex: 1, textAlign: "center", padding: "6px 2px", borderRadius: 8, fontSize: 12, fontWeight: 700,
                color: active ? "#1e1b4b" : past ? "#a5b4fc" : "#64748b",
                background: active ? "linear-gradient(135deg,#c4b5fd,#7dd3fc)" : "rgba(15,23,42,0.8)",
                border: `1px solid ${active ? "#c4b5fd" : "#1e293b"}`,
              }}>
              {s.n} {s.name}
            </li>
          );
        })}
      </ol>
      <div data-testid="guide-prompt" style={{
        padding: "8px 10px", fontSize: 12.5, lineHeight: 1.4, color: "#c7d2fe",
        background: "rgba(99,102,241,0.10)", border: "1px solid rgba(129,140,248,0.28)", borderRadius: 8,
      }}>
        {PROMPT[guide]}
      </div>
    </div>
  );
}

export function Scoreboard({ score, popSide, reducedMotion }: {
  score: Score; popSide: "home" | "away" | null; reducedMotion: boolean;
}) {
  const cell = (side: "home" | "away", label: string) => (
    <div style={{ textAlign: "center", minWidth: 64 }}>
      <div style={{ fontSize: 10, letterSpacing: 1.5, color: "#94a3b8", fontWeight: 700 }}>{label}</div>
      <div data-testid={`score-${side}`} className={popSide === side && !reducedMotion ? "cp-pop" : undefined}
        style={{ fontSize: 30, fontWeight: 900, color: popSide === side ? "#fde68a" : "#e2e8f0", lineHeight: 1.1 }}>
        {score[side]}
      </div>
    </div>
  );
  return (
    <div data-testid="scoreboard" style={{
      display: "flex", justifyContent: "center", alignItems: "center", gap: 14, padding: "6px 10px",
      background: "#05070f", border: "1px solid #1e293b", borderRadius: 10,
    }}>
      {cell("home", "US")}
      <div style={{ fontSize: 11, color: "#475569", textAlign: "center" }}>SET 3<br />seeded</div>
      {cell("away", "OPP")}
    </div>
  );
}

export function ZoneSelector({ current, onChange, state, reducedMotion }: {
  current: ZoneKey; onChange: (z: ZoneKey) => void; state: LineupState; reducedMotion: boolean;
}) {
  return (
    <div style={{ display: "flex", gap: 6 }}>
      {ZONE_KEYS.map((z) => {
        const zm = ZONE_MATCHUPS[z];
        const on = z === current;
        return (
          <button key={z} onClick={() => onChange(z)} aria-pressed={on} style={{
            flex: 1, padding: "8px 4px", cursor: "pointer", textAlign: "center", fontSize: 12,
            background: on ? "rgba(251,146,60,0.16)" : "#0a0d1d",
            border: `1.5px solid ${on ? "#fb923c" : "#1e293b"}`, borderRadius: 9,
            color: on ? "#fdba74" : "#94a3b8", fontWeight: on ? 800 : 600,
            transition: reducedMotion ? "none" : "border-color .15s, background .15s",
          }}>
            {zm.label}
            <div style={{ fontSize: 11, marginTop: 2, color: on ? "#fed7aa" : "#64748b" }}>
              {Math.round(oddsFor(z, on ? state : "base") * 100)}% est.
            </div>
          </button>
        );
      })}
    </div>
  );
}

export function OddsStrip({ zone, state, swapActive, counterActive }: {
  zone: ZoneKey; state: LineupState; swapActive: boolean; counterActive: boolean;
}) {
  const hold = oddsFor(zone, counterActive ? "heldCountered" : "base");
  const swap = oddsFor(zone, counterActive ? "countered" : "withA");
  const chosen = oddsFor(zone, state);
  const box = (label: string, v: number, hi: boolean, note?: string) => (
    <div style={{
      flex: 1, textAlign: "center", padding: "6px 4px", borderRadius: 8,
      background: hi ? "rgba(125,211,252,0.10)" : "transparent", border: `1px solid ${hi ? "#38bdf8" : "#1e293b"}`,
    }}>
      <div style={{ fontSize: 10.5, color: "#94a3b8" }}>{label}</div>
      <div style={{ fontSize: 17, fontWeight: 800, color: hi ? "#bae6fd" : "#e2e8f0" }}>{Math.round(v * 100)}%</div>
      {note && <div style={{ fontSize: 9.5, color: "#64748b" }}>{note}</div>}
    </div>
  );
  return (
    <div data-testid="odds-strip" style={{ padding: 6, background: "#05070f", border: "1px solid #1e293b", borderRadius: 10 }}>
      <div style={{ display: "flex", gap: 6 }}>
        {box("Hold", hold, !swapActive)}
        {box("After swap", swap, swapActive, swap === hold ? "no change here" : undefined)}
      </div>
      <div style={{ marginTop: 6, fontSize: 11, color: "#94a3b8", textAlign: "center" }}>
        Side-out estimate for your setup: <b style={{ color: "#e2e8f0" }}>{Math.round(chosen * 100)}%</b>
        {" · "}{counterActive ? "their counter is on" : "no counter"} · fixture estimate
      </div>
    </div>
  );
}

export function CallSummary({ ours, theirs }: { ours: string; theirs: string }) {
  return (
    <div data-testid="call-summary" style={{ fontSize: 11.5, color: "#cbd5e1", padding: "6px 10px",
      background: "rgba(15,23,42,0.8)", border: "1px solid #1e293b", borderRadius: 8 }}>
      <b style={{ color: "#7dd3fc" }}>You:</b> {ours} &nbsp;·&nbsp; <b style={{ color: "#fdba74" }}>They:</b> {theirs}
    </div>
  );
}

export function RallyCard({ plan, running, done, onReplay, onChange, reducedMotion }: {
  plan: RallyPlan; running: boolean; done: boolean;
  onReplay: () => void; onChange: () => void; reducedMotion: boolean;
}) {
  if (running && !done) {
    return (
      <div data-testid="rally-running" role="status" aria-live="polite" style={{
        padding: 14, textAlign: "center", color: "#c7d2fe", fontSize: 13, fontWeight: 700,
        background: "rgba(99,102,241,0.10)", border: "1.5px solid #6366f1", borderRadius: 12,
      }}>
        {reducedMotion ? "Resolving the serve…" : "The serve is in the air…"}
      </div>
    );
  }
  const homeWon = plan.winner === "home";
  const tint = homeWon ? "#22c55e" : "#ef4444";
  return (
    <div data-testid="rally-card" data-winner={plan.winner} style={{
      padding: "14px 14px 12px", borderRadius: 12,
      background: homeWon ? "rgba(34,197,94,0.08)" : "rgba(239,68,68,0.08)", border: `1.5px solid ${tint}`,
    }}>
      <div data-testid="rally-point" style={{ fontSize: 18, fontWeight: 900, color: homeWon ? "#bbf7d0" : "#fecaca", textAlign: "center" }}>
        {homeWon ? "Point to us · side-out" : "Point to them"} <span style={{ fontSize: 13 }}>+1</span>
      </div>
      <div data-testid="rally-line" style={{ fontSize: 13.5, color: "#e2e8f0", textAlign: "center", margin: "6px 0 4px", fontWeight: 600 }}>
        {plan.description}
      </div>
      <div data-testid="rally-why" style={{ fontSize: 12, color: "#94a3b8", textAlign: "center", marginBottom: 6 }}>
        Why: {plan.why}
      </div>
      <div data-testid="rally-seed" style={{ fontSize: 10.5, color: "#475569", textAlign: "center", marginBottom: 10 }}>
        Seeded outcome · seed {plan.seed} · estimate, not a prediction
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={onReplay} aria-label="Replay this serve with the same seed" style={{
          flex: 3, padding: "10px 0", cursor: "pointer", fontWeight: 800, fontSize: 13,
          background: "rgba(99,102,241,0.18)", border: "1.5px solid #6366f1", borderRadius: 9, color: "#c7d2fe",
        }}>↺ Replay this serve · same seed</button>
        <button onClick={onChange} aria-label="Change the setup" style={{
          flex: 2, padding: "10px 0", cursor: "pointer", fontWeight: 700, fontSize: 13,
          background: "#0a0d1d", border: "1.5px solid #334155", borderRadius: 9, color: "#cbd5e1",
        }}>Change setup</button>
      </div>
    </div>
  );
}

const ROWS: { state: LineupState; label: string }[] = [
  { state: "base", label: "Hold" },
  { state: "withA", label: "Swap in Passer A" },
  { state: "heldCountered", label: "Hold, they counter" },
  { state: "countered", label: "Swap, they counter" },
];

export function CompareStrip({ zone, state }: { zone: ZoneKey; state: LineupState }) {
  return (
    <div data-testid="compare" style={{ padding: "8px 10px", background: "#05070f", border: "1px solid #1e293b", borderRadius: 10 }}>
      <div style={{ fontSize: 11, color: "#64748b", marginBottom: 6 }}>
        Same target, same seed: {ZONE_MATCHUPS[zone].label}. Fixture estimates.
      </div>
      {ROWS.map((r) => {
        const on = r.state === state;
        return (
          <div key={r.state} data-active={on} style={{
            display: "flex", justifyContent: "space-between", fontSize: 12, padding: "3px 0",
            color: on ? "#bae6fd" : "#94a3b8", fontWeight: on ? 800 : 500,
          }}>
            <span>{on ? "▸ " : ""}{r.label}</span>
            <span>{Math.round(oddsFor(zone, r.state) * 100)}%</span>
          </div>
        );
      })}
    </div>
  );
}
