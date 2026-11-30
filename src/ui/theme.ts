/**
 * Colour tokens and sizes shared by the Pixi renderer and the DOM panels.
 *
 * Visual hierarchy: normal states are muted greys / desaturated tones;
 * abnormal states (delay, TSR, hold, degraded trains) use amber, orange,
 * yellow and violet; red is reserved for faults and alarms.
 */
import { LINE } from '../data/current';
import { SEC, SW } from '../sim/model';
import type { Topology } from '../sim/topology';

export const C = {
  bg: 0x05080c,
  panel: 0x0a1018,
  grid: 0x111a24,
  gridStrong: 0x1a2735,
  frame: 0x16212d,
  text: 0xc6d2de,
  textDim: 0x7d8fa1,
  textMuted: 0x5d6e80,
  textBright: 0xffffff,
  line: Number.parseInt(LINE.branding.color.replace('#', ''), 16),

  // track states. 用户决定（2026-11-07，D188）：卡斯柯 TACS 画法——浅蓝轨道，
  // 占用红色，进路为轨道上的细绿线（只画列车前方）。
  trackFree: 0x7fb6dc,
  trackFreeSide: 0x5a88ab,
  routeAuto: 0x2fd36a,
  routeSet: 0x2fd36a,
  routeGuide: 0xe8eef5,
  /** occupied track (a train's actual extent, or a whole section by axle counting) */
  occupied: 0xe53030,
  /** CBTC style (D246): section colours of 交办运〔2022〕1号 B.2.3 表3 — 空闲蓝,
   *  非 CBTC 车占用或区段故障粉, 计轴预复位湖蓝; CBTC 车占用红 = `occupied`. */
  cbtcFree: 0x2196f3,
  cbtcAxleOcc: 0xe040fb,
  cbtcPreset: 0x18e1ff,
  occAxle: 0xff9a3c,
  disturbed: 0xff4040,
  preset: 0xffd400,
  blocked: 0xb07cff,
  tsr: 0xffd400,
  env: 0x5cc8ff,

  // signals
  sigStopDim: 0x55626f,
  sigStop: 0x9a3a3a,
  sigGreen: 0x3fd47a,
  sigYellow: 0xffd400,
  sigWhite: 0xf2f2f2,
  sigFault: 0xff4040,
  sigMast: 0x6f8193,

  // platforms
  platform: 0x3a87c6,
  /** platform screen doors, the line on the platform's track side */
  psdClosed: 0x2fd36a,
  psdOpen: 0xe53030,
  platformHold: 0xffc400,
  platformSkip: 0x5cc8ff,
  crowdLow: 0x3e6b8a,
  crowdMid: 0xffc400,
  crowdHigh: 0xff8a2a,

  // trains
  trainCbtc: 0xa8dcff,
  trainNonComm: 0xff9a3c,
  trainRm: 0xffd400,
  trainManual: 0xe08cff,
  trainFail: 0xff4040,
  trainBoxFill: 0x0b131c,
  trainBoxBorder: 0x4f9fdc,
  /** switch point ring and number (CASCO, D188) */
  switchRing: 0xd9bf6a,
  switchLabel: 0x57d97a,
  /** head marker of a train (CASCO TACS: an amber arrow block at the head) */
  trainHead: 0xf2b134,
  onTime: 0x9fb4c8,
  early: 0x5cc8ff,
  slightLate: 0xffc400,
  late: 0xff8a2a,
  nonService: 0x6f8193,
  selection: 0x00e5ff,
  fault: 0xff4040,

  // train graph
  planBig: 0x4f6f96,
  planSmall: 0x4c7f68,
  planLate: 0x6a6496,
  planExtra: 0x9a7a4a,
  planIns: 0x5d6e80,
  planEmpty: 0x3d4855,
  planAdj: 0x8a5a7a,
  actOnTime: 0x46d47c,
  actSlight: 0xffd400,
  actLate: 0xff8a2a,
  actVeryLate: 0xff5a5a,
  nowLine: 0xffd400,
};

/**
 * How the ATS draws track (用户决定 2026-11-30, D246), both after CASCO:
 * - tacs: a train's actual extent in red, the route a thin line ahead of the head (D188);
 * - cbtc: whole sections from interlocking state, coloured after the
 *   national ATS display table (交办运〔2022〕1号 B.2.3), routes green.
 */
