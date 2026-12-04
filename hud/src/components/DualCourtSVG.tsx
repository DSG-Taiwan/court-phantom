/**
 * Court Phantom — DualCourtSVG (the one live court)
 *
 * A haunted gym, kept clean between actions: spectral court lines, original ghost players,
 * a bench on each sideline, and nothing else until something happens.
 *
 *   Aim       a small marker on the floor at the selected receiver's feet (a short pulse when it moves)
 *   Serve     the active server stands in the service band BEHIND their own end line.
 *             The ball leaves that ghost's raised hand and flies to the receiver's feet.
 *   Rally     the ball follows the real events: pass, set, attack, dig, counter-attack.
 *   Finish    a save (we win the point) or an impact (they do), read from the plan.
 *   Reduced   the final frame is drawn at once: same ghosts, same ball, same finish, as a still.
 *
 * Taps: every ghost is a button. The ball, effects and markers never take pointer events.
 */
import type { Slot } from "../engine/types";
import type { Side } from "../engine/roster";
import type { TeamSnapshot } from "../engine/dualMatch";
import type { RallyPlan } from "../engine/rally";
import { buildLegs, viewAt, totalTime, key, type RallyView } from "../engine/rallyView";
import { useRallyElapsed } from "../hooks/useRallyElapsed";
import { GhostFigure, type GhostTone } from "./GhostFigure";
import {
  W, H, NET_Y, ROW_H, COL_W, COURT_TOP, COURT_BOTTOM, cell, feet, serviceSpot, behindEndLine, type Cell,
} from "../engine/geometry";

export interface BenchGhost { id: string; name: string; role: string; blocked?: boolean; previewed?: boolean }
export interface Preview { slot: Slot; pid: string; name: string }
export interface RallyProp { runId: number; active: boolean; plan: RallyPlan }
type Names = Record<string, string>;

export interface DualCourtProps {
  homeSnap: TeamSnapshot; awaySnap: TeamSnapshot;
  names: { home: Names; away: Names };
  serving: Side;
  aim: { side: Side; slot: Slot };
  previews: { home?: Preview; away?: Preview };
  committed: { home?: Slot; away?: Slot };
  bench: { home: BenchGhost[]; away: BenchGhost[] };
  subLabels: { home: string; away: string };
  reducedMotion: boolean;
  rally?: RallyProp | null;
  onRallyDone?: () => void;
  onPlayerTap: (side: Side, slot: Slot) => void;
}

const SLOTS: Slot[] = [1, 2, 3, 4, 5, 6];
const short = (n: string) => (n.length <= 11 ? n : `${n[0]}. ${n.split(" ").pop()!.slice(0, 9)}`);

// ── a ghost standing in its cell ─────────────────────────────────────────────
function CellView({ c, slot, team, name, tone, pose, lift, shake, tag, aimed, slide, rm, onTap }: {
  c: Cell; slot: Slot; team: Side; name: string; tone: GhostTone; pose: RallyView["actors"][string] | undefined;
  lift: number; shake: number; tag?: string; aimed: boolean; slide: boolean; rm: boolean; onTap: () => void;
}) {
  const cx = c.x + c.w / 2;
  const s = 0.9;
  const edge = tone === "confirmed" ? "#22c55e" : tone === "preview" ? "#818cf8" : aimed ? "#fb923c" : "#334155";
  const plateH = tag ? 27 : 17;
  return (
    <g onClick={onTap} style={{ cursor: "pointer" }} role="button" aria-label={`${name}, slot ${slot}`}>
      <rect x={c.x} y={c.y} width={c.w} height={c.h} fill="transparent" />
      <g className={slide && !rm ? "ghost-slide" : undefined}>
        <GhostFigure x={cx - 20 * s} y={c.y + 6} scale={s} team={team} tone={tone} pose={pose?.pose ?? "idle"}
          label={slot} lift={lift} shake={shake} bob={!rm} delay={(slot % 3) * 0.4} />
      </g>
      <text x={c.x + 8} y={c.y + 13} fill="#475569" fontSize={8} fontWeight={700} pointerEvents="none">{slot}</text>
      <rect x={cx - 41} y={c.y + 58} width={82} height={plateH} rx={5} fill="#070a16" stroke={edge} strokeWidth={aimed ? 1.6 : 1} opacity={0.94} pointerEvents="none" />
      <text x={cx} y={c.y + 70} textAnchor="middle" fill="#e2e8f0" fontSize={10.5} fontWeight={700} pointerEvents="none">{short(name)}</text>
      {tag && <text x={cx} y={c.y + 81} textAnchor="middle" fill={edge} fontSize={8.5} fontWeight={700} pointerEvents="none">{tag}</text>}
    </g>
  );
}

