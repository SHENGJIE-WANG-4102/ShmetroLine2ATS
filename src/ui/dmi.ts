/**
 * Cab driver display (DMI) of a followed train, drawn after the Casco DMI
 * fitted to Shanghai Line 2 (02A05) cabs: navy screen, next station / terminus
 * and train number across the top, 0–120 km/h dial with the permitted
 * speed in red on the rim, mode-level and door mode on the right, the
 * available-mode row and stopping-window hexagon under the dial, date / time
 * and the message log at the bottom. Elements that could not be read from the
 * reference photos are listed in the README (DMI section).
 *
 * The master controller (牵引/制动手柄) for manual CM / RM driving sits below it.
 */
import { h } from './dom';
import type { DmiData, TrainSnap } from '../sim/model';
import { PERF } from '../sim/dynamics';
import { FONT_CN, fmtTime } from './theme';
import { LINE } from '../data/current';
import { formatDrivingMode } from './drivingMode';
import { drawStatusGrid, statusGridAlarmAt } from './dmiStatusGrid';
import { drawTeal, tealAlarmAt } from './dmiTeal';
import { drawAlstomBlue, alstomAlarmAt } from './dmiAlstomBlue';
import { drawCascoGrey, cascoGreyAlarmAt } from './dmiCascoGrey';
import { startCue, departureCue, atoLampState } from './departCue';

const STYLES = {
  navyDial: { brand: 'CASCO', draw: null, alarmAt: null },
  statusGrid: { brand: '', draw: drawStatusGrid, alarmAt: statusGridAlarmAt },
  tealPanel: { brand: '', draw: drawTeal, alarmAt: tealAlarmAt },
  alstomBlue: { brand: 'ALSTOM', draw: drawAlstomBlue, alarmAt: alstomAlarmAt },
  cascoGrey: { brand: 'CASCO', draw: drawCascoGrey, alarmAt: cascoGreyAlarmAt },
} as const;
const STYLE = STYLES[LINE.ui.dmiStyle ?? 'navyDial'];

/** seconds of warning before the permitted speed starts to fall below the present speed */

/** Pure snapshot advisory; hidden outside CM, including old replay snapshots. */
export function recommendedSpeed(t: TrainSnap): number | null {
  return t.manual && t.mode === 'CM' && Number.isFinite(t.vRecommended)
    ? Math.max(0, Math.min(t.vPermit, t.vRecommended!)) * 3.6 : null;
}

const W = 760;
const H = 640;
/** dial range and sweep: 0–120 km/h over 270°, 60 at 12 o'clock (Line 2 photo 2026-10-21, rectified) */
const VMAX = 120;
const SWEEP = (270 * Math.PI) / 180;
const LATIN = 'Arial, "Helvetica Neue", Helvetica, "Liberation Sans", sans-serif';
const FONT = `${LATIN}, ${FONT_CN}`;

/** colours sampled from the clear Casco reference photo */
const C = {
  bg: '#161d49',
  logBg: '#19203d',
  logBorder: '#56618a',
  blue: '#108ce4',
  white: '#ffffff',
  green: '#18e713',
  hexGreen: '#2ccd3b',
  red: '#d93d4c',
  yellow: '#f0e000',
  hl: '#cdf2f1',
  hlText: '#13204a',
  btn: '#e2edf5',
  scroll: '#b7c0c8',
  scrollArrow: '#7a8592',
  dim: '#5d688f',
};

export const NOTCHES: { v: number; label: string; cls: string }[] = [
  { v: 4, label: 'P4', cls: 't' }, { v: 3, label: 'P3', cls: 't' }, { v: 2, label: 'P2', cls: 't' }, { v: 1, label: 'P1', cls: 't' },
  { v: 0, label: 'N', cls: '' },
  { v: -1, label: 'B1', cls: 'b' }, { v: -2, label: 'B2', cls: 'b' }, { v: -3, label: 'B3', cls: 'b' }, { v: -4, label: 'B4', cls: 'b' },
  { v: -5, label: 'B5', cls: 'b' }, { v: -6, label: 'B6', cls: 'b' }, { v: -7, label: 'B7', cls: 'b' }, { v: -8, label: '紧急', cls: 'eb' },
];

/** on-screen wording */

