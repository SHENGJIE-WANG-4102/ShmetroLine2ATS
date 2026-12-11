import { describe, expect, it } from 'vitest';
import { Sim } from '../src/sim/engine';
import { buildEan } from '../src/sim/duty/ean';
import { minTurn } from '../src/sim/timetable';

/** Properties of the event-activity network that every built plan must show. */
function check(sim: Sim) {
  const ean = buildEan(sim.plan, sim.topo);
  const trips = sim.plan.trips.filter((t) => !t.cancelled);

  // one run per trip, one dwell per boarding stop
  expect(ean.activities.filter((a) => a.kind === 'run').length).toBe(trips.length);
  expect(ean.activities.filter((a) => a.kind === 'dwell').length)
    .toBe(trips.reduce((n, t) => n + t.stops.filter((s) => s.stop).length, 0));

  // a turn joins one station in opposite directions, and its slack is the
  // planned departure beyond the minimum turn
  const turns = ean.activities.filter((a) => a.kind === 'turn');
  expect(turns.length).toBe(ean.turns);
  for (const t of turns) {
    expect(t.from).toBeLessThanOrEqual(t.to);
    expect(t.slackS).toBeCloseTo(t.to - t.from - minTurn(t.station), 6);
    expect(t.station).toBeGreaterThanOrEqual(0);
    expect(t.other).toBeTypeOf('number');
  }

  // tight turns and the minimum slack follow from the turn list
  expect(ean.tightTurns).toBe(turns.filter((t) => t.slackS! < 30).length);
  const minSlack = turns.length ? Math.min(...turns.map((t) => t.slackS!)) : null;
  expect(ean.minTurnSlackS).toBe(minSlack);

  // up to three bottlenecks, worst tight count first, then least slack
  expect(ean.bottleneckStations.length).toBeLessThanOrEqual(3);
  for (const b of ean.bottleneckStations) {
    expect(b.tight).toBeGreaterThan(0);
    expect(b.turns).toBeGreaterThanOrEqual(b.tight);
  }
  for (let i = 1; i < ean.bottleneckStations.length; i++) {
    const a = ean.bottleneckStations[i - 1], b = ean.bottleneckStations[i];
    expect(a.tight > b.tight || a.tight === b.tight && a.minSlackS <= b.minSlackS).toBe(true);
  }

  // a single +60 s delay always spreads at least its own minute
  expect(ean.delaySpread60s).toBeGreaterThanOrEqual(60);

  // shared occupation exists only where two turns overlap in time
  for (const s of ean.activities.filter((a) => a.kind === 'shared'))
    expect(s.from).toBeLessThan(s.to);

  // the same plan always gives the same numbers, and the build stays well
  // inside the table's per-line-day budget
  const again = buildEan(sim.plan, sim.topo);
  expect(again.turns).toBe(ean.turns);
  expect(again.tightTurns).toBe(ean.tightTurns);
  expect(again.delaySpread60s).toBe(ean.delaySpread60s);
  const times = [ean.ms, again.ms, buildEan(sim.plan, sim.topo).ms].sort((a, b) => a - b);
  expect(times[0]).toBeLessThan(150);
}

describe('event-activity network', () => {
  it('holds its plan properties on a weekday', () => {
    check(new Sim({ dayType: 'weekday', dateLabel: 'ean-test', startTime: 4 * 3600, seed: 3 }));
  });

  it('holds its plan properties on a weekend', () => {
    check(new Sim({ dayType: 'weekend', dateLabel: 'ean-test', startTime: 4 * 3600, seed: 3 }));
  });
});
