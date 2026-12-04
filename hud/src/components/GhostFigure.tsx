/**
 * Court Phantom — GhostFigure
 *
 * An original sheet-ghost silhouette drawn from scratch: rounded crown, wavy
 * hem, stub arms that change with the pose, a jersey number on the chest.
 * Home ghosts wear a cyan headband; away ghosts grow two amber horn nubs, so
 * the teams read apart at a glance without relying on colour alone.
 *
 * Local drawing box is 40 wide by 52 tall. `x`,`y` place its top-left on the court.
 */
import React from "react";
import type { GhostPose } from "../engine/rallyView";

export type GhostTone = "normal" | "targeted" | "preview" | "confirmed" | "server" | "dim";

const BODY =
  "M20 2 C 9 2, 3 11, 3 22 L 3 46 Q 6.5 41, 10 46 Q 13.5 51, 17 46 " +
  "Q 20 41, 23 46 Q 26.5 51, 30 46 Q 33.5 41, 37 46 L 37 22 C 37 11, 31 2, 20 2 Z";

const ARMS: Record<GhostPose, [string, string]> = {
  idle:   ["M4 28 Q -1 33 3 38", "M36 28 Q 41 33 37 38"],
  brace:  ["M5 30 Q 12 38 17 36", "M35 30 Q 28 38 23 36"],
  save:   ["M5 26 Q -2 14 6 5", "M35 26 Q 42 14 34 5"],
  impact: ["M5 26 Q -6 24 -9 33", "M35 26 Q 46 24 49 33"],
  windup: ["M4 28 Q -1 33 3 38", "M35 26 Q 44 12 36 1"],
  follow: ["M4 28 Q -1 33 3 38", "M35 28 Q 42 35 36 41"],
  // both hands straight up and together over the head: a block at the net
  block:  ["M7 24 Q 5 10 11 -4", "M33 24 Q 35 10 29 -4"],
};

const TEAM = {
  home: { fill: "#cfe8ff", edge: "#7dd3fc", glow: "#38bdf8", accent: "#22d3ee" },
  away: { fill: "#f6e6c8", edge: "#fbbf77", glow: "#f59e0b", accent: "#f97316" },
} as const;

export interface GhostFigureProps {
  x: number; y: number; scale?: number;
  team: "home" | "away";
  pose?: GhostPose;
  tone?: GhostTone;
  label?: string | number;
  lift?: number; shake?: number;
  bob?: boolean; delay?: number;
}

export const GhostFigure: React.FC<GhostFigureProps> = ({
  x, y, scale = 1, team, pose = "idle", tone = "normal", label,
  lift = 0, shake = 0, bob = false, delay = 0,
}) => {
  const c = TEAM[team];
  const fill = tone === "preview" ? "#a5b4fc" : c.fill;
  const edge =
    tone === "targeted" ? "#ef4444" : tone === "confirmed" ? "#22c55e" :
    tone === "server" ? "#facc15" : tone === "preview" ? "#818cf8" : c.edge;
  const opacity = tone === "dim" ? 0.45 : tone === "preview" ? 0.85 : 0.94;
  const arms = ARMS[pose];
  // No filters: blur and glow soften everything around them, including nearby text.
  const glow: string | undefined = undefined;

  return (
    <g data-testid="ghost" data-team={team} data-tone={tone}
      transform={`translate(${(x + shake).toFixed(2)} ${(y + lift).toFixed(2)}) scale(${scale})`} pointerEvents="none">
      <g className={bob ? "ghost-bob" : undefined} style={bob ? { animationDelay: `${delay}s` } : undefined}>
        {/* arms sit behind the body */}
        <path d={arms[0]} stroke={fill} strokeWidth={4.5} strokeLinecap="round" fill="none" opacity={opacity} />
        <path d={arms[1]} stroke={fill} strokeWidth={4.5} strokeLinecap="round" fill="none" opacity={opacity} />
        <path d={BODY} fill={fill} stroke={edge} strokeWidth={1.6}
          strokeDasharray={tone === "preview" ? "3 2" : undefined} opacity={opacity} filter={glow} />
        {/* team mark */}
        {team === "home" ? (
          <rect x={5} y={11} width={30} height={3.2} rx={1.6} fill={c.accent} opacity={0.9} />
        ) : (
          <>
            <path d="M9 6 L 12.5 -2 L 16 5 Z" fill={c.accent} />
            <path d="M24 5 L 27.5 -2 L 31 6 Z" fill={c.accent} />
          </>
        )}
        {/* face: eyes shift with pose so the reaction is readable at small size */}
        {pose === "impact" ? (
          <>
            <path d="M10 17 L 16 23 M16 17 L 10 23" stroke="#0b1020" strokeWidth={1.8} strokeLinecap="round" />
            <path d="M24 17 L 30 23 M30 17 L 24 23" stroke="#0b1020" strokeWidth={1.8} strokeLinecap="round" />
            <ellipse cx={20} cy={31} rx={4} ry={3.4} fill="#0b1020" />
          </>
        ) : pose === "save" || pose === "block" ? (
          <>
            <path d="M10 21 Q 13 16 16 21" stroke="#0b1020" strokeWidth={1.8} fill="none" strokeLinecap="round" />
            <path d="M24 21 Q 27 16 30 21" stroke="#0b1020" strokeWidth={1.8} fill="none" strokeLinecap="round" />
            <path d="M14 28 Q 20 35 26 28" stroke="#0b1020" strokeWidth={1.8} fill="none" strokeLinecap="round" />
          </>
        ) : (
          <>
            <ellipse cx={14} cy={20} rx={2.6} ry={pose === "brace" ? 3.6 : 3.1} fill="#0b1020" />
            <ellipse cx={26} cy={20} rx={2.6} ry={pose === "brace" ? 3.6 : 3.1} fill="#0b1020" />
            <ellipse cx={20} cy={29} rx={2.2} ry={pose === "brace" ? 3 : 2} fill="#0b1020" />
          </>
        )}
        {label !== undefined && (
          <text x={20} y={42} textAnchor="middle" fontSize={7.5} fontWeight={700} fill="#1e293b">{label}</text>
        )}
      </g>
    </g>
  );
};
