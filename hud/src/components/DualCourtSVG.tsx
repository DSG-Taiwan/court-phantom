/**
 * Court Phantom — DualCourtSVG (the one live court)
 *
 * Drawn: the perimeter, two subtle attack lines, a slim net (mesh, white tape, posts), the ghosts and
 * their names. No interior grid, no boxed nameplates, and no words on the court during a rally:
 * the result label (BLOCK, KILL, ...) lives in the result panel.
 *
 * A ring at a player's feet carries the state:
 *   target     orange ring        where the serve will land
 *   preview    dashed violet ring  "Preview · no sub used"
 *   committed  green ring + ✓      a substitution that was really made
 *
 * Benches sit on the left sideline, outside the end lines: Midnight Mob above the far end line, Home
 * below the near one. Each bench keeps a fixed slot per player, so nothing moves when a sub is made:
 * the player who comes off takes the incoming player's place on the bench.
 *
 * The active server stands behind their own end line, below/above the bench, and the ball leaves
 * their raised hand. Every on-court ghost stays inside the end lines through its idle bounce.
 */
import type { Slot } from "../engine/types";
import type { Side } from "../engine/roster";
import type { TeamSnapshot } from "../engine/dualMatch";
import type { RallyPlan } from "../engine/rally";
import { buildLegs, viewAt, totalTime, landTime, reboundStreak, key, type RallyView } from "../engine/rallyView";
import { useRallyElapsed } from "../hooks/useRallyElapsed";
import { GhostFigure, type GhostTone } from "./GhostFigure";
import {
  W, H, NET_Y, ROW_H, COURT_TOP, COURT_BOTTOM, AWAY_BENCH_Y, HOME_BENCH_Y,
  GHOST_SCALE, GHOST_TOP, FEET_Y, NAME_Y, NOTE_Y,
  cell, serviceSpot, behindEndLine, type Cell,
} from "../engine/geometry";

export interface BenchGhost {
  id: string; name: string; role: string;
  /** Can't enter right now (slot rule, no subs left, ...). */
  blocked?: boolean;
  /** Being previewed on court: the bench slot stays, faded. */
  previewed?: boolean;
  /** This bench slot now holds the player who came off. */
  out?: boolean;
}
export interface Preview { slot: Slot; pid: string; name: string; note: string }
export interface RallyProp { runId: number; active: boolean; plan: RallyPlan }
type Names = Record<string, string>;

export interface DualCourtProps {
  homeSnap: TeamSnapshot; awaySnap: TeamSnapshot;
  names: { home: Names; away: Names };
  serving: Side;
  aim: { side: Side; slot: Slot } | null;
  previews: { home?: Preview; away?: Preview };
  committed: { home?: Slot; away?: Slot };
  bench: { home: BenchGhost[]; away: BenchGhost[] };
  reducedMotion: boolean;
  rally?: RallyProp | null;
  onRallyDone?: () => void;
  onPlayerTap: (side: Side, slot: Slot) => void;
}

