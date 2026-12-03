/**
 * Court Phantom — DualCourtSVG (the one live court)
 *
 * A haunted gym seen from the coach's seat. Away half on top, home half below,
 * both benches on the sidelines. Every player is an original ghost silhouette.
 *
 * Rally: when `rally` is active the ball flies from the real opposing server's
 * cell to the receiver's cell. The receiver ghost braces, then either SAVES
 * (we win the point) or takes the IMPACT (they win it). The finish is read from
 * the rally plan, never chosen here. Reduced motion draws the final frame at once.
 *
 * Taps: every ghost cell is a button. The trail, the lighting and the effects all
 * ignore pointer events, so the receiver under the trail stays tappable.
 */

import React from "react";
import type { Slot } from "../engine/types";
import type { TeamSnapshot } from "../engine/dualMatch";
import type { RallyPlan } from "../engine/rally";
import { viewAt, type GhostPose, type RallyView } from "../engine/rallyView";
import { useRallyElapsed } from "../hooks/useRallyElapsed";
import { GhostFigure, type GhostTone } from "./GhostFigure";
import { W, H, NET_Y, ROW_H, COL_W, homeCell, awayCell, cc, type Cell } from "./courtGeometry";

export interface BenchGhost { id: string; name: string; blocked?: boolean; previewed?: boolean }
export interface RallyProp { runId: number; active: boolean; plan: RallyPlan }

export interface DualCourtProps {
  homeSnap: TeamSnapshot;
  awaySnap: TeamSnapshot;
  homePlayerNames: Record<string, string>;
  awayPlayerNames: Record<string, string>;
  homeTargetSlot: Slot;
  /** Slot the swap applies to. The ghost and the confirmed mark belong here, not at the aimed zone. */
  homeGhostSlot: Slot;
  awayServingSlot: Slot;
  homeGhostPlayerId?: string | null;
  homeGhostName?: string;
  awayGhostSlot?: Slot | null;
  awayGhostPlayerId?: string | null;
  awayGhostName?: string;
  homeConfirmed: boolean;
  awayConfirmed: boolean;
  homeBench: BenchGhost[];
  awayBench: BenchGhost[];
  reducedMotion: boolean;
  rally?: RallyProp | null;
  onRallyDone?: () => void;
  onPlayerTap: (side: "home" | "away", slot: Slot) => void;
}

const SLOTS: Slot[] = [1, 2, 3, 4, 5, 6];
const shortName = (n: string) => {
  if (n.length <= 11) return n;
  const p = n.trim().split(" ");
  return p.length === 1 ? p[0]!.slice(0, 11) : `${p[0]![0]}. ${p[p.length - 1]!.slice(0, 9)}`;
};

// ---------------------------------------------------------------------------
// Sub-count badge (both teams, always on the court)
// ---------------------------------------------------------------------------
function SubBadge({ x, y, used, cap, side }: { x: number; y: number; used: number; cap: number; side: "home" | "away" }) {
  const left = cap - used;
  const color = left === 0 ? "#f87171" : left <= 2 ? "#fb923c" : "#4ade80";
  return (
    <g data-testid={`subs-${side}`} pointerEvents="none">
      <rect x={x} y={y} width={78} height={30} rx={8} fill="#070a16" stroke={color} strokeWidth={1.2} opacity={0.95} />
      <text x={x + 39} y={y + 12} textAnchor="middle" fill={color} fontSize={10.5} fontWeight={800}>
        {side === "home" ? "US" : "OPP"} {used}/{cap}
      </text>
      <text x={x + 39} y={y + 24} textAnchor="middle" fill="#94a3b8" fontSize={8}>
        {left === 0 ? "no subs left" : `${left} sub${left === 1 ? "" : "s"} left`}
      </text>
    </g>
  );
}

