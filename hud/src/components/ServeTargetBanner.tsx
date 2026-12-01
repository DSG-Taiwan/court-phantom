/**
 * Court Phantom — ServeTargetBanner
 * Shows the serve target description and the passer gap context.
 */

import React from "react";

interface ServeTargetBannerProps {
  description: string;
  targetZone: string;
}

export const ServeTargetBanner: React.FC<ServeTargetBannerProps> = ({
  description,
  targetZone,
}) => (
  <div style={{
    display: "flex", alignItems: "center", gap: 10,
    padding: "8px 12px",
    background: "rgba(249,115,22,0.07)",
    border: "1px solid rgba(249,115,22,0.3)",
    borderRadius: 8,
    fontSize: 12, color: "#fdba74",
  }}>
    <span style={{ fontSize: 18, flexShrink: 0 }}>🏐</span>
    <div>
      <span style={{ fontWeight: 700, color: "#fb923c", textTransform: "uppercase",
        fontSize: 10, letterSpacing: 1, display: "block" }}>
        Serve target · {targetZone.replace("-", " ")}
      </span>
      {description}
    </div>
  </div>
);
