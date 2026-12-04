/**
 * Court Phantom — the two benches, off the court.
 *
 * Wide screens (desktop, landscape tablet): a slim column to the left of the court. Each team's bench
 * is pinned to its own half of the court (Midnight Mob beside the far half, Home beside the near half),
 * using the same viewBox coordinates as the court, so it lines up at any size.
 *
 * Narrow portrait screens: one compact "Benches" section below the controls, both teams side by side.
 *
 * Each bench player has a fixed slot with a fixed size. A sub only changes the words in a slot
 * (the player who comes off takes the incoming player's place), so nothing moves.
 */
import type { CSSProperties } from "react";
import type { Side } from "../engine/roster";
import { GhostFigure } from "./GhostFigure";
import { COURT_TOP, NET_Y, COURT_BOTTOM, VIEW_TOP, VIEW_H } from "../engine/geometry";

export interface BenchGhost {
  id: string; name: string; role: string;
  /** Can't enter right now (slot rule, no subs left, ...). */
  blocked?: boolean;
  /** Being previewed on court: the bench slot stays, faded. */
  previewed?: boolean;
  /** This bench slot now holds the player who came off. */
  out?: boolean;
}
export interface TeamBenchData { ghosts: BenchGhost[]; used: number; cap: number }
type Both = { home: TeamBenchData; away: TeamBenchData };

const TEAM_LABEL: Record<Side, string> = { away: "Midnight Mob", home: "Home" };
const DOT: Record<Side, string> = { away: "#f97316", home: "#38bdf8" };
const ellipsis: CSSProperties = { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };

function TeamBench({ side, data }: { side: Side; data: TeamBenchData }) {
  const left = data.cap - data.used;
  const color = left === 0 ? "#fca5a5" : left === 1 ? "#fdba74" : "#86efac";
  return (
    <div data-testid={`bench-${side}`} aria-label={`${TEAM_LABEL[side]} bench`} role="group" className="cp-bench">
      <div style={{ fontSize: 14, fontWeight: 800, color: "#e2e8f0", letterSpacing: 0.3, ...ellipsis }}>
        <span aria-hidden style={{ color: DOT[side] }}>● </span>{TEAM_LABEL[side]}
      </div>
      <div data-testid={`subs-${side}`} style={{ fontSize: 14, fontWeight: 700, color, marginBottom: 4 }}>
        Bench · {left === 0 ? "no subs left" : `${left} ${left === 1 ? "sub" : "subs"} left`}
      </div>
      {data.ghosts.map((g, i) => {
        const dim = g.blocked || g.out;
        const state = g.out ? "out" : g.blocked ? "blocked" : g.previewed ? "previewed" : "ready";
        return (
          <div key={`slot${i}`} data-testid={`bench-slot-${side}-${i}`} data-player={g.id} data-state={state}
            className="cp-bench-slot" style={{ opacity: g.previewed ? 0.55 : 1 }}>
            <svg viewBox="-2 -3 44 56" width={28} height={36} aria-hidden style={{ flex: "0 0 auto" }}>
              <GhostFigure x={0} y={0} team={side} tone={dim ? "dim" : "normal"} />
            </svg>
            <div style={{ minWidth: 0 }}>
              <div data-testid="bench-name" style={{ fontSize: 15, fontWeight: 700, color: dim ? "#94a3b8" : "#f1f5f9", ...ellipsis }}>{g.name}</div>
              <div style={{ fontSize: 13, color: "#cbd5e1", ...ellipsis }}>
                {g.out ? "subbed out" : g.blocked ? "can't enter" : g.previewed ? "previewing" : g.role}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Percent of the court's height, from a court y. The column is exactly as tall as the court drawing. */
const pct = (y: number) => `${(((y - VIEW_TOP) / VIEW_H) * 100).toFixed(3)}%`;

/** Wide screens: a slim column beside the court, each bench centred on its own team's half. */
export function BenchColumn({ bench }: { bench: Both }) {
  const half = (side: Side): CSSProperties => {
    const [top, bottom] = side === "away" ? [COURT_TOP, NET_Y] : [NET_Y, COURT_BOTTOM];
    return { position: "absolute", left: 0, right: 0, top: pct(top), height: `${(((bottom - top) / VIEW_H) * 100).toFixed(3)}%`,
      display: "flex", alignItems: "center" };
  };
  return (
    <aside data-testid="benches" data-layout="column" aria-label="Benches" className="cp-bench-col">
      <div style={half("away")} data-testid="bench-half-away"><TeamBench side="away" data={bench.away} /></div>
      <div style={half("home")} data-testid="bench-half-home"><TeamBench side="home" data={bench.home} /></div>
    </aside>
  );
}

/** Narrow portrait screens: a compact section below the controls, both teams side by side. */
export function BenchSection({ bench }: { bench: Both }) {
  return (
    <section data-testid="benches" data-layout="section" aria-label="Benches" className="cp-bench-section">
      <div style={{ fontSize: 16, fontWeight: 800, color: "#e2e8f0", marginBottom: 6 }}>Benches</div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <TeamBench side="away" data={bench.away} />
        <TeamBench side="home" data={bench.home} />
      </div>
    </section>
  );
}
