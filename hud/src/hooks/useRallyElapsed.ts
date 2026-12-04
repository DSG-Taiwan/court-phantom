/**
 * Court Phantom — useRallyElapsed
 *
 * Returns how many ms of the rally have played, or null when no rally is active.
 * Reduced motion never animates: it returns the final frame at once, so the still picture
 * is the same one the animation ends on. onDone fires once per run, when the ball lands
 * (doneAt), so the result is revealed at the landing while the finish effect plays on to total.
 */
import { useEffect, useRef, useState } from "react";

export function useRallyElapsed(
  runId: number, active: boolean, reducedMotion: boolean, total: number, onDone: () => void,
  doneAt: number = total,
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
      const e = Math.min(Math.max(0, now - start), total);
      setAnim({ runId, elapsed: e });
      if (e >= Math.min(doneAt, total) && !finished) { finished = true; doneRef.current(); }
      if (e >= total) return;
      raf = requestAnimationFrame(tick);
    };
    setAnim({ runId, elapsed: 0 });
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [runId, active, reducedMotion, total, doneAt]);

  if (!active) return null;
  if (reducedMotion) return total;
  return anim.runId === runId ? anim.elapsed : 0;
}
