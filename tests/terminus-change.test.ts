import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Sim } from '../src/sim/engine';
import { STATIONS } from '../src/data/current';
import * as ats from '../src/sim/ats';
import * as state from '../src/sim/state';
import * as timetable from '../src/sim/timetable';
import * as movement from '../src/sim/movement';
import * as diagnostics from '../src/sim/diagnostics';
import type { Checkpoint } from '../src/sim/state';
import type { BlockEnd, Trip } from '../src/sim/model';

/** 改终点: a running passenger trip retargets to another station. Shortening
 * keeps the circulation's planned ending; extending ends it and takes the
 * nearest depot ahead. The plan trip carries the change so destinations and
 * passenger alighting follow; checkpoints and replay keep it. */
describe('runtime terminus change through sim.command', () => {
  let sim: Sim, base: Checkpoint;
  beforeAll(() => {
    sim = new Sim({ dayType: 'weekday', date: '2026-12-08', dateLabel: 'terminus', startTime: 14400, seed: 71, noPossessions: true, autoRadio: true, autoDispatch: false });
    base = state.capture(sim);
  }, 120000);
  beforeEach(() => { state.restore(sim, base); sim.startState = null; });
  const idx = (id: string) => STATIONS.findIndex(s => s.id === id);
  const SJD = () => idx('SJD'), KJG = () => idx('KJG'), LYL = () => idx('LYL'), SHR = () => idx('SHR'), SJG = () => idx('SJG');

  /** One synthetic late trip on a manually placed train; the whole rest of
   * the plan is marked done so no other train interferes. */
  function fixture(to: number, end: BlockEnd, extraTrip = false) {
    for (const tr of [...sim.trainList]) sim.removeTrain(tr);
    for (const b of sim.plan.blocks) sim.blockDone.add(b.id);
    const berth = sim.topo.berths[timetable.platformBerth(sim.topo, SJD(), 'DN')];
    const vehicle = [...sim.vehicles.keys()][0], record = sim.vehicles.get(vehicle)!;
    for (const [i, yard] of sim.yards.entries()) {
      for (const track of yard.tracks) { const k = track.indexOf(vehicle); if (k >= 0) track.splice(k, 1); }
      sim.depotStock[i] = yard.tracks.flat().length;
    }
    record.depot = -1; record.uto = { stage: 'ready', until: 0, cycles: 0, lastTakeoverDay: sim.config.date };
    const block = sim.plan.blocks.length, id = sim.plan.trips.length;
    const current: Trip = { id, no: '9001', dir: 'DN', kind: 'late', from: SJD(), to,
      stops: timetable.buildStops(sim.planCtx, 'DN', SJD(), to, sim.t, true, 1), revenue: true, block };
    sim.plan.trips.push(current);
    const trips = [id];
    if (extraTrip) {
      const next: Trip = { id: id + 1, no: '9002', dir: 'DN', kind: 'late', from: to, to: LYL(),
        stops: timetable.buildStops(sim.planCtx, 'DN', to, LYL(), sim.t + 1800, true, 1), revenue: true, block };
      sim.plan.trips.push(next); trips.push(next.id);
    }
    sim.plan.blocks.push({ id: block, svc: '900', start: { kind: 'depot', depot: 1, time: sim.t - 300 }, end, trips });
    sim.blockDone.add(block);
    const tr = ats.newTrain(sim, null, berth.link, berth.offset, berth.dir, [{ link: berth.link, dir: berth.dir }], vehicle);
    Object.assign(tr, { block, svc: '900', tripId: id, tripNo: current.no, inService: true, phase: 'dwell', phaseSince: sim.t,
      arrivedAt: sim.t, dwellUntil: sim.t, depReadyAt: sim.t, doorsAwait: false, doorsOpen: false, doorLockedAt: sim.t, manual: false, mode: 'DTO' });
    sim.plan.blocks[block].train = tr.id;
    tr.tasks = []; timetable.tripTasks(sim.topo, current, tr.tasks, false); movement.indexBodies(sim);
    return { tr, current };
  }

  it('extends the circulation beyond its planned end and sends the car to the nearest depot', () => {
    const { tr, current } = fixture(KJG(), { kind: 'stable', station: KJG(), berth: 147 });
    const original = current.stops;
    const result = sim.command({ c: 'changeTerminus', train: tr.id, station: LYL() });
    expect(result.ok, result.msg).toBe(true);
    expect(current.to).toBe(LYL());
    expect(current.stops.at(-1)!.st).toBe(LYL());
    expect(current.stops.length).toBeGreaterThan(original.length);
    // the old diagram array is not rewritten
    expect(original.at(-1)!.st).toBe(KJG());
    // through call at the old terminus keeps a departure time, then the new calls
    const kgj = tr.tasks.find(t => t.k === 'stop' && t.station === KJG())!;
    expect(kgj.k === 'stop' && kgj.dep).not.toBeNull();
    const end = tr.tasks.filter(t => t.k === 'stop').at(-1)!;
    expect(end.k === 'stop' && end.station).toBe(LYL());
    expect(end.k === 'stop' && end.dep).toBeNull();
    expect(tr.tasks.some(t => t.k === 'depot' && t.depot === 1)).toBe(true);
    expect(tr.destText).toBe(STATIONS[LYL()].name);
    expect(sim.inputLog.at(-1)).toMatchObject({ cmd: { c: 'changeTerminus', train: tr.id, station: LYL() } });
  });

  it('shortens the trip at a call still ahead and keeps the planned ending', () => {
    const { tr, current } = fixture(LYL(), { kind: 'depot', depot: 1 });
    const original = structuredClone(current.stops);
    const result = sim.command({ c: 'changeTerminus', train: tr.id, station: KJG() });
    expect(result.ok, result.msg).toBe(true);
    expect(current.cut).toEqual({ station: KJG(), stopIndex: 1, cause: 'terminus' });
    expect(timetable.effectiveEnd(current)).toBe(KJG());
    expect(current.stops).toEqual(original);
    expect(tr.destText).toBe(STATIONS[KJG()].name);
    const terminal = tr.tasks.find(t => t.k === 'stop' && t.station === KJG())!;
    expect(terminal.k === 'stop' && terminal.dep).toBeNull();
    expect(tr.tasks.at(-1)!.k).toBe('depot');
    expect(sim.inputLog.at(-1)).toMatchObject({ cmd: { c: 'changeTerminus', train: tr.id, station: KJG() } });
  });

  it('keeps the runtime change through a checkpoint and a diagnostics replay', () => {
    const { tr, current } = fixture(KJG(), { kind: 'stable', station: KJG(), berth: 147 });
    const checkpoint = state.capture(sim); sim.startState = checkpoint;
    expect(sim.command({ c: 'changeTerminus', train: tr.id, station: LYL() }).ok).toBe(true);
    const after = state.capture(sim), expected = structuredClone(tr.tasks), stops = structuredClone(current.stops), to = current.to;
    tr.tasks = [];
    state.restore(sim, after);
    expect(sim.plan.trips[current.id].to).toBe(to);
    expect(sim.plan.trips[current.id].stops).toEqual(stops);
    expect(sim.trains.get(tr.id)?.tasks).toEqual(expected);
    const replay = diagnostics.replayDiagnostics(diagnostics.exportDiagnostics(sim));
    expect(replay.plan.trips[current.id].to).toBe(to);
    expect(replay.plan.trips[current.id].stops).toEqual(stops);
  });

  it('refuses a follow-on duty and a station outside the route', () => {
    const { tr, current } = fixture(LYL(), { kind: 'depot', depot: 1 }, true);
    expect(sim.command({ c: 'changeTerminus', train: tr.id, station: KJG() }))
      .toMatchObject({ ok: false, reasonCode: 'TERMINUS_CONTINUATION' });
    expect(current.cut).toBeUndefined();
  });

  it('refuses a station the trip never reaches', () => {
    const { tr, current } = fixture(LYL(), { kind: 'depot', depot: 1 });
    // 淞虹路 is behind the train and not on this trip's remaining route
    expect(sim.command({ c: 'changeTerminus', train: tr.id, station: SHR() }))
      .toMatchObject({ ok: false, reasonCode: 'TERMINUS_UNREACHABLE' });
    expect(current.cut).toBeUndefined();
  });

  it('reports an unchanged terminus without touching the trip', () => {
    const { tr, current } = fixture(LYL(), { kind: 'depot', depot: 1 });
    const before = structuredClone(current);
    expect(sim.command({ c: 'changeTerminus', train: tr.id, station: LYL() }))
      .toMatchObject({ ok: true, reasonCode: 'TERMINUS_ALREADY' });
    expect(current).toEqual(before);
  });

  it('runs an accepted extension through the new terminus and its follow-on duty', () => {
    const { tr } = fixture(KJG(), { kind: 'stable', station: KJG(), berth: 147 });
    expect(sim.command({ c: 'changeTerminus', train: tr.id, station: LYL() }).ok).toBe(true);
    const target = sim.topo.stations[LYL()].chain;
    let reached = false;
    while (sim.t < base.t + 4 * 3600 && sim.trains.has(tr.id)) {
      sim.step();
      if (sim.trains.has(tr.id)) reached ||= sim.trainChain(tr) >= target - 1e-6;
    }
    // accepted: the car really ran through 科技馆 to the new terminus and then
    // completed the follow-on entry into the yard (the duty ended there)
    expect(reached).toBe(true);
    expect(sim.trains.has(tr.id)).toBe(false);
    expect(sim.yards.flatMap(y => y.tracks.flat())).toContain(tr.vehicle);
    expect(sim.inputLog.at(-1)).toMatchObject({ cmd: { c: 'changeTerminus', train: tr.id, station: LYL() } });
  });

  it('offers only calls still ahead of the last trip and the next station beyond its end', () => {
    const { tr } = fixture(KJG(), { kind: 'stable', station: KJG(), berth: 147 });
    const options = ats.terminusOptions(sim, tr);
    expect(options).toContain(SJD());
    expect(options).toContain(SJG());
    expect(options).not.toContain(SHR());
    expect(options).not.toContain(KJG());
  });
});
