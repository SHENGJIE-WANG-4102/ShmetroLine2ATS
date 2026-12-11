/** Event-activity network of one day's plan (D286).
 *
 * The plan is a timetable: each block is one car, its trips are runs, the stops
 * are dwells, and a car that arrives at a station and leaves it again in the
 * other direction makes a turnback connection. This module builds that network
 * and derives the few numbers the plan-quality table and the planner review
 * need: turn slack, tight turns, the stations where turns have the least
 * margin, and how far one +60 s delay spreads through the day.
 *
 * Pure plan analysis: no runtime state, no simulation, no mutation. */
import type { Plan, TrackDir, Trip } from '../model';
import type { Topology } from '../topology';
import { MIN_HEADWAY, minTurn, turnbackAt, terminalCapacity } from '../timetable';
import { STATIONS } from '../../data/current';

export type EanKind = 'run' | 'dwell' | 'turn' | 'follow' | 'shared';

export interface EanActivity {
  kind: EanKind;
  block: number;
  trip: number;
  /** station of a dwell / turn / follow; -1 for a run */
  station: number;
  dir: TrackDir;
  from: number;
  to: number;
  /** turn: departure slack after the minimum turn (s); follow: headway (s) */
  slackS?: number;
  /** shared turnback: the station's physical places for the overlapping turns */
  places?: number;
  /** the other trip of a turn / follow / shared pair */
  other?: number;
  revenue?: boolean;
}

export interface EanBottleneck {
  station: number;
  name: string;
  turns: number;
  tight: number;
  minSlackS: number;
}

export interface EanReport {
  /** every activity of the day, in plan order */
  activities: EanActivity[];
  turns: number;
  tightTurns: number;
  /** least turn slack of the day (s); null when the plan has no turnback */
  minTurnSlackS: number | null;
  /** up to three stations with the most tight turns, then the least slack */
  bottleneckStations: EanBottleneck[];
  /** largest total extra delay (train-seconds) caused by one +60 s departure delay,
   * propagated through turn slacks and same-direction departure spacing */
  delaySpread60s: number;
  /** wall time the build took (ms) */
  ms: number;
}

interface TurnInfo {
  block: number;
  station: number;
  arr: number;
  dep: number;
  fromDir: TrackDir;
  toDir: TrackDir;
  trip: number;
  next: number;
  slack: number;
  revenue: boolean;
}

const TIGHT_TURN_S = 30;
const DELAY_S = 60;
/** how far a follower may be behind and still be pushed by the delayed train (s);
 * two minimum headways: beyond that the delay has no same-direction train to hit */
const FOLLOW_LIMIT = 2 * MIN_HEADWAY;

function tripStops(t: Trip) {
  return t.stops.length ? { first: t.stops[0], last: t.stops[t.stops.length - 1] } : undefined;
}

/** index of the first departure later than `t` (the list is sorted by departure) */
function firstAfter(list: readonly { dep: number }[], t: number): number {
  let lo = 0, hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].dep <= t + 1e-6) lo = mid + 1; else hi = mid;
  }
  return lo;
}

