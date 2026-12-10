import { describe, expect, it } from 'vitest';
import { Sim } from '../src/sim/engine';
import { nextOperatingConfig, standsAt } from '../src/sim/operatingDay';
import { overnightPlaces, validatePlan } from '../src/sim/timetable';
import { computeBody, indexBodies } from '../src/sim/movement';

/** Line storage that only one day type uses (D273): the rollover returns a
 * car today's plan cannot use, and sends a spare to a stable start no carried
 * car reaches. Both keep the fleet accounted for and leave today's plan
 * exactly as `validate-plan` expects. */
function night(dayType: 'weekday' | 'weekend', date: string) {
  const sim = new Sim({ dayType, date, dateLabel: 'stabling-carry', startTime: 26.5 * 3600, seed: 3, noPossessions: true });
  // the rollover moment of the operating day (03:45 the next calendar day)
  sim.t = 27.75 * 3600;
  const places = overnightPlaces(sim.topo, dayType);
  const cars = sim.trainList.slice(0, places.length);
  cars.forEach((tr, i) => {
    const b = sim.topo.berths[places[i].arrivalBerth];
    Object.assign(tr, { link: b.link, off: b.offset, dir: b.dir, hist: [{ link: b.link, dir: b.dir }],
      tasks: [], phase: 'stabled', inService: false, v: 0 });
    computeBody(sim, tr);
  });
  for (const tr of sim.trainList.slice(cars.length)) sim.removeTrain(tr);
  sim.berthRes.clear();
  sim.blockDone = new Set(sim.plan.blocks.map(b => b.id));
  sim.stabledPool = [];
  indexBodies(sim);
  return { sim, cars };
}

const yardVehicles = (sim: Sim) => new Set(sim.yards.flatMap(y => y.tracks.flat()));
const stableStarts = (sim: Sim) => sim.plan.blocks.filter(b => b.start.kind === 'stable');
/** run to the morning departures (the day clock starts at the 03:45 rollover) */
const advance = (sim: Sim, seconds: number) => { const end = sim.t + seconds; while (sim.t < end - 1e-6) sim.step(); };

describe('line storage across day types', () => {
  it('keeps the weekday cars where they stand when the next day also stables there', () => {
    const { sim, cars } = night('weekday', '2026-12-10');
    const next = new Sim(nextOperatingConfig(sim), sim);
    expect(validatePlan(next.planCtx, next.plan)).toEqual([]);
    const starts = stableStarts(next);
    expect(starts).toHaveLength(overnightPlaces(next.topo, 'weekday').length);
    const vehicles = new Set(cars.map(car => car.vehicle));
    for (const block of starts) {
      expect(block.train, `block ${block.svc}`).toBeDefined();
      expect(vehicles.has(next.trains.get(block.train!)!.vehicle), `block ${block.svc}`).toBe(true);
      expect(next.plan.trips[block.trips[0]].cancelled).toBeUndefined();
    }
    // the same cars really run the morning departures (05:32/05:35), with a trace
    advance(next, 2 * 3600);
    for (const block of starts) expect(next.trains.get(block.train!)!.trace.length, `block ${block.svc}`).toBeGreaterThan(0);
  });

  it('sends a stored car back to a yard by its own duty when the next day does not use its place', () => {
    const { sim, cars } = night('weekday', '2026-12-11');
    const next = new Sim(nextOperatingConfig(sim), sim); // Saturday: no line storage
    expect(next.config.dayType).toBe('weekend');
    expect(overnightPlaces(next.topo, next.plan.dayType)).toEqual([]);
    // D273: the car is not moved by the rollover itself; it keeps its body and
    // gets a real return duty (D177), so the GLL middle track is cleared by running
    const returning = new Map<number, string>();
    for (const car of cars) {
      const tr = next.trainList.find(t => t.vehicle === car.vehicle);
      expect(tr, car.vehicle).toBeDefined();
      expect(tr!.tasks.length, car.vehicle).toBeGreaterThan(0);
      expect(tr!.tasks.at(-1)?.k, car.vehicle).toBe('depot');
      returning.set(tr!.id, car.vehicle);
    }
    // run the return moves (about half an hour) out
    advance(next, 3600);
    const parked = yardVehicles(next);
    for (const car of cars) expect(parked.has(car.vehicle), car.vehicle).toBe(true);
    for (const [id, vehicle] of returning)
      expect(next.removedTraces.some(r => r.train === id && r.pts.length > 0), vehicle).toBe(true);
    expect(next.trainList.filter(tr => returning.has(tr.id))).toEqual([]);
    // the weekday storage berths are clear long before the weekend 21:57 turnback
    const linePlaces = overnightPlaces(next.topo, 'weekday');
    for (const tr of next.trainList)
      expect(linePlaces.some(p => standsAt(next, tr, p.berth) || standsAt(next, tr, p.arrivalBerth)), tr.vehicle).toBe(false);
    expect(next.stabledPool).toEqual([]);
    expect(validatePlan(next.planCtx, next.plan)).toEqual([]);
  });

  it('sends a spare car to a weekday stable start that no carried car reaches', () => {
    const { sim } = night('weekend', '2026-12-13'); // Sunday night: nothing on the line
    const next = new Sim(nextOperatingConfig(sim), sim); // Monday
    expect(next.config.dayType).toBe('weekday');
    const places = overnightPlaces(next.topo, 'weekday');
    expect(validatePlan(next.planCtx, next.plan)).toEqual([]);
    const starts = stableStarts(next);
    expect(starts).toHaveLength(places.length);
    for (const block of starts) {
      expect(block.train, `block ${block.svc}`).toBeDefined();
      expect(next.trains.get(block.train!)!.vehicle).toBeDefined();
      expect(next.plan.trips[block.trips[0]].cancelled).toBeUndefined();
    }
    // the placed car really runs the Monday 05:32/05:35 departures, with a trace
    advance(next, 2 * 3600);
    for (const block of starts) expect(next.trains.get(block.train!)!.trace.length, `block ${block.svc}`).toBeGreaterThan(0);
  });
});
