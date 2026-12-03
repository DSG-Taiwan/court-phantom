import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";

const root = document.getElementById("root");
if (!root) throw new Error("Root element not found");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// ---------------------------------------------------------------------------
// Service worker registration — offline app shell caching.
// Registered after render so it doesn't block first paint.
// Contract ref: COURT-PHANTOM-BUILD-LANES.md §Kiro offline lane.
// ---------------------------------------------------------------------------
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js", { scope: "./" })
      .then((reg) => {
        console.debug("[court-phantom] SW registered", reg.scope);
      })
      .catch((err) => {
        // Non-fatal — app works without SW; IndexedDB state survives independently.
        console.warn("[court-phantom] SW registration failed:", err);
      });
  });
}