// ── the active server, behind their own end line ─────────────────────────────
function ServerView({ side, name, pose, rm, onTap }: {
  side: Side; name: string; pose: RallyView["actors"][string] | undefined; rm: boolean; onTap: () => void;
}) {
  const sp = serviceSpot(side);
  const cx = sp.x + 20 * sp.scale;
  return (
    <g onClick={onTap} style={{ cursor: "pointer" }} role="button" aria-label={`${name}, slot 1`}
      data-testid={`server-${side}`} data-behind-end-line={behindEndLine(side, sp.hand)}>
      <rect x={cx - 44} y={sp.y - 4} width={88} height={sp.plateY - sp.y + 24} fill="transparent" />
      <GhostFigure x={sp.x} y={sp.y} scale={sp.scale} team={side} tone="server" pose={pose?.pose ?? "idle"} label={1} bob={!rm} />
      <circle cx={cx + 20} cy={sp.y + 4} r={6.5} fill="#facc15" pointerEvents="none" />
      <text x={cx + 20} y={sp.y + 7} textAnchor="middle" fontSize={8.5} fontWeight={800} fill="#1c1917" pointerEvents="none">S</text>
      <rect x={cx - 41} y={sp.plateY} width={82} height={17} rx={5} fill="#070a16" stroke="#facc15" strokeWidth={1} opacity={0.94} pointerEvents="none" />
      <text x={cx} y={sp.plateY + 12} textAnchor="middle" fill="#fef9c3" fontSize={10.5} fontWeight={700} pointerEvents="none">{short(name)}</text>
    </g>
  );
}

// ── a team's bench and sub count ─────────────────────────────────────────────
function BenchStrip({ side, ghosts, label, x0, y }: { side: Side; ghosts: BenchGhost[]; label: string; x0: number; y: number }) {
  const left = label.match(/(\d+) subs? left|no subs left/)?.[0] ?? "";
  const used = label.split(" · ")[0];
  const lowOrNone = /no subs left|^1 sub left/.test(left);
  const color = left === "no subs left" ? "#f87171" : lowOrNone ? "#fb923c" : "#4ade80";
  return (
    <g data-testid={`bench-${side}`} pointerEvents="none">
      <g data-testid={`subs-${side}`}>
        <rect x={x0} y={y} width={146} height={17} rx={8.5} fill="#070a16" stroke={color} strokeWidth={1} />
        <text x={x0 + 73} y={y + 12} textAnchor="middle" fontSize={10} fontWeight={800} fill={color}>{used} · {left}</text>
      </g>
      {ghosts.map((g, i) => {
        const gx = x0 + 6 + i * 76;
        return (
          <g key={`${g.id}${i}`} opacity={g.previewed ? 0.35 : 1}>
            <GhostFigure x={gx + 12} y={y + 22} scale={0.5} team={side} tone={g.blocked ? "dim" : "normal"} />
            {g.blocked && (
              <g stroke="#f87171" strokeWidth={1.6} strokeLinecap="round">
                <line x1={gx + 36} y1={y + 22} x2={gx + 44} y2={y + 30} /><line x1={gx + 44} y1={y + 22} x2={gx + 36} y2={y + 30} />
              </g>
            )}
            <text x={gx + 26} y={y + 58} textAnchor="middle" fontSize={9.5} fontWeight={700} fill={g.blocked ? "#64748b" : "#e2e8f0"}>{short(g.name)}</text>
            <text x={gx + 26} y={y + 68} textAnchor="middle" fontSize={7.5} fill="#94a3b8">{g.role}</text>
          </g>
        );
      })}
    </g>
  );
}