// geometry measured on the rectified Line 2 photo (reference/dmi/IMG_20261021_202807)
const CX = 266;
const CY = 282;
const R = 172;
const LOG = { x: 30, y: 503, w: 424, row: 34, rows: 3 };
const BTN_UP = { x: 461, y: 503, w: 40, h: 40 };
const BTN_DN = { x: 461, y: 553, w: 40, h: 40 };

export class Dmi {
  el: HTMLElement;
  canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private res = 1;
  lever: HTMLElement;
  private notchEls: HTMLElement[] = [];
  onNotch: (n: number) => void = () => undefined;
  onAck: (message: string, at: number) => void = () => undefined;
  /** the cab's ATO start button (lamp) was pressed: both F and G */
  onAto: () => void = () => undefined;
  /** 用户（2026-11-16）：ATO 启动按钮兼指示灯在司机台上（不在 DMI 屏里）：出发授权后绿灯闪，
   * F+G 按下后常亮、列车起动；玩家接管 ATO 驾驶时显示 */
  private atoBtn: HTMLElement;
  /** selected log row (index into the newest-first log) and first visible row */
  private sel = 0;
  private top = 0;
  private newestKey = '';
  private last: { t: TrainSnap; d: DmiData | null; now: number } | null = null;

  constructor(resolution: () => number) {
    this.canvas = h('canvas', { class: 'dmi' }) as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;
    this.canvas.addEventListener('click', (e) => this.click(e));
    this.lever = h('div', { class: 'lever', title: '牵引/制动手柄：Z/↑ 加牵引 · Q/↓ 加制动 · S 中立位 · E 紧急制动' });
    for (const n of NOTCHES) {
      const e = h('div', { class: `notch ${n.cls}`, onclick: () => this.onNotch(n.v) }, n.label);
      this.notchEls.push(e);
      this.lever.append(e);
    }
    this.lever.addEventListener('wheel', (e) => {
      e.preventDefault();
      const cur = NOTCHES.findIndex((n) => n.v === this.curNotch);
      const next = Math.max(0, Math.min(NOTCHES.length - 1, cur + (e.deltaY > 0 ? 1 : -1)));
      this.onNotch(NOTCHES[next].v);
    }, { passive: false });
    // bezel with the maker's name above the screen, as on the cab photo
    const bezel = h('div', { class: 'dmi-bezel' }, h('div', { class: 'dmi-brand' }, STYLE.brand), this.canvas);
    this.atoBtn = h('button', { class: 'ato-btn off', title: 'ATO 启动按钮（F+G）', onclick: () => this.onAto() }, 'ATO');
    this.atoBtn.style.display = 'none';
    this.el = h('div', { class: 'dmi-wrap' }, bezel, this.lever, this.atoBtn);
    this.setResolution(resolution());
  }

  private curNotch = 0;

  setResolution(r: number) {
    this.res = Math.max(1, r);
    this.canvas.width = Math.round(W * this.res);
    this.canvas.height = Math.round(H * this.res);
    if (this.last) this.draw(this.last.t, this.last.d, this.last.now);
  }

  showLever(on: boolean) {
    this.lever.style.display = on ? 'flex' : 'none';
  }

  /** a different train: start the log at its newest entry */
  reset() {
    this.sel = 0;
    this.top = 0;
    this.newestKey = '';
    this.last = null;
  }

