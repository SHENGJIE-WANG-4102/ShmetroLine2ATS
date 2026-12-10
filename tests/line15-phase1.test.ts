import { describe, it, expect } from 'vitest';
import type { DmiData, TrainSnap } from '../src/sim/model';
import { LINE_15 } from '../src/data/lines/line15';
import { drawCascoGrey, cascoGreyAlarmAt } from '../src/ui/dmiCascoGrey';

/** Minimal 2D context: every drawing call is a no-op; property writes are kept. */
function mockContext(): CanvasRenderingContext2D {
  const gradient = () => ({ addColorStop: () => undefined });
  const state: Record<string, unknown> = { createLinearGradient: gradient, createRadialGradient: gradient };
  return new Proxy(state, {
    get(target, prop) {
      if (prop in target) return target[prop as string];
      return () => undefined;
    },
    set(target, prop, value) { target[prop as string] = value; return true; },
  }) as unknown as CanvasRenderingContext2D;
}

function snap(): TrainSnap {
  return {
    id: 1, dto: '', vehicle: '15A01', svc: '15001', trip: 'T001', tripId: 1, vehicleNote: '',
    dest: '顾村公园', link: 0, off: 0, dir: 1, body: [], v: 0, level: 'CBTC', comm: true,
    mode: 'DTO', eb: false, phase: 'dwell', tbStage: 'none', depotStage: 'none', delay: 0,
    load: 0.2, hold: false, failed: false, doors: true, doorClosing: false, doorSide: 'L',
    doorsAwait: false, platSide: 'L', inService: true, hot: false, chain: 145.5, maReason: '',
    maDist: 100, vPermit: 40 / 3.6, nextSig: -1, task: '', kind: 'passenger', rm: false, vTarget: 0,
    runStartedAt: 0, tgtV: 0, tgtD: 0, tgtReason: '', grade: 0, slip: '', stopDist: 0, a: 0,
    manual: false, notch: 0, dwellLeft: 40, nextStation: 12, ebReason: '', halt: null,
    stopErr: 0, drv: null, len: 141,
  };
}

function dmi(): DmiData {
  return {
    targetSpeed: 0, targetDistance: 100, speedWarning: false, train: 1, trainNo: 'T0150',
    vehicleType: '15A01', dest: '顾村公园', next: '上海南站',
    log: [
      { t: 7 * 3600, m: '紧急制动：车门未锁闭', k: 'alarm' },
      { t: 7 * 3600 + 1, m: 'ATC初始化测试成功', k: 'info' },
    ],
    dep: 7 * 3600 + 20, dwellTotal: 40, avail: { mode: 'DTO', level: 'CBTC' },
    psd: 'open', trainDoor: 'open', doorsDone: true, turnHold: false, startReady: false,
    manualReady: false, stopErr: 0, stopWin: 'aligned', vEbi: 45 / 3.6, maDist: 100,
    date: '2026/12/11', stationHold: false, skipNext: false,
  };
}