// ---------------------------------------------------------------------------
// One ghost on court: ghost silhouette + name plate + tap target
// ---------------------------------------------------------------------------
function CellView({
  cell, slot, team, label, plateName, tone, pose, lift, shake, tag, isServer, targeted, previewSlide,
  reducedMotion, onTap,
}: {
  cell: Cell; slot: Slot; team: "home" | "away"; label: string; plateName: string;
  tone: GhostTone; pose: GhostPose; lift: number; shake: number;
  tag?: string; isServer: boolean; targeted: boolean; previewSlide: boolean;
  reducedMotion: boolean; onTap: () => void;
}) {
  const { x: cx } = cc(cell);
  const s = 0.9;
  const plateH = tag ? 27 : 17;
  const plateTop = cell.y + 58;
  const plateColor = tone === "targeted" ? "#ef4444" : tone === "confirmed" ? "#22c55e" :
    tone === "preview" ? "#818cf8" : isServer ? "#facc15" : "#334155";
  return (
    <g onClick={onTap} style={{ cursor: "pointer" }} role="button" aria-label={`${label}, slot ${slot}`}>
      <rect x={cell.x} y={cell.y} width={cell.w} height={cell.h} fill="transparent" />
      {targeted && (
        <ellipse cx={cx} cy={cell.y + 34} rx={34} ry={36} fill="rgba(239,68,68,0.10)" stroke="#ef4444" strokeWidth={1.4}
          className={reducedMotion ? undefined : "threat-halo"} opacity={reducedMotion ? 0.75 : undefined} pointerEvents="none" />
      )}
      <g className={previewSlide && !reducedMotion ? "ghost-slide" : undefined}>
        <GhostFigure x={cx - 20 * s} y={cell.y + 6} scale={s} team={team} tone={tone} pose={pose}
          label={slot} lift={lift} shake={shake} bob={!reducedMotion} delay={(slot % 3) * 0.4} />
      </g>
      <text x={cell.x + 8} y={cell.y + 13} fill="#64748b" fontSize={8} fontWeight={700} pointerEvents="none">{slot}</text>
      {isServer && (
        <g pointerEvents="none">
          <circle cx={cell.x + cell.w - 14} cy={cell.y + 12} r={7} fill="#facc15" />
          <text x={cell.x + cell.w - 14} y={cell.y + 15} textAnchor="middle" fontSize={9} fontWeight={800} fill="#1c1917">S</text>
        </g>
      )}
      <rect x={cx - 41} y={plateTop} width={82} height={plateH} rx={5} fill="#070a16" stroke={plateColor} strokeWidth={1} opacity={0.94} pointerEvents="none" />
      <text x={cx} y={plateTop + 12} textAnchor="middle" fill="#e2e8f0" fontSize={10.5} fontWeight={700} pointerEvents="none">
        {shortName(plateName)}
      </text>
      {tag && (
        <text x={cx} y={plateTop + 23} textAnchor="middle" fill={plateColor} fontSize={8.5} fontWeight={700} pointerEvents="none">{tag}</text>
      )}
    </g>
  );
}

// ---------------------------------------------------------------------------
// Bench strip: waiting ghosts. Blocked ones are dimmed and crossed out.
// ---------------------------------------------------------------------------
function BenchStrip({ team, ghosts, y, scale, testId }: {
  team: "home" | "away"; ghosts: BenchGhost[]; y: number; scale: number; testId: string;
}) {
  return (
    <g data-testid={testId} pointerEvents="none">
      <text x={10} y={y + 14 * scale + 6} fill="#64748b" fontSize={7} fontWeight={700} letterSpacing={1}>BENCH</text>
      {ghosts.map((g, i) => {
        const x = 52 + i * 76;
        const w = 40 * scale;
        return (
          <g key={g.id} opacity={g.previewed ? 0.35 : 1}>
            <GhostFigure x={x} y={y} scale={scale} team={team} tone={g.blocked ? "dim" : "normal"} />
            {g.blocked && (
              <g stroke="#f87171" strokeWidth={1.6} strokeLinecap="round">
                <line x1={x + w - 4} y1={y} x2={x + w + 6} y2={y + 10} />
                <line x1={x + w + 6} y1={y} x2={x + w - 4} y2={y + 10} />
              </g>
            )}
            <text x={x + w / 2} y={y + 52 * scale + 10} textAnchor="middle" fontSize={9.5} fontWeight={700}
              fill={g.blocked ? "#64748b" : "#cbd5e1"}>{shortName(g.name)}</text>
          </g>
        );
      })}
    </g>
  );
}

