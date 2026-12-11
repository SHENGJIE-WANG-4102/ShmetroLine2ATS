import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Sim as Simulator } from '../src/sim/engine';
import type { DayType, TrackDir } from '../src/sim/model';

/** 10 号线运行图：官方首末班逐站、官方分时段间隔、双休日延时、正线不过夜、白天热备。
 * 间隔用稳态窗口的通过车数断言，不写死车次号；偏差口径见 docs/design-decisions-line10.md。 */
describe('10号线运行图', () => {
  let Sim: typeof Simulator, data: typeof import('../src/data/current'), tt: typeof import('../src/sim/timetable');
  const sims = new Map<DayType, Simulator>();
  beforeAll(async () => {
    vi.stubEnv('ATS_LINE', '10'); vi.resetModules();
    Sim = (await import('../src/sim/engine')).Sim;
    data = await import('../src/data/current');
    tt = await import('../src/sim/timetable');
  });
  afterAll(() => { vi.unstubAllEnvs(); vi.resetModules(); });
  const get = (dayType: DayType) => {
    if (!sims.has(dayType)) sims.set(dayType, new Sim({ dayType, dateLabel: '运行图', startTime: 14400, seed: 3 }));
    return sims.get(dayType)!;
  };
  const H = (h: number, m = 0) => h * 3600 + m * 60;
  const idx = (sim: Simulator, id: string) => sim.topo.stations.findIndex(s => s.id === id);
  const revenue = (sim: Simulator) => sim.plan.trips.filter(t => t.revenue && !t.cancelled);
  /** 时段内该站可上车的发车数（不含终到） */
  const departures = (sim: Simulator, st: number, dir: TrackDir, from: number, to: number) => revenue(sim)
    .filter(t => t.dir === dir && t.to !== st)
    .filter(t => t.stops.some(p => p.st === st && p.stop && !p.noBoard && p.dep >= from && p.dep < to)).length;

  for (const dayType of ['weekday', 'weekend'] as const) {
    it(`${dayType}：配线、库存、间隔全部可行，没有取消的车次`, () => {
      const sim = get(dayType);
      const issues = tt.validatePlan(sim.planCtx, sim.plan);
      expect(issues.filter(i => i.severity === 'error')).toEqual([]);
      expect(issues.filter(i => i.severity === 'warn')).toEqual([]);
      expect(sim.plan.trips.every(t => !t.cancelled)).toBe(true);
      expect(revenue(sim).length).toBeGreaterThan(550);
      // 正线不过夜：没有以存车位起终的运用
      expect(sim.plan.blocks.every(b => b.start.kind !== 'stable' && b.end.kind !== 'stable')).toBe(true);
    });

    it(`${dayType}：官方首末班逐站对上（支线末班回段偏差另列）`, () => {
      const sim = get(dayType);
      const rev = revenue(sim), E = sim.topo.stations.length - 1;
      const board = (t: (typeof rev)[number], st: number) => t.stops.find(x => x.st === st && x.stop && !x.noBoard);
      const pick = (st: number, dir: TrackDir, ok: (t: (typeof rev)[number]) => boolean, last: boolean, arrival: boolean) => {
        let best: number | null = null;
        for (const t of rev) {
          if (t.dir !== dir || !ok(t) || (t.to === st && !arrival)) continue;
          const s = arrival && t.to === st ? t.stops.at(-1) : board(t, st);
          const time = s && (arrival && t.to === st ? s.arr : s.dep);
          if (time !== undefined && (best === null || (last ? time > best : time < best))) best = time;
        }
        return best;
      };
      // 往虹桥火车站 / 往航中路 两个西端；虹桥火车站的车在站西折返，航中路是站前折返
      const hqt = idx(sim, 'HQT'), hzl = idx(sim, 'HZL');
      const cutAt = new Set(data.OPERATIONS.depotReturns.map(r => idx(sim, r.station)));
      const toE = (t: (typeof rev)[number]) => t.dir === 'DN' && (t.to === E || t.revenue && cutAt.has(t.to));
      const at = (v: string) => { const [h, m] = v.split(':').map(Number); return h * 3600 + m * 60; };
      const minute = (t: number) => Math.round(t / 60);
      // 【假设】支线末班：收车段最后一对支线车被夜间回段占用（回段车在龙柏新村截短/进库），
      // 支线两端末班比官方早 8–10 分；主线末端（虹桥火车站/基隆路）逐站精确对齐。
      const branchLate = new Set(['航中路', '紫藤路', '龙柏新村']);
      for (const row of data.FIRST_LAST) {
        const st = sim.topo.stations.findIndex(s => s.name === row.station);
        const due: [keyof typeof row, number | null, number][] = dayType === 'weekday' ? [
          ['firstE', pick(st, 'DN', toE, false, st === E), 60],
          ['firstW', pick(st, 'UP', t => t.to === hqt, false, st === hqt), 60],
          ['firstW2', pick(st, 'UP', t => t.to === hzl, false, st === hzl), 60],
          ['lastE', pick(st, 'DN', toE, true, st === E), branchLate.has(row.station) ? 15 * 60 : 60],
          ['lastW', pick(st, 'UP', t => t.to === hqt, true, st === hqt), 60],
          ['lastW2', pick(st, 'UP', t => t.to === hzl, true, st === hzl), 15 * 60],
        ] : [];
        for (const [key, ours, tolerance] of due) {
          const official = row[key] as string | undefined;
          if (!official) { expect(ours, `${row.station} ${key}`).toBeNull(); continue; }
          expect(ours, `${row.station} ${key}`).not.toBeNull();
          expect(Math.abs(minute(ours!) - minute(at(official))), `${row.station} ${key} ${official}`).toBeLessThanOrEqual(tolerance / 60);
        }
      }
    });

    it(`${dayType}：官方分时段间隔——稳态窗口的通过车数`, () => {
      const sim = get(dayType);
      // [站, 方向, 起, 止, 最少, 最多, 官方间隔口径]
      const cells: [string, TrackDir, number, number, number, number, string][] = dayType === 'weekday' ? [
        ['WJC', 'DN', H(7, 45), H(8, 45), 22, 26, '早高峰 2.5 分×2 方向合计 24'],
        ['WJC', 'UP', H(7, 45), H(8, 45), 20, 26, '早高峰 2.5 分；上行 08:20 前建段少 2 列'],
        ['WJC', 'DN', H(10), H(12), 28, 36, '平峰 4 分'],
        ['WJC', 'UP', H(10), H(12), 28, 32, '平峰 4 分'],
        ['WJC', 'DN', H(18), H(19), 18, 22, '晚高峰 3 分'],
        ['WJC', 'UP', H(18), H(19), 18, 22, '晚高峰 3 分'],
        ['HQ1', 'DN', H(7, 45), H(8, 45), 11, 21, '早高峰 3–5 分'],
        ['HQ1', 'DN', H(10), H(12), 18, 21, '平峰 6 分'],
        ['HQ1', 'DN', H(18), H(19), 12, 14, '晚高峰 4.5 分'],
        ['GFL', 'DN', H(7, 45), H(8, 45), 10, 17, '早高峰 3.75–6 分'],
        ['GFL', 'DN', H(10), H(12), 20, 26, '平峰 6 分；东段定位车并入载客'],
        ['GFL', 'DN', H(18), H(19), 11, 15, '晚高峰 4.5 分'],
        ['ZTL', 'DN', H(10), H(12), 9, 21, '平峰 12 分；航中路折返回段车并入载客'],
        ['ZTL', 'UP', H(10), H(12), 9, 12, '平峰 12 分'],
      ] : [
        ['WJC', 'DN', H(10), H(12), 30, 38, '高峰 3.75 分'],
        ['WJC', 'UP', H(10), H(12), 30, 34, '高峰 3.75 分'],
        ['HQ1', 'DN', H(10), H(12), 18, 22, '高峰 6 分'],
        ['HQ1', 'UP', H(10), H(12), 18, 22, '高峰 6 分'],
        ['ZTL', 'DN', H(10), H(12), 12, 18, '高峰 10 分；航中路折返回段车并入载客'],
        ['ZTL', 'UP', H(10), H(12), 10, 14, '高峰 10 分'],
        ['YGL', 'DN', H(10), H(12), 22, 30, '江湾体育场—新江湾城 5 分'],
        ['YGL', 'UP', H(10), H(12), 22, 26, '江湾体育场—新江湾城 5 分'],
        ['GFL', 'DN', H(10), H(12), 15, 21, '新江湾城—基隆路 10 分；定位车并入载客'],
        ['GFL', 'UP', H(10), H(12), 13, 17, '新江湾城—基隆路 10 分'],
      ];
      for (const [st, dir, from, to, min, max, note] of cells) {
        const n = departures(sim, idx(sim, st), dir, from, to);
        expect(n, `${st} ${dir} ${from / 3600}-${to / 3600}（${note}）`).toBeGreaterThanOrEqual(min);
        expect(n, `${st} ${dir} ${from / 3600}-${to / 3600}（${note}）`).toBeLessThanOrEqual(max);
      }
    });
  }

  it('双休日延时：FIXED_LATE_TRAINS 的每个钟点都有一列，且都按定点的起终点跑', () => {
    const sim = get('weekend');
    for (const run of data.FIXED_LATE_TRAINS.filter(r => r.days?.includes('weekend'))) {
      const from = idx(sim, run.from), to = idx(sim, run.to);
      for (const clock of run.departures) {
        const trip = revenue(sim).find(t => t.from === from && t.to === to && Math.abs(t.stops[0].dep - clock) < 1e-6);
        expect(trip, `${run.from}→${run.to} ${clock / 3600}`).toBeDefined();
      }
    }
  });

  it('白天必配热备：每个 hotStandby 地点都有真实车底走行', () => {
    for (const dayType of ['weekday', 'weekend'] as const) {
      const sim = get(dayType);
      const places = tt.hotStandbyPlaces(sim.topo);
      expect(places.length).toBe(data.OPERATIONS.hotStandby.length);
      for (const place of places) {
        const windows = tt.standbyWindows(dayType, place);
        expect(windows.length, `${dayType} ${data.STATIONS[place.station].name}`).toBeGreaterThan(0);
        const standby = sim.plan.blocks.filter(b => b.trips.some(id => sim.plan.trips[id].standby));
        expect(standby.some(b => b.trips.some(id => sim.plan.trips[id].stops.some(p => p.st === place.station))),
          `${dayType} ${data.STATIONS[place.station].name} 热备`).toBe(true);
      }
    }
  });

  it('存车线热备车经站内调车换端点进出存车线，不在站台上驻位', () => {
    for (const dayType of ['weekday', 'weekend'] as const) {
      const sim = get(dayType);
      const places = tt.hotStandbyPlaces(sim.topo).filter(p => p.track === 'storage');
      expect(places.length).toBeGreaterThan(0);
      for (const place of places) {
        const name = data.STATIONS[place.station].name;
        const block = sim.plan.blocks.find(b => b.trips.some(id => {
          const t = sim.plan.trips[id];
          return !!t.standby && !t.cancelled && t.to === place.station;
        }));
        expect(block, `${dayType} ${name} 热备车`).toBeDefined();
        const tasks = tt.blockTasks(sim.topo, sim.plan, block!);
        const sidingLink = sim.topo.berths[place.berth].link;
        const shunts = sim.topo.stations[place.station].shuntEntries.map(e => e.berth);
        // 到站后先进存车线驻位（停站任务的到点为存车位，发点在窗口结束前的叫车提前量），
        // 进线前、出线后各经一次站内调车换端点：站台不能一步倒进两站台之间的存车线
        const park = tasks.findIndex(t => t.k === 'stop' && sim.topo.berths[t.berth].link === sidingLink
          && sim.topo.berths[t.berth].kind === 'siding' && t.arr === null && t.dep !== null);
        expect(park, `${dayType} ${name} 驻位`).toBeGreaterThan(0);
        expect(tasks.slice(0, park).some(t => t.k === 'reverse' && shunts.includes(t.chosen)), `${dayType} ${name} 入线`).toBe(true);
        expect(tasks.slice(park).some(t => t.k === 'reverse' && shunts.includes(t.chosen)), `${dayType} ${name} 出线`).toBe(true);
      }
    }
  });

  it('存车线热备车白天实际停在存车线内，不占站台也不提前占压正线资源', async () => {
    const arb = await import('../src/sim/resourceArbitration');
    const sim = get('weekday');
    const places = tt.hotStandbyPlaces(sim.topo).filter(p => p.track === 'storage'
      && tt.standbyWindows('weekday', p).some(w => w.from <= H(6)));
    expect(places.length).toBeGreaterThan(0);
    while (sim.t < H(7)) sim.step();
    const alloc = arb.arbitrateResources(sim);
    for (const place of places) {
      const name = data.STATIONS[place.station].name;
      const block = sim.plan.blocks.find(b => b.trips.some(id => {
        const t = sim.plan.trips[id];
        return !!t.standby && !t.cancelled && t.to === place.station;
      }))!;
      const car = sim.trainList.find(t => t.block === block.id);
      expect(car, `${name} 热备车在线`).toBeDefined();
      expect(car!.link, `${name} 停在存车线`).toBe(sim.topo.berths[sim.topo.stations[place.station].storageBerths[0]].link);
      expect(car!.phase).toBe('dwell');
      // 驻位等待至晚间叫车窗口前，不得提前获准出线并长期占压正线区段
      const dec = alloc.decisions.get(car!.id);
      expect(dec?.admitted ?? false, `${name} 热备车驻位期不提前准入出线`).toBe(false);
      const claimed = [...alloc.claims.values()].filter(d => d.request.id === car!.id);
      expect(claimed, `${name} 热备车驻位期不占压正线资源`).toEqual([]);
    }
    expect(sim.integrity.violations).toEqual([]);
  }, 240000);
});
