/**
 * Day duty planner (车底运用, D178). One rule for the whole day:
 *
 * 1. Each station where trips start or end keeps a pool of cars (pool.ts).
 *    A departure takes the most recently ready car that can physically turn
 *    or run on into it; the line ends then dispatch in arrival order.
 * 2. A departure left without a car is supplied, in this order: a car spare
 *    at another station positioned to it, a yard (depot or line storage)
 *    exit fitted between the other trains.
 * 3. A car left spare returns to a yard. Every yard gets back exactly as many
 *    cars as it sent out (line storage at night, after its rule's clock).
 *
 * Published service trips keep their routes and clocks: a duty never cuts
 * them short (【假设】D178: outer legs keep the requested service; a move
 * after opening carries passengers, never runs empty past an open station).
 * Physical admission reuses the existing plan rules (turnback tracks, terminal
 * capacity, single-track order, front-turn conflicts, depot lead windows),
 * which validatePlan checks again on the finished plan.
 */
import type { Block, PlanStop, TrackDir } from '../model';
import type { PlanIssue, PlanContext, Period, GenTrip } from '../timetable';
import {
  officialEndInterval, officialIntervalAt, officialPeriodAt, connectionSafe, depotIndex, depotStartTime, entryStation, exitStation, frontTurnClear, hotStandbyPlaces,
  minTurn, overnightPlaces, standbyWindows, turnbackAt, MAX_LAYOVER, THROUGH_WAIT, MIN_HEADWAY, CORE_W, CORE_E, MAX_DIAGRAM_SHIFT_S, stationIndex,
  TEMPLATES, periodAt, DEPOT_ENTRY_CLEAR, inboundWindow, outboundWindow, noDepotReturnBefore, portalUsable,
} from '../timetable';
import { originStandAt } from '../calibration';
import { OPERATIONS, STATIONS, LINE_INFO } from '../../data/current';
import { ahead, chainAhead } from '../topology';
import { matchPool, takeCar, type PoolRule } from './pool';
import { reconnectTurnbacks } from './turnbackResolve';
import { createMoves, THROUGH_MIN, dutyDebugOn, dutyDebug, setTrace, getTrace, T, fmt, type Car, type Want, type Yard, type LeadBooking, type RunOn } from './moves';

export { dutyDebug };

/** How far beyond its normal turn work a window re-join may hold a car (s, D285):
 * a repair of the pool's pairing may shorten a stand but not invent a strategic
 * one — long stands belong to the diagram's declared long-wait places. */
const REJOIN_EXTRA_STAND = 600;

/** Inputs prepared by buildPlan: service drafts and the links drafted for
 * fixed late runs and intermediate standbys. */
export interface DutyInput {
  /** departures as requested, before any spacing (the shift budget's base) */
  requestedDeps?: readonly number[];
  ctx: PlanContext;
  trips: GenTrip[];
  periods: Period[];
  /** published first/last service: never retimed or rerouted */
  locked: ReadonlySet<number>;
  /** where a move's run is part of the trip before or after it (moves.ts RunOn) */
  runOn?: Omit<RunOn, 'locked'>;
  /** departures whose car comes from a yard by a draft (fixed / standby) */
  reservedStarts: ReadonlyMap<number, number>;
  /** arrivals whose car goes to a yard / a stable berth by a draft */
  fixedEnds: ReadonlyMap<number, number>;
  /** departures a request already starts from a line storage berth */
  stableStarts: ReadonlyMap<number, number>;
  /** arrivals a previous pass left without a home: they go home before exits are fitted */
  homeFirst?: ReadonlySet<number>;
  /** probe (yard rebalancing): a departure no yard can supply for want of a car
   * borrows one at the nearest depot that then can; the plan is not used, only
   * its ledger (`lent`, `spare`) */
  borrow?: boolean;
  /** yard rebalancing: cars a depot short of cars must receive before these
   * times, by an off-peak car redirected from a depot that never used all its
   * own (`donors`: per depot, how many it can give) */
  deliver?: readonly { depot: number; before: number }[];
  donors?: readonly number[];
  /** yard rebalancing: the probe pass's moves over shared-lead stations (`leads`, `carOf` the car each return brings) */
  reference?: readonly (LeadBooking & { car?: number })[];
  /** D268: per depot, departures it takes over from the yard nearest them (DutyLedger.over of an earlier pass) */
  sendMore?: readonly number[];
}

/** cars each depot sent out and took back; `lent`: cars a probe borrowed
 * (depot, departure time); `spare`: per depot, the cars it never used all day */
export interface DutyLedger { exits: number[]; returns: number[]; homeless: number[]; lent: { depot: number; at: number }[]; spare: number[]; leads: (LeadBooking & { car?: number })[];
  /** D268: per depot, night cars that found it full while it was their only way home: it sends that many more out */
  over: number[] }

/** a spare car positioned to another station's departure has left at most this before (s) */
const POSITION_SPAN = 2 * 3600;