// ---------------------------------------------------------------------------
// Finish effects, driven only by plan.finish
// ---------------------------------------------------------------------------
function FinishFx({ view, plan, reducedMotion }: { view: RallyView; plan: RallyPlan; reducedMotion: boolean }) {
  const { x, y } = view.landing;
  const q = view.fxQ;
  const ease = 1 - Math.pow(1 - q, 3);
  const done = view.stage === "done";
  const label = plan.label;
  const gold = plan.quality === "perfect";
  const front = y < NET_Y + ROW_H;
  const labelX = Math.min(W - 52, Math.max(52, x));
  const labelY = front ? NET_Y - 8 : y - 44;
  if (plan.finish === "save") {
    const ringOpacity = done ? 0.4 : (1 - q) * 0.95;
    return (
      <g data-testid="fx-save" pointerEvents="none">
        <ellipse cx={x} cy={y} rx={8 + 36 * ease} ry={(8 + 36 * ease) * 0.5} fill="none" stroke={gold ? "#fde047" : "#67e8f9"} strokeWidth={3} opacity={ringOpacity} />
        <ellipse cx={x} cy={y} rx={5 + 18 * ease} ry={(5 + 18 * ease) * 0.5} fill={gold ? "rgba(253,224,71,0.18)" : "rgba(103,232,249,0.18)"} opacity={ringOpacity} />
        {plan.sparks.map((a, i) => {
          const r = 14 + 30 * ease;
          const sx = x + Math.cos((a * Math.PI) / 180) * r;
          const sy = y + Math.sin((a * Math.PI) / 180) * r * 0.7;
          return <path key={i} d={`M${sx} ${sy - 4} L${sx + 1.6} ${sy - 1.6} L${sx + 4} ${sy} L${sx + 1.6} ${sy + 1.6} L${sx} ${sy + 4} L${sx - 1.6} ${sy + 1.6} L${sx - 4} ${sy} L${sx - 1.6} ${sy - 1.6} Z`}
            fill={gold ? "#fde047" : "#a5f3fc"} opacity={done ? 0.5 : 1 - q * 0.6} />;
        })}
        <text x={labelX} y={labelY - (reducedMotion || front ? 0 : 8 * ease)} textAnchor="middle" fontSize={14} fontWeight={900}
          fill={gold ? "#fde047" : "#67e8f9"} stroke="#050816" strokeWidth={3.5} paintOrder="stroke">{label}</text>
      </g>
    );
  }
  const ringOpacity = done ? 0.45 : (1 - q) * 0.95;
  return (
    <g data-testid="fx-impact" pointerEvents="none">
      <ellipse cx={x} cy={y} rx={6 + 32 * ease} ry={(6 + 32 * ease) * 0.5} fill="none" stroke="#f87171" strokeWidth={3} opacity={ringOpacity} />
      <ellipse cx={x} cy={y} rx={4 + 14 * ease} ry={(4 + 14 * ease) * 0.5} fill="rgba(248,113,113,0.2)" opacity={ringOpacity} />
      {plan.sparks.slice(0, 5).map((a, i) => {
        const len = 6 + 22 * Math.min(1, q * 2);
        const rad = (a * Math.PI) / 180;
        return <line key={i} x1={x + Math.cos(rad) * 5} y1={y + Math.sin(rad) * 4}
          x2={x + Math.cos(rad) * len} y2={y + Math.sin(rad) * len * 0.8}
          stroke="#fecaca" strokeWidth={2} strokeLinecap="round" opacity={done ? 0.7 : 1} />;
      })}
      <text x={labelX} y={labelY} textAnchor="middle" fontSize={14} fontWeight={900}
        fill="#f87171" stroke="#050816" strokeWidth={3.5} paintOrder="stroke">{label}</text>
    </g>
  );
}