  private click(e: MouseEvent) {
    const r = this.canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) * W) / r.width;
    const y = ((e.clientY - r.top) * H) / r.height;
    if (STYLE.alarmAt) {
      const alarm = this.last?.d && STYLE.alarmAt(this.last.d, x, y);
      if (alarm) this.onAck(alarm.m, alarm.t);
      // 仅带 alarmAt 的样式也要在点击后立即重绘：翻页键与选中的日志行不能等到下一帧
      if (this.last) this.draw(this.last.t, this.last.d, this.last.now);
      return;
    }
    const inside = (b: { x: number; y: number; w: number; h: number }) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
    const n = this.last?.d?.log.length ?? 0;
    if (inside(BTN_UP)) this.select(this.sel - 1, n);
    else if (inside(BTN_DN)) this.select(this.sel + 1, n);
    else if (x >= LOG.x && x <= LOG.x + LOG.w && y >= LOG.y && y <= LOG.y + LOG.row * LOG.rows) this.select(this.top + Math.floor((y - LOG.y) / LOG.row), n);
    else return;
    if (this.last) this.draw(this.last.t, this.last.d, this.last.now);
  }

  private select(i: number, n: number) {
    this.sel = Math.max(0, Math.min(Math.max(0, n - 1), i));
    if (this.sel < this.top) this.top = this.sel;
    if (this.sel >= this.top + LOG.rows) this.top = this.sel - LOG.rows + 1;
  }

  draw(t: TrainSnap, d: DmiData | null, now: number) {
    this.last = { t, d, now };
    this.atoBtn.style.display = t.atoDriver ? '' : 'none';
    this.atoBtn.className = `ato-btn ${atoLampState(t, d, now)}`;
    const c = this.ctx;
    c.setTransform(this.res, 0, 0, this.res, 0, 0);
    if (STYLE.draw) {
      STYLE.draw(c, t, d, now);
      this.curNotch = t.notch;
      this.notchEls.forEach((e, i) => e.classList.toggle('on', t.manual && NOTCHES[i].v === t.notch));
      return;
    }
    c.fillStyle = C.bg;
    c.fillRect(0, 0, W, H);
    c.textBaseline = 'alphabetic';
    const v = t.v * 3.6;
    const vp = Math.max(0, Math.min(VMAX, t.vPermit * 3.6));
    const eb = t.eb;
    const over = !eb && v > vp + 0.5;
    // 卡斯柯官方视频：超速紧急制动时整个表盘红白交替闪烁（停稳后到缓解前一直闪），按墙钟 1 Hz，倍速下也看得清
    const flashRed = eb && t.ebCause === 'overspeed' && Math.floor(performance.now() / 500) % 2 === 0;

    this.topBar(c, t, d, now);
    this.dial(c, v, vp, over || eb && t.ebCause === 'overspeed', flashRed, t);
    this.rightColumn(c, t, d, eb, now);
    this.statusRow(c, t, d, now);
    this.bottom(c, d, now);

    this.curNotch = t.notch;
    this.notchEls.forEach((e, i) => e.classList.toggle('on', t.manual && NOTCHES[i].v === t.notch));
  }

  // ------------------------------------------------------------ top bar

  private topBar(c: CanvasRenderingContext2D, t: TrainSnap, d: DmiData | null, now: number) {
    const field = (x: number, label: string, value: string, maxW: number) => {
      c.textAlign = 'center';
      c.fillStyle = C.white;
      c.font = `17px ${FONT}`;
      c.fillText(label, x, 30);
      c.font = `19px ${FONT}`;
      c.fillText(value, x, 60, maxW);
    };
    field(164, '下一站', d?.next ?? '—', 156);
    field(318, '终点站', d?.dest ?? t.dest ?? '—', 148);
    c.textAlign = 'center';
    c.fillStyle = C.white;
    // 用户实拍（2026-11-02）：扣车、折返（直到发车站台门锁闭，用户决定）显示 HOLD；否则门开好以后同一位置显示「站停时间」，
    // 倒计时到 DEP（取整秒向下）。进站、开门过程中和区间运行都不显示。
    if (t.hold || !!d?.departureBoard?.held || !!d?.turnHold) {
      c.font = `bold 20px ${FONT}`;
      c.fillText('HOLD', 456, 50);
    } else if (d?.doorsDone && d.dep >= 0) {
      field(456, '站停时间', String(Math.max(0, Math.floor(d.dep - now))), 110);
      c.textAlign = 'center';
    }
    c.font = `bold 23px ${FONT}`;
    c.fillText(d?.trainNo ?? '', 556, 40);
    c.font = `22px ${FONT}`;
    c.fillText(t.svc.replace(/^0+(?=\d)/, ''), 644, 40);
    c.fillStyle = '#b7bdc7';
    c.fillRect(686, 8, 64, 47);
    c.fillStyle = C.hlText;
    c.fillText('C000', 718, 40);
    button(c, 636, 68, 114, 54);
    c.fillStyle = C.hlText;
    c.fillText('菜单', 693, 103);
    c.fillStyle = C.white;
    c.font = `20px ${FONT}`;
    c.fillText('DEP', 563, 86);
    c.font = `bold 22px ${FONT}`;
    // 用户实拍：DEP 也是门开好以后才出现，动车后清空
    c.fillText(d?.doorsDone && d.dep >= 0 ? fmtTime(d.dep) : '', 563, 113);
  }

  // ------------------------------------------------------------ speedometer

  /** overspeed: needle and hub red; flashRed: the whole dial drawn red (one phase of the overspeed-EB flash) */
  private dial(c: CanvasRenderingContext2D, v: number, vp: number, overspeed: boolean, flashRed: boolean, t: TrainSnap) {
    const ink = flashRed ? C.red : C.white;
    const ang = (s: number) => -Math.PI / 2 - SWEEP / 2 + (Math.max(0, Math.min(VMAX, s)) / VMAX) * SWEEP;
    const pt = (a: number, r: number): [number, number] => [CX + Math.cos(a) * r, CY + Math.sin(a) * r];
    // rim ring
    c.strokeStyle = ink;
    c.lineWidth = 2;
    c.beginPath(); c.arc(CX, CY, R, ang(0), ang(VMAX)); c.stroke();
    // ticks: every 2 km/h, longer every 10, labelled every 20
    for (let s = 0; s <= VMAX; s += 2) {
      const a = ang(s);
      const long = s % 10 === 0;
      const [x1, y1] = pt(a, R);
      const [x2, y2] = pt(a, R - (s % 20 === 0 ? 20 : long ? 16 : 9));
      c.lineWidth = long ? 4 : 2;
      c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
    }
    c.fillStyle = ink;
    c.font = `bold 24px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let s = 0; s <= VMAX; s += 20) {
      const [x, y] = pt(ang(s), R - 42);
      c.fillText(String(s), x, y + 1);
    }
    const marker = (speed: number, colour: string) => {
      const a = ang(speed);
      const [tx, ty] = pt(a, R + 4);
      const [b1x, b1y] = pt(a - 0.07, R + 24);
      const [b2x, b2y] = pt(a + 0.07, R + 24);
      c.fillStyle = colour;
      c.beginPath(); c.moveTo(tx, ty); c.lineTo(b1x, b1y); c.lineTo(b2x, b2y); c.closePath(); c.fill();
    };
    // CM advisory follows the Line 14 cab (user photo 2025-09-05): yellow = recommended,
    // green = maximum (permitted), red = EB intervention with the red arc beyond it.
    const recommendation = recommendedSpeed(t);
    // permitted speed: only the red marker on the rim, no arc and no text (卡斯柯官方视频，用户 2026-12-05)
    // 【假设】no marker while standing without authority: the standing DTO photo (HOLD) shows none
    if (t.phase !== 'failed' && !(v < 0.5 && vp < 1)) {
      const red = recommendation !== null ? Math.min(VMAX, vp + PERF.atpTolerance * 3.6) : vp;
      marker(red, C.red);
      if (recommendation !== null) marker(vp, C.green);
    }
    // the recommended speed (CM)
    if (recommendation !== null) marker(recommendation, C.yellow);
    // needle: tapered white pointer from the hub
    const na = ang(v);
    const [nx, ny] = pt(na, R - 24);
    const [l1x, l1y] = pt(na - Math.PI / 2, 6);
    const [l2x, l2y] = pt(na + Math.PI / 2, 6);
    // 卡斯柯官方视频：超速时指针、表心圈和数字变红
    const hub = overspeed ? C.red : ink;
    c.fillStyle = hub;
    c.beginPath(); c.moveTo(l1x, l1y); c.lineTo(nx, ny); c.lineTo(l2x, l2y); c.closePath(); c.fill();
    // hub with the digital speed
    c.fillStyle = C.bg;
    c.beginPath(); c.arc(CX, CY, 32, 0, Math.PI * 2); c.fill();
    c.strokeStyle = hub;
    c.lineWidth = 3;
    c.beginPath(); c.arc(CX, CY, 32, 0, Math.PI * 2); c.stroke();
    c.fillStyle = hub;
    c.font = `bold 28px ${FONT}`;
    c.fillText(String(Math.round(v)), CX, CY + 1);
    c.fillStyle = ink;
    c.font = `bold 20px ${FONT}`;
    c.fillText('km/h', CX, CY + 118);
    c.textBaseline = 'alphabetic';
  }

  // ------------------------------------------------------------ right column

  private rightColumn(c: CanvasRenderingContext2D, t: TrainSnap, d: DmiData | null, eb: boolean, now: number) {
    // mode and level
    c.fillStyle = C.white;
    c.font = `bold 44px ${FONT}`;
    c.textAlign = 'left';
    c.textAlign = 'center';
    c.fillText(formatDrivingMode(t.mode), 560, 182);
    c.fillText(t.level, 690, 182);
    c.textAlign = 'left';
    // 用户决定（2026-10-22）：显示距模型停车点的距离；非实机含义断言。
    c.strokeStyle = C.white;
    c.lineWidth = 2;
    c.strokeRect(513, 238, 95, 12);
    c.font = `17px ${FONT}`;
    c.textAlign = 'center';
    // 用户实拍（2026-11-02）：横条下的数用来对标，停准时如 -0.04m（到停车点的带符号距离）
    const err = d?.stopErr;
    c.fillText(err != null ? `${err.toFixed(2)}m` : Number.isFinite(t.stopDist) && t.stopDist >= 0 ? `${Math.round(t.stopDist)}m` : '--m', 560, 270, 95);
    c.textAlign = 'left';
    const state = eb ? 'eb' : t.a > 0.05 ? 'traction' : t.a < -0.12 && t.v > 0.05 ? 'brake' : 'coast';
    // 用户实拍（2026-11-02）：车头图标只在列车静止时显示，动车后消失
    if (t.v < 0.05) trainFront(c, 656, 214, state);
    // 用户（2026-11-07，D188）：DTO、ATO、ATPM(CM) 都在允许动车时显示起步箭头（departCue.ts）；
    // AM 等司机按 ATO 启动也算（与驾驶台 ATO 灯同一判据）
    if (t.v < 0.05 && departureCue(t, d, now)) startArrow(c, 693, 290);
    // Two distinct symbols: train doors always above AA; PSD only on a platform.
    // 用户确认：photograph shows OPEN leaves; closed leaves meet.
    // Train doors are white, PSD yellow in the reference.
    // Fault, isolation and lock-confirmation colours remain【假设】.
    const td = d?.trainDoor ?? (t.doors || t.doorSide ? 'open' : 'closed');
    const tc = td === 'fault' ? C.red : td === 'isolated' ? '#ff9a2a' : C.white;
    // closeDoors clears the open bit when closing STARTS. The symbol must
    // remain separated until the physical close/lock confirmation completes.
    // 用户实拍（2026-11-02）：关门时两扇门里各一个向中间的箭头，开门时向外
    const doorOpen = td === 'open' || td === 'closing' || td === 'opening' || t.doors || !!t.doorSide;
    const moving = td === 'closing' || td === 'opening';
    (doorOpen ? [518, 567] : [523, 555]).forEach((x, i) => doorLeaf(c, x, 285, 34, 52, tc, false,
      !moving ? undefined : (i === 0) === (td === 'closing') ? 1 : -1));
    if (td === 'fault' || td === 'isolated') {
      c.strokeStyle = tc; c.lineWidth = 3;
      c.beginPath(); c.moveTo(516, 339); c.lineTo(603, 283);
      if (td === 'fault') { c.moveTo(516, 283); c.lineTo(603, 339); }
      c.stroke();
    }
    const psd = d?.psd ?? 'none';
    // door mode (no bar on the photo): AA 自动开自动关 under DTO; AM 自动开人工关（半自动）under
    // ATO (AM); MM 人工开关 under CM (ATPM), RM and otherwise (用户 2026-12-03)
    c.fillStyle = C.white;
    c.font = `bold 42px ${FONT}`;
    c.fillText(t.mode === 'DTO' ? 'AA' : t.mode === 'AM' ? 'AM' : 'MM', 527, 400);
    const pc = psd === 'fault' ? C.red : psd === 'bypass' ? '#ff9a2a' : C.yellow;
    // 用户实拍（2026-11-02）：站台门图标在车门开好以后才出现，关门锁闭后消失；故障、旁路照常显示
    for (const x of psd === 'fault' || psd === 'bypass' ? [669, 691] : (psd === 'open' || psd === 'closing') && d?.doorsDone ? [663, 697] : []) {
      c.strokeStyle = pc;
      c.lineWidth = 3;
      c.strokeRect(x, 358, 22, 52);
      c.fillStyle = pc;
      c.fillRect(x + 6, 364, 10, 40);
    }
    if (psd === 'fault' || psd === 'bypass') {
      c.strokeStyle = pc; c.lineWidth = 3; c.beginPath();
      c.moveTo(659, 412); c.lineTo(723, 356);
      if (psd === 'fault') { c.moveTo(659, 356); c.lineTo(723, 412); }
      c.stroke();
    }
    // door enable (CM: the ATP enables the platform side of a train stopped at
    // its mark; RM has none) — a green arrow on that side of the door icon
    if (t.manual && t.mode === 'CM') for (const side of ['L', 'R'] as const) {
      if (!t.doorEnable?.[side]) continue;
      const left = side === 'L';
      const ax = left ? 504 : 615;
      c.fillStyle = C.green;
      c.beginPath();
      c.moveTo(ax + (left ? -12 : 12), 311); c.lineTo(ax, 297); c.lineTo(ax, 325); c.closePath(); c.fill();
    }
    // 卡斯柯官方视频：TBTC 下（无车地无线）和通信中断时，门控模式下方是叉掉的 RAD 框【假设】触发条件
    if (t.level === 'TBTC' || !t.comm) radioLost(c, 523, 422);
    // 卡斯柯官方视频：紧急制动时右下是红色手掌（取代 D187 的「紧急制动」文字）
    if (eb) palm(c, 692, 462, C.red);
  }

  // ------------------------------------------------------------ row under the dial

  private statusRow(c: CanvasRenderingContext2D, t: TrainSnap, d: DmiData | null, now: number) {
    const y = 460;
    // 用户实拍（2026-11-02）：起步前 B 变 M，比黄箭头晚 0.5～1 s（用户）；制动、静止为 B。
    // 卡斯柯官方视频：区间运行中的车（1车 34 km/h、3车 51 km/h）是空圈，按惰行处理【假设】
    const motor = startCue(d, now, 1.25) || t.a > 0.05;
    const coast = !motor && t.v > 0.05 && t.a >= -0.12;
    wheel(c, 62, y, motor ? 'M' : coast ? '' : 'B');
    c.fillStyle = C.white;
    c.font = `bold 26px ${FONT}`;
    c.textAlign = 'left';
    const level = d?.avail.level ?? t.level;
    c.fillText(LINE.ui.dmiModeLabel?.[level] ?? `${formatDrivingMode(d?.avail.mode ?? t.mode)}-${level}`, 125, y + 10);
    // train / door status: green = doors closed and locked, yellow = open, red = train fault
    hexagon(c, 478, y, d?.stopWin ?? 'none');
  }

  // ------------------------------------------------------------ bottom: date / time, message log, target

  private bottom(c: CanvasRenderingContext2D, d: DmiData | null, now: number) {
    c.fillStyle = C.white;
    c.textAlign = 'left';
    c.font = `bold 22px ${FONT}`;
    c.textAlign = 'center';
    c.fillText(d?.date ?? '', 180, 630);
    c.fillText(fmtTime(now), 418, 630);
    c.textAlign = 'right';
    c.font = `20px ${FONT}`;
    c.fillText('版本：1.0.0', 736, 628);
    c.textAlign = 'left';
    // log
    const log = d?.log ?? [];
    const key = log.length ? `${log[0].t}|${log[0].m}` : '';
    if (key !== this.newestKey) {
      if (this.newestKey && this.sel > 0) this.select(this.sel + 1, log.length);
      this.newestKey = key;
    }
    this.select(this.sel, log.length);
    c.fillStyle = C.logBg;
    c.fillRect(LOG.x, LOG.y, LOG.w, LOG.row * LOG.rows);
    c.strokeStyle = C.logBorder;
    c.lineWidth = 1;
    c.strokeRect(LOG.x + 0.5, LOG.y + 0.5, LOG.w - 1, LOG.row * LOG.rows - 1);
    c.font = `20px ${FONT}`;
    for (let i = 0; i < LOG.rows; i++) {
      const e = log[this.top + i];
      if (!e) break;
      const ry = LOG.y + i * LOG.row;
      const selected = this.top + i === this.sel;
      if (selected) { c.fillStyle = C.hl; c.fillRect(LOG.x + 2, ry + 2, LOG.w - 4, LOG.row - 2); }
      c.fillStyle = selected ? C.hlText : e.k === 'alarm' ? '#ff8a8a' : e.k === 'warn' ? '#ffe36a' : C.white;
      c.fillText(`${fmtTime(e.t, false)} ${e.m}`, LOG.x + 6, ry + 21, LOG.w - 12);
    }
    scrollButton(c, BTN_UP, true, this.sel > 0);
    scrollButton(c, BTN_DN, false, this.sel < log.length - 1);

  }
}

// ---------------------------------------------------------------- icons

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, hh: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + hh, r);
  c.arcTo(x + w, y + hh, x, y + hh, r);
  c.arcTo(x, y + hh, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function button(c: CanvasRenderingContext2D, x: number, y: number, w: number, hh: number) {
  c.fillStyle = C.btn;
  roundRect(c, x, y, w, hh, 3);
  c.fill();
}

function scrollButton(c: CanvasRenderingContext2D, b: { x: number; y: number; w: number; h: number }, up: boolean, active: boolean) {
  c.fillStyle = C.scroll;
  roundRect(c, b.x, b.y, b.w, b.h, 3);
  c.fill();
  c.fillStyle = active ? C.scrollArrow : '#a2abb4';
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const s = up ? -1 : 1;
  c.beginPath();
  c.moveTo(cx, cy + s * 12);
  c.lineTo(cx - 13, cy - s * 2);
  c.lineTo(cx - 5, cy - s * 2);
  c.lineTo(cx - 5, cy - s * 13);
  c.lineTo(cx + 5, cy - s * 13);
  c.lineTo(cx + 5, cy - s * 2);
  c.lineTo(cx + 13, cy - s * 2);
  c.closePath();
  c.fill();
}

/** wheel / axle status: scalloped ring with a letter (Line 2 photos) on an axle line (Casco) */

function wheel(c: CanvasRenderingContext2D, x: number, y: number, glyph: 'B' | 'M' | '') {
  // brake-disc symbol measured on the Line 2 cab photo (2026-10-21, 20:28): an upright oval with the
  // letter, square brackets about two thirds its height standing clear of it with their flanges running
  // under it, and a short block out from the middle of each bracket
  c.strokeStyle = C.white;
  c.fillStyle = C.white;
  c.lineCap = 'butt';
  c.lineWidth = 4.5;
  for (const s of [-1, 1]) {
    const bx = x + s * 25;
    c.beginPath();
    c.moveTo(x + s * 16, y - 15); c.lineTo(bx, y - 15); c.lineTo(bx, y + 15); c.lineTo(x + s * 16, y + 15);
    c.stroke();
    c.fillRect(s < 0 ? x - 33 : x + 27, y - 4, 6, 8);
  }
  c.fillStyle = C.bg;
  c.beginPath(); c.ellipse(x, y, 18, 22, 0, 0, Math.PI * 2); c.fill();
  c.lineWidth = 4.5;
  c.stroke();
  // B standing / braking, M from the start (user photos 2026-11-02), empty while coasting
  c.fillStyle = C.white;
  c.font = `600 30px ${LATIN}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(glyph, x, y + 2);
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
}