export function planDuties(input: DutyInput): { blocks: Block[]; issues: PlanIssue[]; ledger: DutyLedger } {
  const { ctx, trips, periods, locked } = input;
  /** the car a return brings in: the trip it arrived on, before the moves added to take it in */
  const firstAdded = trips.length;
  const carOf = (id: number) => { let t = trips[id]; while (t.id >= firstAdded && t.prev !== undefined) t = trips[t.prev]; return t.id; };
  const { topo } = ctx;
  /** a turn into `d` at `st`: the turnback plus, off-peak, the origin platform stand (OPERATIONS.originStandS) */
  // (a published departure, the official first or last train, keeps its minute: no stand is asked of the car before it)
  const turnNeed = (st: number, d: GenTrip) => minTurn(st) + (d.revenue && !locked.has(d.id) ? originStandAt(ctx.dayType, d.stops[0].dep) : 0);
  const issues: PlanIssue[] = [];
  const mv = createMoves(ctx, trips, periods, { runOn: input.runOn && { ...input.runOn, locked } });
  const { lineEnd, arr, dep, live, services, leavingFrom, throughMin, waitLimit, index, slot, lastService, POSITIONING, startOf, endOf, link,
    standbyPlaces, reserve, release, yards, safe, exits, inbound, outbound, addExit, addInbound, position, feed, distanceTo, dropHeld, withoutHold, releasable, homeBy } = mv;
  // D268: a depot its night cars overfill (input.sendMore) sends that many more out in the morning: the yard
  // nearest its entry that leaves the same way draws as many fewer, so its departures fall to that depot
  for (const y of yards) for (let n = input.sendMore?.[y.depot] ?? 0; n > 0 && y.depot >= 0; n--) {
    const ways = (d: number) => (['UP', 'DN'] as const).filter(dir => portalUsable(topo, d, 'exit', dir)).join();
    const at = exitStation(topo, y.depot, (['UP', 'DN'] as const).find(dir => portalUsable(topo, y.depot, 'exit', dir)) ?? 'UP');
    const giver = yards.filter(x => x !== y && x.depot >= 0 && ways(x.depot) === ways(y.depot))
      .sort((a, b) => distanceTo(a, at) - distanceTo(b, at))[0];
    if (giver) giver.stock--;
  }
  /** the requested runs, before any duty joins or leaves one partway */
  const requestedEnd = new Map(services.map(t => [t.id, { to: t.to, at: arr(t) }]));
  // D252: the last planned call at each station. A return may cut a run only
  // where every station it drops still has a later call: the published last
  // train and the last small-route call are never cut short for a depot move.
  const lastCall = new Map<number, number>();
  for (const t of services) if (t.revenue && !t.cancelled) for (const p of t.stops) if (p.stop)
    lastCall.set(p.st, Math.max(lastCall.get(p.st) ?? -Infinity, p.arr));
  /** `start`: check the calls before the cut (a trimmed origin), else after it */
  const keepsCalls = (a: GenTrip, k: number, start = false) => {
    const i = a.stops.findIndex(p => p.st === k);
    if (i < 0) return false;
    const range = start ? a.stops.slice(0, i) : a.stops.slice(i + 1);
    return range.every(p => !p.stop || (lastCall.get(p.st) ?? -Infinity) > p.arr + 0.5);
  };
  // 【假设】D178: past the last service of its direction a move boards nobody,
  // the drafted ones (fixed-run supply) as much as the ones fitted below
  for (const t of services) if (POSITIONING.has(t.kind) && !t.cancelled) {
    for (const p of t.stops.slice(0, -1)) if (p.dep > (lastService[slot(p.st, t.dir)] ?? Infinity) + 1e-6) p.noBoard = true;
    if (t.revenue && !t.stops.slice(0, -1).some(p => p.stop && !p.noBoard)) t.revenue = false;
  }
  for (const [id, depot] of input.reservedStarts) startOf.set(id, { kind: 'depot', depot, time: 0 });
  for (const [id, depot] of input.fixedEnds) endOf.set(id, { kind: 'depot', depot });
  for (const [id, berth] of input.stableStarts) startOf.set(id, { kind: 'stable', station: topo.berths[berth].station, berth });
  // D250: a turn the draft already chained (a fixed run's feeder out of a line end) holds its place
  // before any duty is fitted: homing cars waiting there for their entry slot must count it
  for (const a of trips) {
    const d = a.next === undefined ? undefined : trips[a.next];
    if (d && !a.cancelled && !d.cancelled && a.to === d.from && a.dir !== d.dir) mv.hold(a.to, arr(a), dep(d));
  }
  // stored spares (hotStandby places with `serves`) take their car and departure before the pools
  for (const place of hotStandbyPlaces(topo)) if (place.serves && !place.depot) for (const window of standbyWindows(ctx.dayType, place)) {
    const reasons = [place.serves].flat().map(serves => mv.storedSpare({ station: place.station, serves: stationIndex(serves) }, window));
    const reason = reasons.includes(undefined) ? undefined : reasons[0];
    if (reason) issues.push({ severity: place.optional ? 'warn' : 'error', code: 'UNASSIGNED', t: window.from,
      text: `${STATIONS[place.station].name}存车无可行${reason}时隙，未开行该存车运用` });
  }



  // ---- 1. the pools
  const isFree = (t: GenTrip) => !t.cancelled;
  const stations = [...new Set(services.filter(isFree).flatMap(t => [t.from, t.to]))];
  const spare: Car[] = [];
  const unmet: Want[] = [];
  const nights = overnightPlaces(topo, ctx.dayType).filter(p => p.kind === 'terminal');
  for (const T of stations) {
    const arrivals = services.filter(t => isFree(t) && t.to === T && t.next === undefined && !endOf.has(t.id));
    const departures = services.filter(t => isFree(t) && t.from === T && t.prev === undefined && !startOf.has(t.id))
      .sort((a, b) => dep(a) - dep(b));
    // overnight cars at a line end: the earliest departures in the morning,
    // the last arrivals at night (D72); their places are free in between
    const night = nights.filter(p => p.station === T);
    for (const place of night) {
      const first = departures.shift();
      if (first) startOf.set(first.id, { kind: 'stable', station: T, berth: place.berth });
    }
    const lastDeparture = Math.max(-Infinity, ...services.filter(t => isFree(t) && t.from === T).map(dep));
    arrivals.sort((a, b) => arr(a) - arr(b));
    const nightCars = night.length ? arrivals.filter(a => arr(a) >= lastDeparture - 60).slice(-night.length) : [];
    nightCars.forEach((a, k) => endOf.set(a.id, { kind: 'stable', station: T, berth: night[night.length - 1 - k].arrivalBerth }));
    const cars: Car[] = arrivals.filter(a => !nightCars.includes(a)).map(a => ({ id: a.id, ready: arr(a) + THROUGH_MIN, trip: a, station: T }));
    const wants: Want[] = departures.map(d => ({ id: d.id, at: dep(d), trip: d, station: T }));
    hotStandby(T, cars, wants);
    const turnAllowed = (a: GenTrip, d: GenTrip, stand = true) => {
      const wait = dep(d) - arr(a);
      if (a.dir === d.dir) return wait >= throughMin(T, a.dir, arr(a)) - 1e-6 && wait <= THROUGH_WAIT && safe(a, d);
      return !!turnbackAt(topo, T, a.dir) && wait >= (stand ? turnNeed(T, d) : minTurn(T)) - 1e-6 && safe(a, d)
        && frontTurnClear(ctx, live(), a, dep(d), new Set([a.id, d.id]));
    };
    // published arrivals turn first, into the first departure they can make
    for (const car of cars.filter(c => locked.has(c.id))) {
      const want = wants.find(w => turnAllowed(car.trip, w.trip) && w.at - arr(car.trip) <= MAX_LAYOVER && (car.trip.dir === w.trip.dir || reserve(T, arr(car.trip), w.at)));
      if (!want) continue;
      link(car.trip, want.trip);
      cars.splice(cars.indexOf(car), 1); wants.splice(wants.indexOf(want), 1);
    }
    const rule: PoolRule<Car, Want> = {
      order: 'latest',
      maxWait: (car, want) => car.trip.dir === want.trip.dir ? THROUGH_WAIT
        : waitLimit(T, true, arr(car.trip)),
      admit: (car, want) => turnAllowed(car.trip, want.trip) && (car.trip.dir === want.trip.dir || reserve(T, arr(car.trip), want.at)),
    };
    // a published departure cannot be moved later to meet a car just short of it (D173 below):
    // it takes its car before the free stream does, which can still be shifted or fed
    for (const want of wants.filter(w => locked.has(w.id)).sort((a, b) => a.at - b.at)) {
      const car = takeCar(cars, want, rule);
      if (!car) continue;
      link(car.trip, want.trip);
      wants.splice(wants.indexOf(want), 1);
    }
    const result = matchPool(cars, wants, rule);
    for (const [id, car] of result.pairs) link(car.trip, trips[id]);
    // A car that turns at its station just short of a departure takes it nevertheless, rather than leave a depot car to run it.
    // First with the stand shortened: the origin stand is wanted, not required, only the physical turn is. Then (D173),
    // at a line end, with the departure moved later by the stand it lacks, within MAX_DIAGRAM_SHIFT_S of its requested
    // time; the departure keeps its order on the platform, its path, and the turn or return at its other end.
    for (const late of lineEnd(T) ? [false, true] : [false]) for (const want of result.unmet.slice()) {
      const d = want.trip, turn = turnNeed(T, d);
      if (locked.has(d.id)) continue;
      const near = result.spare.filter(c => c.trip.dir !== d.dir && arr(c.trip) + turn > dep(d)
        && (late ? arr(c.trip) + turn <= dep(d) + MAX_DIAGRAM_SHIFT_S : arr(c.trip) + minTurn(T) <= dep(d) + 1e-6));
      const car = near.sort((x, y) => late ? arr(x.trip) - arr(y.trip) : arr(y.trip) - arr(x.trip))[0];
      if (!car) continue;
      const by = late ? arr(car.trip) + turn - dep(d) : 0, before = d.stops;
      if (late) {
        if (Math.abs(dep(d) + by - (input.requestedDeps?.[d.id] ?? dep(d))) > MAX_DIAGRAM_SHIFT_S) continue;
        if ((leavingFrom.get(T) ?? []).some(t => t > dep(d) + 1e-6 && t <= dep(d) + by)) continue;
        const shifted = before.map(p => ({ ...p, arr: p.arr + by, dep: p.dep + by }));
        if (!index.clear(shifted, d.dir, MIN_HEADWAY, before)) continue;
        const after = d.next !== undefined ? trips[d.next] : undefined;
        if (after && dep(after) < arr(d) + by + (after.dir === d.dir ? THROUGH_MIN : minTurn(d.to))) continue;
        d.stops = shifted;
      }
      if (!turnAllowed(car.trip, d, late) || !reserve(T, arr(car.trip), dep(d))) { d.stops = before; continue; }
      if (late) {
        index.remove({ dir: d.dir, stops: before }); index.add(d);
        const list = leavingFrom.get(T)!;
        list[list.indexOf(before[0].dep)] = dep(d);
      }
      link(car.trip, d);
      result.spare.splice(result.spare.indexOf(car), 1);
      result.unmet.splice(result.unmet.indexOf(want), 1);
    }
    standbyRelay(T, result, turnAllowed);
    // D285: local U/D re-join per station window (turnbackResolve.ts). The pool spends the
    // most recently ready car on the earliest departure; where that strands an earlier car —
    // it goes home while a yard has to feed a departure left unmet — the window's departures
    // are matched again from scratch, those the pool already paired inside it included,
    // earliest-expiry car first. The re-match is committed only if it connects strictly more
    // departures (one car fewer goes home and one yard pull-out fewer); otherwise the pool's
    // pairs stand. A re-join may only shorten a stand the pool left: a car is not given a
    // strategic hold beyond its normal turn work plus REJOIN_EXTRA_STAND (long stands belong
    // to the diagram's declared long-wait places, and turning a car into a mid-day reserve
    // makes the stock flow later duties cannot undo). No departure time, headway or route
    // changes, and a hot standby's place has already taken its slot above.
    const rules = {
      minWait: (car: Car, want: Want) => car.trip.dir === want.trip.dir ? throughMin(T, car.trip.dir, arr(car.trip)) : turnNeed(T, want.trip),
      maxWait: (car: Car, want: Want) => car.trip.dir === want.trip.dir ? THROUGH_WAIT
        : Math.min(waitLimit(T, true, arr(car.trip)), turnNeed(T, want.trip) + REJOIN_EXTRA_STAND),
      admit: (car: Car, want: Want) => turnAllowed(car.trip, want.trip),
    };
    const wantById = new Map(wants.map(w => [w.id, w]));
    for (const seed of [...result.unmet].sort((a, b) => a.at - b.at)) {
      const from = seed.at - 1500, to = seed.at + 1500;
      const inWindow = (w: Want) => w.at >= from && w.at <= to;
      const windowWants = [
        ...result.unmet.filter(inWindow),
        ...[...result.pairs.keys()].map(id => wantById.get(id)).filter((w): w is Want => !!w && inWindow(w)),
      ];
      const oldPairs = [...result.pairs].filter(([id]) => { const w = wantById.get(id); return !!w && inWindow(w!); });
      if (!windowWants.length) continue;
      const windowCars = [...oldPairs.map(([, car]) => car), ...result.spare.filter(c => arr(c.trip) <= to)];
      // the old window holds have to give way while the re-match is fitted; restored on rollback
      const turns = (id: number, car: Car) => car.trip.dir !== trips[id].dir;
      const oldTurns = oldPairs.filter(([id, car]) => turns(id, car));
      for (const [id, car] of oldTurns) release(T, arr(car.trip), dep(trips[id]));
      const restore = () => { for (const [id, car] of oldTurns) reserve(T, arr(car.trip), dep(trips[id])); };
      const match = reconnectTurnbacks(windowCars, windowWants, rules);
      if (match.pairs.length <= oldPairs.length) { restore(); continue; }
      const applied: { car: Car; want: Want }[] = [];
      for (const pair of match.pairs) {
        if (pair.car.trip.dir !== pair.want.trip.dir && !reserve(T, arr(pair.car.trip), pair.want.at)) continue;
        applied.push(pair);
      }
      if (applied.length <= oldPairs.length) {
        // the places cannot hold the re-match: put the pool's pairs back untouched
        for (const pair of applied) if (turns(pair.want.id, pair.car)) release(T, arr(pair.car.trip), pair.want.at);
        restore();
        continue;
      }
      // clear the pool's links in this window, then write the re-match
      for (const [id, car] of oldPairs) {
        if (car.trip.next === id) car.trip.next = undefined;
        if (trips[id].prev === car.trip.id) trips[id].prev = undefined;
      }
      for (const { car, want } of applied) { link(car.trip, want.trip); result.pairs.set(want.id, car); }
      const oldIds = new Set(oldPairs.map(([id]) => id));
      for (const id of oldIds) if (!result.pairs.get(id)) result.pairs.delete(id);
      const used = new Set(applied.map(p => p.car));
      for (const { car } of applied) { const i = result.spare.indexOf(car); if (i >= 0) result.spare.splice(i, 1); }
      for (const [, car] of oldPairs) if (!used.has(car) && !result.spare.includes(car)) result.spare.push(car);
      const pairedWants = new Set(applied.map(p => p.want.id));
      result.unmet = result.unmet.filter(w => !pairedWants.has(w.id));
      for (const want of windowWants) if (oldIds.has(want.id) && !pairedWants.has(want.id)) result.unmet.push(want);
    }
    if (dutyDebugOn()) {
      const why = (a: GenTrip, d: GenTrip) => {
        const wait = dep(d) - arr(a);
        if (a.dir === d.dir) return wait <= THROUGH_WAIT ? 'ok' : 'through-wait';
        if (!turnbackAt(topo, T, a.dir)) return 'no-turnback';
        if (wait < turnNeed(T, d) - 1e-6) return 'short';
        if (!connectionSafe(topo, ctx.dayType, a, d)) return 'unsafe';
        if (!frontTurnClear(ctx, live(), a, dep(d), new Set([a.id, d.id]))) return 'front';
        if (!reserve(T, arr(a), dep(d), false)) return 'reserve';
        return 'ok';
      };
      dutyDebug.push(`${STATIONS[T].id} arr ${arrivals.length} dep ${departures.length} pairs ${result.pairs.size} spare ${result.spare.length} unmet ${result.unmet.length}`);
      const tally = new Map<string, number>();
      for (const w of result.unmet) {
        const near = result.spare.filter(c => arr(c.trip) < w.at && arr(c.trip) > w.at - 1800);
        for (const c of near) { const k = why(c.trip, w.trip); tally.set(k, (tally.get(k) ?? 0) + 1); }
        if (near.length && (lineEnd(T) || w.at > 7 * 3600 && w.at < 10 * 3600)) dutyDebug.push(`  unmet ${fmt(w.at)} ${w.trip.dir} near: ${near.map(c => fmt(arr(c.trip)) + c.trip.dir + ':' + why(c.trip, w.trip)).join(' ')}`);
      }
      dutyDebug.push(`  why ${[...tally].map(([k, n]) => k + '=' + n).join(' ')}`);
    }
    spare.push(...result.spare);
    unmet.push(...result.unmet);
    // A line end dispatches from one departure platform: the turning cars
    // leave in the order they arrived (only who turns was chosen above).
    if (lineEnd(T)) {
      const turns = arrivals.filter(a => a.next !== undefined && trips[a.next].dir !== a.dir && !a.standby);
      const outs = turns.map(a => trips[a.next!]).sort((x, y) => dep(x) - dep(y));
      turns.forEach((a, k) => link(a, outs[k]));
    }
  }

  /** D263: the hot standby is a place, not a car (D148: 高峰可先取用，峰后补回). A departure
   * left without a car takes the car standing there when a car left idle at the same end can
   * take its place and the standby's own departure: the line's cars run before a yard's. */
  function standbyRelay(T: number, result: { spare: Car[]; unmet: Want[] }, turnAllowed: (a: GenTrip, d: GenTrip, stand?: boolean) => boolean) {
    for (const want of result.unmet.slice().sort((a, b) => a.at - b.at)) {
      const d = want.trip;
      if (locked.has(d.id)) continue;
      const windows = standbyPlaces.get(T) ?? [];
      const w = windows.find(x => x.from < dep(d) && x.to > dep(d));
      const stand = w && services.find(t => t.standby && t.to === T && arr(t) === w.from && t.next !== undefined && dep(trips[t.next]) === w.to);
      if (!w || !stand || !turnAllowed(stand, d)) continue;
      const out = trips[stand.next!];
      // D148: the place is held until the window's `need`; only from then on may a peak departure
      // leave it empty until the relief comes in
      const place = hotStandbyPlaces(topo).find(p => p.station === T && !p.depot && !p.serves);
      const need = place && standbyWindows(ctx.dayType, place).find(x => x.from <= w.from && w.from < x.to)?.need;
      const emptyFrom = need !== undefined && dep(d) >= need ? w.to : dep(d);
      const relief = result.spare.filter(c => c.trip.next === undefined && arr(c.trip) > w.from && arr(c.trip) <= emptyFrom && turnAllowed(c.trip, out))
        .sort((x, y) => Math.abs(arr(x.trip) - dep(d)) - Math.abs(arr(y.trip) - dep(d)));
      release(T, w.from, w.to);
      const car = relief.find(c => {
        if (!reserve(T, w.from, dep(d))) return false;
        if (reserve(T, arr(c.trip), w.to)) return true;
        release(T, w.from, dep(d));
        return false;
      });
      if (!car) { mv.hold(T, w.from, w.to); continue; }
      out.prev = undefined;
      link(stand, d);
      link(car.trip, out);
      car.trip.standby = true;
      windows.splice(windows.indexOf(w), 1, { from: arr(car.trip), to: w.to });
      result.spare.splice(result.spare.indexOf(car), 1);
      result.unmet.splice(result.unmet.indexOf(want), 1);
      if (dutyDebugOn()) dutyDebug.push(`relay ${STATIONS[T].id} ${fmt(w.from)}→${fmt(dep(d))}, ${fmt(arr(car.trip))}→${fmt(w.to)}`);
    }
  }

  /** Hot standby (D70, D148): in each window the line end keeps one car its
   * departures can spare aside, from `from`; from `need` it takes the first
   * departure the other cars leave uncovered. */
  function hotStandby(T: number, cars: Car[], wants: Want[]) {
    const place = hotStandbyPlaces(topo).find(p => p.station === T && !p.depot && !p.serves);
    if (!place) return;
    const turn = minTurn(T);
    const uncovered = (t: number, until: number, without?: Car) => {
      const pool = cars.filter(c => c !== without && arr(c.trip) >= t - 2 * MAX_LAYOVER && arr(c.trip) <= until).map(c => arr(c.trip));
      const missing: Want[] = [];
      for (const w of wants) {
        if (w.at < t - MAX_LAYOVER || w.at > until) continue;
        let best = -1;
        for (let i = 0; i < pool.length; i++) if (pool[i] + turn <= w.at && pool[i] >= w.at - MAX_LAYOVER) best = i;
        if (best >= 0) pool.splice(best, 1); else missing.push(w);
      }
      return missing;
    };
    const unmetIn = (t: number, without?: Car) => uncovered(t, t + 3600, without).length;
    for (const window of standbyWindows(ctx.dayType, place)) {
      const eligible = (c: Car) => arr(c.trip) >= window.from && arr(c.trip) < Math.min(window.need, window.to - 240);
      const incoming = cars.find(c => eligible(c) && arr(c.trip) < window.from + 3600 && unmetIn(arr(c.trip), c) <= unmetIn(arr(c.trip)))
        ?? cars.find(c => eligible(c) && arr(c.trip) >= window.from + 3600) ?? cars.find(eligible);
      if (!incoming) continue;
      const from = Math.max(window.need, arr(incoming.trip) + turn);
      const outgoing = uncovered(from, window.to, incoming).find(w => w.at >= from)
        ?? wants.find(w => w.at >= Math.max(window.to, arr(incoming.trip) + turn));
      if (!outgoing || !reserve(T, arr(incoming.trip), outgoing.at)) continue;
      incoming.trip.standby = true;
      standbyPlaces.set(T, [...(standbyPlaces.get(T) ?? []), { from: arr(incoming.trip), to: outgoing.at }]);
      link(incoming.trip, outgoing.trip);
      cars.splice(cars.indexOf(incoming), 1); wants.splice(wants.indexOf(outgoing), 1);
    }
  }

  // Drafted yard moves (fixed late runs, standby supply) are in the ledger
  // and hold their leads from the start.
  for (const [id, depot] of input.reservedStarts) {
    const first = trips[id];
    addExit({ yard: depot, at: depotStartTime(ctx, depot, first) });
    const [from, to] = outboundWindow(ctx, depot, first);
    outbound.push({ depot, dir: first.dir, from, to });
  }
  for (const [id, depot] of input.fixedEnds) {
    const [from, to] = inboundWindow(topo, depot, trips[id]);
    addInbound({ depot, dir: trips[id].dir, from, to, at: arr(trips[id]) + DEPOT_ENTRY_CLEAR, st: trips[id].to, arr: arr(trips[id]), trip: id });
  }
  // A spare car standing at a yard's entry in its own direction goes in
  // there unless it is used elsewhere: hold its entry before exits are fitted.
  for (const car of spare) {
    const depot = topo.depots.findIndex((_, d) => entryStation(topo, d, car.trip.dir) === car.station && portalUsable(topo, d, 'entry', car.trip.dir));
    if (depot < 0 || OPERATIONS.naturalDepotMoves && arr(car.trip) < noDepotReturnBefore()) continue;
    const [from, to] = inboundWindow(topo, depot, car.trip);
    addInbound({ depot, dir: car.trip.dir, from, to, at: arr(car.trip) + DEPOT_ENTRY_CLEAR, st: car.trip.to, arr: arr(car.trip), trip: car.trip.id, car: car.trip.id });
  }

  // ---- 2. supply each departure left without a car
  const homeless: number[] = [];
  // ---- outer legs: a service is laid out end to end, but only its core is
  // fixed; a car may join after the outer leg or leave before it (the old
  // former terminal-service allocator's rule). Last resort, published trips never.
  /** a trip may be cut at `st` only on an outer leg: at its start before the
   * core, at its end past the core (never dropping a core call) */
  const outerCut = (dir: TrackDir, st: number, atStart: boolean) => {
    const end = (atStart === (dir === 'DN')) ? CORE_W : CORE_E;
    return st === end || (atStart ? ahead(dir, st, end) : ahead(dir, end, st));
  };
  /** car `a` may take `d` at `st`: turning or running on, held within the limits */
  const connectAt = (a: GenTrip, d: GenTrip, st: number) => {
    const turn = a.dir !== d.dir, wait = dep(d) - arr(a);
    return wait >= (turn ? turnNeed(st, d) : throughMin(st, a.dir, arr(a))) - 1e-6 && wait <= waitLimit(st, turn, arr(a)) && safe(a, d)
      && (!turn || !!turnbackAt(topo, st, a.dir) && frontTurnClear(ctx, live(), a, dep(d), new Set([a.id, d.id])) && reserve(st, arr(a), dep(d)));
  };
  const trimStart = (want: Want): boolean => {
    const d = want.trip;
    if (locked.has(d.id)) return false;
    const from = d.from, stops = d.stops;
    for (let i = 1; i < stops.length - 1; i++) {
      const k = stops[i].st;
      if (!outerCut(d.dir, k, true)) break;
      if (!keepsCalls(d, k, true)) continue;
      d.from = k;
      d.stops = stops.slice(i).map(p => ({ ...p }));
      d.stops[0].arr = d.stops[0].dep;
      const car = spare.find(c => c.station === k && c.trip.next === undefined && !endOf.has(c.trip.id) && releasable(c.trip.id) && withoutHold(c.trip.id, () => connectAt(c.trip, d, k)));
      if (car) { link(car.trip, d); spare.splice(spare.indexOf(car), 1); reindex(d, stops); return true; }
      const w: Want = { ...want, station: k, at: dep(d) };
      if (yards.slice().sort((a, b) => distanceTo(a, k) - distanceTo(b, k)).some(y => feed(y, w))) { reindex(d, stops); return true; }
    }
    d.from = from; d.stops = stops;
    return false;
  };
  /** D263: before the end of the morning peak a spare car whose run passes `want`'s origin on its outer leg turns
   * there to take it, its run cut short: the line's cars run before a yard's (D268: a yard still sending cars out
   * takes none in) */
  const trimTo = (car: Car, want: Want): boolean => {
    const a = car.trip, d = want.trip, P = want.station;
    const i = a.stops.findIndex((p, k) => k > 0 && k < a.stops.length - 1 && p.st === P);
    if (i < 0 || locked.has(a.id) || locked.has(d.id) || !releasable(a.id) || !outerCut(a.dir, P, false) || keepsThrough(a) || !keepsCalls(a, P)) return false;
    const to = a.to, stops = a.stops;
    a.to = P;
    a.stops = stops.slice(0, i + 1).map(p => ({ ...p }));
    a.stops.at(-1)!.dep = a.stops.at(-1)!.arr;
    if (endClear(a, stops) && withoutHold(a.id, () => connectAt(a, d, P))) { link(a, d); reindex(a, stops); return true; }
    a.to = to; a.stops = stops;
    return false;
  };
  /** a run cut short at a new end (its dwell there dropped) keeps the
   * headway to the trains passing that stop; `was`: its stops before */
  /** a run cut short keeps its place in the headway index as it now runs */
  const reindex = (t: GenTrip, was: PlanStop[]) => { index.remove({ dir: t.dir, stops: was }); index.add(t); };
  const endClear = (a: GenTrip, was: PlanStop[]) => index.clear([a.stops.at(-1)!], a.dir, MIN_HEADWAY, was);
  const trimEnd = (car: Car, only?: Yard): boolean => {
    const a = car.trip;
    if (!T('locked', !locked.has(a.id)) || !T('held', releasable(a.id))) return false;
    const to = a.to, stops = a.stops;
    if (!mv.dry) dropHeld(a.id);
    for (let i = stops.length - 2; i > 0; i--) {
      const k = stops[i].st;
      if (!outerCut(a.dir, k, false)) break;
      // past a terminal's last revenue train (depotReturns.revenueUntil) no revenue run ends there
      const cutoff = OPERATIONS.depotReturns.find(r => r.dir === a.dir && r.revenueUntil !== undefined
        && (r.days === undefined || r.days.includes(ctx.dayType))
        && stationIndex(r.station) === k)?.revenueUntil;
      if (cutoff !== undefined && stops[i].arr > cutoff) continue;
      if (!keepsCalls(a, k)) continue;
      a.to = k;
      a.stops = stops.slice(0, i + 1).map(p => ({ ...p }));
      a.stops.at(-1)!.dep = a.stops.at(-1)!.arr;
      if (!T('end-headway', endClear(a, stops))) continue;
      const c: Car = { ...car, station: k, ready: arr(a) + THROUGH_MIN };
      // a yard still owed cars first (each yard ends the day at its own count), then the nearest
      const yard = (only ? [only] : yards.filter(y => y.depot >= 0).sort((x, y) => Number(due(y) > 0) - Number(due(x) > 0) || distanceTo(x, k) - distanceTo(y, k)))
        .find(y => homeBy(c, y));
      if (yard && mv.dry) { a.to = to; a.stops = stops; return true; }
      if (yard) { returned.set(yard.id, (returned.get(yard.id) ?? 0) + 1); reindex(a, stops); return true; }
    }
    a.to = to; a.stops = stops;
    return false;
  };

  // Direct returns (OPERATIONS.depotReturns): a car with no further work
  // clears and enters at the yard's entry on its way, unless dropping the rest
  // of its run would open a gap at the end the rules protect.
  const endStream = (dir: TrackDir, end: number) => services.filter(t => t.revenue && t.dir === dir && requestedEnd.get(t.id)!.to === end)
    .map(t => ({ t, at: requestedEnd.get(t.id)!.at })).sort((a, b) => a.at - b.at);
  /** runs the matching below has taken to be cut already, while it checks that its cuts hold together (rematch) */
  const assumedCut = new Set<GenTrip>();
  const gapWithout = (a: GenTrip, end: number) => {
    const stream = endStream(a.dir, end), at = requestedEnd.get(a.id)!.at;
    const current = stream.filter(c => c.t !== a && c.t.to === end && !assumedCut.has(c.t));
    const before = current.filter(c => c.at < at).at(-1), after = current.find(c => c.at > at);
    return before && after ? { gap: after.at - before.at, span: stream.filter(c => c.at >= before.at && c.at <= after.at) } : undefined;
  };
  const serviceRules = OPERATIONS.depotReturns.filter(r => r.service).map(r => ({ terminal: stationIndex(r.service!.terminal), multiplier: r.service!.intervalMultiplier, official: !!r.service!.withinOfficial }));
  // A run that ends at an overnight storage station is that car's last service: it keeps its end.
  // A terminal place stores only the last arrivals at its station (the `nights` selection in the
  // pool below), so only those runs are protected: a line end serves many runs, and the others
  // still belong to cars that must be cut back to their own yard (23:03 GLL, 12-08).
  const nightPlaces = overnightPlaces(topo, ctx.dayType);
  const storedEnds = new Set<number>();
  for (const place of nightPlaces.filter(p => p.kind === 'terminal')) {
    services.filter(t => !t.cancelled && requestedEnd.get(t.id)!.to === place.station)
      .sort((a, b) => requestedEnd.get(a.id)!.at - requestedEnd.get(b.id)!.at)
      .slice(-place.count).forEach(t => storedEnds.add(t.id));
  }
  const otherNightStations = new Set(nightPlaces.filter(p => p.kind !== 'terminal').map(p => p.station));
  const storesAtEnd = (a: GenTrip) => storedEnds.has(a.id) || otherNightStations.has(requestedEnd.get(a.id)!.to);
  const keepsThrough = (a: GenTrip) => {
    const end = requestedEnd.get(a.id)!.to;
    if (storesAtEnd(a)) return true;
    for (const rule of serviceRules) if (rule.terminal === end) {
      // the last train that reaches a protected terminal is the published last service: nothing follows to measure a gap
      const at = requestedEnd.get(a.id)!.at;
      if (!endStream(a.dir, end).some(c => c.t !== a && c.t.to === end && c.at > at)) return true;
      const g = gapWithout(a, end);
      if (g && g.gap > Math.max(Math.max(...g.span.slice(1).map((c, i) => c.at - g.span[i].at)) * rule.multiplier, (rule.official ? officialEndInterval(ctx.dayType, end, at) : undefined) ?? 0) + 1e-3) return true;
    }
    // the outer stream of a peak pattern keeps its widest planned gap
    if (!lineEnd(end)) return false;
    const coreCall = a.stops.find(p => p.st === (a.dir === 'DN' ? CORE_E : CORE_W));
    if (!coreCall) return false;
    const period = periodAt(periods, coreCall.dep), template = TEMPLATES[period.template];
    if (!template.peak) return false;
    const full = template.pattern.flatMap((kind, i) => kind === 'big' ? [i] : []);
    if (!full.length) return false;
    const longest = Math.max(...full.map((i, n) => ((full[(n + 1) % full.length] - i + template.pattern.length - 1) % template.pattern.length) + 1));
    const headway = period.headway ?? template.directionalHeadway?.[a.dir] ?? template.headway;
    const g = gapWithout(a, end);
    return !!g && g.gap > headway * longest + MAX_DIAGRAM_SHIFT_S;
  };
  /** D178: a declared return station cuts a trip inside the core only while
   * the far core end (GLL / SHR) keeps the published interval without it, and
   * only outside the published timed periods (user 2026-11-05: the core
   * interval holds; peaks and 平峰 keep every train, the late evening returns
   * at 龙阳路 as Gaode shows). */
  const coreMayDrop = (a: GenTrip, k: number) => {
    const end = a.dir === 'DN' ? CORE_E : CORE_W;
    const call = a.stops.find(p => p.st === end);
    if (!call || !ahead(a.dir, k, end)) return true;
    // only outside the published timed periods (peaks, 平峰): those keep every train
    if (officialPeriodAt(ctx.dayType, call.arr)?.from) return false;
    const limit = officialIntervalAt(ctx.dayType, end, call.arr);
    if (limit === undefined) return false;
    const calls = services.filter(t => t !== a && !t.cancelled && t.revenue && t.dir === a.dir && !assumedCut.has(t))
      .map(t => t.stops.find(p => p.st === end && !p.noBoard)?.arr).filter((x): x is number => x !== undefined);
    const before = Math.max(...calls.filter(x => x < call.arr)), after = Math.min(...calls.filter(x => x > call.arr));
    return Number.isFinite(before) && Number.isFinite(after) && after - before <= limit + 1e-3;
  };
  const directReturn = (car: Car, yard: Yard): boolean => {
    if (yard.depot < 0) return false;
    const a = car.trip, k = entryStation(topo, yard.depot, a.dir);
    if (k === car.station) return home(car, yard);
    if (locked.has(a.id) || !releasable(a.id)) return false;
    const i = a.stops.findIndex(p => p.st === k);
    // a yard's declared return station is a boundary of its own (depotReturns)
    const rule = OPERATIONS.depotReturns.find(r => r.dir === a.dir && stationIndex(r.station) === k && depotIndex(topo, r.depot) === yard.depot);
    const declared = rule !== undefined;
    // past the terminal's last revenue train the remaining trains run on: the last train to the
    // terminal is empty (2 号线淞虹路, 12-08)
    if (rule?.revenueUntil !== undefined && (rule.days === undefined || rule.days.includes(ctx.dayType))
      && i > 0 && a.stops[i].arr > rule.revenueUntil) return false;
    if (i <= 0 || i >= a.stops.length - 1 || !(outerCut(a.dir, k, false) || declared && coreMayDrop(a, k)) || keepsThrough(a) || !keepsCalls(a, k)) return false;
    const to = a.to, stops = a.stops;
    a.to = k;
    a.stops = stops.slice(0, i + 1).map(p => ({ ...p }));
    a.stops.at(-1)!.dep = a.stops.at(-1)!.arr;
    if (!T('end-headway', endClear(a, stops))) { a.to = to; a.stops = stops; return false; }
    if (!mv.dry) dropHeld(a.id);
    const ok = homeBy({ ...car, station: k, ready: arr(a) + THROUGH_MIN }, yard);
    // D189: the headway index keeps the run as it now ends (it held the dropped calls)
    if (ok && !mv.dry) { reindex(a, stops); return true; }
    a.to = to; a.stops = stops;
    return ok;
  };

  const returned = new Map<number, number>();
  const home = (car: Car, yard: Yard): boolean => {
    const a = car.trip;
    const held = inbound.findIndex(m => m.car === a.id);
    if (held >= 0 && inbound[held].depot === yard.depot && (due(yard) > 0 || !releasable(a.id))) {
      if (mv.dry) return true;
      delete inbound[held].car;
      endOf.set(a.id, { kind: 'depot', depot: yard.depot });
      return true;
    }
    if (!T('held', releasable(a.id))) return false;
    // every exit is fitted by now: the held window protects nothing more
    if (!mv.dry) dropHeld(a.id);
    return homeBy(car, yard);
  };
  const due = (yard: Yard) => yard.sent - (returned.get(yard.id) ?? 0);
  mv.early = true;
  for (const car of spare.filter(c => input.homeFirst?.has(c.trip.id))) {
    const yard = yards.filter(y => y.depot >= 0).sort((a, b) => distanceTo(a, car.station) - distanceTo(b, car.station)).find(y => home(car, y));
    if (yard) returned.set(yard.id, (returned.get(yard.id) ?? 0) + 1);
    if (yard || trimEnd(car)) spare.splice(spare.indexOf(car), 1);
  }
  mv.early = false;
  // A car no later departure can take any more goes home as the day goes
  // on, so the yards' stock knows of it when the evening exits are fitted.
  // (A line storage place's night cars come from after its clock.)
  const storageClock = Math.min(...yards.filter(y => y.depot < 0 && y.after !== undefined).map(y => y.after!));
  /** the first of `ys` the car reaches by a way that keeps its run, local ways before ways across the core */
  const whole = (car: Car, ys: Yard[]): Yard | undefined => {
    let yard: Yard | undefined;
    for (const across of [false, true]) {
      mv.viaCore = across;
      yard = ys.find(y => directReturn(car, y)) ?? ys.find(y => home(car, y));
      if (yard) break;
    }
    mv.viaCore = true;
    return yard;
  };
  // D252: a matched car keeps its run where it can: the matched yard, then
  // any other yard still owed cars; only then is its run cut to reach the
  // matched yard (each yard ends the day at its own count), and only after
  // that may it go to a yard already full.
  const retire = (car: Car, order: Yard[], first?: Yard): Yard | undefined => {
    // (D268: a yard owed only the cars matched to it still to come is not owed this one: one of them
    // may have no other way home)
    const free = (y: Yard) => due(y) - [...matched].filter(([c, m]) => m === y && c !== car && c.trip.next === undefined && !endOf.has(c.trip.id)).length;
    const owed = first ? order.filter(y => y !== first && due(y) > 0 && free(y) > 0) : [];
    let yard = (first && whole(car, [first])) ?? (owed.length ? whole(car, owed) : undefined);
    if (!yard && first && trimEnd(car, first)) return first;
    yard ??= whole(car, first ? order.filter(y => y !== first && !owed.includes(y)) : order);
    if (yard) returned.set(yard.id, (returned.get(yard.id) ?? 0) + 1);
    return yard;
  };
  const fixedIn = topo.depots.map((_, d) => [...input.fixedEnds.values()].filter(x => x === d).length);
  // Yard rebalancing (用户决定 2026-11-13): a depot whose morning stock falls
  // short of the day's departures from it receives, before it needs it, a car
  // that retires off-peak after OPERATIONS.noDepotReturnBefore and would have
  // gone home to a depot that never used all its own cars. The car runs there
  // in service (homeBy's carrying move). Which depots are short or spare comes
  // from the probe pass (input.deliver / donors); normal stock never asks.
  const noReturnBefore = noDepotReturnBefore();
  const deliveries = (input.deliver ?? []).map(d => ({ ...d, done: false }));
  const givable = (input.donors ?? []).slice();
  const redirect = (car: Car, nearest: Yard): Yard | undefined => {
    const at = arr(car.trip);
    if (at < noReturnBefore || TEMPLATES[periodAt(periods, at).template].peak || !(givable[nearest.depot] > 0)) return undefined;
    for (const d of deliveries) {
      if (d.done || d.depot === nearest.depot || at > d.before - POSITION_SPAN) continue;
      const target = yards.find(y => y.depot === d.depot)!;
      // it may not take the leads the plain plan's moves use, but for its own return there
      mv.redirecting = { moves: input.reference ?? [], own: b => (b as { car?: number }).car === car.trip.id };
      const went = retire(car, [target]);
      mv.redirecting = undefined;
      if (!went) continue;
      d.done = true; givable[nearest.depot]--;
      if (dutyDebugOn()) dutyDebug.push(`rebalance ${fmt(at)} ${STATIONS[car.station].id} ${car.trip.dir} → ${went.name} (instead of ${nearest.name}) for ${fmt(d.before)}`);
      return went;
    }
    return undefined;
  };
  const lent: DutyLedger['lent'] = [];
  for (const want of unmet.sort((a, b) => a.at - b.at)) {
    for (const car of spare.filter(c => c.trip.next === undefined && !endOf.has(c.trip.id)
      && arr(c.trip) < Math.min(want.at - POSITION_SPAN, storageClock - 60))) {
      const order = yards.filter(y => y.depot >= 0).sort((a, b) => distanceTo(a, car.station) - distanceTo(b, car.station));
      if (dutyDebugOn()) setTrace(new Map());
      const went = (deliveries.length ? redirect(car, order[0]) : undefined) ?? retire(car, order);
      if (dutyDebugOn()) dutyDebug.push(`retire ${fmt(arr(car.trip))} ${STATIONS[car.station].id} ${car.trip.dir} → ${went?.name ?? '-'}: ${[...getTrace()!].map(([k, n]) => k + '=' + n).join(' ')}`);
      setTrace(null);
      if (went) spare.splice(spare.indexOf(car), 1);
    }
    // a spare car elsewhere, the one standing least long first
    const candidates = spare.filter(c => c.station !== want.station && c.trip.next === undefined
      && arr(c.trip) < want.at && arr(c.trip) >= want.at - POSITION_SPAN).sort((a, b) => arr(b.trip) - arr(a.trip));
    let done = false;
    if (dutyDebugOn()) setTrace(new Map());
    // a storage place's overnight car must leave in the morning: it goes first
    // (not for a published first train: that one comes out of its own end's depot when it can)
    const stored = (y: Yard) => !locked.has(want.trip.id) && y.depot < 0 && y.stock - exits.filter(x => x.yard === y.id).length > 0;
    // a yard the drafted returns (fixed runs) would overfill sends its cars out first
    const overfull = (y: Yard) => y.depot >= 0 && fixedIn[y.depot] - exits.filter(x => x.yard === y.id).length > topo.depots[y.depot].capacity - y.stock;
    const order = yards.slice().sort((a, b) => Number(stored(b)) - Number(stored(a)) || Number(overfull(b)) - Number(overfull(a))
      || distanceTo(a, want.station) - distanceTo(b, want.station));
    // First without running an extra train through the core (the requested
    // core stream stays as laid out), joining after the outer leg if need be;
    // only then a move across the core.
    // ... and may run through the core for it, before any other yard
    for (const yard of order.filter(overfull)) { mv.viaCore = true; if (feed(yard, want)) { done = true; break; } }
    for (const across of [false, true]) {
      if (done) break;
      mv.viaCore = across;
      for (const car of candidates) if (position(car, want)) { spare.splice(spare.indexOf(car), 1); done = true; break; }
      // (before the end of the morning peak, when a car may not go home: D263)
      if (!done && !across && want.at < noReturnBefore) for (const car of spare.filter(c => c.trip.next === undefined && !endOf.has(c.trip.id))) {
        if (trimTo(car, want)) { spare.splice(spare.indexOf(car), 1); done = true; break; }
      }
      if (!done) for (const yard of order) if (feed(yard, want)) { done = true; break; }
      // 用户决定（2026-11-08）：a line end's origin (浦东机场) is not cut back to spare a car
      // running there through the core: 北翟路 cars run east in service and turn there
      if (!done && !across && !lineEnd(want.station)) done = trimStart(want);
      if (done) break;
    }
    if (!done && lineEnd(want.station)) { mv.viaCore = false; done = trimStart(want); }
    mv.viaCore = true;
    // probe: would one more car at a depot supply it? (the nearest such depot is short)
    if (!done && input.borrow) {
      const byDistance = yards.filter(y => y.depot >= 0).sort((a, b) => distanceTo(a, want.station) - distanceTo(b, want.station));
      for (const yard of byDistance) {
        yard.stock++;
        if (feed(yard, want)) { lent.push({ depot: yard.depot, at: want.at }); done = true; break; }
        yard.stock--;
      }
      // still without a car while the nearest depot has none left to draw from then on: that
      // depot is a car short all the same (an earlier departure took the car or the slot it
      // would run in); the car stays this departure's, not one more for later ones
      const nearest = byDistance[0];
      if (!done && nearest && !mv.canDraw(nearest, want.at)) lent.push({ depot: nearest.depot, at: want.at });
    }
    if (dutyDebugOn() && !done) dutyDebug.push(`feed-fail ${STATIONS[want.station].id} ${want.trip.dir} ${fmt(want.at)} cands ${candidates.length}: ${[...getTrace()!].map(([k, n]) => k + '=' + n).join(' ')}`);
    setTrace(null);
    if (!done) issues.push({ severity: 'error', code: 'UNASSIGNED', t: want.at,
      text: `${STATIONS[want.station].name} ${want.trip.dir} ${fmt(want.at)} 发车无车可供（无剩余车、车场出车均排不进）` });
  }
  for (const yard of yards) if (yard.depot >= 0) yard.sent = exits.filter(x => x.yard === yard.id).length;
    else if (yard.stock) yard.sent = exits.filter(x => x.yard === yard.id).length;

  // ---- 3. every spare car returns to a yard, each yard to its own count
  // 用户决定（2026-11-10/11-11）：10:00 前（OPERATIONS.noDepotReturnBefore）不回库。早高峰多出来、全天
  // 再没有活的车就近顺向进库，不为车场配额改去别的车场；配额由之后和夜间的回库去平。
  // 【假设】先不截短（定位走行回库），走不了才在最近车场的入口截短顺向进库（东头多余车在远东大道进川沙）：
  // 一律不截短时这些车既回不了库也停不下（尾轨满），见 work/review/stage1-report.md 第二批。
  const idleNearest = (car: Car): Yard | undefined => {
    const yard = mv.idleYard(car);
    if (!yard) return undefined;
    let ok = false;
    mv.idleHome = true;
    for (const across of [false, true]) { mv.viaCore = across; if (home(car, yard) || directReturn(car, yard)) { ok = true; break; } }
    if (!ok) { mv.viaCore = true; ok = trimEnd(car, yard); if (ok) { mv.idleHome = false; return yard; } }
    mv.idleHome = false; mv.viaCore = true;
    if (!ok) return undefined;
    returned.set(yard.id, (returned.get(yard.id) ?? 0) + 1);
    return yard;
  };
  // drafted returns (fixed late runs) are in the yards' counts
  for (const depot of input.fixedEnds.values()) returned.set(depot, (returned.get(depot) ?? 0) + 1);
  // line storage first: after its clock, the cars that end nearest to it, the latest of those first
  for (const yard of yards.filter(y => y.depot < 0)) {
    while (due(yard) > 0) {
      const car = spare.filter(c => c.trip.next === undefined && !endOf.has(c.trip.id) && arr(c.trip) + 60 >= (yard.after ?? -Infinity))
        .sort((a, b) => distanceTo(yard, a.station) - distanceTo(yard, b.station) || arr(b.trip) - arr(a.trip)).find(c => home(c, yard));
      if (!car) break;
      spare.splice(spare.indexOf(car), 1);
      returned.set(yard.id, (returned.get(yard.id) ?? 0) + 1);
    }
  }
  const depots = yards.filter(y => y.depot >= 0);
  // D252: a way home is ranked by its seconds: the run to the yard's entry
  // along the line (a yard behind the car needs a change of ends first) and
  // the change of ends an entry that reverses needs.
  const changeEndsS = (OPERATIONS.terminalClearS ?? 0) + (OPERATIONS.rearTurnback?.changeEndsS ?? 0);
  const homeS = (car: Car, y: Yard) => {
    const en = entryStation(topo, y.depot, car.trip.dir);
    const d = chainAhead(car.trip.dir, topo.stations[car.station].chain, topo.stations[en].chain);
    const run = Math.abs(d ?? distanceTo(y, car.station)) / (LINE_INFO.maxSpeedKmh / 3.6);
    return run + (d !== null && d < 0 ? changeEndsS : 0) + (topo.depots[y.depot].portals.entry[car.trip.dir].reverse ? changeEndsS : 0);
  };
  const nearest = (car: Car) => depots.reduce((a, b) => homeS(car, b) < homeS(car, a) ? b : a);
  const homing = spare.filter(c => c.trip.next === undefined && !endOf.has(c.trip.id)).sort((a, b) => arr(a.trip) - arr(b.trip));
  const over = topo.depots.map(() => 0);
  /** D268: the yard a car left without a home would reach first if it had room (the yard its cars overfill) */
  const overfilled = (car: Car): Yard | undefined => {
    mv.dry = true; mv.early = true;
    try { return depots.filter(y => directReturn(car, y) || home(car, y) || trimEnd(car, y)).sort((a, b) => homeS(car, a) - homeS(car, b))[0]; }
    finally { mv.dry = false; mv.early = false; }
  };
  const later = new Map(depots.map(y => [y.id, homing.filter(c => nearest(c) === y).length]));
  // Each yard ends the day at its own count: first find, without committing,
  // the ways home each car still has, and match the cars to the cars each
  // yard is owed at the least total cost (D225, D252). The cars then go home
  // in arrival order; one whose match no longer fits when its turn comes
  // falls back to the balanced order below, and the rest are matched again.
  const matched = new Map<Car, Yard>();
  // D268: the cars go home in the order they reach their yard's entry, the resource they share:
  // a car that turns at an intermediate station after the cars from the line end were fitted would
  // find their run home filling its only path (they can stand at the line end, it cannot)
  // (a car whose run passes its yard's entry its own way is cut there: it reaches the entry on that run)
  const reachAt = (car: Car) => {
    const y = matched.get(car) ?? nearest(car), en = entryStation(topo, y.depot, car.trip.dir);
    const pass = portalUsable(topo, y.depot, 'entry', car.trip.dir) ? car.trip.stops.find(p => p.st === en) : undefined;
    return pass ? pass.arr : arr(car.trip) + homeS(car, y);
  };
  /** how much more a way home costs the later the car goes (D268: after the last service the night's cars share the few ways home) */
  const lateOf = (car: Car) => {
    const closed = Math.max(lastService[slot(car.station, 'UP')] ?? Infinity, lastService[slot(car.station, 'DN')] ?? Infinity);
    return (1 + arr(car.trip) / 86400) * (arr(car.trip) + 1e-6 >= closed ? 4 : 1);
  };
  const rematch = (all: Car[]) => {
    matched.clear();
    // An idle morning car goes to its nearest yard whatever the counts
    // (idleNearest): it is no car to match, and the count it fills there is
    // not offered to the others.
    const idle = new Map<number, number>();
    const rest = all.filter(car => {
      const y = car.trip.next === undefined && !endOf.has(car.trip.id) ? mv.idleYard(car) : undefined;
      if (y) idle.set(y.id, (idle.get(y.id) ?? 0) + 1);
      return !y;
    });
    mv.dry = true; mv.viaCore = true;
    // A car's ways home are a direct return at the yard's entry (it runs no
    // further) and a move from where its run ends; only a car with neither is
    // offered a cut run. A way costs its seconds, counted more the later the
    // car: an early one still runs in service, a late one runs empty, so of
    // two cars the earlier takes the farther yard.
    /** the ways home that cut the car's run at the yard's entry */
    const cuts = new Map<number, Set<number>>();
    const costs = rest.map((car, i) => {
      // D268: after the last service a car runs home empty and the night's cars share the few
      // ways home a natural-direction yard has; a way costs much more then, so the cars still
      // in service take the far yards
      const late = lateOf(car);
      const atEntry = (y: Yard): Car => ({ ...car, station: entryStation(topo, y.depot, car.trip.dir) });
      const whole = depots.map((y, k) => {
        if (directReturn(car, y)) {
          if (entryStation(topo, y.depot, car.trip.dir) !== car.station) cuts.set(i, (cuts.get(i) ?? new Set()).add(k));
          return homeS(atEntry(y), y) * late;
        }
        return home(car, y) ? homeS(car, y) * late : undefined;
      });
      return whole.some(c => c !== undefined) ? whole : depots.map(y => trimEnd(car, y) ? homeS(car, y) * late : undefined);
    });
    mv.dry = false;
    const slots = depots.map(y => Math.max(0, due(y) - (idle.get(y.id) ?? 0)));
    // Cuts that each hold alone may not hold together (a run cut at the yard's entry widens the gap its
    // neighbours' cuts are measured against): in the order the cars go home, a match whose cut fails with
    // the earlier ones taken is struck from the costs and the cars are matched again
    let pick = assignLeastCost(costs, slots);
    const order = rest.map((_, i) => i).sort((a, b) => reachAt(rest[a]) - reachAt(rest[b]));
    for (let n = 0; n <= rest.length * depots.length; n++) {
      assumedCut.clear();
      const failed = order.find(i => {
        const k = pick[i];
        if (k < 0 || !cuts.get(i)?.has(k)) return false;
        mv.dry = true;
        const holds = directReturn(rest[i], depots[k]);
        mv.dry = false;
        if (holds) assumedCut.add(rest[i].trip);
        return !holds;
      });
      assumedCut.clear();
      if (failed === undefined) break;
      // the way that does not cut the run, if it has one
      cuts.get(failed)!.delete(pick[failed]);
      mv.dry = true;
      const uncut = home(rest[failed], depots[pick[failed]]);
      mv.dry = false;
      costs[failed][pick[failed]] = uncut ? homeS(rest[failed], depots[pick[failed]]) * lateOf(rest[failed]) : undefined;
      // a car left with no way takes the ways that cut its run short
      if (costs[failed].every(c => c === undefined)) {
        mv.dry = true;
        depots.forEach((y, k) => { if (trimEnd(rest[failed], y)) costs[failed][k] = homeS(rest[failed], y) * lateOf(rest[failed]); });
        mv.dry = false;
      }
      pick = assignLeastCost(costs, slots);
    }
    pick.forEach((k, i) => { if (k >= 0) matched.set(rest[i], depots[k]); });
    if (dutyDebugOn()) rest.forEach((car, i) => dutyDebug.push(`match ${fmt(arr(car.trip))} ${STATIONS[car.station].id} ${car.trip.dir} → ${pick[i] < 0 ? '-' : depots[pick[i]].name} costs ${depots.map((y, k) => `${y.name}:${costs[i][k]?.toFixed(0) ?? '-'}`).join(' ')} slots ${slots.join(',')}`));
  };
  rematch(homing);
  const reach = new Map(homing.map(car => [car, reachAt(car)]));
  homing.sort((a, b) => reach.get(a)! - reach.get(b)!);
  for (const [i, car] of homing.entries()) {
    const own = nearest(car);
    later.set(own.id, later.get(own.id)! - 1);
    if (car.trip.next !== undefined || endOf.has(car.trip.id)) continue;
    // Balanced quotas (OPERATIONS.depotReturns): a yard the later cars would
    // leave short comes first, then any yard still owed, then the quickest way home.
    const short = (y: Yard) => due(y) > later.get(y.id)!;
    const balanced = depots.slice().sort((a, b) => Number(short(b)) - Number(short(a)) || Number(due(b) > 0) - Number(due(a) > 0)
      || homeS(car, a) - homeS(car, b));
    const match = matched.get(car);
    if (dutyDebugOn()) setTrace(new Map());
    const yard = idleNearest(car) ?? retire(car, balanced, match);
    if (dutyDebugOn() && yard) { const last = lastOf(car.trip); dutyDebug.push(`home ${fmt(arr(car.trip))} ${STATIONS[car.station].id} ${car.trip.dir} → ${yard.name} via ${last === car.trip ? 'direct' : `${last.revenue ? '' : 'empty '}${STATIONS[last.from].id}-${STATIONS[last.to].id}`} trimmed ${car.trip.to !== car.station ? STATIONS[car.trip.to].id : '-'} match ${match?.name ?? '-'} due ${depots.map(y => due(y)).join(',')} later ${depots.map(y => later.get(y.id)).join(',')}`); }
    if (yard) void 0;
    else if (match && trimEnd(car, match) || trimEnd(car)) void 0;
    else if (dutyDebugOn() && dutyDebug.push(`home-fail ${STATIONS[car.station].id} ${car.trip.dir} ${fmt(arr(car.trip))} ${car.trip.kind} ${STATIONS[car.trip.from].id}: ${[...getTrace()!].map(([k, n]) => k + '=' + n).join(' ')} due ${yards.map(y => due(y)).join(',')}`) < 0) void 0;
    else {
      homeless.push(car.trip.id);
      // D268: the yard a car left without a home reaches (cheapest first) was full of the cars only it could take
      const full = overfilled(car);
      if (full) over[full.depot]++;
      issues.push({ severity: 'error', code: 'YARD_BALANCE', t: arr(car.trip), text: `${STATIONS[car.station].name} ${fmt(arr(car.trip))} 到达的车无法回段或存车` });
    }
    // the car took a yard other than its match (or had none): the cars still to come are matched again to what is left owed
    if (yard !== match || !yard) rematch(homing.slice(i + 1));
  }

  function lastOf(t: GenTrip): GenTrip { let cur = t; while (cur.next !== undefined) cur = trips[cur.next]; return cur; }

  for (const rule of mv.followingReturns) if (!rule.used) issues.push({
    severity: 'error', code: 'UNASSIGNED', t: rule.pass,
    text: `${STATIONS[rule.from]?.name ?? '未知始发站'}回${topo.depots[rule.depot]?.name ?? '未知车场'}的跟踪空车无法在 ${fmt(rule.pass)} 通过${STATIONS[rule.reference]?.name ?? '未知车站'}`,
  });

  // Stationed hot standbys (hotStandby places with a yard source): each is a
  // duty of its own, out of a yard to its place for the window and home to
  // the same yard afterwards. They are fitted last, into the slots, leads,
  // tracks and stock the day's service leaves; one that cannot run is reported.
  for (const place of hotStandbyPlaces(topo)) if (place.depot && place.incoming) for (const window of standbyWindows(ctx.dayType, place)) {
    if (dutyDebugOn()) setTrace(new Map());
    const reason = mv.stationedStandby(place, window);
    if (dutyDebugOn()) dutyDebug.push(`standby ${STATIONS[place.station].id} ${fmt(window.from)}→${fmt(window.to)} ${reason ?? 'ok'}: ${[...(getTrace() ?? [])].map(([k, n]) => k + '=' + n).join(' ')}`);
    if (reason) issues.push({ severity: place.optional ? 'warn' : 'error', code: 'UNASSIGNED', t: window.from,
      text: `${STATIONS[place.station].name}热备无可行${reason}时隙，未开行该热备运用` });
  }

  // ---- 4. duties
  const blocks: Block[] = [];
  const heads = trips.filter(t => !t.cancelled && t.prev === undefined && t.block === -1).sort((a, b) => dep(a) - dep(b));
  for (const head of heads) {
    const block: Block = { id: blocks.length, svc: '', start: startOf.get(head.id) ?? { kind: 'stable', station: head.from }, end: { kind: 'none' }, trips: [] };
    let cur: GenTrip | undefined = head;
    for (let guard = 0; cur && guard < 500; guard++) {
      cur.block = block.id;
      block.trips.push(cur.id);
      if (cur.next === undefined) { block.end = endOf.get(cur.id) ?? { kind: 'none' }; break; }
      cur = trips[cur.next];
    }
    if (block.start.kind === 'depot') block.start.time = depotStartTime(ctx, block.start.depot, trips[block.trips[0]]);
    if (!startOf.has(head.id)) issues.push({ severity: 'error', code: 'UNASSIGNED', t: dep(head), text: `车次起点 ${STATIONS[head.from].name} ${fmt(dep(head))} 无出车来源` });
    if (block.end.kind === 'none') issues.push({ severity: 'error', code: 'UNASSIGNED', t: arr(trips[block.trips.at(-1)!]), text: `车底终点 ${STATIONS[trips[block.trips.at(-1)!].to].name} 无回段或存车` });
    blocks.push(block);
  }
  const ledger: DutyLedger = {
    over,
    exits: topo.depots.map((_, d) => exits.filter(x => x.yard === d).length),
    returns: topo.depots.map((_, d) => blocks.filter(b => b.end.kind === 'depot' && b.end.depot === d).length),
    homeless, lent, leads: input.borrow ? mv.leadMoves().map(b => ({ ...b, car: b.trip === undefined ? undefined : carOf(b.trip) })) : [],
    // a depot a car was lent to is short, never spare
    spare: topo.depots.map((_, d) => lent.some(l => l.depot === d) ? 0 : Math.max(0, mv.lowest(yards.find(y => y.depot === d)!, -Infinity, 0))),
  };
  if (dutyDebugOn() && (input.borrow || input.deliver)) dutyDebug.push(`rebalance ${input.borrow ? 'probe' : 'pass'}: lent ${lent.map(l => `${topo.depots[l.depot].name}@${fmt(l.at)}`).join(' ')} spare ${ledger.spare} undelivered ${deliveries.filter(d => !d.done).map(d => `${topo.depots[d.depot].name}@${fmt(d.before)}`).join(' ')} exits ${ledger.exits} returns ${ledger.returns}`);
  return { blocks, issues, ledger };
}