describe('Line 15 phase 1 data', () => {
  const core = LINE_15.core;

  it('lists the 30 official stations with PDF chainage', () => {
    expect(core.STATIONS).toHaveLength(30);
    expect(core.STATIONS[0]).toMatchObject({ id: 'ZZG', name: '紫竹高新区', interM: null });
    expect(core.STATIONS[29]).toMatchObject({ id: 'GCP', name: '顾村公园' });
    const sum = core.STATIONS.reduce((s, st) => s + (st.interM ?? 0), 0);
    expect(sum).toBeCloseTo(41725.811, 3);
    expect(core.STATIONS.every(st => st.opened !== false)).toBe(true);
    expect(Object.keys(core.STATION_EN)).toHaveLength(30);
    expect(core.STATION_EN.SHX).toBe('Shanghai West Railway Station');
    expect(core.STATION_EN.GCP).toBe('Gucun Park');
  });

  it('keeps the official first/last anchors, including the 上海西站 PIS check', () => {
    const rows = LINE_15.firstLast.FIRST_LAST;
    expect(rows).toHaveLength(30);
    expect(rows.map(r => r.station)).toEqual(core.STATIONS.map(s => s.name));
    expect(rows[0]).toMatchObject({ firstE: '05:30', firstW: '06:37', lastE: '22:30', lastW: '23:36' });
    expect(rows[22]).toMatchObject({ station: '上海西站', firstE: '06:21', firstW: '05:46', lastE: '23:21', lastW: '22:45' });
    expect(rows[29]).toMatchObject({ firstE: '06:37', firstW: '05:30', lastE: '23:36', lastW: '22:30' });
    expect(LINE_15.firstLast.OFFICIAL_HEADWAYS.weekday).toHaveLength(5);
    expect(LINE_15.firstLast.OFFICIAL_HEADWAYS.weekend).toHaveLength(2);
  });

  it('models the PDF layout: terminal pairs, 双柏路 depot leads, 景洪路 pair, loops and depots', () => {
    const layout = core.LAYOUT;
    expect(layout.tails).toHaveLength(0);
    expect(layout.pairs.map(p => p.id).sort()).toEqual(['GCP', 'JHL', 'SBL', 'ZZG']);
    const sbl = layout.pairs.find(p => p.id === 'SBL')!;
    expect(sbl.station).toBe(3);
    expect(sbl.stubs.every(st => st.lead?.depot === 'YJL')).toBe(true);
    const jhl = layout.pairs.find(p => p.id === 'JHL')!;
    expect(jhl.stubs.map(st => st.link?.main).sort()).toEqual(['DN', 'UP']);
    expect(layout.sidings.map(s => s.id).sort()).toEqual(['CTL1', 'CTL2']);
    expect(layout.sidings.every(s => s.lead?.depot === 'CTL')).toBe(true);
    expect(layout.loops.map(l => l.id).sort()).toEqual(['CFG', 'GLL', 'GLU']);
    expect(layout.loops.filter(l => l.platform).map(l => l.id).sort()).toEqual(['CFG', 'GLU']);
    // 严格核验每个配线原语的 station 索引与站 ID 一致，防止 off-by-one
    for (const pair of layout.pairs) expect(core.STATIONS[pair.station].id).toBe(pair.id);
    for (const loop of layout.loops) expect(core.STATIONS[loop.station].id).toBe(loop.id);
    expect(core.STATIONS[layout.depots.find(d => d.id === 'YJL')!.station].id).toBe('SBL');
    expect(core.STATIONS[layout.depots.find(d => d.id === 'CTL')!.station].id).toBe('JQL');
    expect(layout.depots.find(d => d.id === 'YJL')?.capacity).toBe(32);
    expect(layout.depots.find(d => d.id === 'CTL')?.capacity).toBe(26);
    expect(layout.crossovers.find(c => c.station === 28)?.kind).toBe('X');
    expect(layout.crossovers.filter(c => c.kind === '/').length).toBe(6);
    // 所有渡线均位于 145 m 站台半长之外
    for (const xo of layout.crossovers) expect(Math.abs(xo.offset)).toBeGreaterThan(core.LINE_INFO.platformLength / 2);
    expect(layout.zones).toHaveLength(4);
    expect(core.STATIONS[layout.zones[2].toStation].id).toBe('CFG');
    expect(core.STATIONS[layout.zones[3].fromStation].id).toBe('DDH');
    expect(core.STATIONS.find(s => s.id === 'GLP')?.transfers).toContain('12');
    expect(core.EXPOSED).toHaveLength(0);
  });

  it('runs UTO with no overnight stabling and a UTO fault pool', () => {
    expect(LINE_15.dto).toBe(true);
    expect(LINE_15.lineAtoFallback).toBe(true);
    expect(LINE_15.automation).toBe('UTO');
    expect(LINE_15.unattended).toEqual({ doorClose: true, turnback: true, wakeSleep: true, depotMoves: true });
    expect(LINE_15.signalling).toMatchObject({ primary: 'CBTC', fallback: [], onLoss: 'restrictedManual' });
    expect(core.OPERATIONS.overnightStabling).toHaveLength(0);
    expect(core.OPERATIONS.hotStandby.map(s => s.station)).toEqual(['JHL', 'GLL', 'CFG', 'GLU', 'ZZG', 'GCP']);
    const kinds = core.OPERATIONS.randomFaults.kinds.map(k => k.kind);
    expect(kinds).toContain('trainUto');
    expect(kinds).toContain('trainAto');
    expect(kinds).not.toContain('wind');
    expect(kinds).not.toContain('rain');
    expect(core.OPERATIONS.uto?.crewLabel).toBe('随车人员');
    expect(core.OPERATIONS.minTurnback).toMatchObject({ ZZG: 240, GCP: 240, SBL: 180, GLU: 150 });
  });

  it('uses the measured 15A01 performance and 6A physical budgets', () => {
    const p = LINE_15.simulation.physics.performance;
    expect(p.aMax).toBe(1.1);
    expect(p.atoAccelMax).toBe(1.0);
    expect(p.bPlan).toBe(.6);
    expect(p.vMax).toBeCloseTo(80 / 3.6, 6);
    expect(p.atoSoftStop?.releaseS).toBe(4);
    expect(core.LINE_INFO).toMatchObject({ maxSpeedKmh: 80, cars: 6, fleet: 54, trainLength: 141, platformLength: 145 });
    expect(LINE_15.simulation.calibration.doorsPerSide).toBe(24);
    expect(LINE_15.audio.doorbank.DOOR_REFERENCE_TIMING).toEqual({ openingS: 2.6, warningToMotionS: 5.8, motionToLockedS: 1.5 });
    expect(LINE_15.audio.doorbank.DOOR_TAKES).toHaveLength(6);
  });

  it('builds weekday/weekend service with the official headways', () => {
    const tt = LINE_15.simulation.timetable;
    expect(tt.dayPeriods.weekday).toHaveLength(5);
    expect(tt.dayPeriods.weekend).toHaveLength(3);
    expect(tt.templates.morning.headway).toBe(200);
    expect(tt.templates.morning.directionalHeadway).toEqual({ DN: 200, UP: 225 });
    expect(tt.templates.evening.headway).toBe(270);
    expect(tt.templates.weekend.headway).toBe(390);
    expect(tt.serviceData.weekday.peaks.morning).toMatchObject({ DN: 7 * 3600 + 20 * 60, UP: 7 * 3600 + 20 * 60 });
    expect(tt.reference).toEqual({ DN: 'WZL', UP: 'WZL' });
    expect(tt.terminals.core).toEqual(['SBL', 'GLU']);
    expect(tt.patrols).toHaveLength(2);
    expect(core.OPERATIONS.firstWestTerminusDep).toBe(5.5 * 3600);
    expect(core.OPERATIONS.lastBigWestboundArrival).toBe((23 * 60 + 36) * 60);
  });

  it('carries the other lines’ last trains at every interchange', () => {
    const list = LINE_15.lastTrains.OTHER_LAST_TRAINS;
    expect(list).toHaveLength(24);
    expect(list.every(x => core.STATIONS.some(s => s.id === x.station))).toBe(true);
    expect(list.find(x => x.station === 'GLP' && x.line === '12' && x.toward === '金海路')?.dep).toBe((22 * 60 + 44) * 60);
    expect(list.find(x => x.station === 'SHX' && x.line === '11' && x.toward === '安亭')?.dep).toBe((23 * 60 + 22) * 60);
  });
});