/** radio-link symbol crossed out: a box with RAD and both diagonals (Casco video, TBTC) */
function radioLost(c: CanvasRenderingContext2D, x: number, y: number) {
  const col = '#ec6a3c';
  c.strokeStyle = col;
  c.fillStyle = col;
  c.lineWidth = 3;
  c.strokeRect(x, y, 66, 46);
  c.font = `bold 22px ${LATIN}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('RAD', x + 33, y + 24);
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  c.lineWidth = 2;
  c.beginPath(); c.moveTo(x, y); c.lineTo(x + 66, y + 46); c.moveTo(x + 66, y); c.lineTo(x, y + 46); c.stroke();
}

/** open right palm, fingers up (Casco video): drawn while the EB holds */
function palm(c: CanvasRenderingContext2D, x: number, y: number, col: string) {
  c.fillStyle = col;
  // palm
  roundRect(c, x - 16, y - 6, 32, 30, 9);
  c.fill();
  // four fingers, the middle ones longest, and the thumb out to the left
  for (const [dx, len] of [[-12, 22], [-4, 28], [4, 27], [12, 20]] as const) {
    roundRect(c, x + dx - 3.5, y - 6 - len, 7, len + 8, 3.5);
    c.fill();
  }
  c.save();
  c.translate(x - 15, y + 8);
  c.rotate(-0.75);
  roundRect(c, -4, -18, 8, 22, 4);
  c.fill();
  c.restore();
}

/** cab front in profile with the traction / brake arrow (right column) */
function trainFront(c: CanvasRenderingContext2D, x: number, y: number, state: 'traction' | 'brake' | 'coast' | 'eb') {
  // outline cab in side view (photo 2026-10-21): flat roof, rounded nose to the right,
  // a split window and a door window, standing on a floor line
  const col = state === 'eb' ? C.red : C.white;
  c.strokeStyle = col;
  c.fillStyle = col;
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(x + 4, y + 40);
  c.lineTo(x + 4, y + 2);
  c.lineTo(x + 40, y + 2);
  c.quadraticCurveTo(x + 66, y + 4, x + 70, y + 40);
  c.stroke();
  c.beginPath(); c.moveTo(x - 4, y + 42); c.lineTo(x + 74, y + 42); c.stroke();
  c.lineWidth = 2;
  c.strokeRect(x + 10, y + 10, 16, 26);
  c.fillRect(x + 12, y + 12, 12, 10);
  c.beginPath();
  c.moveTo(x + 30, y + 36); c.lineTo(x + 30, y + 10); c.lineTo(x + 44, y + 10);
  c.quadraticCurveTo(x + 58, y + 12, x + 60, y + 24); c.lineTo(x + 30, y + 24);
  c.stroke();
  // 【假设】the triangle under the nose (white upward on the standing photo) shows
  // traction green, braking yellow, EB red, otherwise white
  c.fillStyle = state === 'traction' ? C.green : state === 'brake' ? C.yellow : state === 'eb' ? C.red : C.white;
  const ax = x + 62;
  const ay = y + 46;
  c.beginPath();
  if (state === 'brake' || state === 'eb') { c.moveTo(ax, ay + 12); c.lineTo(ax - 13, ay); c.lineTo(ax + 13, ay); }
  else { c.moveTo(ax, ay); c.lineTo(ax - 13, ay + 12); c.lineTo(ax + 13, ay + 12); }
  c.closePath();
  c.fill();
}

/** a door leaf: outline with a glazed upper half, or an arrow (+1 right, -1 left) while moving */
function doorLeaf(c: CanvasRenderingContext2D, x: number, y: number, w: number, hh: number, col: string, open: boolean, arrow?: 1 | -1) {
  c.strokeStyle = col;
  c.lineWidth = 3;
  roundRect(c, x, y, w, hh, 3);
  c.stroke();
  c.fillStyle = col;
  if (arrow) {
    const cx = x + w / 2, cy = y + hh / 3, tip = cx + arrow * 11;
    c.beginPath(); c.moveTo(cx - arrow * 11, cy); c.lineTo(tip - arrow * 4, cy); c.stroke();
    c.beginPath(); c.moveTo(tip, cy); c.lineTo(tip - arrow * 9, cy - 7); c.lineTo(tip - arrow * 9, cy + 7); c.closePath(); c.fill();
  } else if (open) c.fillRect(x + 5, y + 5, w - 10, hh - 10);
  else c.fillRect(x + 6, y + 6, w - 12, hh / 2 - 8);
}

/** yellow start arrow under the cab front: about 2 s before the automatic start (startCue) */
function startArrow(c: CanvasRenderingContext2D, x: number, y: number) {
  // one outline: a flat head, a narrow neck, then a base flaring out wider than the head
  c.fillStyle = C.yellow;
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(x + 45, y + 20); c.lineTo(x + 24, y + 20); c.lineTo(x + 47, y + 62);
  c.lineTo(x - 47, y + 62); c.lineTo(x - 24, y + 20); c.lineTo(x - 45, y + 20);
  c.closePath();
  c.fill();
}

/** stopping-window hexagon (vertical): green bands show where the train is relative to the stopping point */
function hexagon(c: CanvasRenderingContext2D, x: number, y: number, win: DmiData['stopWin']) {
  const w = 17;
  const hh = 30;
  const path = () => {
    c.beginPath();
    c.moveTo(x, y - hh);
    c.lineTo(x + w, y - hh / 2);
    c.lineTo(x + w, y + hh / 2);
    c.lineTo(x, y + hh);
    c.lineTo(x - w, y + hh / 2);
    c.lineTo(x - w, y - hh / 2);
    c.closePath();
  };
  path();
  c.fillStyle = C.white;
  c.fill();
  c.save();
  path();
  c.clip();
  const band = (y0: number, y1: number, col: string) => { c.fillStyle = col; c.fillRect(x - w, y0, w * 2, y1 - y0); };
  if (win === 'ahead') { band(y - hh, y - hh / 2, C.hexGreen); band(y + hh / 2, y + hh, C.hexGreen); }
  else if (win === 'aligned') band(y - hh / 2 - 4, y + hh / 2 + 4, C.hexGreen);
  else if (win === 'short') band(y - hh, y - hh / 2, C.yellow);
  else if (win === 'over') band(y + hh / 2, y + hh, C.yellow);
  c.restore();
}
