import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Sim as Simulator } from '../src/sim/engine';
import type { DayType, TrackDir } from '../src/sim/model';

/** 15 号线运行图（L15-03/L15-04）：官方逐站首末班、分时段间隔、工作日小交路、正线不过夜、
 * 54 列库存守恒。间隔用稳态窗口的通过车数断言，不写死车次号；首末班逐站对照
 * reference/line15/official-timetable.md，两端钟点单独收紧。 */
describe('15号线运行图', () => {
  let Sim: typeof Simulator, data: typeof import('../src/data/current'), tt: typeof import('../src/sim/timetable');
  const sims = new Map<DayType, Simulator>();
  beforeAll(async () => {
    vi.stubEnv('ATS_LINE', '15'); vi.resetModules();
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
      expect(revenue(sim).length).toBeGreaterThan(300);
      expect(sim.plan.fleetPeak).toBeLessThanOrEqual(54);
      // 正线不过夜：没有以存车位起终的运用；元江路/陈太路之外不留车
      expect(sim.plan.blocks.every(b => b.start.kind !== 'stable' && b.end.kind !== 'stable')).toBe(true);
      expect(sim.plan.blocks.every(b => b.end.kind !== 'none')).toBe(true);
      // 54 列库存守恒：车场可用库存 + 检修车 = 车队规模
      const ready = (sim.plan.initialStock ?? []).reduce((a, b) => a + b, 0);
      const workshop = [...sim.vehicles.values()].filter(r => r.work).length;
      expect(ready + workshop).toBe(data.FLEET.length);
      expect(data.FLEET.length).toBe(54);
    });

    it(`${dayType}：官方首末班逐站对上，两端 05:30/22:30 与 23:36 终到对齐`, () => {
      const sim = get(dayType);
      const rev = revenue(sim), E = sim.topo.stations.length - 1;
      const board = (t: (typeof rev)[number], st: number) => t.stops.find(x => x.st === st && x.stop && !x.noBoard);
      const pick = (st: number, dir: TrackDir, last: boolean, arrival: boolean) => {
        let best: number | null = null;
        for (const t of rev) {
          if (t.dir !== dir || (t.to === st && !arrival)) continue;
          const s = arrival && t.to === st ? t.stops.at(-1) : board(t, st);
          const time = s && (arrival && t.to === st ? s.arr : s.dep);
          if (time !== undefined && (best === null || (last ? time > best : time < best))) best = time;
        }
        return best;
      };
      const at = (v: string) => { const [h, m] = v.split(':').map(Number); return h * 3600 + m * 60; };
      for (const row of data.FIRST_LAST) {
        const st = sim.topo.stations.findIndex(s => s.name === row.station);
        expect(st, row.station).toBeGreaterThanOrEqual(0);
        const due: [string | undefined, number | null][] = [
          [row.firstE, pick(st, 'DN', false, st === E)],
          [row.firstW, pick(st, 'UP', false, st === 0)],
          [row.lastE, pick(st, 'DN', true, st === E)],
          [row.lastW, pick(st, 'UP', true, st === 0)],
        ];
        for (const [official, ours] of due) {
          if (!official) { expect(ours, row.station).toBeNull(); continue; }
          expect(ours, `${row.station} ${official}`).not.toBeNull();
          // 逐站对照官方分钟（生成器按 5 秒粒度铺画，允许 90 秒铺画偏差）
          expect(Math.abs(ours! - at(official)), `${row.station} ${official}`).toBeLessThanOrEqual(90);
        }
      }
      // 两端钟点单独收紧：紫竹高新区/顾村公园 首班 05:30、末班 22:30（发车 ≤30 s）；
      // 对端 23:36 是图定终到分钟，运行曲线铺画允许 90 s 偏差
      const endpoint = (st: number, dir: TrackDir, last: boolean, arrival: boolean, official: number, tolerance = 30) => {
        const t = pick(st, dir, last, arrival);
        expect(t, `${data.STATIONS[st].id} ${official / 60}`).not.toBeNull();
        expect(Math.abs(t! - official), `${data.STATIONS[st].id} ${official / 60}`).toBeLessThanOrEqual(tolerance);
      };
      endpoint(0, 'DN', false, false, at('05:30'));
      endpoint(E, 'UP', false, false, at('05:30'));
      endpoint(0, 'DN', true, false, at('22:30'));
      endpoint(E, 'UP', true, false, at('22:30'));
      endpoint(0, 'UP', true, true, at('23:36'), 90);
      endpoint(E, 'DN', true, true, at('23:36'), 90);
    });

    it(`${dayType}：官方分时段间隔——稳态窗口的通过车数`, () => {
      const sim = get(dayType);
      // [站, 方向, 起, 止, 最少, 最多, 官方间隔口径]
      const cells: [string, TrackDir, number, number, number, number, string][] = dayType === 'weekday' ? [
        ['WZL', 'DN', H(7, 45), H(8, 45), 16, 20, '早高峰核心段 3 分 20 秒'],
        ['WZL', 'UP', H(7, 45), H(8, 45), 14, 18, '早高峰核心段 3 分 45 秒'],
        ['WZL', 'DN', H(10), H(12), 13, 17, '平峰 8 分'],
        ['WZL', 'UP', H(10), H(12), 13, 17, '平峰 8 分'],
        ['WZL', 'DN', H(18), H(19), 11, 16, '晚高峰核心段 4 分 30 秒'],
        ['WZL', 'UP', H(18), H(19), 11, 16, '晚高峰核心段 4 分 30 秒'],
        ['GLU', 'UP', H(7, 45), H(8, 45), 14, 18, '双柏路—古浪路小交路加开'],
        ['GLU', 'UP', H(18), H(19), 12, 16, '晚高峰小交路加开'],
        ['ZZG', 'DN', H(7, 45), H(8, 45), 7, 11, '紫竹高新区—双柏路 6–7.5 分'],
        ['SBL', 'UP', H(7, 45), H(8, 45), 6, 10, '双柏路以南只剩全程车约 7.5 分'],
      ] : [
        ['WZL', 'DN', H(10), H(12), 17, 21, '双休日高峰 6 分 30 秒'],
        ['WZL', 'UP', H(10), H(12), 17, 21, '双休日高峰 6 分 30 秒'],
        ['WZL', 'DN', H(18), H(19), 7, 11, '双休日高峰 6 分 30 秒'],
        ['WZL', 'UP', H(18), H(19), 7, 11, '双休日高峰 6 分 30 秒'],
        ['ZZG', 'DN', H(10), H(12), 16, 21, '双休日全大交路 6 分 30 秒'],
        ['GLU', 'UP', H(10), H(12), 17, 21, '古浪路全大交路'],
      ];
      for (const [st, dir, from, to, min, max, note] of cells) {
        const n = departures(sim, idx(sim, st), dir, from, to);
        expect(n, `${st} ${dir} ${from / 3600}-${to / 3600}（${note}）`).toBeGreaterThanOrEqual(min);
        expect(n, `${st} ${dir} ${from / 3600}-${to / 3600}（${note}）`).toBeLessThanOrEqual(max);
      }
    });
  }

  it('工作日高峰的双柏路—古浪路小交路只在高峰开，双休日没有', () => {
    const weekday = get('weekday'), weekend = get('weekend');
    const SBL = idx(weekday, 'SBL'), GLU = idx(weekday, 'GLU');
    const small = (sim: Simulator) => revenue(sim).filter(t => t.kind === 'small');
    expect(small(weekend)).toHaveLength(0);
    const runs = small(weekday);
    expect(runs.length).toBeGreaterThan(0);
    // 全部是双柏路—古浪路之间的短交路，且不落在平峰
    for (const t of runs) {
      expect([t.from, t.to].sort((a, b) => a - b)).toEqual([SBL, GLU].sort((a, b) => a - b));
      const dep = t.stops[0].dep;
      // 高峰前的引导波提前铺画（外段运行时约 20 分钟），计入高峰窗口
      const inMorning = dep >= H(6, 30) && dep < H(10);
      const inEvening = dep >= H(16) && dep < H(20, 30);
      expect(inMorning || inEvening, `小交路 ${dep / 3600}`).toBe(true);
    }
    // 平峰窗口内没有小交路发车
    expect(runs.filter(t => t.stops[0].dep >= H(9, 30) && t.stops[0].dep < H(16))).toHaveLength(0);
  });

  it('白天热备：每个 hotStandby 地点都有真实车底运用，古浪路高峰让出中间线', () => {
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
    // 古浪路中间线工作日早晚高峰要给小交路折返：热备窗口不覆盖 16:30–20:00
    const glu = tt.hotStandbyPlaces(get('weekday').topo).find(p => data.STATIONS[p.station].id === 'GLU')!;
    for (const w of tt.standbyWindows('weekday', glu)) {
      expect(w.from < H(16, 30) && w.to <= H(16, 30) || w.from >= H(20), `GLU 窗口 ${w.from / 3600}-${w.to / 3600}`).toBe(true);
    }
    // 紫竹高新区只有两条折返线，热备窗口同样避开早晚高峰
    const zzg = tt.hotStandbyPlaces(get('weekday').topo).find(p => data.STATIONS[p.station].id === 'ZZG')!;
    for (const w of tt.standbyWindows('weekday', zzg)) {
      expect(w.from < H(16, 30) && w.to <= H(16, 30) || w.from >= H(20), `ZZG 窗口 ${w.from / 3600}-${w.to / 3600}`).toBe(true);
    }
  });
});