// ── the finish, read from the plan ───────────────────────────────────────────
function FinishFx({ view, plan }: { view: RallyView; plan: RallyPlan }) {
  const { x, y } = view.fxAt;
  const q = view.fxQ, e = 1 - Math.pow(1 - q, 3), done = view.stage === "done";
  const lx = Math.min(W - 52, Math.max(52, x));
  const ly = Math.max(14, Math.min(H - 12, y - 40));
  const ring = done ? 0.4 : (1 - q) * 0.95;
  if (plan.finish === "save") {
    const c = plan.final === "ace" ? "#fde047" : "#67e8f9";
    return (
      <g data-testid="fx-save">
        <ellipse cx={x} cy={y} rx={8 + 36 * e} ry={(8 + 36 * e) * 0.5} fill="none" stroke={c} strokeWidth={3} opacity={ring} />
        {plan.sparks.map((a, i) => {
          const r = 14 + 30 * e, sx = x + Math.cos((a * Math.PI) / 180) * r, sy = y + Math.sin((a * Math.PI) / 180) * r * 0.6;
          return <path key={i} d={`M${sx} ${sy - 4}L${sx + 1.6} ${sy - 1.6}L${sx + 4} ${sy}L${sx + 1.6} ${sy + 1.6}L${sx} ${sy + 4}L${sx - 1.6} ${sy + 1.6}L${sx - 4} ${sy}L${sx - 1.6} ${sy - 1.6}Z`} fill={c} opacity={done ? 0.5 : 1 - q * 0.6} />;
        })}
        <text x={lx} y={ly} textAnchor="middle" fontSize={15} fontWeight={900} fill={c} stroke="#050816" strokeWidth={3.5} paintOrder="stroke">{plan.label}</text>
      </g>
    );
  }
  return (
    <g data-testid="fx-impact">
      <ellipse cx={x} cy={y} rx={6 + 32 * e} ry={(6 + 32 * e) * 0.5} fill="none" stroke="#f87171" strokeWidth={3} opacity={ring} />
      {plan.sparks.slice(0, 5).map((a, i) => {
        const len = 6 + 22 * Math.min(1, q * 2), rad = (a * Math.PI) / 180;
        return <line key={i} x1={x + Math.cos(rad) * 5} y1={y + Math.sin(rad) * 3} x2={x + Math.cos(rad) * len} y2={y + Math.sin(rad) * len * 0.6} stroke="#fecaca" strokeWidth={2} strokeLinecap="round" opacity={done ? 0.7 : 1} />;
      })}
      <text x={lx} y={ly} textAnchor="middle" fontSize={15} fontWeight={900} fill="#f87171" stroke="#050816" strokeWidth={3.5} paintOrder="stroke">{plan.label}</text>
    </g>
  );
}

