import { describe, expect, it } from 'vitest';
import { buildTopology } from '../src/sim/topology';
import { computeRunTimes } from '../src/sim/dynamics';
import { generatePlan, MAX_LAYOVER, noDepotReturnBefore } from '../src/sim/timetable';

// D263: a car on the line runs before one from a yard. Before the end of the morning peak
// (when no car may go home) a car stands between two runs longer than a layover only as
// the hot standby: none is left idle after a run in service (a pull-out may wait for its first).
// A long turn within two layovers is not idling: the place is held until the window's `need`
// (D148), so a relief cannot always come in time (weekday 4044 waits 33 min at 国家会展中心).
describe('morning cars keep running (D263)', () => {
  const topo = buildTopology(), rt = computeRunTimes(topo, 186);
  for (const dayType of ['weekday', 'weekend'] as const) it(dayType, () => {
    const plan = generatePlan({ topo, rt, dayType });
    const until = noDepotReturnBefore(), idle: string[] = [];
    for (const b of plan.blocks) {
      const trips = b.trips.map(id => plan.trips[id]).filter(t => !t.cancelled);
      for (let k = 1; k < trips.length; k++) {
        const a = trips[k - 1], at = a.stops.at(-1)!.arr;
        if (a.revenue && at < until && trips[k].stops[0].dep - at > 2 * MAX_LAYOVER && !a.standby) idle.push(`${b.svc} ${a.no}`);
      }
    }
    expect(idle).toEqual([]);
  });
});
