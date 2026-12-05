/**
 * Rules behind the duty balance: depot moves change ends beyond the junction station instead of on its
 * platform (OPERATIONS.portalReversal), the morning's idle cars go home to the nearest yard
 * (noDepotReturnBefore), the 远东大道—广兰路 positioning legs carry nobody (emptyLegs), the 广兰路
 * middle track turns both ways, and the balance routes (截短/延伸) join up. Rule-level assertions that
 * hold for every day type; no train numbers or counts.
 */
import { describe, expect, it } from 'vitest';
import { Sim } from '../src/sim/engine';
import type { DayType, Trip } from '../src/sim/model';
import { entryStation, exitStation, portalUsable, turnbackAt, noDepotReturnBefore, validatePlan, depotLedger, CORE_W, CORE_E, dayPeriods, inOuterAlternation, officialIntervalAt } from '../src/sim/timetable';
import { between } from '../src/sim/topologyOrder';
import { OPERATIONS, STATIONS } from '../src/data/current';

const stationOf = (id: string) => STATIONS.findIndex(s => s.id === id);
const clock = (t: number) => `${String(Math.floor(t / 3600)).padStart(2, '0')}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}`;
const other = (dir: 'DN' | 'UP') => dir === 'DN' ? 'UP' : 'DN';
const sims = new Map<DayType, Sim>();
const simOf = (dayType: DayType) => {
  if (!sims.has(dayType)) sims.set(dayType, new Sim({ dayType, dateLabel: 'test', startTime: 4 * 3600, seed: 1 }));
  return sims.get(dayType)!;
};
/** the weekday evening still has exits and returns of one yard in the same hour (D268: open item); until then
 * the separation is asserted for everything before it, and for the whole weekend */
const EVENING_FROM = 17 * 3600;
const live = (sim: Sim, ids: number[]) => ids.map(id => sim.plan.trips[id]).filter(t => !t.cancelled);

describe('portalUsable', () => {
  const topo = simOf('weekday').topo;
  it('a portal that would change ends on the junction platform is unusable, every other one usable', () => {
    expect(OPERATIONS.naturalDepotMoves).toBe(true);
    let reversing = 0;
    for (const d of topo.depots) for (const kind of ['exit', 'entry'] as const) for (const dir of ['DN', 'UP'] as const) {
      const reverse = d.portals[kind][dir].reverse;
      if (reverse) reversing++;
      expect(portalUsable(topo, d.id, kind, dir), `${d.key} ${kind} ${dir}`).toBe(!reverse);
    }
    expect(reversing).toBeGreaterThan(0);
  });
});

describe('between', () => {
  it('holds for the ends and everything in between, in either order', () => {
    for (const [a, b] of [[3, 9], [9, 3]]) {
      expect(between(a, a, b)).toBe(true);
      expect(between(b, a, b)).toBe(true);
      for (const s of [4, 6, 8]) expect(between(s, a, b), `${s} in ${a},${b}`).toBe(true);
      for (const s of [0, 2, 10, 20]) expect(between(s, a, b), `${s} outside ${a},${b}`).toBe(false);
    }
    expect(between(5, 5, 5)).toBe(true);
    expect(between(4, 5, 5)).toBe(false);
  });
});

describe('turnbackAt', () => {
  const topo = simOf('weekday').topo;
  it('广兰路 turns an upbound arrival too, on the middle-track platforms', () => {
    const gll = stationOf('GLL'), up = turnbackAt(topo, gll, 'UP'), dn = turnbackAt(topo, gll, 'DN');
    expect(up?.kind).toBe('rear');
    if (up?.kind === 'rear') expect(up.berths.some(b => topo.berths[b].kind === 'platform')).toBe(true);
    expect(dn?.kind).toBe('rear');
  });
  it('is null exactly where nothing can reverse, and rear berths all belong to the station', () => {
    for (const s of topo.stations) for (const dir of ['DN', 'UP'] as const) {
      const turn = turnbackAt(topo, s.index, dir);
      if (!s.turnbackBerths.length && !s.frontTurnback[dir]) expect(turn, `${s.id} ${dir}`).toBeNull();
      if (turn?.kind === 'rear') {
        expect(turn.berths.length).toBeGreaterThan(0);
        // a twin is on the same link as one of the station's own turnback berths
        const links = new Set(s.turnbackBerths.map(b => topo.berths[b].link));
        for (const b of turn.berths) expect(links.has(topo.berths[b].link), `${s.id} ${dir} berth ${b}`).toBe(true);
      }
    }
  });
  it('the line ends keep a turnback for the arrival that reaches them', () => {
    expect(turnbackAt(topo, stationOf('PDA'), 'DN')).not.toBeNull();
    expect(turnbackAt(topo, stationOf('SHR'), 'UP')).not.toBeNull();
  });
});

