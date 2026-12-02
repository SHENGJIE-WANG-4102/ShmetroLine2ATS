import { expect, it, vi } from 'vitest';

// D254: a trip that runs through its origin without stopping (an empty run into service)
// leaves the station where it turned, or the track there, no earlier than its diagram
// time of passing the origin (less the run in from a track behind the platform).
it('holds a pass-origin trip at its origin until the diagram time', async () => {
  vi.stubEnv('ATS_LINE', '2'); vi.resetModules();
  try {
    const { Sim } = await import('../src/sim/engine');
    const { effectiveStops } = await import('../src/sim/timetable');
    const sim = new Sim({ dayType: 'weekday', date: '2026-12-02', dateLabel: 'pass-origin', startTime: 4 * 3600,
      seed: 3, noPossessions: true, randomFaults: 0, autoRadio: false });
    const RUN_IN_S = 100;
    const held = new Map<number, number>(), left: { trip: number; at: number; dep: number }[] = [];
    while (sim.t < 6.5 * 3600) {
      sim.step();
      for (const tr of sim.trainList) {
        const task = tr.tasks[0];
        if (task?.k !== 'stop' || task.standby || task.stabledOut || tr.manual) continue;
        const trip = sim.plan.trips[task.trip], origin = trip && effectiveStops(trip)[0];
        if (!origin || origin.stop || tr.lastStation !== origin.st) continue;
        const atStation = sim.topo.berths.some(b => b.station === origin.st && b.depot < 0
          && ['platform', 'tail', 'siding'].includes(b.kind) && tr.body.some(p => p.link === b.link));
        if (tr.v < .05 && atStation) held.set(tr.id, trip.id);
        else if (tr.v > .5 && held.get(tr.id) === trip.id) { held.delete(tr.id); left.push({ trip: trip.id, at: sim.t, dep: origin.dep }); }
      }
    }
    expect(left.length).toBeGreaterThan(0);
    for (const x of left) expect(x.at, `trip ${sim.plan.trips[x.trip].no}`).toBeGreaterThanOrEqual(x.dep - RUN_IN_S - 1);
  } finally { vi.unstubAllEnvs(); vi.resetModules(); }
}, 600_000);
