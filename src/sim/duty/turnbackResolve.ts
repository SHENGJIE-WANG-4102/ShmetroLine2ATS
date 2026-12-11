/**
 * Local turnback reconnection (D285).
 *
 * After a station's pool has matched its cars to its departures, two lists
 * remain: cars with no departure (they go home) and departures with no car
 * (they are supplied from a yard). The pool matches each departure, in time
 * order, to the most recently ready car; that keeps stands short but can
 * strand a pair that a different assignment would connect: an early car that
 * can just reach the early departure expires before the late one, while the
 * late car takes the early departure and the early car has nothing left.
 *
 * This pass re-matches the two leftovers of one station at once, within the
 * same physical rules the pool used (minimum turn and maximum stand per car,
 * caller's admission), choosing for each departure the car that would expire
 * soonest. Re-assigning here only swaps which car stands which span: no
 * departure time, headway or route changes, and a stand that was nested
 * inside another is shortened (the terminal's place calendar is re-written by
 * the caller on commit). It is a pure function of the two lists and the rules.
 */

export interface ReconnectCar {
  id: number;
  /** time the car is ready to take a departure (s) */
  ready: number;
}

export interface ReconnectWant {
  id: number;
  /** departure time (s) */
  at: number;
}

export interface ReconnectRules<C extends ReconnectCar, W extends ReconnectWant> {
  /** earliest wait the car needs for this departure (s) */
  minWait(car: C, want: W): number;
  /** latest wait the car may stand for this departure (s) */
  maxWait(car: C, want: W): number;
  /** physical admission other than the two waits (turnback, route conflicts) */
  admit(car: C, want: W): boolean;
}

export interface ReconnectResult<C extends ReconnectCar, W extends ReconnectWant> {
  pairs: { car: C; want: W }[];
  spare: C[];
  unmet: W[];
}

/**
 * Maximum reconnection of one station's leftover cars and departures.
 *
 * Departures are taken in time order. For each, the car that can serve it
 * and would be unusable first (its `ready + maxWait` earliest) is chosen, so
 * a car that could still serve a later departure is not spent early. A car
 * that a departure cannot reach at all (or that admission rejects) is tried
 * only for later departures.
 */
export function reconnectTurnbacks<C extends ReconnectCar, W extends ReconnectWant>(
  spare: readonly C[], unmet: readonly W[], rules: ReconnectRules<C, W>,
): ReconnectResult<C, W> {
  const cars = [...spare];
  const wants = [...unmet].sort((a, b) => a.at - b.at);
  const pairs: { car: C; want: W }[] = [];
  const left: W[] = [];
  for (const want of wants) {
    let pick = -1, pickExpiry = Infinity;
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      const wait = want.at - car.ready;
      if (wait < rules.minWait(car, want) - 1e-6 || wait > rules.maxWait(car, want) + 1e-6) continue;
      if (!rules.admit(car, want)) continue;
      const expiry = car.ready + rules.maxWait(car, want);
      if (expiry < pickExpiry - 1e-6 || Math.abs(expiry - pickExpiry) <= 1e-6 && car.ready < cars[pick].ready) {
        pick = i;
        pickExpiry = expiry;
      }
    }
    if (pick < 0) { left.push(want); continue; }
    pairs.push({ car: cars[pick], want });
    cars.splice(pick, 1);
  }
  return { pairs, spare: cars, unmet: left };
}
