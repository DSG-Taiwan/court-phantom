/**
 * Court Phantom — CourtSVG
 *
 * Six-zone indoor volleyball court, top-down. Our team occupies the bottom half.
 * Slots 1–6 follow NCAA service order:
 *   Front row: 2 (right), 3 (middle), 4 (left)
 *   Back row:  1 (right), 6 (middle), 5 (left)
 *
 * Renders:
 *   - Each slot zone as a coloured cell
 *   - Player label (short name)
 *   - Target slot highlight (pulsing ring)
 *   - Serve target arrow into the opposing team's target zone
 *   - Phantom trail dots when a ghost swap is being previewed
 *
 * Respects prefers-reduced-motion: replaces animations with static highlights.
 */

import React from "react";
import type { Slot } from "../engine/types";

// ---------------------------------------------------------------------------
// Court geometry (SVG units, viewBox 0 0 300 440)
// ---------------------------------------------------------------------------

const VB_W = 300;
const VB_H = 440;
const NET_Y = VB_H / 2; // 220

// Our team cells (bottom half). Each cell: { x, y, w, h }
// Slot layout mirrors the front face of the court (coach's view from behind).
const CELL_H = (NET_Y - 20) / 2; // ~100
const CELL_W = VB_W / 3;         // 100

type CellRect = { x: number; y: number; w: number; h: number };

const SLOT_CELLS: Record<Slot, CellRect> = {
  // Front row (closer to net): slots 4 (left), 3 (middle), 2 (right)
  4: { x: 0,         y: NET_Y - CELL_H, w: CELL_W, h: CELL_H },
  3: { x: CELL_W,    y: NET_Y - CELL_H, w: CELL_W, h: CELL_H },
  2: { x: CELL_W*2,  y: NET_Y - CELL_H, w: CELL_W, h: CELL_H },
  // Back row (away from net): slots 5 (left), 6 (middle), 1 (right)
  5: { x: 0,         y: NET_Y,          w: CELL_W, h: CELL_H },
  6: { x: CELL_W,    y: NET_Y,          w: CELL_W, h: CELL_H },
  1: { x: CELL_W*2,  y: NET_Y,          w: CELL_W, h: CELL_H },
};

// Opposing team cells (top half) — slots mirrored for serve target visualisation
const OPP_H = (NET_Y - 20) / 2;
const OPP_CELLS = {
  "right-back": { x: CELL_W*2, y: 20,       w: CELL_W, h: OPP_H },
  "middle-back": { x: CELL_W,  y: 20,       w: CELL_W, h: OPP_H },
  "left-back":   { x: 0,       y: 20,       w: CELL_W, h: OPP_H },
  "right-front": { x: CELL_W*2,y: 20+OPP_H, w: CELL_W, h: OPP_H },
  "middle-front":{ x: CELL_W,  y: 20+OPP_H, w: CELL_W, h: OPP_H },
  "left-front":  { x: 0,       y: 20+OPP_H, w: CELL_W, h: OPP_H },
};

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface CourtProps {
  /** Current lineup: slot → player id */
  lineup: Record<number, string>;
  /** Short display names: player id → name */
  playerNames: Record<string, string>;
  /** Slot being targeted for the swap */
  targetSlot: Slot;
  /** If set, show a ghost card for this player in targetSlot */
  ghostPlayerId?: string | null;
  /** Serve target zone on the opposing side */
  serveTargetZone?: keyof typeof OPP_CELLS;
  /** Serving slot on our side (shows arrow) */
  servingSlot?: Slot;
  /** Whether to show phantom trail */
  showTrail?: boolean;
  reducedMotion?: boolean;
  confirmed?: boolean;
}

function cellCenter(cell: CellRect) {
  return { cx: cell.x + cell.w / 2, cy: cell.y + cell.h / 2 };
}