/** Build one day's event-activity network. `topo` only supplies turnback geometry. */
export function buildEan(plan: Plan, topo: Topology, tightS = TIGHT_TURN_S): EanReport {
  const started = performance.now();
  const byId = new Map(plan.trips.map((t) => [t.id, t]));
  const activities: EanActivity[] = [];
  const turns: TurnInfo[] = [];

  for (const block of plan.blocks) {
    const trips = block.trips.map((id) => byId.get(id)).filter((t): t is Trip => !!t && !t.cancelled);
    for (const t of trips) {
      const ends = tripStops(t);
      if (!ends) continue;
      activities.push({
        kind: 'run', block: block.id, trip: t.id, station: -1, dir: t.dir,
        from: ends.first.dep, to: ends.last.arr, revenue: t.revenue,
      });
      for (const s of t.stops) {
        if (!s.stop) continue;
        activities.push({
          kind: 'dwell', block: block.id, trip: t.id, station: s.st, dir: t.dir,
          from: s.arr, to: s.dep, revenue: t.revenue,
        });
      }
    }
    for (let i = 0; i + 1 < trips.length; i++) {
      const a = trips[i], b = trips[i + 1];
      const ends = tripStops(a), start = tripStops(b);
      if (!ends || !start || ends.last.st !== start.first.st) continue;
      // a same-direction join is a continuation on the same platform, not a turn
      if (a.dir === b.dir) continue;
      if (!turnbackAt(topo, ends.last.st, a.dir)) continue;
      const slack = start.first.dep - ends.last.arr - minTurn(ends.last.st);
      const turn: TurnInfo = {
        block: block.id, station: ends.last.st, arr: ends.last.arr, dep: start.first.dep,
        fromDir: a.dir, toDir: b.dir, trip: a.id, next: b.id, slack,
        revenue: a.revenue || b.revenue,
      };
      turns.push(turn);
      activities.push({
        kind: 'turn', block: block.id, trip: a.id, station: turn.station, dir: a.dir,
        from: turn.arr, to: turn.dep, slackS: slack, other: b.id, revenue: turn.revenue,
      });
    }
  }

  // same-direction following: departures from one station/face closer than the
  // technical spacing, as the pair the delayed train runs against
  const departures = new Map<string, { trip: number; block: number; dep: number; dir: TrackDir; station: number }[]>();
  for (const t of plan.trips) {
    if (t.cancelled || !t.stops.length) continue;
    for (const s of t.stops) {
      if (!s.stop || s.dep <= 0) continue;
      const key = `${s.st}|${t.dir}`;
      const list = departures.get(key) ?? [];
      list.push({ trip: t.id, block: t.block, dep: s.dep, dir: t.dir, station: s.st });
      departures.set(key, list);
    }
  }
  for (const list of departures.values()) {
    list.sort((a, b) => a.dep - b.dep);
    for (let i = 0; i + 1 < list.length; i++) {
      if (list[i].block === list[i + 1].block) continue;
      const gap = list[i + 1].dep - list[i].dep;
      if (gap > FOLLOW_LIMIT) continue;
      activities.push({
        kind: 'follow', block: list[i].block, trip: list[i].trip, station: list[i].station,
        dir: list[i].dir, from: list[i].dep, to: list[i + 1].dep, slackS: gap, other: list[i + 1].trip,
      });
    }
  }

  // shared turnback occupation: two turns whose [arrival, departure] intervals
  // overlap at one station and arriving direction, against the station's places
  const byTurnback = new Map<string, TurnInfo[]>();
  for (const turn of turns) {
    const key = `${turn.station}|${turn.fromDir}`;
    const list = byTurnback.get(key) ?? [];
    list.push(turn);
    byTurnback.set(key, list);
  }
  for (const list of byTurnback.values()) {
    list.sort((a, b) => a.arr - b.arr || a.dep - b.dep);
    for (let i = 0; i + 1 < list.length; i++) {
      const a = list[i], b = list[i + 1];
      if (b.arr >= a.dep) continue;
      activities.push({
        kind: 'shared', block: a.block, trip: a.trip, station: a.station, dir: a.fromDir,
        from: b.arr, to: Math.min(a.dep, b.dep), places: terminalCapacity(topo, a.station), other: b.trip,
      });
    }
  }

  const tight = turns.filter((t) => t.slack < tightS);
  const minSlack = turns.length ? Math.min(...turns.map((t) => t.slack)) : null;

  const perStation = new Map<number, { turns: number; tight: number; min: number }>();
  for (const t of turns) {
    const cur = perStation.get(t.station) ?? { turns: 0, tight: 0, min: Infinity };
    cur.turns++;
    if (t.slack < tightS) cur.tight++;
    cur.min = Math.min(cur.min, t.slack);
    perStation.set(t.station, cur);
  }
  const bottleneckStations = [...perStation.entries()]
    .filter(([, v]) => v.tight > 0)
    .sort((a, b) => b[1].tight - a[1].tight || a[1].min - b[1].min || b[1].turns - a[1].turns)
    .slice(0, 3)
    .map(([station, v]) => ({ station, name: STATIONS[station].name, turns: v.turns, tight: v.tight, minSlackS: v.min }));

  activities.sort((a, b) => a.from - b.from);
  return {
    activities, turns: turns.length, tightTurns: tight.length, minTurnSlackS: minSlack,
    bottleneckStations, delaySpread60s: worstCascade(plan), ms: performance.now() - started,
  };
}

