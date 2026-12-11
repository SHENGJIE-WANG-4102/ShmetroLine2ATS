import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Topology } from '../src/sim/topology';

/** 10 号线 Y 形配线的拓扑性质：站序、支线汇入方向、折返型式、存车线与两个车场的接轨。
 * 依据 reference/line10/line10-layout-pdf.md（全网配线 V2025.26.2 逐站读图）。 */
describe('10号线Y形配线拓扑', () => {
  let topo: Topology;
  let data: typeof import('../src/data/current');
  let topoApi: typeof import('../src/sim/topology');
  let turnbackAt: typeof import('../src/sim/timetable').turnbackAt;
  const at = (id: string) => topo.stations.find(st => st.id === id)!.index;
  beforeAll(async () => {
    vi.stubEnv('ATS_LINE', '10'); vi.resetModules();
    topoApi = await import('../src/sim/topology');
    topo = topoApi.buildTopology();
    data = await import('../src/data/current');
    turnbackAt = (await import('../src/sim/timetable')).turnbackAt;
  });
  afterAll(() => { vi.unstubAllEnvs(); vi.resetModules(); });

  it('37 站：航中路支线三站汇入龙溪路，主线虹桥火车站—基隆路', () => {
    expect(topo.stations).toHaveLength(37);
    expect(data.STATIONS.map(s => s.id)).toEqual(topo.stations.map(s => s.id));
    // 支线在龙溪路以东并入下行、以北从上行分出：上行（往西）两端各有自己的入口
    expect(topo.stations[at('LXL')].id).toBe('LXL');
  });

  it('方向判据：支线车可达东端，虹桥火车站只通东侧，两个西端互不可达', () => {
    const ahead = topoApi.ahead;
    // 支线 航中路 → 基隆路 贯通
    expect(ahead('DN', at('HZL'), at('JLL'))).toBe(true);
    expect(ahead('DN', at('HQT'), at('JLL'))).toBe(true);
    // 虹桥火车站往回上不了支线，航中路也到不了虹桥火车站（支线汇入是单向的）
    expect(ahead('DN', at('HQT'), at('HZL'))).toBe(false);
    expect(ahead('DN', at('HZL'), at('HQT'))).toBe(false);
    expect(ahead('UP', at('HQT'), at('HZL'))).toBe(false);
    // 上行从东端同时可去两个西端
    expect(ahead('UP', at('JLL'), at('HQT'))).toBe(true);
    expect(ahead('UP', at('JLL'), at('HZL'))).toBe(true);
    // 虹桥火车站的车进不了吴中路（入段站在支线龙柏新村）
    expect(ahead('UP', at('HQT'), at('LBXC'))).toBe(false);
    expect(ahead('DN', at('HQT'), at('LBXC'))).toBe(false);
  });

  it('终端折返：航中路站前、虹桥火车站/基隆路站后、江湾体育场两条尽头折返线、新江湾城单端中间折返线', () => {
    // 航中路：上行到达站台，站东渡线换端，原站台面下行出发（站前折返）
    const hzl = turnbackAt(topo, at('HZL'), 'UP')!;
    expect(hzl.kind).toBe('front');
    expect(turnbackAt(topo, at('HZL'), 'DN')).toBeNull();
    // 虹桥火车站：上行到达经站西双Y两条中间折返线换端（两正线直通车挡不折返，同 2 号线蟠祥路）
    const hqt = turnbackAt(topo, at('HQT'), 'UP')!;
    if (hqt.kind !== 'rear') throw new Error('虹桥火车站应为站后折返');
    expect(new Set(hqt.berths.map(b => topo.berths[b].link)).size).toBe(2);
    // 基隆路：站东两条尾轨
    const jll = turnbackAt(topo, at('JLL'), 'DN')!;
    if (jll.kind !== 'rear') throw new Error('基隆路应为站后折返');
    expect(jll.berths).toHaveLength(2);
    // 江湾体育场：两条平行尽头折返线，任一正线可进任一条
    const jwtc = turnbackAt(topo, at('JWTC'), 'DN')!;
    if (jwtc.kind !== 'rear') throw new Error('江湾体育场应为尽头折返');
    expect(new Set(jwtc.berths.map(b => topo.berths[b].link)).size).toBe(2);
    expect(turnbackAt(topo, at('JWTC'), 'UP')).toBeNull();
    // 新江湾城：一条单端中间折返线，两个站台面分别是到达/出发
    const xjwcDn = turnbackAt(topo, at('XJWC'), 'DN')!;
    const xjwcUp = turnbackAt(topo, at('XJWC'), 'UP')!;
    if (xjwcDn.kind !== 'rear' || xjwcUp.kind !== 'rear') throw new Error('新江湾城应为中间折返线');
    expect(xjwcDn.berths).toHaveLength(1);
    expect(xjwcUp.berths).toHaveLength(1);
    const [a, b] = [xjwcDn.berths[0], xjwcUp.berths[0]];
    expect(topo.berths[a].link).toBe(topo.berths[b].link);
    // 两个站台面都在折返线上、都按站台面停站（双岛内侧）
    expect(topo.berths[a].platform).toBeDefined();
    expect(topo.berths[b].platform).toBeDefined();
  });

  it('四处中间存车线各一个存车位、不能折返', () => {
    for (const id of ['LXL', 'SYL', 'XTD', 'SCBL']) {
      const station = topo.stations[at(id)];
      expect(station.storageBerths, id).toHaveLength(1);
      expect(station.turnbackBerths, id).toHaveLength(0);
    }
  });

  it('尾轨长度容纳一整列车：虹桥火车站、基隆路', () => {
    for (const id of ['HQT', 'JLL']) {
      const station = topo.stations[at(id)];
      for (const berth of station.turnbackBerths.filter(b => topo.berths[b].kind === 'tail')) {
        expect(topo.links[topo.berths[berth].link].len, topo.berths[berth].name).toBeGreaterThanOrEqual(data.LINE_INFO.trainLength);
      }
    }
  });

  it('两个车场：吴中路接支线、港城路接主线东段，每条出段线各自方向、进出路径分开', () => {
    expect(topo.depots.map(d => [d.key, d.capacity])).toEqual([['WZL', 40], ['GCL', 36]]);
    const wzl = topo.depots.find(d => d.key === 'WZL')!, gcl = topo.depots.find(d => d.key === 'GCL')!;
    expect(topo.stations[wzl.station].id).toBe('LBXC');
    expect(topo.stations[gcl.station].id).toBe('GQX');
    for (const yard of [wzl, gcl]) for (const dir of ['DN', 'UP'] as const) {
      expect(yard.portals.exit[dir].path, `${yard.key} 出段 ${dir}`).toBeGreaterThanOrEqual(0);
      expect(yard.portals.entry[dir].path, `${yard.key} 入段 ${dir}`).toBeGreaterThanOrEqual(0);
    }
    // 两个方向各走各的出段线（LeadDef.entryDir）：出入段不共用转换轨
    for (const yard of [wzl, gcl]) {
      expect(yard.portals.exit.DN.path, yard.key).not.toBe(yard.portals.exit.UP.path);
      expect(yard.portals.entry.DN.path, yard.key).not.toBe(yard.portals.entry.UP.path);
    }
  });
});