export const CourtSVG: React.FC<CourtProps> = ({
  lineup,
  playerNames,
  targetSlot,
  ghostPlayerId,
  serveTargetZone = "right-back",
  servingSlot = 1,
  showTrail = false,
  reducedMotion = false,
  confirmed = false,
}) => {
  const targetCell = SLOT_CELLS[targetSlot];
  const serveCell = OPP_CELLS[serveTargetZone];
  const serverCell = SLOT_CELLS[servingSlot];

  // Ghost player name (short, truncated)
  const ghostName = ghostPlayerId ? (playerNames[ghostPlayerId] ?? ghostPlayerId) : null;

  // Trail dots: arc from bench (left edge, mid-height) to target slot center
  const benchX = -20;
  const benchY = NET_Y + CELL_H / 2;
  const { cx: tcx, cy: tcy } = cellCenter(targetCell);

  // Three trail dots along the arc path
  const trailPoints = showTrail
    ? [0.25, 0.5, 0.75].map((t) => ({
        x: benchX + (tcx - benchX) * t,
        y: benchY + (tcy - benchY) * t - 18 * Math.sin(Math.PI * t),
        r: 3 + 3 * t,
        opacity: 0.3 + 0.5 * t,
      }))
    : [];

  // Serve arrow: from net midpoint toward target zone center
  const { cx: scx, cy: scy } = cellCenter(serveCell);
  const { cx: svcx, cy: svcy } = cellCenter(serverCell);

  return (
    <svg
      viewBox={`0 0 ${VB_W} ${VB_H}`}
      width="100%"
      style={{ display: "block", maxWidth: 400, margin: "0 auto" }}
      role="img"
      aria-label="Volleyball court — our team on bottom half"
    >
      <defs>
        <marker id="arrowhead" markerWidth="8" markerHeight="6"
          refX="8" refY="3" orient="auto">
          <polygon points="0 0, 8 3, 0 6" fill="#f97316" />
        </marker>

        {/* Target pulse animation */}
        {!reducedMotion && (
          <style>{`
            @keyframes target-pulse {
              0%,100% { opacity: 0.8; r: 28px; }
              50%      { opacity: 0.3; r: 36px; }
            }
            .target-ring { animation: target-pulse 1.6s ease-in-out infinite; }

            @keyframes trail-appear {
              from { opacity: 0; transform: scale(0.4); }
              to   { opacity: 1; transform: scale(1); }
            }
            .trail-dot { animation: trail-appear 0.4s ease-out both; }

            @keyframes ghost-slide {
              from { opacity: 0; transform: translateY(12px); }
              to   { opacity: 0.72; transform: translateY(0); }
            }
            .ghost-card { animation: ghost-slide 0.45s cubic-bezier(.22,.68,0,1.2) both; }

            @keyframes confirm-flash {
              0%  { opacity: 1; }
              40% { opacity: 0.4; }
              100%{ opacity: 1; }
            }
            .confirmed-cell { animation: confirm-flash 0.5s ease both; }
          `}</style>
        )}
      </defs>

      {/* ── Court background ─────────────────────────────────── */}
      <rect x="0" y="0" width={VB_W} height={VB_H} fill="#1a1a2e" rx="6" />

      {/* Opposing half background */}
      <rect x="0" y="0" width={VB_W} height={NET_Y} fill="#16213e" rx="4" />

      {/* Grid lines */}
      {[1, 2].map((i) => (
        <line key={`v${i}`} x1={CELL_W * i} y1={0} x2={CELL_W * i} y2={VB_H}
          stroke="#334155" strokeWidth="1" />
      ))}
      <line x1="0" y1={NET_Y - CELL_H} x2={VB_W} y2={NET_Y - CELL_H}
        stroke="#334155" strokeWidth="1" strokeDasharray="4 3" />
      <line x1="0" y1={NET_Y + CELL_H} x2={VB_W} y2={NET_Y + CELL_H}
        stroke="#334155" strokeWidth="1" strokeDasharray="4 3" />

      {/* Opposing team zone labels */}
      {Object.entries(OPP_CELLS).map(([zone, cell]) => {
        const isTarget = zone === serveTargetZone;
        return (
          <rect key={zone}
            x={cell.x + 1} y={cell.y + 1}
            width={cell.w - 2} height={cell.h - 2}
            fill={isTarget ? "rgba(249,115,22,0.15)" : "rgba(255,255,255,0.03)"}
            stroke={isTarget ? "#f97316" : "#1e3a5f"}
            strokeWidth={isTarget ? 1.5 : 0.5}
            rx="3"
          />
        );
      })}

      {/* Serve target label */}
      <text x={scx} y={scy} textAnchor="middle" dominantBaseline="middle"
        fill="#f97316" fontSize="9" fontWeight="bold" opacity="0.9">
        TARGET
      </text>

      {/* Serve arrow: from server zone top-edge, into net, toward target */}
      <line
        x1={svcx} y1={svcy - 5}
        x2={scx}  y2={scy + serveCell.h / 2 + 5}
        stroke="#f97316" strokeWidth="1.5"
        strokeDasharray="6 3"
        markerEnd="url(#arrowhead)"
        opacity="0.7"
      />

      {/* NET */}
      <rect x="0" y={NET_Y - 6} width={VB_W} height="12"
        fill="none" stroke="#64748b" strokeWidth="2" />
      <line x1="0" y1={NET_Y} x2={VB_W} y2={NET_Y}
        stroke="#94a3b8" strokeWidth="1.5" />
      <text x={VB_W / 2} y={NET_Y + 1} textAnchor="middle" dominantBaseline="middle"
        fill="#475569" fontSize="8" fontWeight="600" letterSpacing="2">
        NET
      </text>

      {/* ── Our team cells ───────────────────────────────────── */}
      {(Object.entries(SLOT_CELLS) as [string, CellRect][]).map(([slotStr, cell]) => {
        const slot = Number(slotStr) as Slot;
        const pid = lineup[slot] ?? "";
        const isTarget = slot === targetSlot;
        const isServer = slot === servingSlot;
        const isConfirmed = confirmed && isTarget;

        return (
          <g key={slot} className={isConfirmed ? "confirmed-cell" : undefined}>
            <rect
              x={cell.x + 2} y={cell.y + 2}
              width={cell.w - 4} height={cell.h - 4}
              fill={isTarget
                ? (ghostPlayerId ? "rgba(99,102,241,0.18)" : "rgba(99,102,241,0.08)")
                : isServer
                  ? "rgba(234,179,8,0.1)"
                  : "rgba(255,255,255,0.04)"}
              stroke={isTarget ? "#6366f1" : isServer ? "#eab308" : "#1e3a5f"}
              strokeWidth={isTarget ? 1.5 : 0.8}
              rx="4"
            />
            {/* Slot number badge */}
            <text x={cell.x + 10} y={cell.y + 14}
              fill={isTarget ? "#818cf8" : "#475569"}
              fontSize="9" fontWeight="700">
              {slot}
            </text>
            {/* Player label */}
            <text x={cell.x + cell.w / 2} y={cell.y + cell.h / 2}
              textAnchor="middle" dominantBaseline="middle"
              fill={isServer ? "#fde047" : "#cbd5e1"}
              fontSize="10" fontWeight="500">
              {shortName(playerNames[pid] ?? pid)}
            </text>
            {/* Server badge */}
            {isServer && (
              <text x={cell.x + cell.w - 10} y={cell.y + 14}
                textAnchor="middle" fill="#eab308" fontSize="8" fontWeight="700">
                S
              </text>
            )}
          </g>
        );
      })}

      {/* Target pulse ring */}
      {!confirmed && (
        <circle
          cx={cellCenter(targetCell).cx}
          cy={cellCenter(targetCell).cy}
          r={28}
          fill="none"
          stroke="#6366f1"
          strokeWidth="2"
          className={reducedMotion ? undefined : "target-ring"}
          opacity={reducedMotion ? 0.6 : undefined}
        />
      )}

      {/* Phantom trail */}
      {trailPoints.map((pt, i) => (
        <circle key={i}
          cx={pt.x} cy={pt.y} r={pt.r}
          fill="#818cf8"
          opacity={pt.opacity}
          className={reducedMotion ? undefined : "trail-dot"}
          style={reducedMotion ? undefined : { animationDelay: `${i * 0.08}s` }}
        />
      ))}

      {/* Ghost card overlaid on target slot */}
      {ghostPlayerId && ghostName && !confirmed && (
        <g className={reducedMotion ? undefined : "ghost-card"}>
          <rect
            x={targetCell.x + 8}
            y={targetCell.y + targetCell.h / 2 - 16}
            width={targetCell.w - 16}
            height={32}
            fill="#312e81"
            stroke="#818cf8"
            strokeWidth="1.5"
            rx="6"
            opacity={0.9}
          />
          <text
            x={cellCenter(targetCell).cx}
            y={targetCell.y + targetCell.h / 2}
            textAnchor="middle"
            dominantBaseline="middle"
            fill="#c7d2fe"
            fontSize="10"
            fontWeight="600"
          >
            {shortName(ghostName)}
          </text>
          <text
            x={cellCenter(targetCell).cx}
            y={targetCell.y + targetCell.h / 2 + 12}
            textAnchor="middle"
            dominantBaseline="middle"
            fill="#6366f1"
            fontSize="8"
          >
            preview
          </text>
        </g>
      )}

      {/* Confirmed overlay */}
      {confirmed && (
        <g>
          <rect
            x={targetCell.x + 8}
            y={targetCell.y + targetCell.h / 2 - 16}
            width={targetCell.w - 16}
            height={32}
            fill="#166534"
            stroke="#22c55e"
            strokeWidth="1.5"
            rx="6"
          />
          <text
            x={cellCenter(targetCell).cx}
            y={targetCell.y + targetCell.h / 2}
            textAnchor="middle"
            dominantBaseline="middle"
            fill="#bbf7d0"
            fontSize="10"
            fontWeight="700"
          >
            {shortName(playerNames[lineup[targetSlot]] ?? lineup[targetSlot])}
          </text>
          <text
            x={cellCenter(targetCell).cx}
            y={targetCell.y + targetCell.h / 2 + 12}
            textAnchor="middle"
            dominantBaseline="middle"
            fill="#22c55e"
            fontSize="8"
          >
            confirmed ✓
          </text>
        </g>
      )}
    </svg>
  );
};

function shortName(name: string): string {
  const parts = name.trim().split(" ");
  if (parts.length === 1) return parts[0]!.slice(0, 9);
  return `${parts[0]![0]}. ${parts[parts.length - 1]!.slice(0, 7)}`;
}
