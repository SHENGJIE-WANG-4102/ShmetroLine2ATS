import { beforeAll, beforeEach, afterAll, describe, it, expect, vi } from 'vitest';
import type { Sim as Simulator } from '../src/sim/engine';
import type { Checkpoint } from '../src/sim/state';
import type { UtoAction } from '../src/sim/model';

/** 10 号线 GoA4 全自动（用户决定 2026-12-11）：无人驾驶属性、出段前唤醒、全自动停站、人工接管与回 FAM。 */
describe('10号线全自动运行', () => {
  let sim: Simulator, Sim: typeof Simulator, base: Checkpoint;
  let ats: typeof import('../src/sim/ats'), uto: typeof import('../src/sim/uto'), data: typeof import('../src/data/current');
  let movement: typeof import('../src/sim/movement'), state: typeof import('../src/sim/state');
  let timetable: typeof import('../src/sim/timetable');
  beforeAll(async () => {
    vi.stubEnv('ATS_LINE', '10'); vi.resetModules();
    Sim = (await import('../src/sim/engine')).Sim;
    ats = await import('../src/sim/ats'); uto = await import('../src/sim/uto');
    data = await import('../src/data/current');
    movement = await import('../src/sim/movement'); state = await import('../src/sim/state');
    timetable = await import('../src/sim/timetable');
    sim = new Sim({ dayType: 'weekday', date: '2026-12-11', dateLabel: 'UTO', startTime: 14400, seed: 71, noPossessions: true, autoRadio: false });
    base = state.capture(sim);
  }, 120000);
  beforeEach(() => { state.restore(sim, base); sim.startState = null; });
  afterAll(() => { vi.unstubAllEnvs(); vi.resetModules(); });
  /** 一列车停在某中间站下行站台，任务表两个停站；车场计数的车都被移走 */
  function fixture(station = 26) {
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
    expect(data.OPERATIONS.uto).toBeDefined();
    expect(data.OPERATIONS.uto!.crewLabel.length).toBeGreaterThan(0);
    // 折返与停站时序按 UTO 数据走：站后折返用 turnbackS，报警到关门的提前量是 doorWarningS
    const u = data.OPERATIONS.uto!;
    expect(u.turnbackS).toBeGreaterThan(0);
    expect(u.doorWarningS).toBeGreaterThan(0);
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

  it('随车人员接管按步骤顺序执行，处置完按原步骤回 FAM', () => {
    const tr = fixture(), before = tr.dwellUntil;
    expect(sim.command({ c: 'manual', train: tr.id, mode: 'CM' }).ok).toBe(true);
    expect(sim.command({ c: 'utoStep', train: tr.id, action: 'key' }).ok).toBe(false);
    for (const action of ['report', 'key', 'famOff', 'brake', 'confirm'] as UtoAction[]) {
      expect(sim.command({ c: 'utoStep', train: tr.id, action }).ok).toBe(true);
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

  it('已准入直通主线回段选项时，不被未选中存车线绕行选项的同信号入口阻断', async () => {
    const arb = await import('../src/sim/resourceArbitration');
    const interl = await import('../src/sim/interlocking');
    for (const t of [...sim.trainList]) sim.removeTrain(t);
    for (const rid of [...sim.routes.keys()]) interl.releaseRoute(sim, rid);
    const syl = sim.topo.stations.find(s => s.id === 'SYL')!.index;
    const homeSig = sim.topo.signals.find(s => s.station === syl && s.dir === -1 && sim.topo.links[s.link].track === 'UP'
      && s.routes.some(r => !sim.topo.routes[r].diverging)
      && s.routes.some(r => sim.topo.routes[r].diverging))!;
    const straight = homeSig.routes.find(r => !sim.topo.routes[r].diverging)!;
    const siding = homeSig.routes.find(r => sim.topo.routes[r].diverging)!;
    // 紧邻信号机前方的上行正线 link（进入信号机节点的 UP link）
    const approachLink = sim.topo.nodes[homeSig.node].links
      .map(id => sim.topo.links[id])
      .find(l => l.id !== homeSig.link && l.track === 'UP')!;
    const off = approachLink.a === homeSig.node ? 6 : approachLink.len - 6;
    const vehicle = [...sim.vehicles.keys()][0], r = sim.vehicles.get(vehicle)!;
    for (const [i, y] of sim.yards.entries()) { for (const track of y.tracks) { const index = track.indexOf(vehicle); if (index >= 0) track.splice(index, 1); } sim.depotStock[i] = y.tracks.flat().length; }
    r.depot = -1; r.uto = { stage: 'ready', until: 0, cycles: 0 };
    const tr = ats.newTrain(sim, null, approachLink.id, off, -1, [{ link: approachLink.id, dir: -1 }], vehicle);
    const wzl = sim.topo.depots.find(d => d.key === 'WZL')!;
    const wzlUpBerth = wzl.entryBerths[wzl.portals.entry.UP.path];
    Object.assign(tr, { phase: 'run', phaseSince: sim.t, v: 0, a: 0, manual: false, mode: 'DTO',
      nextSignal: homeSig.id, nextSignalDist: 6, tasks: [{ k: 'depot', depot: wzl.id, berth: wzlUpBerth }] });
    movement.computeBody(sim, tr); movement.indexBodies(sim); interl.computeOccupancy(sim);
    const sigAhead = ats.signalAheadFrom(sim, tr.link, tr.off, tr.dir, Infinity)!;
    tr.nextSignal = sigAhead.sig; tr.nextSignalDist = sigAhead.dist;
    const alloc = arb.arbitrateResources(sim);
    const dec = alloc.decisions.get(tr.id)!;
    expect(dec.admitted).toBe(true);
    expect(dec.request.options.length).toBeGreaterThanOrEqual(2);
    // 已准入直通主线回段选项：直通正线进路不再被未选中存车线绕行选项阻断，且 ARS 排直通进路；后续阶段仍受保护
    expect(arb.resourceAdmissionBlocked(sim, tr, straight)).toBe(false);
    expect(siding).toBeGreaterThanOrEqual(0);
    ats.runARS(sim, true);
    expect(sim.routes.has(straight)).toBe(true);
    expect(sim.routes.has(siding)).toBe(false);
    expect(sim.integrity.violations).toEqual([]);
  });

  it('仅含反向站台终到任务时，进站前须先由资源仲裁在渡线外等待占台前车出清', async () => {
    const arb = await import('../src/sim/resourceArbitration');
    const interl = await import('../src/sim/interlocking');
    for (const t of [...sim.trainList]) sim.removeTrain(t);
    for (const rid of [...sim.routes.keys()]) interl.releaseRoute(sim, rid);
    const hzl = sim.topo.stations.find(s => s.id === 'HZL')!.index;
    const dnPlat = sim.topo.berths.find(b => b.station === hzl && b.kind === 'platform' && !b.reverse && b.dir === 1)!;
    const revPlat = sim.topo.berths.find(b => b.station === hzl && b.kind === 'platform' && b.reverse && b.link === dnPlat.link)!;
    // 前车停在航中路下行站台，后车仅剩单条 stop 到反向站台泊位，停在站东交叉渡线外侧上行进站信号机前
    const homeUp = sim.topo.signals.find(s => s.station === hzl && s.dir === -1 && sim.topo.links[s.link].track === 'UP' && s.routes.some(r => sim.topo.routes[r].diverging))!;
    const approach = sim.topo.nodes[homeUp.node].links.map(id => sim.topo.links[id]).find(l => l.id !== homeUp.link && l.track === 'UP')!;
    const vehs = [...sim.vehicles.keys()].slice(0, 2);
    for (const v of vehs) {
      const rec = sim.vehicles.get(v)!;
      for (const [i, y] of sim.yards.entries()) { for (const track of y.tracks) { const idx = track.indexOf(v); if (idx >= 0) track.splice(idx, 1); } sim.depotStock[i] = y.tracks.flat().length; }
      rec.depot = -1; rec.uto = { stage: 'ready', until: 0, cycles: 0 };
    }
    const front = ats.newTrain(sim, null, dnPlat.link, dnPlat.offset, dnPlat.dir, [{ link: dnPlat.link, dir: dnPlat.dir }], vehs[0]);
    Object.assign(front, { phase: 'dwell', phaseSince: sim.t, dwellUntil: sim.t + 30, v: 0, a: 0, tasks: [{ k: 'stop', station: hzl, berth: dnPlat.id, trip: -1, arr: null, dep: sim.t + 30, doors: true, revenue: true }] });
    const off = approach.a === homeUp.node ? 8 : approach.len - 8;
    const rear = ats.newTrain(sim, null, approach.id, off, -1, [{ link: approach.id, dir: -1 }], vehs[1]);
    Object.assign(rear, { phase: 'run', phaseSince: sim.t, v: 0, a: 0, tasks: [{ k: 'stop', station: hzl, berth: revPlat.id, trip: -1, arr: sim.t, dep: null, doors: true, revenue: true }] });
    movement.computeBody(sim, front); movement.computeBody(sim, rear); movement.indexBodies(sim); interl.computeOccupancy(sim);
    const sig = ats.signalAheadFrom(sim, rear.link, rear.off, rear.dir, Infinity)!;
    rear.nextSignal = sig.sig; rear.nextSignalDist = sig.dist;
    const alloc = arb.arbitrateResources(sim);
    const dec = alloc.decisions.get(rear.id);
    expect(dec).toBeDefined();
    expect(dec!.admitted).toBe(false);
    expect(dec!.blocker).toBe(front.id);
    const divRoute = homeUp.routes.find(r => sim.topo.routes[r].diverging)!;
    expect(arb.resourceAdmissionBlocked(sim, rear, divRoute)).toBe(true);
  });
});