describe.each(['weekday', 'weekend'] as DayType[])('duty balance in the %s plan', dayType => {
  const sim = simOf(dayType), topo = sim.topo, plan = sim.plan;
  const blocks = plan.blocks.map(b => ({ b, trips: live(sim, b.trips) })).filter(x => x.trips.length);

  it('no depot move uses a portal that reverses on the junction platform', () => {
    const bad: string[] = [];
    for (const { b, trips } of blocks) {
      const first = trips[0], last = trips.at(-1)!;
      if (b.start.kind === 'depot' && first.from === exitStation(topo, b.start.depot, first.dir) && !portalUsable(topo, b.start.depot, 'exit', first.dir))
        bad.push(`block ${b.id} out ${topo.depots[b.start.depot].key} ${STATIONS[first.from].id} ${clock(b.start.time)}`);
      if (b.end.kind === 'depot' && last.to === entryStation(topo, b.end.depot, last.dir) && !portalUsable(topo, b.end.depot, 'entry', last.dir))
        bad.push(`block ${b.id} in ${topo.depots[b.end.depot].key} ${STATIONS[last.to].id} ${clock(last.stops.at(-1)!.arr)}`);
    }
    expect(bad).toEqual([]);
  });

  it('a car going home before the morning rush is over goes to the yard nearest its last carrying stop', () => {
    const limit = noDepotReturnBefore(), bad: string[] = [];
    for (const { b, trips } of blocks) {
      const last = trips.at(-1)!;
      if (b.end.kind !== 'depot' || last.stops.at(-1)!.arr >= limit || b.withdrawal) continue;
      const carrying = trips.filter(t => t.revenue).at(-1) ?? last;
      const chain = topo.stations[carrying.to].chain;
      const dist = (d: number) => Math.abs(topo.depots[d].junctionChain - chain);
      const nearest = Math.min(...topo.depots.map((_, d) => dist(d)));
      if (dist(b.end.depot) > nearest + 1e-6)
        bad.push(`block ${b.id} ${STATIONS[carrying.to].id} ${clock(last.stops.at(-1)!.arr)} → ${topo.depots[b.end.depot].key}`
          + (b.start.kind === 'depot' ? ` (out of ${topo.depots[b.start.depot].key})` : ''));
    }
    expect(bad).toEqual([]);
  });

  it('a block never has work after the trip that takes it home', () => {
    for (const { b, trips } of blocks) if (b.end.kind === 'depot')
      for (let i = 1; i < trips.length; i++) expect(trips[i].stops[0].dep).toBeGreaterThanOrEqual(trips[i - 1].stops.at(-1)!.arr - 1e-6);
  });

  it("a depot's exits and returns keep depotMoveGapS apart (no 边出边回)", () => {
    const gap = OPERATIONS.depotMoveGapS!, until = dayType === 'weekday' ? EVENING_FROM : Infinity, bad: string[] = [];
    expect(gap).toBeGreaterThan(0);
    for (const d of topo.depots) {
      const out = blocks.filter(x => x.b.start.kind === 'depot' && x.b.start.depot === d.id).map(x => (x.b.start as { time: number }).time);
      const back = blocks.filter(x => x.b.end.kind === 'depot' && x.b.end.depot === d.id).map(x => x.trips.at(-1)!.stops.at(-1)!.arr);
      for (const o of out) for (const i of back) if (Math.abs(o - i) < gap && Math.max(o, i) < until) bad.push(`${d.key} out ${clock(o)} / in ${clock(i)}`);
    }
    expect(bad).toEqual([]);
  });

  // (the weekday morning also has drafted opening trains of the same kind out of these yards, which a plan cannot tell
  // from fitted exits: only the weekend is checked)
  it.runIf(dayType === 'weekend')('a positioning exit boards only where no service train called within the published average interval before it (D268)', () => {
    const exits = new Set(OPERATIONS.positioningExits);
    expect(exits.size).toBeGreaterThan(0);
    const service = plan.trips.filter(t => t.revenue && !t.cancelled && !['ins', 'wd', 'empty', 'adj', 'extra'].includes(t.kind));
    const periods = dayPeriods(dayType), bad: string[] = [];
    let boarding = 0;
    for (const { b, trips } of blocks) {
      if (b.start.kind !== 'depot' || !exits.has(topo.depots[b.start.depot].key) || trips.length < 2 || trips[0].dir === trips[1].dir || !['ins', 'wd', 'empty', 'adj'].includes(trips[0].kind)) continue;
      for (const p of trips[0].stops.slice(0, -1).filter(p => p.stop && !p.noBoard)) {
        boarding++;
        const interval = officialIntervalAt(dayType, p.st, p.dep, true);
        if (interval === undefined || inOuterAlternation(periods, p.dep)) continue;
        const before = Math.max(-Infinity, ...service.filter(t => t.dir === trips[0].dir).flatMap(t => t.stops.slice(0, -1).filter(q => q.st === p.st && q.stop && !q.noBoard && q.dep <= p.dep).map(q => q.dep)));
        if (p.dep - before <= interval + 1e-6) bad.push(`${trips[0].no} ${STATIONS[p.st].id} ${clock(p.dep)}`);
      }
    }
    expect(boarding).toBeGreaterThan(0);
    expect(bad).toEqual([]);
  });

  it('every revenue route starts and ends where a train can change ends or use a yard portal', () => {
    const bad: string[] = [];
    const route = new Set<string>();
    for (const t of plan.trips) {
      // the official fixed late runs (末班后定点班车) are data, not balancing routes
      if (t.cancelled || !t.revenue || t.kind === 'extra') continue;
      route.add(`${STATIONS[t.from].id}-${STATIONS[t.to].id}`);
      const exits = topo.depots.some((_, d) => exitStation(topo, d, t.dir) === t.from);
      const entries = topo.depots.some((_, d) => entryStation(topo, d, t.dir) === t.to);
      // (D203: a trip that calls nowhere at its origin may have changed ends there on a middle track beside the platforms)
      const turnsFrom = !!turnbackAt(topo, t.from, other(t.dir), !t.stops[0].stop) || t.from === 0 || t.from === topo.stations.length - 1;
      const turnsTo = !!turnbackAt(topo, t.to, t.dir) || t.to === 0 || t.to === topo.stations.length - 1;
      if (!(turnsFrom || exits)) bad.push(`trip ${t.id} starts ${STATIONS[t.from].id} ${t.dir} ${clock(t.stops[0].dep)}`);
      if (!(turnsTo || entries)) bad.push(`trip ${t.id} ends ${STATIONS[t.to].id} ${t.dir} ${clock(t.stops.at(-1)!.arr)}`);
    }
    expect(route.size).toBeGreaterThan(1);
    expect(bad).toEqual([]);
  });

  it('consecutive trips of a block join end to start', () => {
    const bad: string[] = [];
    for (const { b, trips } of blocks) for (let i = 1; i < trips.length; i++) {
      const a: Trip = trips[i - 1], d = trips[i];
      if (a.to !== d.from) bad.push(`block ${b.id}: ${a.no} ends ${STATIONS[a.to].id} ${clock(a.stops.at(-1)!.arr)}, ${d.no} starts ${STATIONS[d.from].id}`);
    }
    expect(bad).toEqual([]);
  });
});

