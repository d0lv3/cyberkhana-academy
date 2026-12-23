import { useCallback, useEffect, useRef, useState } from 'react';
import type { StepPlan } from './timeline';

/**
 * Which step is showing, and how many seconds into it we are.
 *
 * One clock, and everything on the canvas is worked out from it. The old
 * version kept a count of packets still in the air, and pressing Reset while
 * one was flying left the count above zero for good, with Next and Previous
 * disabled. There is no count to get wrong here.
 */
export function usePlayhead(
  planOf: (step: number) => StepPlan,
  totalSteps: number,
  /** Nothing moves while the canvas is off screen, or a packet is open. */
  halted: boolean
) {
  const [step, setStep] = useState(0);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  /** Paused part way: packets hold still where they are. */
  const [frozen, setFrozen] = useState(false);

  const last = Math.max(0, totalSteps - 1);
  const at = Math.min(step, last);
  const plan = planOf(at);
  const limit = playing ? plan.hold : plan.still;
  const running = !halted && !frozen && totalSteps > 0 && t < limit;

  const limitRef = useRef(limit);
  limitRef.current = limit;

  useEffect(() => {
    if (!running) return;
    let frame = 0;
    let before = performance.now();
    const tick = (now: number) => {
      // A tab that was in the background picks up where it was, not where it
      // would have got to.
      const dt = Math.min(0.1, Math.max(0, (now - before) / 1000));
      before = now;
      setT((v) => Math.min(limitRef.current, v + dt));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [running, at]);

  /* ── Autoplay moves on once the step has been watched and read ── */
  useEffect(() => {
    if (!playing || halted || t < plan.hold) return;
    if (at >= last) {
      setPlaying(false);
      return;
    }
    setStep(at + 1);
    setT(0);
  }, [playing, halted, t, plan.hold, at, last]);

  const goTo = useCallback((next: number) => {
    setStep(Math.max(0, next));
    setT(0);
    setFrozen(false);
  }, []);

  const atEnd = at >= last && t >= plan.motion;

  return {
    step: at,
    t,
    plan,
    playing,
    frozen,
    goTo,
    replay: useCallback(() => goTo(at), [goTo, at]),
    restart: useCallback(() => {
      setPlaying(false);
      goTo(0);
    }, [goTo]),
    togglePlay: useCallback(() => {
      if (playing) {
        setPlaying(false);
        setFrozen(true);
        return;
      }
      setFrozen(false);
      setPlaying(true);
      // Play at the end of the last step means "from the top".
      if (atEnd && !frozen) {
        setStep(0);
        setT(0);
      }
    }, [playing, atEnd, frozen]),
  };
}