describe('Line 15 casco grey DMI', () => {
  it('renders a dwelling FAM screen and exposes the log row hitbox', () => {
    const c = mockContext();
    const d = dmi();
    expect(() => drawCascoGrey(c, snap(), d, 7 * 3600 + 5)).not.toThrow();
    expect(cascoGreyAlarmAt(d, 100, 490)?.m).toBe('紧急制动：车门未锁闭');
    expect(cascoGreyAlarmAt(d, 10, 490)).toBeUndefined();
    expect(cascoGreyAlarmAt(d, 100, 610)).toBeUndefined();
  });

  it('renders a manual CM screen with fault symbols, overspeed EB and log paging', () => {
    const c = mockContext();
    const t = snap();
    t.mode = 'CM'; t.manual = true; t.v = 50 / 3.6; t.vPermit = 40 / 3.6; t.vRecommended = 35 / 3.6;
    t.doorEnable = { L: true, R: false }; t.hold = true; t.comm = false; t.eb = true; t.ebCause = 'overspeed';
    const d = dmi();
    d.trainDoor = 'fault'; d.psd = 'bypass'; d.stopWin = 'over';
    d.log = [
      { t: 7 * 3600 + 3, m: '超速紧急制动', k: 'alarm' },
      { t: 7 * 3600 + 2, m: '车门未锁闭', k: 'alarm' },
      { t: 7 * 3600 + 1, m: 'ATC初始化测试成功', k: 'info' },
      { t: 7 * 3600, m: 'ATC初始化测试', k: 'info' },
    ];
    d.departureBoard = { at: 0, signalName: 'S1', signalOffset: 0, aspect: 'R', held: false, stood: true, remaining: 0, side: 'L', station: 12 };
    expect(() => drawCascoGrey(c, t, d, 7 * 3600 + 5)).not.toThrow();
    // 点击右下翻页键应滚动日志窗口，下一行点击命中第 2 条消息
    expect(cascoGreyAlarmAt(d, 430, 540)).toBeUndefined();
    expect(cascoGreyAlarmAt(d, 100, 475)?.m).toBe('车门未锁闭');
  });
});
