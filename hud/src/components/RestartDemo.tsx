/**
 * Court Phantom — Restart Demo: an always-visible, low-emphasis text button in the controls panel, a confirmation,
 * and a retry message if the save fails (the current match is kept).
 */
import { useEffect, useRef } from "react";

const btn = {
  base: { fontSize: 16, fontWeight: 800, borderRadius: 10, cursor: "pointer", padding: "8px 14px", minHeight: 44 } as const,
};

export function RestartButton({ onClick, disabled }: { onClick: () => void; disabled: boolean }) {
  return (
    <button data-testid="restart-demo" onClick={onClick} disabled={disabled}
      style={{ alignSelf: "flex-start", fontSize: 15, fontWeight: 600, minHeight: 44, padding: "6px 4px", cursor: "pointer",
        color: "#a5b4fc", background: "transparent", border: "none", textDecoration: "underline", textUnderlineOffset: 3,
        whiteSpace: "nowrap", opacity: disabled ? 0.5 : 1 }}>
      ↺ Restart demo
    </button>
  );
}

export function RestartConfirm({ busy, onYes, onCancel }: { busy: boolean; onYes: () => void; onCancel: () => void }) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancelRef.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onCancel(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [busy, onCancel]);
  return (
    <>
      <div onClick={busy ? undefined : onCancel} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 60 }} />
      <div data-testid="restart-ask" role="alertdialog" aria-modal="true" aria-labelledby="restart-ask-text"
        style={{ position: "fixed", zIndex: 61, left: "50%", top: "30%", transform: "translateX(-50%)", width: "min(92vw, 440px)",
          padding: 16, borderRadius: 14, background: "#1a1206", border: "1.5px solid #f59e0b" }}>
        <div id="restart-ask-text" data-testid="restart-ask-text" style={{ fontSize: 17, fontWeight: 800, color: "#fef3c7" }}>
          Restart this demo? Your current lineup and rally will be reset.
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <button data-testid="restart-yes" disabled={busy} onClick={onYes}
            style={{ ...btn.base, flex: 2, color: "#fff7ed", background: "#b45309", border: "1.5px solid #f59e0b" }}>
            {busy ? "Restarting…" : "Restart demo"}
          </button>
          <button ref={cancelRef} data-testid="restart-cancel" disabled={busy} onClick={onCancel}
            style={{ ...btn.base, flex: 1, color: "#e2e8f0", background: "#0b1020", border: "1.5px solid #334155" }}>
            Cancel
          </button>
        </div>
      </div>
    </>
  );
}

export function RestartError({ busy, onRetry, onDismiss }: { busy: boolean; onRetry: () => void; onDismiss: () => void }) {
  return (
    <div data-testid="restart-error" role="alert"
      style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "8px 12px",
        fontSize: 16, color: "#fecaca", background: "#2a0a0d", border: "1.5px solid #ef4444", borderRadius: 10 }}>
      <span style={{ flex: "1 1 240px" }}>⚠ Couldn't save the restart. Your current match is unchanged.</span>
      <button data-testid="restart-retry" disabled={busy} onClick={onRetry}
        style={{ ...btn.base, color: "#fee2e2", background: "#7f1d1d", border: "1.5px solid #ef4444" }}>
        {busy ? "Restarting…" : "Try again"}
      </button>
      <button onClick={onDismiss} aria-label="Dismiss"
        style={{ ...btn.base, color: "#fecaca", background: "transparent", border: "1.5px solid #7f1d1d" }}>✕</button>
    </div>
  );
}
