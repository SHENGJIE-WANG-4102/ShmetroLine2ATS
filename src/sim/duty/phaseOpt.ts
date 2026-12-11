/**
 * Departure-phase optimization (D285).
 *
 * The two directions of a line are laid out independently on their own headway
 * grids. Their relative phase decides how long a car stands at each route
 * terminal after it has turned: a grid that sends it a few seconds after the
 * opposite departure makes it wait a whole interval more, and a stand that
 * exceeds the terminal's normal turn competes with the tracks where a long
 * stand may wait (timetable.ts terminalOverflows), so the duty planner sends
 * the car home and pulls another one out — the 边进边出 churn.
 *
 * One shift of the whole non-anchored wave is searched within half a headway
 * (a grid phase is defined modulo the headway). Every sampled trip is laid out
 * by the caller with its real run times; the score only measures the turn
 * connections at the trip's two ends against a comfortable wait beyond the
 * minimum turn, so a shift that leaves a knife-edge connection (a few seconds
 * of slack, which a dwell second eats) scores no better than a long stand.
 *
 * A published first departure is never moved: the wave absorbs the shift in
 * the transition window after it (TW): (0.5·I, 1.0·I) for the base direction,
 * (0.5·I, 1.5·I) for the phased one.
 */

/** A period transition's first gap after the previous departure, in headways. */
export interface TransitionWindow {
  /** shortest gap (s), exclusive */
  min: number;
  /** widest gap (s), exclusive */
  max: number;
}

/**
 * The transition window TW: the gap between the last departure before a wave
 * starts and the wave's first departure. The base direction (the one laid
 * out first) may take (0.5·I, 1.0·I); the phased direction, whose first
 * departure is anchored to a published one, (0.5·I, 1.5·I). A gap outside the
 * window is a hard cut of the old grid: a period boundary residue that
 * leaves a short-lived one-trip duty or a long terminal stand.
 */
export function transitionWindow(headway: number, base: boolean, previous = headway): TransitionWindow {
  // the gap must suit both periods' densities: the coarser interval sets the bound
  const interval = Math.max(headway, previous);
  return { min: 0.5 * interval, max: (base ? 1 : 1.5) * interval };
}

/** Whether `gap` lies inside the transition window (bounds exclusive). */
export function inTransitionWindow(gap: number, headway: number, base: boolean, previous = headway): boolean {
  const w = transitionWindow(headway, base, previous);
  return gap > w.min + 1e-6 && gap < w.max - 1e-6;
}

export interface PhaseSearch {
  /** half the search range (s), normally half a headway */
  half: number;
  /** search step (s) */
  step?: number;
}

/**
 * The shift within ±`half` that minimises `score(shift)`; ties take the
 * smaller absolute shift (the phase nearest the data's own grid).
 */
export function bestPhaseShift(search: PhaseSearch, score: (shift: number) => number): number {
  const step = search.step ?? 5;
  let best = 0, bestScore = Infinity;
  for (let shift = -search.half; shift <= search.half + 1e-9; shift += step) {
    const value = score(shift);
    if (value < bestScore - 1e-6 || Math.abs(value - bestScore) <= 1e-6 && Math.abs(shift) < Math.abs(best)) {
      bestScore = value;
      best = shift;
    }
  }
  return best;
}
