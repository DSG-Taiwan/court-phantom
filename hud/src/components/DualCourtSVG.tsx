/**
 * Court Phantom — DualCourtSVG (the one live court)
 *
 * Clean between actions: the court outline, the net, the ghosts and their names. No interior grid,
 * no boxed nameplates. A ring at a player's feet carries the state:
 *   target     orange ring        where the serve will land
 *   preview    dashed violet ring  "Preview · no sub used"
 *   committed  green ring + ✓      a substitution that was really made
 *
 * The active server stands behind their own end line and the ball leaves their raised hand.
 * Text is plain SVG text with no filter, blur or glow, sized so player names render at 14 px or more.
 * Taps: every ghost is a button. The ball, rings and effects never take pointer events.
 */
import type { Slot } from "../engine/types";
import type { Side } from "../engine/roster";
import type { TeamSnapshot } from "../engine/dualMatch";
import type { RallyPlan } from "../engine/rally";
import { buildLegs, viewAt, totalTime, key, type RallyView } from "../engine/rallyView";
import { useRallyElapsed } from "../hooks/useRallyElapsed";
import { GhostFigure, type GhostTone } from "./GhostFigure";
import { W, H, NET_Y, COURT_TOP, COURT_BOTTOM, cell, serviceSpot, behindEndLine, type Cell } from "../engine/geometry";

export interface BenchGhost { id: string; name: string; role: string; blocked?: boolean; previewed?: boolean }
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
/** Player-name size in court units. At the smallest tablet layout the court renders >= 1.15x, so >= 14 px. */
export const NAME_FONT = 12.5;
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
      <ellipse cx={at.x} cy={at.y} rx={22} ry={7} fill={r.fill} stroke={r.stroke} strokeWidth={2} strokeDasharray={r.dash} />
      {pulse && <ellipse className="aim-pulse" cx={at.x} cy={at.y} rx={22} ry={7} fill="none" stroke={r.stroke} strokeWidth={1.6} />}
    </g>
  );
}

// ── a ghost standing in its zone ─────────────────────────────────────────────
function CellView({ c, slot, team, name, note, mark, tone, actor, rm, onTap, pulse }: {
  c: Cell; slot: Slot; team: Side; name: string; note?: string; mark: Mark; tone: GhostTone;
  actor: RallyView["actors"][string] | undefined; rm: boolean; onTap: () => void; pulse: boolean;
}) {
  const cx = c.x + c.w / 2;
  const s = 0.9;
  const ground = { x: cx, y: c.y + 52 };
  const nameColor = mark === "committed" ? "#bbf7d0" : mark === "preview" ? "#e0e7ff" : mark === "target" ? "#fed7aa" : "#f1f5f9";
  return (
    <g onClick={onTap} style={{ cursor: "pointer" }} role="button" aria-label={`${name}, slot ${slot}`} data-mark={mark ?? "none"}>
      <rect x={c.x} y={c.y} width={c.w} height={c.h} fill="transparent" />
      {mark && <Ring at={ground} mark={mark} pulse={pulse && mark === "target" && !rm} />}
      <g className={mark === "preview" && !rm ? "ghost-slide" : undefined}>
        <GhostFigure x={cx - 20 * s} y={c.y + 4} scale={s} team={team} tone={tone} pose={actor?.pose ?? "idle"}
          label={slot} lift={actor?.lift ?? 0} shake={actor?.shake ?? 0} bob={!rm} delay={(slot % 3) * 0.4} />
      </g>
      <text x={cx} y={c.y + 72} textAnchor="middle" fontSize={NAME_FONT} fontWeight={700} fill={nameColor}
        data-testid="player-name" pointerEvents="none" {...TEXT}>
        {mark === "committed" ? "✓ " : ""}{short(name)}
      </text>
      {note && (
        <text x={cx} y={c.y + 85} textAnchor="middle" fontSize={10} fontWeight={700}
          fill={mark === "committed" ? "#86efac" : "#c7d2fe"} pointerEvents="none" {...TEXT}>{note}</text>
      )}
    </g>
  );
}