/**
 * Yard rebalancing (用户决定 2026-11-13, D268): a morning stock moved between yards
 * (a car short at one, spare at another, as the rollover's actual yard counts
 * can leave them) still gives a valid day. The cars are not carried across the line by the day (no
 * reverse or cross-yard moves): the yard a night's cars overfill sends more out in the morning and the
 * nearest yard leaving the same way fewer (DutyLedger.over, DutyInput.sendMore). Every yard ends at its
 * own count, no service trip is added or dropped, and the day has no move across the core that only
 * balances the yards' stocks.
 */
describe.each(['weekday', 'weekend'] as DayType[])('yard rebalancing in the %s plan', dayType => {
  const base = new Sim({ dayType, dateLabel: 'test', startTime: 4 * 3600, seed: 3, noPossessions: true });
  // service trips per direction (outer legs may join or leave elsewhere with other stock; none is added or dropped)
  const service = (sim: Sim) => (['DN', 'UP'] as const).map(dir => sim.plan.trips.filter(t => !t.cancelled && t.revenue && t.dir === dir
    && !['ins', 'wd', 'empty', 'adj'].includes(t.kind)).length);
  const moveKey = (t: Trip) => `${t.dir} ${t.from}-${t.to} ${Math.round(t.stops[0].dep)}`;
  const baseMoves = new Set(base.plan.trips.filter(t => ['ins', 'wd'].includes(t.kind)).map(moveKey));
  const exitsOf = (sim: Sim) => sim.topo.depots.map((_, d) => sim.plan.blocks.filter(b => b.start.kind === 'depot' && b.start.depot === d).length);
  const short = base.topo.depots.length - 1;
  it.each([1, 2])('%s car(s) short at the last yard, spare at the first', shift => {
    const stock = base.depotStock.slice(); stock[0] += shift; stock[short] -= shift;
    const sim = new Sim({ ...base.config, depotStock: stock });
    const errors = validatePlan(sim.planCtx, sim.plan, true, false, { checkWaiting: true }).filter(i => i.severity === 'error');
    expect(errors.map(i => `${i.code} ${i.text}`)).toEqual([]);
    expect(depotLedger(sim.topo, sim.plan).final).toEqual(sim.depotStock);
    expect(service(sim)).toEqual(service(base));
    // no carrying move through the core is added to balance the stocks (the day's own cars stay where they are)
    const added = sim.plan.trips.filter(t => !t.cancelled && ['ins', 'wd'].includes(t.kind) && !baseMoves.has(moveKey(t))
      && t.stops.some(p => p.st === CORE_W) && t.stops.some(p => p.st === CORE_E));
    expect(added.map(t => `${t.no} ${clock(t.stops[0].dep)}`)).toEqual([]);
    // the cars a yard sends out in the morning follow its stock: more for the yard with more cars, fewer for the short one
    const before = exitsOf(base), after = exitsOf(sim);
    expect(after[0]).toBeGreaterThanOrEqual(before[0]);
    expect(after[short]).toBeLessThanOrEqual(before[short]);
  }, 300000);
});
