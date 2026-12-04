import { describe, expect, it } from 'vitest';
import { Sim } from '../src/sim/engine';
import { computeRunTimes, PERF, trainPerformance, withPerformance } from '../src/sim/dynamics';
import { FLEET, LINE_INFO, SIMULATION } from '../src/data/current';

// D264: each stock runs with its own measured performance; the timetable is planned with the
// line's reference stock, so every stock's fastest run must still fit each planned run.
describe('per-stock running performance', () => {
  const types = Object.keys(SIMULATION.physics.vehicleTypes ?? {}).filter(type => FLEET.some(f => f.type === type));

  it('binds a stock only while its train moves, and restores the reference after a failure', () => {
    const reference = PERF;
    for (const type of types) {
      const perf = trainPerformance(FLEET.find(f => f.type === type)!.no);
      expect(perf).toEqual({ ...SIMULATION.physics.performance, ...SIMULATION.physics.vehicleTypes![type] });
      expect(() => withPerformance(perf, () => { expect(PERF).toBe(perf); throw new Error('x'); })).toThrow('x');
      expect(PERF).toBe(reference);
    }
    expect(trainPerformance('no such vehicle')).toBe(SIMULATION.physics.performance);
  });

  it('every stock keeps to every planned section run', () => {
    const sim = new Sim({ dayType: 'weekday', dateLabel: 'stock-performance', startTime: 10 * 3600, seed: 1 });
    for (const type of types) {
      const fastest = withPerformance(trainPerformance(FLEET.find(f => f.type === type)!.no),
        () => computeRunTimes(sim.topo, LINE_INFO.trainLength, undefined, 1, true));
      for (const dir of ['dn', 'up'] as const) sim.rt[dir].forEach((planned, i) => {
        if (Number.isFinite(planned) && planned > 0) expect(fastest[dir][i], `${type} ${dir} ${i}`).toBeLessThan(planned);
      });
    }
  }, 600_000);
});