// ── the active server, behind their own end line ─────────────────────────────
function ServerView({ side, name, actor, rm, onTap }: {
  side: Side; name: string; actor: RallyView["actors"][string] | undefined; rm: boolean; onTap: () => void;
}) {
  const sp = serviceSpot(side);
  const cx = sp.x + 20 * sp.scale;
  return (
    <g onClick={onTap} style={{ cursor: "pointer" }} role="button" aria-label={`${name}, slot 1`}
      data-testid={`server-${side}`} data-behind-end-line={behindEndLine(side, sp.hand)}>
      <rect x={cx - 44} y={sp.y - 4} width={88} height={sp.plateY - sp.y + 22} fill="transparent" />
      <GhostFigure x={sp.x} y={sp.y} scale={sp.scale} team={side} tone="server" pose={actor?.pose ?? "idle"} label={1} bob={!rm} />
      <circle cx={cx + 21} cy={sp.y + 4} r={7} fill="#facc15" pointerEvents="none" />
      <text x={cx + 21} y={sp.y + 7.5} textAnchor="middle" fontSize={9} fontWeight={800} fill="#1c1917" pointerEvents="none" {...TEXT}>S</text>
      <text x={cx} y={sp.plateY + 12} textAnchor="middle" fontSize={NAME_FONT} fontWeight={700} fill="#fef08a"
        data-testid="player-name" pointerEvents="none" {...TEXT}>{short(name)}</text>
    </g>
  );
}

// ── a team's bench, on the sideline ──────────────────────────────────────────
function BenchStrip({ side, ghosts, used, cap, x0, y }: { side: Side; ghosts: BenchGhost[]; used: number; cap: number; x0: number; y: number }) {
  const left = cap - used;
  const color = left === 0 ? "#fca5a5" : left === 1 ? "#fdba74" : "#86efac";
  return (
    <g data-testid={`bench-${side}`} pointerEvents="none">
      <text data-testid={`subs-${side}`} x={x0} y={y + 10} fontSize={10.5} fontWeight={800} fill={color} {...TEXT}>
        BENCH · {used}/{cap} subs used · {left === 0 ? "none left" : `${left} left`}
      </text>
      {ghosts.map((g, i) => {
        const gx = x0 + i * 112;   // room for a 12.5-unit name and its role line
        return (
          <g key={`${g.id}${i}`} opacity={g.previewed ? 0.35 : 1}>
            <GhostFigure x={gx + 2} y={y + 16} scale={0.55} team={side} tone={g.blocked ? "dim" : "normal"} />
            <text x={gx + 30} y={y + 32} fontSize={NAME_FONT} fontWeight={700} fill={g.blocked ? "#94a3b8" : "#f1f5f9"} data-testid="player-name" {...TEXT}>{short(g.name)}</text>
            <text x={gx + 30} y={y + 45} fontSize={10} fill="#cbd5e1" {...TEXT}>{g.blocked ? "can't enter" : g.role}</text>
          </g>
        );
      })}
    </g>
  );
}

