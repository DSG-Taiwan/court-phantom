/**
 * Court Phantom — useRallyElapsed
 *
 * Returns how many ms of the rally have played, or null when no rally is active.
 * Reduced motion never animates: it returns the final frame at once, so the
 * static picture is the same one the animation ends on. onDone fires once per run.
 */
import { useEffect, useRef, useState } from "react";
import { T_TOTAL } from "../engine/rallyView";

export function useRallyElapsed(
  runId: number, active: boolean, reducedMotion: boolean, onDone: () => void,
): number | null {
  const [anim, setAnim] = useState<{ runId: number; elapsed: number }>({ runId: -1, elapsed: 0 });
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    if (!active) return;
    if (reducedMotion) { doneRef.current(); return; }
    let raf = 0;
    let finished = false;
    const start = performance.now();
    const tick = (now: number) => {
      const e = Math.min(Math.max(0, now - start), T_TOTAL);
      setAnim({ runId, elapsed: e });
      if (e >= T_TOTAL) {
        if (!finished) { finished = true; doneRef.current(); }
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    setAnim({ runId, elapsed: 0 });
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [runId, active, reducedMotion]);

  if (!active) return null;
  if (reducedMotion) return T_TOTAL;
  return anim.runId === runId ? anim.elapsed : 0;
}