export type AtsStyle = 'tacs' | 'cbtc';
export const ATS_STYLES: Record<AtsStyle, string> = { tacs: '卡斯柯 TACS', cbtc: '卡斯柯 CBTC 占用' };

/**
 * Colour of a track section (snapshot flags `f`, SEC).
 * TACS: faults and preset blink; red where no communicating train's actual
 * extent is drawn over it (`drawnExtent`); a locked route keeps the track
 * colour (its thin line is drawn on top).
 * CBTC: steady whole-section colours — CBTC-train occupancy red, a
 * non-communicating train or an axle fault (both set OCC without COMM) pink,
 * axle preset cyan, a locked route on a train's way (CLAIM) green (guide white),
 * free blue — an automatic route no train is bound to shows free.
 */
export function sectionColour(style: AtsStyle, f: number, o: { main: boolean; drawnExtent: boolean; blink: boolean; blinkSlow: boolean }): number {
  if (style === 'cbtc') {
    if (f & SEC.OCC) return f & SEC.COMM ? C.occupied : C.cbtcAxleOcc;
    if (f & SEC.PRESET) return C.cbtcPreset;
    if (f & SEC.LOCK && f & SEC.CLAIM) return f & SEC.GUIDE ? C.routeGuide : C.routeSet;
    return C.cbtcFree;
  }
  if (f & SEC.DIST) return o.blink ? C.disturbed : 0x6a1a1a;
  if (f & SEC.PRESET) return o.blinkSlow ? C.preset : 0x6a5a00;
  if (f & SEC.OCC && (!(f & SEC.COMM) || !o.drawnExtent)) return C.occupied;
  return o.main ? C.trackFree : C.trackFreeSide;
}

/** The switch positions a link needs to be on the way: a link that is the normal or reverse
 * leg at a switch node is passable only with that switch lying that way (the toe always is). */
export function switchLegNeed(topo: Topology, lid: number): { sw: number; pos: 'N' | 'R' }[] {
  const l = topo.links[lid], need: { sw: number; pos: 'N' | 'R' }[] = [];
  for (const nid of [l.a, l.b]) {
    const n = topo.nodes[nid];
    if (n.kind !== 'switch') continue;
    if (n.normal === lid) need.push({ sw: n.sw!, pos: 'N' });
    else if (n.reverse === lid) need.push({ sw: n.sw!, pos: 'R' });
  }
  return need;
}

/** A leg is on the way when its switch lies its way; a moving switch keeps both legs. */
export function legOnWay(flags: number, pos: 'N' | 'R'): boolean {
  return (flags & SW.MOVING) !== 0 || (flags & SW.R ? 'R' : 'N') === pos;
}

export const FONT_CN = '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", "Source Han Sans SC", "Hiragino Sans GB", "WenQuanYi Micro Hei", sans-serif';
export const FONT_MONO = '"JetBrains Mono", "Consolas", "Menlo", monospace';

export const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

export const DESIGN_W = 3840;
export const DESIGN_H = 2160;

export function fmtTime(t: number, sec = true): string {
  const s = Math.floor(((t % 86400) + 86400) % 86400);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return sec ? `${pad(h)}:${pad(m)}:${pad(ss)}` : `${pad(h)}:${pad(m)}`;
}
export const pad = (n: number) => String(n).padStart(2, '0');

export function fmtDelay(d: number): string {
  const a = Math.abs(Math.round(d));
  const m = Math.floor(a / 60);
  const s = a % 60;
  return `${d < 0 ? '早' : '晚'}${m}'${pad(s)}"`;
}

/** delay → status colour (normal muted, abnormal salient, never red) */
export function delayColor(delay: number, inService = true): number {
  if (!inService) return C.nonService;
  if (delay > 300) return C.late;
  if (delay > 120) return C.slightLate;
  if (delay < -60) return C.early;
  return C.onTime;
}

/** load factor (0..1.3) → colour */
export function loadColor(f: number): number {
  if (f > 1.0) return C.crowdHigh;
  if (f > 0.8) return C.crowdMid;
  return C.crowdLow;
}