// ── the finish, read from the plan (no glow on the label) ───────────────────
function FinishFx({ view, plan }: { view: RallyView; plan: RallyPlan }) {
  const { x, y } = view.fxAt;
  const q = view.fxQ, e = 1 - Math.pow(1 - q, 3), done = view.stage === "done";
  // The label sits on the net, above the finish column: names are never on the net line,
  // so it can't cover a player's name the way a label above the ball could.
  const lx = Math.min(W - 54, Math.max(54, x));
  const ly = NET_Y + 5;
  const ring = done ? 0.45 : (1 - q) * 0.95;
  const save = plan.finish === "save";
  const c = save ? (plan.final === "ace" ? "#fde047" : "#67e8f9") : "#f87171";
  return (
    <g data-testid={save ? "fx-save" : "fx-impact"}>
      <ellipse cx={x} cy={y} rx={8 + 34 * e} ry={(8 + 34 * e) * 0.45} fill="none" stroke={c} strokeWidth={3} opacity={ring} />
      {save
        ? plan.sparks.map((a, i) => {
            const r = 14 + 28 * e, sx = x + Math.cos((a * Math.PI) / 180) * r, sy = y + Math.sin((a * Math.PI) / 180) * r * 0.55;
            return <path key={i} d={`M${sx} ${sy - 4}L${sx + 1.6} ${sy - 1.6}L${sx + 4} ${sy}L${sx + 1.6} ${sy + 1.6}L${sx} ${sy + 4}L${sx - 1.6} ${sy + 1.6}L${sx - 4} ${sy}L${sx - 1.6} ${sy - 1.6}Z`} fill={c} opacity={done ? 0.55 : 1 - q * 0.6} />;
          })
        : plan.sparks.slice(0, 5).map((a, i) => {
            const len = 6 + 20 * Math.min(1, q * 2), rad = (a * Math.PI) / 180;
            return <line key={i} x1={x + Math.cos(rad) * 5} y1={y + Math.sin(rad) * 3} x2={x + Math.cos(rad) * len} y2={y + Math.sin(rad) * len * 0.55} stroke="#fecaca" strokeWidth={2} strokeLinecap="round" opacity={done ? 0.7 : 1} />;
          })}
      <rect x={lx - 46} y={ly - 15} width={92} height={21} rx={5} fill="#070a16" stroke={c} strokeWidth={1.2} />
      <text x={lx} y={ly} textAnchor="middle" fontSize={14} fontWeight={900} fill={c} {...TEXT}>{plan.label}</text>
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
  const elapsed = useRallyElapsed(rally?.runId ?? 0, !!rally?.active, rm, total, onRallyDone ?? (() => {}));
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
    // The target ring wins over a preview ring on the same player; the name still says "Preview".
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
      role="img" aria-label="Court. Midnight Mob on top, your team below."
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
      data-leg={view ? view.legIndex : undefined}>
      <defs>
        <filter id="ball-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2.4" />
        </filter>
        <radialGradient id="g-orb" cx="40%" cy="35%" r="70%">
          <stop offset="0" stopColor="#ffffff" /><stop offset="0.55" stopColor="#e9d5ff" /><stop offset="1" stopColor="#8b5cf6" />
        </radialGradient>
        {!rm && (
          <style>{`
            @keyframes ghost-bob { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-2px); } }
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
        <path key={i} d={`M${i * 24} 0 L${i * 24 + 12} 10 L${i * 24 + 24} 0 Z`} fill={i % 2 ? "#9a3412" : "#5b21b6"} opacity={0.5} />
      ))}

      {/* the court: outline and net only */}
      <rect data-testid="court-outline" x={2} y={COURT_TOP} width={W - 4} height={COURT_BOTTOM - COURT_TOP} fill="none" stroke="#67e8f9" strokeWidth={1.6} opacity={0.55} />
      <line x1={0} y1={NET_Y} x2={W} y2={NET_Y} stroke="#a5f3fc" strokeWidth={2.4} opacity={0.75} />
      {[6, W - 6].map((lx) => <circle key={lx} cx={lx} cy={NET_Y} r={4.5} fill="#f97316" pointerEvents="none" />)}

      {renderTeam("away")}
      {renderTeam("home")}

      <BenchStrip side="away" ghosts={bench.away} used={awaySnap.substitutionCount} cap={awaySnap.substitutionCap} x0={112} y={16} />
      <BenchStrip side="home" ghosts={bench.home} used={homeSnap.substitutionCount} cap={homeSnap.substitutionCap} x0={8} y={COURT_BOTTOM + 14} />

      {view && rally && (
        <g pointerEvents="none">
          {stage === "flight" && (
            <path d={serveD} fill="none" stroke="#ffedd5" strokeWidth={1.6} opacity={0.75} pathLength={100}
              strokeDasharray={`${view.trailP * 100} 100`} data-testid="serve-trail" />
          )}
          {view.showBall && <ellipse cx={view.shadow.x} cy={view.shadow.y + 3} rx={view.ballR * 1.4} ry={view.ballR * 0.5} fill="#000" opacity={0.4 * view.ballOpacity} />}
          {tail.map((t, i) => <circle key={i} cx={t.x} cy={t.y} r={t.r} fill="#c4b5fd" opacity={t.o} />)}
          {view.showBall && (
            <g opacity={view.ballOpacity}>
              <circle cx={view.ball.x} cy={view.ball.y} r={view.ballR + 4} fill="#a78bfa" opacity={0.35} filter="url(#ball-glow)" />
              <circle data-testid="rally-ball" cx={view.ball.x} cy={view.ball.y} r={view.ballR} fill="url(#g-orb)" stroke="#f5f3ff" strokeWidth={0.8} />
            </g>
          )}
          {(stage === "react" || stage === "done") && <FinishFx view={view} plan={rally.plan} />}
        </g>
      )}
    </svg>
  );
}
