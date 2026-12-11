import { beforeAll, beforeEach, afterAll, describe, it, expect, vi } from 'vitest';
import type { Sim as Simulator } from '../src/sim/engine';
import type { Checkpoint } from '../src/sim/state';
import type { UtoAction } from '../src/sim/model';
import { fixtureTrainWhere } from './helpers/fixture-train';

/** 15 号线 GoA4 全自动（L15-02）：无人驾驶属性、出段前唤醒、全自动停站、随车人员接管与回 FAM、
 * 无 TBTC 后备时失联按 RM 限制人工接管、全线 ATO 后备。 */
describe('15号线全自动运行', () => {
  let sim: Simulator, Sim: typeof Simulator, base: Checkpoint;
  let ats: typeof import('../src/sim/ats'), uto: typeof import('../src/sim/uto'), onboard: typeof import('../src/sim/onboard');
  let movement: typeof import('../src/sim/movement'), state: typeof import('../src/sim/state');
  let timetable: typeof import('../src/sim/timetable'), data: typeof import('../src/data/current');
  beforeAll(async () => {
    vi.stubEnv('ATS_LINE', '15'); vi.resetModules();
    Sim = (await import('../src/sim/engine')).Sim;
    ats = await import('../src/sim/ats'); uto = await import('../src/sim/uto'); onboard = await import('../src/sim/onboard');
    movement = await import('../src/sim/movement'); state = await import('../src/sim/state');
    timetable = await import('../src/sim/timetable'); data = await import('../src/data/current');
    sim = new Sim({ dayType: 'weekday', date: '2026-12-11', dateLabel: 'UTO', startTime: 14400, seed: 71, noPossessions: true, autoRadio: false });
    base = state.capture(sim);
  }, 120000);
  beforeEach(() => { state.restore(sim, base); sim.startState = null; });
  afterAll(() => { vi.unstubAllEnvs(); vi.resetModules(); });
  /** 一列车停在某中间站下行站台，任务表两个停站；车场计数的车都被移走 */
  function fixture(station = 10) {
    for (const t of [...sim.trainList]) sim.removeTrain(t);
    const b = sim.topo.berths[timetable.platformBerth(sim.topo, station, 'DN')];
    const vehicle = [...sim.vehicles.keys()][0], r = sim.vehicles.get(vehicle)!;
    for (const [i, y] of sim.yards.entries()) { for (const track of y.tracks) { const index = track.indexOf(vehicle); if (index >= 0) track.splice(index, 1); } sim.depotStock[i] = y.tracks.flat().length; }
    r.depot = -1; r.uto = { stage: 'ready', until: 0, cycles: 0 };
    const tr = ats.newTrain(sim, null, b.link, b.offset, b.dir, [{ link: b.link, dir: b.dir }], vehicle);
    Object.assign(tr, { phase: 'dwell', phaseSince: sim.t, arrivedAt: sim.t, dwellUntil: sim.t + 30, depReadyAt: sim.t + 30, doorsAwait: false,
      doorsOpen: false, doorLockedAt: sim.t, maDist: 1000, maFar: 1000, lastMa: Infinity, manual: false, mode: 'DTO', inService: true });
    tr.tasks = [{ k: 'stop', station, berth: b.id, trip: -1, arr: sim.t, dep: sim.t + 30, doors: true, revenue: true },
      { k: 'stop', station: station + 2, berth: timetable.platformBerth(sim.topo, station + 2, 'DN'), trip: -1, arr: sim.t + 180, dep: sim.t + 210, doors: true, revenue: true }];
    movement.indexBodies(sim); return tr;
  }
  it('GoA4：车门、折返、唤醒、出入段都不需要人，驾驶模式常态 FAM', () => {
    expect(data.LINE.automation).toBe('UTO');
    expect(Object.values(data.LINE.unattended).every(Boolean)).toBe(true);
    expect(data.LINE.dto).toBe(true);
    expect(data.LINE.lineAtoFallback).toBe(true);
    // 无 TBTC 后备：CBTC 为主，失联转限制人工 RM
    expect(data.LINE.signalling).toMatchObject({ primary: 'CBTC', fallback: [], onLoss: 'restrictedManual' });
    expect(data.supportsSignalSystem('TBTC')).toBe(false);
    expect(data.OPERATIONS.uto).toBeDefined();
    const u = data.OPERATIONS.uto!;
    expect(u.crewLabel.length).toBeGreaterThan(0);
    expect(u.turnbackS).toBeGreaterThan(0);
    expect(u.doorWarningS).toBeGreaterThan(0);
    expect(u.wakeLeadS).toBeGreaterThan(0);
  });

  it('出段车按上电—升弓—自检—就绪的顺序唤醒，就绪后才能出段', () => {
    const block = sim.plan.blocks.find(b => b.start.kind === 'depot')!;
    const first = timetable.depotMoves([block], sim.plan.trips).find(m => m.delta < 0)!;
    sim.t = first.time - data.OPERATIONS.uto!.wakeLeadS;
    uto.utoFleetTick(sim);
    const depotVehicles = [...sim.vehicles.values()].filter(r => r.depot === first.depot && !r.work);
    expect(depotVehicles.some(r => r.uto?.stage === 'power')).toBe(true);
    sim.t += data.OPERATIONS.uto!.powerS; uto.utoFleetTick(sim);
    expect(depotVehicles.some(r => r.uto?.stage === 'pantograph')).toBe(true);
    sim.t += data.OPERATIONS.uto!.pantographS; uto.utoFleetTick(sim);
    expect(depotVehicles.some(r => r.uto?.stage === 'selfTest')).toBe(true);
    sim.t += data.OPERATIONS.uto!.selfTestS; uto.utoFleetTick(sim);
    expect(depotVehicles.some(r => r.uto?.stage === 'ready')).toBe(true);
  });

  it('全自动停站：不下一道命令，门自动开、按点自动关、列车出站', () => {
    const tr = fixture();
    Object.assign(tr, { doorsAwait: true, autoOpenAt: sim.t + 1 });
    let opened = false, closed = false, departed = false;
    for (let n = 0; n < 900 && !departed; n++) {
      sim.step();
      opened ||= tr.doorsOpen;
      closed ||= opened && !tr.doorsOpen && tr.doorLockedAt !== undefined;
      departed ||= tr.phase === 'run';
    }
    expect(opened).toBe(true);
    expect(closed).toBe(true);
    expect(departed).toBe(true);
    expect(tr.manual).toBe(false);
    expect(tr.mode).toBe('DTO');
    expect(sim.inputLog.some(i => 'cmd' in i)).toBe(false);
    expect(sim.integrity.violations).toEqual([]);
  });

  it('随车人员接管按步骤顺序执行，处置完按原步骤回 FAM', async () => {
    const tr = fixture(), before = tr.dwellUntil;
    const { computeDmi } = await import('../src/sim/dmi');
    const beforeDep = computeDmi(sim, tr.id)!.dep;
    expect(sim.command({ c: 'manual', train: tr.id, mode: 'CM' }).ok).toBe(true);
    expect(computeDmi(sim, tr.id)?.dep).toBe(beforeDep);
    expect(computeDmi(sim, tr.id)?.departureBoard?.at).toBe(beforeDep);
    expect(sim.command({ c: 'utoStep', train: tr.id, action: 'key' }).ok).toBe(false);
    for (const action of ['report', 'key', 'famOff', 'brake', 'confirm'] as UtoAction[]) {
      expect(sim.command({ c: 'utoStep', train: tr.id, action }).ok).toBe(true);
      expect(computeDmi(sim, tr.id)?.dep).toBe(beforeDep);
      expect(tr.mode).toBe('DTO'); sim.t = tr.uto!.until;
    }
    uto.utoTrainTick(sim, tr);
    expect(tr.manual).toBe(true); expect(tr.mode).toBe('CM');
    expect(tr.dwellUntil).toBeGreaterThanOrEqual(before + 18);
    expect(sim.command({ c: 'manual', train: tr.id, mode: 'AUTO' }).ok).toBe(true);
    for (const action of ['restoreReport', 'neutral', 'famOn'] as UtoAction[]) {
      expect(sim.command({ c: 'utoStep', train: tr.id, action }).ok).toBe(true); sim.t = tr.uto!.until;
    }
    uto.utoTrainTick(sim, tr);
    expect(tr.mode).toBe('DTO'); expect(tr.manual).toBe(false); expect(tr.uto).toBeUndefined();
    expect(sim.inputLog.filter(i => 'cmd' in i && i.cmd.c === 'utoStep')).toHaveLength(9);
  });

  it('车地通信中断没有 TBTC 后备：区间失联即制动，随车人员按 RM 限制人工接管', () => {
    // 静止车上的通信中断制动：降级 TBTC 的请求被拒，只能按 RM 限制人工缓解
    {
      const parked = fixture();
      parked.eb = true; parked.ebCause = 'comm'; parked.ebSince = sim.t; parked.v = 0;
      const answer = onboard.answerEbRelease(sim, parked, 'degrade');
      expect(answer.ok).toBe(false);
      expect(answer.msg).toContain('无TBTC');
      expect(parked.pendingLevel).not.toBe('TBTC');
      expect(onboard.releaseForRestrictedManual(sim, parked).ok).toBe(true);
      expect(parked.eb).toBe(false);
      state.restore(sim, base); sim.startState = null;
    }
    // 真实区间失联：下一步即触发通信中断紧急制动，随车人员随后接管 RM
    const tr = fixtureTrainWhere(sim, t => t.inService && t.phase === 'run' && t.v > 5 && t.level === 'CBTC');
    const fault = sim.command({ c: 'fault', kind: 'trainComm', target: tr.id, duration: 0 });
    expect(fault.ok, fault.msg).toBe(true);
    expect(tr.comm).toBe(false);
    sim.step();
    expect(tr.eb).toBe(true);
    expect(tr.ebCause).toBe('comm');
    expect(tr.level).toBe('CBTC');
    for (let n = 0; n < 600 && tr.mode !== 'RM'; n++) sim.step();
    expect(tr.eb).toBe(false);
    expect(tr.mode).toBe('RM');
    expect(tr.manual).toBe(true);
    expect(tr.level).toBe('CBTC');
  });

  it('全线 ATO 后备：停站列车由随车人员接管 ATO，恢复时回 FAM', () => {
    const tr = fixture();
    expect(tr.mode).toBe('DTO');
    expect(sim.command({ c: 'lineAto', on: true }).ok).toBe(true);
    expect(sim.atoLine).toBe(true);
    for (let n = 0; n < 60 && tr.mode !== 'AM'; n++) { sim.t += 1; uto.utoTrainTick(sim, tr); }
    expect(tr.mode).toBe('AM');
    expect(tr.manual).toBe(false);
    expect(tr.atoDriver).toBe(false); // 模拟随车人员接管，不是玩家司机
    expect(sim.command({ c: 'lineAto', on: false }).ok).toBe(true);
    expect(sim.atoLine).toBe(false);
    for (let n = 0; n < 600 && (tr.mode !== 'DTO' || tr.uto); n++) { sim.t += 1; uto.utoTrainTick(sim, tr); }
    expect(tr.mode).toBe('DTO');
    expect(tr.manual).toBe(false);
    expect(tr.uto).toBeUndefined();
  });
});