// ── the court ────────────────────────────────────────────────────────────────
export function DualCourtSVG({
  homeSnap, awaySnap, names, serving, aim, previews, committed, bench, subLabels,
  reducedMotion: rm, rally, onRallyDone, onPlayerTap,
}: DualCourtProps) {
  const legs = rally?.active ? buildLegs(rally.plan) : null;
  const total = legs ? totalTime(legs) : 0;
  const elapsed = useRallyElapsed(rally?.runId ?? 0, !!rally?.active, rm, total, onRallyDone ?? (() => {}));
  const view = rally && legs ? viewAt(rally.plan, legs, elapsed) : null;
  const stage = view ? view.stage : "idle";
  const hand = serviceSpot(serving).hand;
  const aimFeet = feet(aim.side, aim.slot);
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

  const renderTeam = (side: Side) => SLOTS.map((slot) => {
    const snap = snaps[side];
    const pid = snap.lineup[slot] ?? "";
    const name = names[side][pid] ?? pid;
    const pre = previews[side];
    const isPre = pre?.slot === slot;
    const isDone = committed[side] === slot;
    const actor = view?.actors[key(side, slot)];
    const aimed = aim.side === side && aim.slot === slot;
    // The server stands behind the end line until the ball is well on its way, then steps onto the court.
    const stepsOn = !!view && stage !== "idle" && stage !== "windup" && !(stage === "flight" && view.flightP < 0.5);
    if (side === serving && slot === 1 && !stepsOn) {
      return <ServerView key={`${side}${slot}`} side={side} name={name} pose={actor} rm={rm} onTap={() => onPlayerTap(side, slot)} />;
    }
    const tone: GhostTone = isDone ? "confirmed" : isPre ? "preview" : "normal";
    return (
      <CellView key={`${side}${slot}`} c={cell(side, slot)} slot={slot} team={side}
        name={isPre && !isDone ? pre!.name : name} tone={tone} pose={actor}
        lift={actor?.lift ?? 0} shake={actor?.shake ?? 0}
        tag={isDone ? (side === "home" ? "confirmed ✓" : "subbed in ✓") : isPre ? "ghost" : undefined}
        aimed={aimed && !view} slide={isPre && !isDone} rm={rm} onTap={() => onPlayerTap(side, slot)} />
    );
  });

  return (
    <div className="cp-court-tilt" data-testid="court-tilt">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" className="cp-court-svg" data-testid="court"
        role="img" aria-label="Haunted gym court. Midnight Mob on top, your team below."
        data-rally-stage={stage} data-serving={serving}
        data-finish={rally?.active ? rally.plan.finish : undefined}
        data-verdict={rally?.active ? rally.plan.winner : undefined}
        data-final={rally?.active ? rally.plan.final : undefined}
        data-seed={rally?.active ? rally.plan.seed : undefined}
        data-from={`${serving}-1`} data-to={`${aim.side}-${aim.slot}`}
        data-from-x={hand.x.toFixed(1)} data-from-y={hand.y.toFixed(1)}
        data-court-top={COURT_TOP} data-court-bottom={COURT_BOTTOM}
        data-landing-x={legs ? legs[0]!.to.x.toFixed(1) : undefined}
        data-landing-y={legs ? legs[0]!.to.y.toFixed(1) : undefined}
        data-flight-p={view ? view.flightP.toFixed(3) : undefined}
        data-leg={view ? view.legIndex : undefined}>
        <defs>
          <filter id="soft-glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="2.4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <filter id="ghost-glow-violet" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="2" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <radialGradient id="g-orb" cx="40%" cy="35%" r="70%">
            <stop offset="0" stopColor="#ffffff" /><stop offset="0.55" stopColor="#e9d5ff" /><stop offset="1" stopColor="#8b5cf6" />
          </radialGradient>
          {!rm && (
            <style>{`
              @keyframes ghost-bob { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-2.2px); } }
              .ghost-bob { animation: ghost-bob 3.2s ease-in-out infinite; }
              @keyframes ghost-slide { from { opacity: 0; transform: translateY(70px); } to { opacity: 1; transform: translateY(0); } }
              .ghost-slide { animation: ghost-slide .5s cubic-bezier(.22,.68,0,1.1) both; }
              @keyframes aim-pulse { 0% { transform: scale(.6); opacity: .9; } 100% { transform: scale(2.4); opacity: 0; } }
              .aim-pulse { animation: aim-pulse .7s ease-out 1 both; transform-box: fill-box; transform-origin: center; }
              @keyframes lantern { 0%,100% { opacity: .95; } 45% { opacity: .6; } 60% { opacity: 1; } }
              .lantern { animation: lantern 2.6s ease-in-out infinite; }
            `}</style>
          )}
        </defs>

        {/* bunting: the only wall dressing */}
        {Array.from({ length: 15 }, (_, i) => (
          <path key={i} d={`M${i * 24} 0 L${i * 24 + 12} 11 L${i * 24 + 24} 0 Z`} fill={i % 2 ? "#9a3412" : "#5b21b6"} opacity={0.55} />
        ))}

        {/* court lines only: no fills on either half */}
        <rect data-testid="court-outline" x={2} y={COURT_TOP} width={W - 4} height={COURT_BOTTOM - COURT_TOP} fill="none" stroke="#67e8f9" strokeWidth={1.6} opacity={0.5} />
        {[1, 2].map((i) => <line key={i} x1={i * COL_W} y1={COURT_TOP} x2={i * COL_W} y2={COURT_BOTTOM} stroke="#67e8f9" strokeWidth={0.7} opacity={0.14} />)}
        <line x1={2} y1={NET_Y - 2 - ROW_H} x2={W - 2} y2={NET_Y - 2 - ROW_H} stroke="#67e8f9" strokeWidth={1} strokeDasharray="5 4" opacity={0.32} />
        <line x1={2} y1={NET_Y + 2 + ROW_H} x2={W - 2} y2={NET_Y + 2 + ROW_H} stroke="#67e8f9" strokeWidth={1} strokeDasharray="5 4" opacity={0.32} />

        {renderTeam("away")}

        {/* net and lanterns */}
        <line x1={0} y1={NET_Y} x2={W} y2={NET_Y} stroke="#a5f3fc" strokeWidth={2} opacity={0.7} filter="url(#soft-glow)" />
        {Array.from({ length: 22 }, (_, i) => <line key={i} x1={i * (W / 22)} y1={NET_Y - 4} x2={i * (W / 22)} y2={NET_Y + 4} stroke="#475569" strokeWidth={0.5} />)}
        {[8, W - 8].map((lx) => (
          <g key={lx} className={rm ? undefined : "lantern"} pointerEvents="none">
            <circle cx={lx} cy={NET_Y} r={8} fill="#fb923c" opacity={0.25} />
            <circle cx={lx} cy={NET_Y} r={5} fill="#f97316" />
          </g>
        ))}

        {renderTeam("home")}

        {/* benches and sub counts */}
        <BenchStrip side="away" ghosts={bench.away} label={subLabels.away} x0={150} y={16} />
        <BenchStrip side="home" ghosts={bench.home} label={subLabels.home} x0={8} y={COURT_BOTTOM + 8} />

        {/* aim: one small marker at the receiver's feet. A short pulse when it moves. */}
        {!view && (
          <g data-testid="aim-marker" key={`${aim.side}-${aim.slot}-${serving}`} pointerEvents="none">
            <ellipse cx={aimFeet.x} cy={aimFeet.y} rx={13} ry={5} fill="none" stroke="#fb923c" strokeWidth={1.8} />
            <circle cx={aimFeet.x} cy={aimFeet.y} r={1.8} fill="#fdba74" />
            {!rm && <ellipse className="aim-pulse" cx={aimFeet.x} cy={aimFeet.y} rx={13} ry={5} fill="none" stroke="#fb923c" strokeWidth={1.4} />}
          </g>
        )}

        {/* rally: the serve arc is drawn as the ball flies, then it is gone */}
        {view && rally && (
          <g pointerEvents="none">
            {(stage === "flight") && (
              <path d={serveD} fill="none" stroke="#ffedd5" strokeWidth={1.6} opacity={0.75} pathLength={100}
                strokeDasharray={`${view.trailP * 100} 100`} data-testid="serve-trail" />
            )}
            {view.showBall && <ellipse cx={view.shadow.x} cy={view.shadow.y + 3} rx={view.ballR * 1.4} ry={view.ballR * 0.5} fill="#000" opacity={0.4 * view.ballOpacity} />}
            {tail.map((t, i) => <circle key={i} cx={t.x} cy={t.y} r={t.r} fill="#c4b5fd" opacity={t.o} />)}
            {view.showBall && (
              <g opacity={view.ballOpacity}>
                <circle cx={view.ball.x} cy={view.ball.y} r={view.ballR + 4} fill="#a78bfa" opacity={0.35} filter="url(#soft-glow)" />
                <circle data-testid="rally-ball" cx={view.ball.x} cy={view.ball.y} r={view.ballR} fill="url(#g-orb)" stroke="#f5f3ff" strokeWidth={0.8} />
              </g>
            )}
            {(stage === "react" || stage === "done") && <FinishFx view={view} plan={rally.plan} />}
          </g>
        )}
      </svg>
    </div>
  );
}