// ---------------------------------------------------------------------------
// The court
// ---------------------------------------------------------------------------
export const DualCourtSVG: React.FC<DualCourtProps> = ({
  homeSnap, awaySnap, homePlayerNames, awayPlayerNames,
  homeTargetSlot, homeGhostSlot, awayServingSlot,
  homeGhostPlayerId, homeGhostName,
  awayGhostSlot, awayGhostPlayerId, awayGhostName,
  homeConfirmed, awayConfirmed, homeBench, awayBench,
  reducedMotion, rally, onRallyDone, onPlayerTap,
}) => {
  const server = cc(awayCell(awayServingSlot));
  const rCell = homeCell(homeTargetSlot);
  const receiver = { x: cc(rCell).x, y: rCell.y + 50 }; // the receiver's feet: where the ball meets the floor
  const setter = cc(homeCell(3));

  const elapsed = useRallyElapsed(rally?.runId ?? 0, !!rally?.active, reducedMotion, onRallyDone ?? (() => {}));
  const view: RallyView | null = rally && rally.active ? viewAt(rally.plan, elapsed, server, receiver, setter) : null;
  const stage = view ? view.stage : "idle";

  // The aim trail is the same arc the ball will fly, so the preview is honest.
  const pts: string[] = [];
  const aimLanding = view ? view.landing : receiver;
  for (let i = 0; i <= 24; i++) {
    const p = i / 24;
    const gx = server.x + (aimLanding.x - server.x) * p;
    const gy = server.y + (aimLanding.y - server.y) * p - 70 * Math.sin(Math.PI * p);
    pts.push(`${i === 0 ? "M" : "L"}${gx.toFixed(1)} ${gy.toFixed(1)}`);
  }
  const trailD = pts.join(" ");
  const trailP = view ? view.trailP : 1;

  // Tail of the ball: earlier samples of the same timeline.
  const tail: { x: number; y: number; r: number; o: number }[] = [];
  if (view && rally && elapsed !== null && (stage === "flight" || stage === "react") && !reducedMotion) {
    for (let k = 1; k <= 5; k++) {
      const v = viewAt(rally.plan, Math.max(0, elapsed - k * 38), server, receiver, setter);
      tail.push({ x: v.ball.x, y: v.ball.y, r: Math.max(1.5, view.ballR - k * 0.9), o: 0.5 - k * 0.08 });
    }
  }

  const awayTarget = (slot: Slot) => awayGhostSlot === slot && !!awayGhostPlayerId;

  return (
    <div className="cp-court-tilt" data-testid="court-tilt">
      <svg
        viewBox={`0 0 ${W} ${H}`} width="100%" className="cp-court-svg" data-testid="court"
        role="img" aria-label="Haunted gym court. Away team on top, your team below."
        data-rally-stage={stage}
        data-finish={rally?.active ? rally.plan.finish : undefined}
        data-verdict={rally?.active ? rally.plan.winner : undefined}
        data-seed={rally?.active ? rally.plan.seed : undefined}
        data-from={`away-${awayServingSlot}`} data-to={`home-${homeTargetSlot}`}
        data-from-x={server.x.toFixed(1)} data-from-y={server.y.toFixed(1)}
        data-landing-x={view ? view.landing.x.toFixed(1) : undefined}
        data-landing-y={view ? view.landing.y.toFixed(1) : undefined}
        data-flight-p={view ? view.flightP.toFixed(3) : undefined}
      >
        <defs>
          <linearGradient id="g-wall" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#24114a" /><stop offset="1" stopColor="#0b0f20" />
          </linearGradient>
          <linearGradient id="g-floor-away" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#10142b" /><stop offset="1" stopColor="#1b1a38" />
          </linearGradient>
          <linearGradient id="g-floor-home" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#252047" /><stop offset="1" stopColor="#0d1024" />
          </linearGradient>
          <pattern id="p-planks" width="22" height="40" patternUnits="userSpaceOnUse">
            <line x1="0" y1="0" x2="0" y2="40" stroke="rgba(255,255,255,0.045)" strokeWidth="1" />
            <line x1="11" y1="14" x2="11" y2="40" stroke="rgba(255,255,255,0.025)" strokeWidth="1" />
          </pattern>
          <linearGradient id="g-beam" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#c4b5fd" stopOpacity="0.30" /><stop offset="1" stopColor="#c4b5fd" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="g-vignette" cx="50%" cy="48%" r="75%">
            <stop offset="0.55" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity="0.72" />
          </radialGradient>
          <radialGradient id="g-orb" cx="40%" cy="35%" r="70%">
            <stop offset="0" stopColor="#ffffff" /><stop offset="0.55" stopColor="#e9d5ff" /><stop offset="1" stopColor="#8b5cf6" />
          </radialGradient>
          <filter id="ghost-glow-red" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="2.2" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <filter id="ghost-glow-violet" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="2" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <filter id="soft-glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="2.4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <marker id="srv-arrow" markerWidth="7" markerHeight="6" refX="6" refY="3" orient="auto">
            <polygon points="0 0, 7 3, 0 6" fill="#fb923c" />
          </marker>
          {!reducedMotion && (
            <style>{`
              @keyframes ghost-bob { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-2.2px); } }
              .ghost-bob { animation: ghost-bob 3.2s ease-in-out infinite; }
              @keyframes threat-pulse { 0%,100% { opacity: .55; } 50% { opacity: 1; } }
              .threat-halo { animation: threat-pulse 1.1s ease-in-out infinite; }
              @keyframes ghost-slide { from { opacity: 0; transform: translateY(110px); } to { opacity: 1; transform: translateY(0); } }
              .ghost-slide { animation: ghost-slide .55s cubic-bezier(.22,.68,0,1.1) both; }
              @keyframes trail-draw { from { stroke-dashoffset: 100; } to { stroke-dashoffset: 0; } }
              .aim-trail { stroke-dasharray: 100 100; animation: trail-draw .8s ease-out both; }
              @keyframes reticle { 0%,100% { transform: scale(1); opacity: .9; } 50% { transform: scale(1.18); opacity: .55; } }
              .aim-reticle { animation: reticle 1.4s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
              @keyframes lantern { 0%,100% { opacity: .95; } 45% { opacity: .6; } 60% { opacity: 1; } }
              .lantern { animation: lantern 2.6s ease-in-out infinite; }
              @keyframes drift { 0% { transform: translateY(0); opacity: 0; } 20% { opacity: .5; } 100% { transform: translateY(-46px); opacity: 0; } }
              .wisp { animation: drift 6s ease-in infinite; }
            `}</style>
          )}
        </defs>

        {/* ── Haunted gym backdrop ─────────────────────────────────────── */}
        <rect x={0} y={0} width={W} height={H} fill="#070a16" />
        <rect x={0} y={0} width={W} height={58} fill="url(#g-wall)" />
        {Array.from({ length: 15 }, (_, i) => (
          <path key={i} d={`M${i * 24} 0 L${i * 24 + 12} 15 L${i * 24 + 24} 0 Z`}
            fill={i % 2 ? "#c2410c" : "#6d28d9"} opacity={0.65} />
        ))}
        <rect x={0} y={58} width={W} height={NET_Y - 58} fill="url(#g-floor-away)" />
        <rect x={0} y={NET_Y} width={W} height={H - NET_Y} fill="url(#g-floor-home)" />
        <rect x={0} y={58} width={W} height={H - 58} fill="url(#p-planks)" />
        {/* spectral court lines */}
        <rect x={2} y={58} width={W - 4} height={2 * ROW_H * 2 + 4} fill="none" stroke="#67e8f9" strokeWidth={1.6} opacity={0.55} />
        {[1, 2].map((i) => (
          <line key={i} x1={i * COL_W} y1={58} x2={i * COL_W} y2={58 + 4 * ROW_H + 4} stroke="#67e8f9" strokeWidth={0.7} opacity={0.2} />
        ))}
        <line x1={2} y1={NET_Y - 2 - ROW_H} x2={W - 2} y2={NET_Y - 2 - ROW_H} stroke="#67e8f9" strokeWidth={1} strokeDasharray="5 4" opacity={0.4} />
        <line x1={2} y1={NET_Y + 2 + ROW_H} x2={W - 2} y2={NET_Y + 2 + ROW_H} stroke="#67e8f9" strokeWidth={1} strokeDasharray="5 4" opacity={0.4} />
        {/* spotlight beams */}
        <polygon points="40,0 100,0 230,330 -30,330" fill="url(#g-beam)" opacity={0.55} pointerEvents="none" />
        <polygon points="240,0 300,0 380,300 150,300" fill="url(#g-beam)" opacity={0.4} pointerEvents="none" />

        {/* ── Away half ───────────────────────────────────────────────── */}
        {SLOTS.map((slot) => {
          const cell = awayCell(slot);
          const pid = awaySnap.lineup[slot] ?? "";
          const onCourtName = awayPlayerNames[pid] ?? pid;
          const isServer = slot === awayServingSlot;
          const ghost = awayTarget(slot);
          const confirmed = awayConfirmed && slot === awaySnap.targetSlot;
          const tone: GhostTone = confirmed ? "confirmed" : ghost ? "preview" : isServer ? "server" : "normal";
          return (
            <CellView key={`a${slot}`} cell={cell} slot={slot} team="away" label={onCourtName}
              plateName={ghost ? (awayGhostName ?? onCourtName) : onCourtName}
              tone={tone} pose={isServer && view ? view.serverPose : "idle"} lift={0} shake={0}
              tag={confirmed ? "confirmed ✓" : ghost ? "ghost" : undefined}
              isServer={isServer} targeted={false} previewSlide={ghost}
              reducedMotion={reducedMotion} onTap={() => onPlayerTap("away", slot)} />
          );
        })}

        {/* ── Net, posts and lanterns ─────────────────────────────────── */}
        <rect x={0} y={NET_Y - 5} width={W} height={10} fill="#05070f" stroke="#64748b" strokeWidth={1.2} />
        {Array.from({ length: 22 }, (_, i) => (
          <line key={i} x1={i * (W / 22)} y1={NET_Y - 5} x2={i * (W / 22)} y2={NET_Y + 5} stroke="#334155" strokeWidth={0.5} />
        ))}
        <line x1={0} y1={NET_Y - 5} x2={W} y2={NET_Y - 5} stroke="#a5f3fc" strokeWidth={1.4} opacity={0.65} filter="url(#soft-glow)" />
        {[8, W - 8].map((lx) => (
          <g key={lx} className={reducedMotion ? undefined : "lantern"} pointerEvents="none">
            <circle cx={lx} cy={NET_Y} r={9} fill="#fb923c" opacity={0.28} />
            <circle cx={lx} cy={NET_Y} r={6} fill="#f97316" />
            <path d={`M${lx - 3} ${NET_Y - 1} L${lx - 1} ${NET_Y - 3} L${lx + 1} ${NET_Y - 1} Z M${lx + 1} ${NET_Y - 1} L${lx + 3} ${NET_Y - 3} L${lx + 4} ${NET_Y - 1} Z M${lx - 3} ${NET_Y + 2.5} Q${lx} ${NET_Y + 5} ${lx + 3} ${NET_Y + 2.5} Z`} fill="#1c0a02" />
          </g>
        ))}

        {/* Aim marker: a ring on the floor at the receiver's feet, under the ghosts so faces stay visible. */}
        {!view && (
          <g data-testid="aim-reticle" className={reducedMotion ? undefined : "aim-reticle"} pointerEvents="none">
            <ellipse cx={receiver.x} cy={receiver.y} rx={30} ry={10} fill="rgba(251,146,60,0.14)" stroke="#fb923c" strokeWidth={1.8} strokeDasharray="5 3" />
            <ellipse cx={receiver.x} cy={receiver.y} rx={3} ry={1.4} fill="#fdba74" />
          </g>
        )}

        {/* ── Home half ───────────────────────────────────────────────── */}
        {SLOTS.map((slot) => {
          const cell = homeCell(slot);
          const pid = homeSnap.lineup[slot] ?? "";
          const onCourtName = homePlayerNames[pid] ?? pid;
          const isTarget = slot === homeTargetSlot;
          const isGhostSlot = slot === homeGhostSlot;
          const ghost = isGhostSlot && !!homeGhostPlayerId && !homeConfirmed;
          const confirmed = homeConfirmed && isGhostSlot;
          const tone: GhostTone = confirmed ? "confirmed" : ghost ? "preview" : isTarget ? "targeted" : "normal";
          const reacting = isTarget && view;
          return (
            <CellView key={`h${slot}`} cell={cell} slot={slot} team="home" label={onCourtName}
              plateName={ghost ? (homeGhostName ?? onCourtName) : onCourtName}
              tone={tone} pose={reacting ? view!.receiverPose : "idle"}
              lift={reacting ? view!.receiverLift : 0} shake={reacting ? view!.receiverShake : 0}
              tag={confirmed ? "confirmed ✓" : ghost ? "ghost" : undefined}
              isServer={false} targeted={isTarget && !confirmed} previewSlide={ghost}
              reducedMotion={reducedMotion} onTap={() => onPlayerTap("home", slot)} />
          );
        })}

        {/* ── Benches and sub counts ──────────────────────────────────── */}
        <rect x={4} y={426} width={W - 8} height={70} rx={8} fill="#0a0d1d" stroke="#1e293b" strokeWidth={1} />
        <BenchStrip team="home" ghosts={homeBench} y={434} scale={0.62} testId="bench-home" />
        <SubBadge x={W - 86} y={440} used={homeSnap.substitutionCount} cap={homeSnap.substitutionCap} side="home" />
        <BenchStrip team="away" ghosts={awayBench} y={17} scale={0.5} testId="bench-away" />
        <SubBadge x={W - 86} y={13} used={awaySnap.substitutionCount} cap={awaySnap.substitutionCap} side="away" />

        {/* Spectral trail: the same arc the ball will fly. */}
        <g pointerEvents="none" key={view ? "rally-trail" : `aim-${homeTargetSlot}`}>
          <path d={trailD} fill="none" stroke="#fb923c" strokeWidth={5} opacity={0.28} pathLength={100}
            strokeDasharray={view ? `${trailP * 100} 100` : undefined} filter="url(#soft-glow)" />
          <path d={trailD} fill="none" stroke="#ffedd5" strokeWidth={1.7} opacity={0.9} pathLength={100}
            data-testid="serve-trail"
            className={!view && !reducedMotion ? "aim-trail" : undefined}
            strokeDasharray={view ? `${trailP * 100} 100` : undefined}
            markerEnd={trailP >= 1 ? "url(#srv-arrow)" : undefined} />
        </g>

        {/* ── Rally: ball, shadow, finish ─────────────────────────────── */}
        {view && rally && (
          <g pointerEvents="none">
            {view.showBall && (
              <ellipse cx={view.shadow.x} cy={view.shadow.y + 3} rx={view.ballR * 1.4} ry={view.ballR * 0.5} fill="#000" opacity={0.4 * view.ballOpacity} />
            )}
            {tail.map((t, i) => <circle key={i} cx={t.x} cy={t.y} r={t.r} fill="#c4b5fd" opacity={t.o} />)}
            {view.showBall && (
              <g opacity={view.ballOpacity}>
                <circle cx={view.ball.x} cy={view.ball.y} r={view.ballR + 4} fill="#a78bfa" opacity={0.35} filter="url(#soft-glow)" />
                <circle data-testid="rally-ball" cx={view.ball.x} cy={view.ball.y} r={view.ballR} fill="url(#g-orb)" stroke="#f5f3ff" strokeWidth={0.8} />
              </g>
            )}
            {(stage === "react" || stage === "done") && <FinishFx view={view} plan={rally.plan} reducedMotion={reducedMotion} />}
          </g>
        )}

        {/* ── Lighting and cobwebs ────────────────────────────────────── */}
        <g pointerEvents="none" opacity={0.28} stroke="#cbd5e1" strokeWidth={0.7} fill="none">
          <path d="M0 20 Q16 18 18 0 M0 36 Q30 32 34 0 M0 52 Q44 46 50 0 M0 0 L28 28 M0 0 L46 14" />
          <path d={`M${W} 20 Q${W - 16} 18 ${W - 18} 0 M${W} 36 Q${W - 30} 32 ${W - 34} 0 M${W} 52 Q${W - 44} 46 ${W - 50} 0 M${W} 0 L${W - 28} 28 M${W} 0 L${W - 46} 14`} />
        </g>
        {[[60, 408], [180, 418], [270, 402]].map(([wx, wy], i) => (
          <circle key={i} className={reducedMotion ? undefined : "wisp"} cx={wx} cy={wy} r={2.4} fill="#c4b5fd"
            opacity={reducedMotion ? 0.3 : undefined} style={{ animationDelay: `${i * 1.7}s` }} pointerEvents="none" />
        ))}
        <rect x={0} y={0} width={W} height={H} fill="url(#g-vignette)" pointerEvents="none" />
      </svg>
    </div>
  );
};