/** Least-cost assignment of items to bins (successive shortest paths): as
 * many items as the bins' `slots` can take, then the least total cost.
 * `cost[i][k]` undefined: item i cannot go to bin k. Returns each item's bin, or -1. */
function assignLeastCost(cost: (number | undefined)[][], slots: number[]): number[] {
  const n = cost.length, m = slots.length, S = n + m, Z = S + 1;
  const to: number[] = [], cap: number[] = [], w: number[] = [], adj: number[][] = Array.from({ length: Z + 1 }, () => []);
  const edge = (a: number, b: number, c: number, x: number) => {
    adj[a].push(to.length); to.push(b); cap.push(c); w.push(x);
    adj[b].push(to.length); to.push(a); cap.push(0); w.push(-x);
  };
  for (let i = 0; i < n; i++) {
    edge(S, i, 1, 0);
    for (let k = 0; k < m; k++) if (cost[i][k] !== undefined) edge(i, n + k, 1, cost[i][k]!);
  }
  for (let k = 0; k < m; k++) if (slots[k] > 0) edge(n + k, Z, slots[k], 0);
  for (;;) {
    // Bellman-Ford (queue): residual costs may be negative
    const dist = new Array<number>(Z + 1).fill(Infinity), via = new Array<number>(Z + 1).fill(-1), queued = new Array<boolean>(Z + 1).fill(false);
    dist[S] = 0;
    const queue = [S];
    for (let h = 0; h < queue.length; h++) {
      const a = queue[h]; queued[a] = false;
      for (const e of adj[a]) if (cap[e] > 0 && dist[a] + w[e] < dist[to[e]]) {
        dist[to[e]] = dist[a] + w[e]; via[to[e]] = e;
        if (!queued[to[e]]) { queued[to[e]] = true; queue.push(to[e]); }
      }
    }
    if (dist[Z] === Infinity) break;
    for (let v = Z; v !== S; v = to[via[v] ^ 1]) { cap[via[v]]--; cap[via[v] ^ 1]++; }
  }
  return cost.map((_, i) => {
    const e = adj[i].find(x => to[x] >= n && to[x] < S && cap[x] === 0 && w[x] >= 0);
    return e === undefined ? -1 : to[e] - n;
  });
}
