import { describe, expect, it } from 'vitest';
import { SIMULATION } from '../src/data/current';
import { Sim } from '../src/sim/engine';
import { blockTasks, depotIndex, MIN_HEADWAY, stationIndex, validatePlan } from '../src/sim/timetable';

describe('empty returns following the last passenger service', () => {
  it.each(['weekday', 'weekend'] as const)('fit the %s reference without adding a car or a passenger call', dayType => {
    const sim = new Sim({ dayType, dateLabel: 'test', startTime: 4 * 3600, seed: 3 });
    expect(validatePlan(sim.planCtx, sim.plan).filter(issue => issue.severity === 'error')).toEqual([]);
    const live = sim.plan.trips.filter(trip => !trip.cancelled);
    for (const rule of SIMULATION.timetable.serviceData[dayType].followingReturns ?? []) {
      const from = stationIndex(rule.from);
      const reference = stationIndex(rule.reference);
      const depot = depotIndex(sim.topo, rule.depot);
      const returns = live.filter(trip => !trip.revenue && trip.from === from
        && trip.stops.some(stop => stop.st === reference && Math.abs(stop.arr - rule.pass) < 0.01));
      expect(returns, rule.reference).toHaveLength(1);
      const trip = returns[0];
      const block = sim.plan.blocks[trip.block];
      expect(trip.kind).toBe('empty');
      expect(trip.stops[0].stop).toBe(true);
      expect(trip.stops.slice(1, -1).every(stop => !stop.stop && stop.arr === stop.dep)).toBe(true);
      expect(block.trips.length).toBeGreaterThan(1);
      expect(block.trips.at(-1)).toBe(trip.id);
      expect(block.end).toEqual({ kind: 'depot', depot });
      const departure = blockTasks(sim.topo, sim.plan, block).find(task => task.k === 'stop' && task.trip === trip.id);
      expect(departure).toMatchObject({ station: from, dep: trip.stops[0].dep, doors: false });
      for (const stop of trip.stops) {
        const lastCall = Math.max(-Infinity, ...live.filter(other => other.dir === trip.dir && other.revenue
          && (other.kind === 'big' || other.kind === 'small' || other.kind === 'late'))
          .flatMap(other => other.stops.slice(0, -1).filter(call => call.st === stop.st && call.stop).map(call => call.dep)));
        expect(stop.arr - lastCall).toBeGreaterThanOrEqual(MIN_HEADWAY);
      }
    }
  });
});