const SLOTS: Slot[] = [1, 2, 3, 4, 5, 6];
/** Player-name size in court units. The smallest layout renders the court at >= 1.12x, so names are >= 14 px. */
export const NAME_FONT = 13.5;
const short = (n: string) => (n.length <= 11 ? n : `${n[0]}. ${n.split(" ").pop()!.slice(0, 9)}`);
const TEXT = { fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif" } as const;

type Mark = "target" | "preview" | "committed" | null;
const RING: Record<Exclude<Mark, null>, { stroke: string; dash?: string; fill: string }> = {
  target: { stroke: "#fb923c", fill: "rgba(251,146,60,0.10)" },
  preview: { stroke: "#a5b4fc", dash: "4 3", fill: "rgba(165,180,252,0.08)" },
  committed: { stroke: "#4ade80", fill: "rgba(74,222,128,0.10)" },
};

function Ring({ at, mark, pulse }: { at: { x: number; y: number }; mark: Exclude<Mark, null>; pulse: boolean }) {
  const r = RING[mark];
  return (
    <g pointerEvents="none" data-testid={`ring-${mark}`}>
      <ellipse cx={at.x} cy={at.y} rx={21} ry={6} fill={r.fill} stroke={r.stroke} strokeWidth={2} strokeDasharray={r.dash} />
      {pulse && <ellipse className="aim-pulse" cx={at.x} cy={at.y} rx={21} ry={6} fill="none" stroke={r.stroke} strokeWidth={1.6} />}
    </g>
  );
}

// ── a ghost standing in its zone ─────────────────────────────────────────────
function CellView({ c, slot, team, name, note, mark, tone, actor, rm, onTap, pulse }: {
  c: Cell; slot: Slot; team: Side; name: string; note?: string; mark: Mark; tone: GhostTone;
  actor: RallyView["actors"][string] | undefined; rm: boolean; onTap: () => void; pulse: boolean;
}) {
  const cx = c.x + c.w / 2;
  const nameColor = mark === "committed" ? "#bbf7d0" : mark === "preview" ? "#e0e7ff" : mark === "target" ? "#fed7aa" : "#f1f5f9";
  return (
    <g onClick={onTap} style={{ cursor: "pointer" }} role="button" aria-label={`${name}, slot ${slot}`} data-mark={mark ?? "none"} data-team={team}>
      <rect x={c.x} y={c.y} width={c.w} height={c.h} fill="transparent" />
      {mark && <Ring at={{ x: cx, y: c.y + FEET_Y }} mark={mark} pulse={pulse && mark === "target" && !rm} />}
      <g className={mark === "preview" && !rm ? "ghost-slide" : undefined}>
        <GhostFigure x={cx - 20 * GHOST_SCALE} y={c.y + GHOST_TOP} scale={GHOST_SCALE} team={team} tone={tone} pose={actor?.pose ?? "idle"}
          label={slot} lift={actor?.lift ?? 0} shake={actor?.shake ?? 0} bob={!rm} delay={(slot % 3) * 0.4} />
      </g>
      <text x={cx} y={c.y + NAME_Y} textAnchor="middle" fontSize={NAME_FONT} fontWeight={700} fill={nameColor}
        data-testid="player-name" pointerEvents="none" {...TEXT}>
        {mark === "committed" ? "✓ " : ""}{short(name)}
      </text>
      {note && (
        <text x={cx} y={c.y + NOTE_Y} textAnchor="middle" fontSize={10} fontWeight={700}
          fill={mark === "committed" ? "#86efac" : "#c7d2fe"} pointerEvents="none" data-testid="player-note" {...TEXT}>{note}</text>
      )}
    </g>
  );
}

// ── the active server, behind their own end line, name beside ────────────────
function ServerView({ side, name, actor, rm, onTap }: {
  side: Side; name: string; actor: RallyView["actors"][string] | undefined; rm: boolean; onTap: () => void;
}) {
  const sp = serviceSpot(side);
  const cx = sp.x + 20 * sp.scale;
  const left = sp.name.anchor === "start" ? cx - 24 : cx - 112;
  return (
    <g onClick={onTap} style={{ cursor: "pointer" }} role="button" aria-label={`${name}, slot 1`}
      data-testid={`server-${side}`} data-behind-end-line={behindEndLine(side, sp.hand)}>
      <rect x={left} y={sp.y - 3} width={136} height={50} fill="transparent" />
      <GhostFigure x={sp.x} y={sp.y} scale={sp.scale} team={side} tone="server" pose={actor?.pose ?? "idle"} label={1} bob={!rm} />
      <text x={sp.name.x} y={sp.name.y - 8} textAnchor={sp.name.anchor} fontSize={10} fontWeight={800} fill="#fde047" pointerEvents="none" {...TEXT}>● SERVING</text>
      <text x={sp.name.x} y={sp.name.y + 7} textAnchor={sp.name.anchor} fontSize={NAME_FONT} fontWeight={700} fill="#fef08a"
        data-testid="player-name" pointerEvents="none" {...TEXT}>{short(name)}</text>
    </g>
  );
}

// ── a bench row on the left sideline: fixed slots, so it never jumps ─────────
export const BENCH_SLOT_W = 104;
export const BENCH_X0 = 4;
export const BENCH_LABEL_W = 100;
function BenchRow({ side, label, ghosts, used, cap, y }: { side: Side; label: string; ghosts: BenchGhost[]; used: number; cap: number; y: number }) {
  const left = cap - used;
  void used;
  const color = left === 0 ? "#fca5a5" : left === 1 ? "#fdba74" : "#86efac";
  return (
    <g data-testid={`bench-${side}`} pointerEvents="none">
      <text x={BENCH_X0} y={y + 12} fontSize={10.5} fontWeight={800} fill="#e2e8f0" letterSpacing={0.4} {...TEXT}>{label}</text>
      <text data-testid={`subs-${side}`} x={BENCH_X0} y={y + 25} fontSize={10.5} fontWeight={700} fill={color} {...TEXT}>
        BENCH · {left === 0 ? "none left" : `${left} left`}
      </text>
      {ghosts.map((g, i) => {
        const gx = BENCH_X0 + BENCH_LABEL_W + i * BENCH_SLOT_W;
        const dim = g.blocked || g.out;
        return (
          <g key={`slot${i}`} data-testid={`bench-slot-${side}-${i}`} data-player={g.id} data-state={g.out ? "out" : g.blocked ? "blocked" : g.previewed ? "previewed" : "ready"}
            transform={`translate(${gx} ${y})`} opacity={g.previewed ? 0.4 : 1}>
            <GhostFigure x={0} y={2} scale={0.5} team={side} tone={dim ? "dim" : "normal"} />
            <text x={24} y={14} fontSize={NAME_FONT} fontWeight={700} fill={dim ? "#94a3b8" : "#f1f5f9"} data-testid="player-name" {...TEXT}>{short(g.name)}</text>
            <text x={24} y={27} fontSize={10} fill="#cbd5e1" {...TEXT}>{g.out ? "subbed out" : g.blocked ? "can't enter" : g.previewed ? "previewing" : g.role}</text>
          </g>
        );
      })}
    </g>
  );
}

// ── the impact effect: on a clear patch of floor, no text ────────────────────
function FinishFx({ view, plan }: { view: RallyView; plan: RallyPlan }) {
  const { x, y } = view.fxAt;
  const q = view.fxQ, e = 1 - Math.pow(1 - q, 3), done = view.stage === "done";
  const ring = done ? 0.5 : (1 - q) * 0.95;
  const save = plan.finish === "save";
  const c = save ? (plan.final === "ace" ? "#fde047" : "#67e8f9") : "#f87171";
  const R = 6 + 16 * e;
  return (
    <g data-testid={save ? "fx-save" : "fx-impact"} data-finish={plan.finish}>
      <ellipse cx={x} cy={y} rx={R} ry={R * 0.4} fill="none" stroke={c} strokeWidth={2.5} opacity={ring} />
      {save
        ? plan.sparks.map((a, i) => {
            const r = 8 + 12 * e, sx = x + Math.cos((a * Math.PI) / 180) * r, sy = y + Math.sin((a * Math.PI) / 180) * r * 0.45;
            return <path key={i} d={`M${sx} ${sy - 3}L${sx + 1.2} ${sy - 1.2}L${sx + 3} ${sy}L${sx + 1.2} ${sy + 1.2}L${sx} ${sy + 3}L${sx - 1.2} ${sy + 1.2}L${sx - 3} ${sy}L${sx - 1.2} ${sy - 1.2}Z`} fill={c} opacity={done ? 0.6 : 1 - q * 0.5} />;
          })
        : plan.sparks.slice(0, 5).map((a, i) => {
            const len = 5 + 14 * Math.min(1, q * 2), rad = (a * Math.PI) / 180;
            return <line key={i} x1={x + Math.cos(rad) * 4} y1={y + Math.sin(rad) * 2} x2={x + Math.cos(rad) * len} y2={y + Math.sin(rad) * len * 0.45} stroke="#fecaca" strokeWidth={2} strokeLinecap="round" opacity={done ? 0.7 : 1} />;
          })}
    </g>
  );
}

// ── the net: posts, mesh, white top tape ─────────────────────────────────────
function Net() {
  return (
    <g data-testid="net" pointerEvents="none">
      <rect x={0} y={NET_Y - 14} width={3.5} height={22} rx={1} fill="#94a3b8" />
      <rect x={W - 3.5} y={NET_Y - 14} width={3.5} height={22} rx={1} fill="#94a3b8" />
      <rect x={3.5} y={NET_Y - 3} width={W - 7} height={6} fill="url(#net-mesh)" />
      <rect x={3.5} y={NET_Y - 4.5} width={W - 7} height={2} fill="#f8fafc" />
      <rect x={3.5} y={NET_Y + 3} width={W - 7} height={0.8} fill="#64748b" />
    </g>
  );
}

// ── the court ────────────────────────────────────────────────────────────────
export function DualCourtSVG({
  homeSnap, awaySnap, names, serving, aim, previews, committed, bench,
  reducedMotion: rm, rally, onRallyDone, onPlayerTap,
}: DualCourtProps) {
  const legs = rally?.active ? buildLegs(rally.plan) : null;
  const total = legs ? totalTime(legs) : 0;
  const elapsed = useRallyElapsed(rally?.runId ?? 0, !!rally?.active, rm, total, onRallyDone ?? (() => {}), legs ? landTime(legs) : total);
  const view = rally && legs ? viewAt(rally.plan, legs, elapsed) : null;
  const stage = view ? view.stage : "idle";
  const hand = serviceSpot(serving).hand;
  const snaps = { home: homeSnap, away: awaySnap };

  const tail: { x: number; y: number; r: number; o: number }[] = [];
  if (view && rally && legs && elapsed !== null && (stage === "flight" || stage === "rally") && !rm) {
    for (let k = 1; k <= 5; k++) {
      const v = viewAt(rally.plan, legs, Math.max(0, elapsed - k * 38));
      tail.push({ x: v.ball.x, y: v.ball.y, r: Math.max(1.5, view.ballR - k * 0.9), o: 0.5 - k * 0.08 });
    }
  }
  const serveD = (() => {
    if (!legs || !view) return "";
    const l = legs[0]!, pts: string[] = [];
    for (let i = 0; i <= 24; i++) {
      const p = i / 24;
      pts.push(`${i ? "L" : "M"}${(l.from.x + (l.to.x - l.from.x) * p).toFixed(1)} ${(l.from.y + (l.to.y - l.from.y) * p - l.arc * Math.sin(Math.PI * p)).toFixed(1)}`);
    }
    return pts.join(" ");
  })();
  const stepsOn = !!view && stage !== "idle" && stage !== "windup" && !(stage === "flight" && view.flightP < 0.5);

  const renderTeam = (side: Side) => SLOTS.map((slot) => {
    const pid = snaps[side].lineup[slot] ?? "";
    const name = names[side][pid] ?? pid;
    const actor = view?.actors[key(side, slot)];
    if (side === serving && slot === 1 && !stepsOn) {
      return <ServerView key={`${side}${slot}`} side={side} name={name} actor={actor} rm={rm} onTap={() => onPlayerTap(side, slot)} />;
    }
    const pre = previews[side];
    const isPre = pre?.slot === slot;
    const isDone = committed[side] === slot;
    const isAim = !view && aim?.side === side && aim.slot === slot;
    const mark: Mark = isDone ? "committed" : isAim ? "target" : isPre ? "preview" : null;
    const tone: GhostTone = isDone ? "confirmed" : isPre ? "preview" : "normal";
    const note = isDone ? (side === "home" ? "Substitution made" : "Mob sub made") : isPre ? pre!.note : undefined;
    return (
      <CellView key={`${side}${slot}`} c={cell(side, slot)} slot={slot} team={side}
        name={isPre ? pre!.name : name} note={note} mark={mark} tone={tone} actor={actor}
        rm={rm} pulse={isAim} onTap={() => onPlayerTap(side, slot)} />
    );
  });

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" className="cp-court-svg" data-testid="court"
      role="img" aria-label="Court. Midnight Mob on top, Home below."
      data-rally-stage={stage} data-serving={serving}
      data-finish={rally?.active ? rally.plan.finish : undefined}
      data-verdict={rally?.active ? rally.plan.winner : undefined}
      data-final={rally?.active ? rally.plan.final : undefined}
      data-seed={rally?.active ? rally.plan.seed : undefined}
      data-from={`${serving}-1`} data-to={aim ? `${aim.side}-${aim.slot}` : "none"}
      data-from-x={hand.x.toFixed(1)} data-from-y={hand.y.toFixed(1)}
      data-court-top={COURT_TOP} data-court-bottom={COURT_BOTTOM} data-view-w={W}
      data-landing-x={legs ? legs[0]!.to.x.toFixed(1) : undefined}
      data-landing-y={legs ? legs[0]!.to.y.toFixed(1) : undefined}
      data-flight-p={view ? view.flightP.toFixed(3) : undefined}
      data-leg={view ? view.legIndex : undefined}
      data-ball-x={view?.showBall ? view.ball.x.toFixed(1) : undefined}
      data-ball-y={view?.showBall ? view.ball.y.toFixed(1) : undefined}
      data-fx-x={view ? view.fxAt.x.toFixed(1) : undefined}
      data-fx-y={view ? view.fxAt.y.toFixed(1) : undefined}
      data-block-y={view?.blockAt ? view.blockAt.y.toFixed(1) : undefined}>
      <defs>
        <filter id="ball-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2.4" />
        </filter>
        <radialGradient id="g-orb" cx="40%" cy="35%" r="70%">
          <stop offset="0" stopColor="#ffffff" /><stop offset="0.55" stopColor="#e9d5ff" /><stop offset="1" stopColor="#8b5cf6" />
        </radialGradient>
        <pattern id="net-mesh" width="4" height="4" patternUnits="userSpaceOnUse">
          <path d="M0 0 L4 4 M4 0 L0 4" stroke="#cbd5e1" strokeWidth="0.45" opacity="0.7" />
        </pattern>
        {!rm && (
          <style>{`
            @keyframes ghost-bob { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-2.2px); } }
            .ghost-bob { animation: ghost-bob 3.2s ease-in-out infinite; }
            @keyframes ghost-slide { from { opacity: 0; transform: translateY(60px); } to { opacity: 1; transform: translateY(0); } }
            .ghost-slide { animation: ghost-slide .5s cubic-bezier(.22,.68,0,1.1) both; }
            @keyframes aim-pulse { 0% { transform: scale(.7); opacity: .9; } 100% { transform: scale(2); opacity: 0; } }
            .aim-pulse { animation: aim-pulse .7s ease-out 1 both; transform-box: fill-box; transform-origin: center; }
          `}</style>
        )}
      </defs>

      {/* bunting */}
      {Array.from({ length: 15 }, (_, i) => (
        <path key={i} d={`M${i * 24} 0 L${i * 24 + 12} 8 L${i * 24 + 24} 0 Z`} fill={i % 2 ? "#9a3412" : "#5b21b6"} opacity={0.5} />
      ))}

      {/* perimeter and subtle attack lines */}
      <rect data-testid="court-outline" x={2} y={COURT_TOP} width={W - 4} height={COURT_BOTTOM - COURT_TOP} fill="none" stroke="#67e8f9" strokeWidth={1.6} opacity={0.6} />
      <line data-testid="attack-line" x1={2} y1={NET_Y - 2 - ROW_H} x2={W - 2} y2={NET_Y - 2 - ROW_H} stroke="#67e8f9" strokeWidth={1} strokeDasharray="6 5" opacity={0.28} />
      <line data-testid="attack-line" x1={2} y1={NET_Y + 2 + ROW_H} x2={W - 2} y2={NET_Y + 2 + ROW_H} stroke="#67e8f9" strokeWidth={1} strokeDasharray="6 5" opacity={0.28} />

      {renderTeam("away")}
      <Net />
      {renderTeam("home")}

      <BenchRow side="away" label="MIDNIGHT MOB" ghosts={bench.away} used={awaySnap.substitutionCount} cap={awaySnap.substitutionCap} y={AWAY_BENCH_Y} />
      <BenchRow side="home" label="HOME" ghosts={bench.home} used={homeSnap.substitutionCount} cap={homeSnap.substitutionCap} y={HOME_BENCH_Y} />

      {view && rally && (
        <g pointerEvents="none">
          {stage === "flight" && (
            <path d={serveD} fill="none" stroke="#ffedd5" strokeWidth={1.6} opacity={0.75} pathLength={100}
              strokeDasharray={`${view.trailP * 100} 100`} data-testid="serve-trail" />
          )}
          {(stage === "react" || stage === "done") && view.blockAt && (
            // after a block, a short streak on the rebound line into the landing: the still frame
            // (and reduced motion) shows where the ball went without following the flight
            (() => { const k = reboundStreak(view.blockAt, view.fxAt); return (
              <line data-testid="block-rebound" x1={k.from.x} y1={k.from.y} x2={k.to.x} y2={k.to.y}
                stroke="#67e8f9" strokeWidth={1.6} strokeDasharray="3 3" strokeLinecap="round" opacity={0.6} />
            ); })()
          )}
          {view.blockFlash > 0 && view.blockAt && (
            <g data-testid="block-contact" opacity={view.blockFlash}>
              <circle cx={view.blockAt.x} cy={view.blockAt.y} r={6 + 8 * (1 - view.blockFlash)} fill="none" stroke="#67e8f9" strokeWidth={2.2} />
              <line x1={view.blockAt.x - 12} y1={view.blockAt.y} x2={view.blockAt.x + 12} y2={view.blockAt.y} stroke="#e0f2fe" strokeWidth={2} strokeLinecap="round" />
            </g>
          )}
          {(stage === "react" || stage === "done") && <FinishFx view={view} plan={rally.plan} />}
          {view.showBall && <ellipse cx={view.shadow.x} cy={view.shadow.y + 3} rx={view.ballR * 1.4} ry={view.ballR * 0.5} fill="#000" opacity={0.4 * view.ballOpacity} />}
          {tail.map((t, i) => <circle key={i} cx={t.x} cy={t.y} r={t.r} fill="#c4b5fd" opacity={t.o} />)}
          {view.showBall && (
            <g opacity={view.ballOpacity} data-testid="rally-ball-group">
              <circle cx={view.ball.x} cy={view.ball.y} r={view.ballR + 4} fill="#a78bfa" opacity={0.35} filter="url(#ball-glow)" />
              <circle data-testid="rally-ball" cx={view.ball.x} cy={view.ball.y} r={view.ballR} fill="url(#g-orb)" stroke="#f5f3ff" strokeWidth={0.8} />
            </g>
          )}
        </g>
      )}
    </svg>
  );
}