/** One +60 s departure delay, propagated through the plan:
 * - along the car's own chain, where a planned stand absorbs the delay up to its slack;
 * - to the next same-direction departure from the delayed trip's origin, which may
 *   not leave less than MIN_HEADWAY behind it.
 * The metric is the largest total extra train-seconds over all injection points. */
function worstCascade(plan: Plan): number {
  const byId = new Map(plan.trips.map((t) => [t.id, t]));
  const blockOf = new Map(plan.trips.map((t) => [t.id, t.block]));
  const blockTrips = plan.blocks.map((b) => b.trips.map((id) => byId.get(id)).filter((t): t is Trip => !!t && !t.cancelled));
  /** how much of a delay the stand to the next trip of the car absorbs */
  const chain = new Map<number, { next: number; absorb: number }>();
  for (const trips of blockTrips) {
    for (let i = 0; i + 1 < trips.length; i++) {
      const a = trips[i], b = trips[i + 1];
      const ends = tripStops(a), start = tripStops(b);
      if (!ends || !start || ends.last.st !== start.first.st) continue;
      const absorb = a.dir === b.dir
        ? start.first.dep - ends.last.arr
        : start.first.dep - ends.last.arr - minTurn(ends.last.st);
      chain.set(a.id, { next: b.id, absorb });
    }
  }
  // first departures, and the same direction's departures behind them
  const first = new Map<number, { station: number; dir: TrackDir; dep: number }>();
  const departures = new Map<string, { trip: number; block: number; dep: number }[]>();
  for (const t of plan.trips) {
    if (t.cancelled || !t.stops.length) continue;
    const firstStop = t.stops[0];
    first.set(t.id, { station: firstStop.st, dir: t.dir, dep: firstStop.dep });
    const key = `${firstStop.st}|${t.dir}`;
    const list = departures.get(key) ?? [];
    list.push({ trip: t.id, block: t.block, dep: firstStop.dep });
    departures.set(key, list);
  }
  for (const list of departures.values()) list.sort((a, b) => a.dep - b.dep);

  let worst = 0;
  for (const seed of first.keys()) {
    const delay = new Map<number, number>([[seed, DELAY_S]]);
    const queue = [seed];
    for (let qi = 0; qi < queue.length; qi++) {
      const id = queue[qi];
      const d = delay.get(id)!;
      const next = chain.get(id);
      if (next) {
        const nd = d - next.absorb;
        if (nd > 1e-6 && nd > (delay.get(next.next) ?? 0)) {
          delay.set(next.next, nd);
          queue.push(next.next);
        }
      }
      const mine = first.get(id)!;
      const list = departures.get(`${mine.station}|${mine.dir}`) ?? [];
      const until = mine.dep + d + MIN_HEADWAY;
      for (let oi = firstAfter(list, mine.dep); oi < list.length && list[oi].dep <= until; oi++) {
        const other = list[oi];
        if (other.trip === id || other.block === blockOf.get(id)) continue;
        const push = until - other.dep;
        if (push > (delay.get(other.trip) ?? 0)) {
          delay.set(other.trip, push);
          queue.push(other.trip);
        }
      }
    }
    let total = 0;
    for (const v of delay.values()) total += v;
    if (total > worst) worst = total;
  }
  return Math.round(worst);
}

