/**
 * Court Phantom — ConfirmToast
 * Brief success notification after a confirmed substitution.
 */

import React, { useEffect, useState } from "react";
import type { ConfirmSwapResult } from "../engine/types";

interface ConfirmToastProps {
  result: ConfirmSwapResult | null;
  playerName: string;
  reducedMotion: boolean;
}

export const ConfirmToast: React.FC<ConfirmToastProps> = ({
  result,
  playerName,
  reducedMotion,
}) => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (result) {
      setVisible(true);
      const t = setTimeout(() => setVisible(false), 3500);
      return () => clearTimeout(t);
    }
  }, [result]);

  if (!visible || !result) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: "fixed", bottom: 24, left: "50%",
        transform: "translateX(-50%)",
        background: "#166534",
        border: "1.5px solid #22c55e",
        borderRadius: 10,
        padding: "12px 20px",
        color: "#bbf7d0",
        fontWeight: 700,
        fontSize: 14,
        boxShadow: "0 4px 24px rgba(0,0,0,0.5)",
        zIndex: 100,
        pointerEvents: "none",
        textAlign: "center",
        animation: reducedMotion ? "none" : "toast-in 0.3s ease",
        minWidth: 220,
      }}
    >
      <style>{`
        @keyframes toast-in {
          from { opacity: 0; transform: translateX(-50%) translateY(12px); }
          to   { opacity: 1; transform: translateX(-50%) translateY(0); }
        }
      `}</style>
      ✓ {playerName} confirmed
      <div style={{ fontWeight: 400, fontSize: 11, color: "#86efac", marginTop: 3 }}>
        {result.substitution_count} used · {result.subs_remaining} remaining
      </div>
    </div>
  );
};
