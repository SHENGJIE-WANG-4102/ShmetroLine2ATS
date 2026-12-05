/**
 * Scheduled returns (terminals.withdrawals): a named route of the service pattern that ends at a yard's entry is a
 * return trip of the timetable; the duty planner fills it with a withdrawing car and sends that car into the yard at
 * the trip's end. Rule-level assertions over the line's data, no train numbers or counts.
 */
import { describe, expect, it } from 'vitest';
import { Sim } from '../src/sim/engine';
import type { DayType } from '../src/sim/model';
import { entryStation, stationIndex } from '../src/sim/timetable';
import { SIMULATION } from '../src/data/current';

const { routes = {}, withdrawals = {} } = SIMULATION.timetable.terminals;
const names = Object.keys(withdrawals);
const sims = new Map<DayType, Sim>();
const simOf = (dayType: DayType) => {
  if (!sims.has(dayType)) sims.set(dayType, new Sim({ dayType, dateLabel: 'test', startTime: 4 * 3600, seed: 1 }));
  return sims.get(dayType)!;
};
/** the route's trips as laid out: the route is DN-ward, a one-way route that runs UP is its reverse */
const tripsOf = (sim: Sim, name: string) => {
  const [a, b] = routes[name].map(stationIndex), only = SIMULATION.timetable.terminals.oneWay?.[name];
  return sim.plan.trips.filter(t => t.revenue && !t.cancelled && (only !== 'UP' && t.from === a && t.to === b && t.dir === 'DN' || only !== 'DN' && t.from === b && t.to === a && t.dir === 'UP'));
};

describe('scheduled returns', () => {
  it('end where their yard is entered in their direction', () => {
    const sim = simOf('weekday');
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      const depot = sim.topo.depots.findIndex(d => d.key === withdrawals[name]);
      expect(depot, `${name}: yard ${withdrawals[name]}`).toBeGreaterThanOrEqual(0);
      // a return runs only the way that ends in its yard
      const only = SIMULATION.timetable.terminals.oneWay?.[name];
      expect(only, `${name} is one-way`).toBeDefined();
      expect(entryStation(sim.topo, depot, only!), name).toBe(stationIndex(routes[name][only === 'UP' ? 0 : 1]));
    }
  });

  it('are laid out in the pattern, each filled by a car that goes straight into its yard', () => {
    const sim = simOf('weekday');
    for (const name of names) {
      const returns = tripsOf(sim, name);
      expect(returns.length, `${name} trips`).toBeGreaterThan(0);
      const depot = sim.topo.depots.findIndex(d => d.key === withdrawals[name]);
      for (const trip of returns) {
        const block = sim.plan.blocks[trip.block];
        expect(block.trips.at(-1), `${name} ${trip.id} is its car's last trip`).toBe(trip.id);
        expect(block.end, `${name} ${trip.id} ends in its yard`).toEqual({ kind: 'depot', depot });
      }
    }
  });
});
