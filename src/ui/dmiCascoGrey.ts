/** 15 号线卡斯柯 DMI，版面按 2026-12-10 司机室两张实拍重排，图标显示逻辑与 2 号线 CASCO 对齐：
 * 左上当前级别/模式，顶中 2 号线同款侧面车头（静止显示、动车消失）与站停倒计时（门开好显示、扣车/折返显 HOLD），
 * 右上发车指示（停站未满足打叉、满足 departureCue 亮黄箭头、动车隐藏）与中文门控模式；
 * 左侧 0–120 表盘（无外圈实线、5 km/h 一格、仅标 20–120、停站保留 0 刻度红标，支持超速/EB 变红）；
 * 右侧车门（门使能/开门侧门叶与三角翼亮黄、另一侧白，关门锁闭与运行全白并隐去三角翼）、
 * 屏蔽门（门开好后亮黄出现、关门锁闭后隐藏，故障红/旁路橙常显）、下一站/终点站、扣车/跳停、
 * 可用最高级别、定位/通信、换向器方向六边形（前位上绿、后位下绿、零位白）、静态正面车头与轮径校准；
 * 左下 3 行日志框 + 直角浅蓝翻页键（可循环翻页），右下直角亮度/音量合键与菜单。 */
import type { DmiData, DmiMsg, TrainSnap } from '../sim/model';
import { FONT_CN, fmtTime } from './theme';
import { departureCue } from './departCue';

const W = 760;
const H = 640;
const LATIN = 'Arial, "Helvetica Neue", Helvetica, "Liberation Sans", sans-serif';
const FONT = `${LATIN}, ${FONT_CN}`;
const CX = 194;
const CY = 254;
const R = 144;
const VMAX = 120;
const SWEEP = (270 * Math.PI) / 180;
const ATP_TOL = 5 / 3.6;

/** 底色按用户确认取纯 LCD/IPS 黑底，高对比度保证白天可读；日志框与按钮按实拍取亮色浅蓝。 */
const C = {
  top: '#12161e',
  mid: '#151a23',
  bottom: '#181e28',
  ink: '#eef7ff',
  cyan: '#b7dcf7',
  red: '#e0424c',
  yellow: '#f2e246',
  green: '#2ccd3b',
  orange: '#f29b38',
  logBg: '#171d29',
  logBorder: '#dbe9f6',
  logHl: '#cde6f7',
  logHlText: '#14233c',
  logAlarm: '#ff8a8a',
  logWarn: '#ffe36a',
  key: '#9ec9e6',
  keyBorder: '#d6ecfb',
  keyInk: '#17344d',
};

const LOG = { x: 34, y: 462, w: 356, row: 34, rows: 3 };
const BTN = { x: 404, y: 516, w: 54, h: 48 };
const KEYS = { x: 618, y: 472, w: 118, h: 58 };

const modeName = (mode: TrainSnap['mode']) => mode === 'DTO' ? 'FAM' : mode === 'AM' ? 'ATO' : mode === 'CM' ? 'ATP' : 'RM';
const doorModeName = (mode: TrainSnap['mode']) => mode === 'DTO' ? '自动' : mode === 'AM' ? '半自动' : '人工';

/** 15 号线日志翻页状态：点击下方翻页键时循环向下滚动。 */
let logTop = 0;
let newestKey = '';

function syncLogScroll(log: readonly DmiMsg[]) {
  const key = log.length ? `${log[0].t}|${log[0].m}` : '';
  if (key !== newestKey) {
    newestKey = key;
    logTop = 0;
  }
  const maxTop = Math.max(0, log.length - LOG.rows);
  if (logTop > maxTop) logTop = maxTop;
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function background(c: CanvasRenderingContext2D) {
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, C.top);
  g.addColorStop(.5, C.mid);
  g.addColorStop(1, C.bottom);
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
}

/** 2 号线 CASCO 同款侧面车头图标（dmi.ts:trainFront），按比例缩放后放在顶中。 */
function trainFront(c: CanvasRenderingContext2D, x: number, y: number, scale: number, state: 'traction' | 'brake' | 'coast' | 'eb') {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  const col = state === 'eb' ? C.red : C.ink;
  c.strokeStyle = col;
  c.fillStyle = col;
  c.lineWidth = 3.2;
  c.lineCap = 'butt';
  c.lineJoin = 'miter';
  c.beginPath();
  c.moveTo(4, 40);
  c.lineTo(4, 2);
  c.lineTo(40, 2);
  c.quadraticCurveTo(66, 4, 70, 40);
  c.stroke();
  c.beginPath(); c.moveTo(-4, 42); c.lineTo(74, 42); c.stroke();
  c.lineWidth = 2.2;
  c.strokeRect(10, 10, 16, 26);
  c.fillRect(12, 12, 12, 10);
  c.beginPath();
  c.moveTo(30, 36); c.lineTo(30, 10); c.lineTo(44, 10);
  c.quadraticCurveTo(58, 12, 60, 24); c.lineTo(30, 24);
  c.stroke();
  c.fillStyle = state === 'traction' ? C.green : state === 'brake' ? C.yellow : state === 'eb' ? C.red : C.ink;
  const ax = 62, ay = 46;
  c.beginPath();
  if (state === 'brake' || state === 'eb') { c.moveTo(ax, ay + 12); c.lineTo(ax - 13, ay); c.lineTo(ax + 13, ay); }
  else { c.moveTo(ax, ay); c.lineTo(ax - 13, ay + 12); c.lineTo(ax + 13, ay + 12); }
  c.closePath();
  c.fill();
  c.restore();
}

/** 换向器方向六边形（用户决定 2026-12-11）：前位上绿、后位下绿、零位两端白，中段保持实拍蓝身。 */
function reverserHexagon(c: CanvasRenderingContext2D, x: number, y: number, reverser: -1 | 0 | 1) {
  const w = 15;
  const hh = 26;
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
  c.fillStyle = C.ink;
  c.fill();
  c.save();
  path();
  c.clip();
  const band = (y0: number, y1: number, col: string) => { c.fillStyle = col; c.fillRect(x - w, y0, w * 2, y1 - y0); };
  band(y - hh / 2, y + hh / 2, '#5bb4e5');
  if (reverser === 1) band(y - hh, y - hh / 2, C.green);
  else if (reverser === -1) band(y + hh / 2, y + hh, C.green);
  c.restore();
  path();
  c.strokeStyle = C.ink;
  c.lineWidth = 1.5;
  c.stroke();
}

/** 2 号线 CASCO 同款紧急制动红手掌（dmi.ts:palm）。 */
function palm(c: CanvasRenderingContext2D, x: number, y: number, scale: number, col: string) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  c.fillStyle = col;
  roundRect(c, -16, -6, 32, 30, 9);
  c.fill();
  for (const [dx, len] of [[-12, 22], [-4, 28], [4, 27], [12, 20]] as const) {
    roundRect(c, dx - 3.5, -6 - len, 7, len + 8, 3.5);
    c.fill();
  }
  c.save();
  c.translate(-15, 8);
  c.rotate(-0.75);
  roundRect(c, -4, -18, 8, 22, 4);
  c.fill();
  c.restore();
  c.restore();
}

/** 正面地铁车头图标（实拍位于停准六边形右侧）：圆拱顶 + 方正车身 + 正面双窗/中门结构。 */
function trainHeadFront(c: CanvasRenderingContext2D, x: number, y: number) {
  c.strokeStyle = C.ink;
  c.fillStyle = C.ink;
  c.lineWidth = 2.6;
  c.lineJoin = 'round';
  // 车身外轮廓（拱顶 + 直身）
  c.beginPath();
  c.moveTo(x - 16, y + 20);
  c.lineTo(x - 16, y - 6);
  c.quadraticCurveTo(x - 16, y - 22, x, y - 22);
  c.quadraticCurveTo(x + 16, y - 22, x + 16, y - 6);
  c.lineTo(x + 16, y + 20);
  c.closePath();
  c.stroke();
  // 中央贯通前风挡/应急门竖框
  c.lineWidth = 2;
  c.strokeRect(x - 5, y - 13, 10, 27);
  // 左右侧前窗
  c.strokeRect(x - 12, y - 10, 5, 14);
  c.strokeRect(x + 7, y - 10, 5, 14);
  // 底部双车灯点
  c.fillRect(x - 12, y + 10, 4, 4);
  c.fillRect(x + 8, y + 10, 4, 4);
  c.lineJoin = 'miter';
}

/** 右上发车指示（用户确认）：可发车为亮黄上行箭头；不可发车为同款上行箭头上面打大叉。 */
function departureMark(c: CanvasRenderingContext2D, x: number, y: number, ready: boolean) {
  const arrow = (col: string) => {
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(x, y - 22);
    c.lineTo(x + 15, y - 5);
    c.lineTo(x + 6, y - 5);
    c.lineTo(x + 6, y + 20);
    c.lineTo(x - 6, y + 20);
    c.lineTo(x - 6, y - 5);
    c.lineTo(x - 15, y - 5);
    c.closePath();
    c.fill();
  };
  if (ready) {
    arrow(C.yellow);
    return;
  }
  arrow('#7b8fa6');
  c.strokeStyle = C.ink;
  c.lineWidth = 5.5;
  c.lineCap = 'butt';
  c.beginPath();
  c.moveTo(x - 19, y - 19); c.lineTo(x + 19, y + 19);
  c.moveTo(x + 19, y - 19); c.lineTo(x - 19, y + 19);
  c.stroke();
}

/** 2 号线同款门叶（dmi.ts:doorLeaf），关门上半实心玻璃、开门全亮填充、关门中带内向箭头。 */
function doorLeaf(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, col: string, open: boolean, arrow?: 1 | -1) {
  c.fillStyle = C.mid;
  roundRect(c, x, y, w, h, 2);
  c.fill();
  c.strokeStyle = col;
  c.lineWidth = 3;
  roundRect(c, x, y, w, h, 2);
  c.stroke();
  c.fillStyle = col;
  if (arrow) {
    const cx = x + w / 2, cy = y + h / 2, tip = cx + arrow * 8;
    c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(cx - arrow * 7, cy); c.lineTo(tip - arrow * 3, cy); c.stroke();
    c.beginPath(); c.moveTo(tip, cy); c.lineTo(tip - arrow * 7, cy - 6); c.lineTo(tip - arrow * 7, cy + 6); c.closePath(); c.fill();
  } else if (open) {
    c.fillRect(x + 5, y + 5, w - 10, h - 10);
  } else {
    c.fillRect(x + 5, y + 5, w - 10, h / 2 - 7);
  }
}

/** 实拍车门外侧大三角翼（贴紧门叶外沿，近乎与门叶等高，组成饱满六边形开门方向标）。 */
function doorWing(c: CanvasRenderingContext2D, edgeX: number, topY: number, h: number, dir: -1 | 1, col: string) {
  const inset = 5;
  const tipX = edgeX + dir * 15;
  c.fillStyle = col;
  c.beginPath();
  c.moveTo(edgeX, topY + inset);
  c.lineTo(tipX, topY + h / 2);
  c.lineTo(edgeX, topY + h - inset);
  c.closePath();
  c.fill();
}

/** 0–120 表盘（按 15 号线实拍）：无外圈实线环、5 km/h 一格、仅标 20–120、停站保留 0 刻度红标、超速/EB 变红。 */
function dial(c: CanvasRenderingContext2D, t: TrainSnap) {
  const v = Math.max(0, Math.min(VMAX, t.v * 3.6));
  const vp = Math.max(0, Math.min(VMAX, t.vPermit * 3.6));
  const eb = t.eb;
  const overspeed = (!eb && v > vp + 0.5) || (eb && t.ebCause === 'overspeed');
  const flashRed = eb && t.ebCause === 'overspeed' && Math.floor(performance.now() / 500) % 2 === 0;
  const tickCol = flashRed ? C.red : C.ink;

  const ang = (s: number) => -Math.PI / 2 - SWEEP / 2 + (Math.max(0, Math.min(VMAX, s)) / VMAX) * SWEEP;
  const pt = (a: number, r: number): [number, number] => [CX + Math.cos(a) * r, CY + Math.sin(a) * r];

  // 实拍：无外圈圆环，每 5 km/h 一格，每 10 km/h 长格
  c.strokeStyle = tickCol;
  c.lineCap = 'butt';
  for (let s = 0; s <= VMAX; s += 5) {
    const a = ang(s);
    const major = s % 10 === 0;
    const [x1, y1] = pt(a, R);
    const [x2, y2] = pt(a, R - (major ? 20 : 11));
    c.lineWidth = major ? 3.5 : 2;
    c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
  }
  // 实拍只标 20 / 40 / 60 / 80 / 100 / 120，不标 0（避免指针压字）
  c.fillStyle = tickCol;
  c.font = `bold 22px ${FONT}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (let s = 20; s <= VMAX; s += 20) {
    const [x, y] = pt(ang(s), R - 40);
    c.fillText(String(s), x, y + 1);
  }

  const marker = (speed: number, colour: string) => {
    const a = ang(speed);
    const [tx, ty] = pt(a, R + 3);
    const [b1x, b1y] = pt(a - 0.065, R + 21);
    const [b2x, b2y] = pt(a + 0.065, R + 21);
    c.fillStyle = colour;
    c.beginPath(); c.moveTo(tx, ty); c.lineTo(b1x, b1y); c.lineTo(b2x, b2y); c.closePath(); c.fill();
  };
  const recSpeed = t.vRecommended ?? NaN;
  const recommendation = t.manual && t.mode === 'CM' && Number.isFinite(recSpeed)
    ? Math.max(0, Math.min(t.vPermit, recSpeed)) * 3.6 : null;
  // 实拍停站 v=0 时仍保留 0 刻度外侧红三角；仅列车故障失效隐藏
  if (t.phase !== 'failed') {
    marker(recommendation !== null ? Math.min(VMAX, vp + ATP_TOL * 3.6) : vp, C.red);
    if (recommendation !== null) marker(vp, C.green);
  }
  if (recommendation !== null) marker(recommendation, C.yellow);

  // 指针与圆心（超速时变红）
  const hubCol = overspeed ? C.red : tickCol;
  const na = ang(v);
  const [nx, ny] = pt(na, R - 20);
  const [l1x, l1y] = pt(na - Math.PI / 2, 6);
  const [l2x, l2y] = pt(na + Math.PI / 2, 6);
  c.fillStyle = hubCol;
  c.beginPath(); c.moveTo(l1x, l1y); c.lineTo(nx, ny); c.lineTo(l2x, l2y); c.closePath(); c.fill();
  c.fillStyle = C.mid;
  c.beginPath(); c.arc(CX, CY, 30, 0, Math.PI * 2); c.fill();
  c.strokeStyle = hubCol;
  c.lineWidth = 3;
  c.beginPath(); c.arc(CX, CY, 30, 0, Math.PI * 2); c.stroke();
  c.fillStyle = hubCol;
  c.font = `bold 26px ${FONT}`;
  c.fillText(String(Math.round(v)), CX, CY + 1);
  c.fillStyle = tickCol;
  c.font = `bold 19px ${FONT}`;
  c.fillText('km/h', CX, CY + 66);
  c.textBaseline = 'alphabetic';
}

export function drawCascoGrey(c: CanvasRenderingContext2D, t: TrainSnap, d: DmiData | null, now: number) {
  background(c);
  c.textBaseline = 'alphabetic';
  c.textAlign = 'left';

  const mode = !t.comm ? 'RM' : modeName(t.mode);
  const doorMode = !t.comm ? 'RM' : t.mode;
  const avail = modeName(d?.avail.mode ?? t.mode);
  const availLevel = d?.avail.level ?? t.level;
  const eb = t.eb;

  // ---- 顶栏
  c.fillStyle = C.ink;
  c.font = `bold 34px ${FONT}`;
  c.fillText(t.level, 36, 68);
  c.fillText(mode, 196, 68);
  const frontState = eb ? 'eb' : t.a > 0.05 ? 'traction' : t.a < -0.12 && t.v > 0.05 ? 'brake' : 'coast';
  // 对齐 2 号线（dmi.ts）：侧面车头仅在静止时显示，动车后消失
  if (t.v < 0.05) trainFront(c, 332, 26, 0.78, frontState);

  // 顶中站停倒计时（对齐 2 号线：扣车/折返显 HOLD，门开好后显倒计时，进站/开门中/区间运行留空）
  c.textAlign = 'center';
  const held = t.hold || !!d?.stationHold || !!d?.turnHold || !!d?.departureBoard?.held;
  if (held) {
    c.fillStyle = C.yellow;
    c.font = `bold 30px ${FONT}`;
    c.fillText('HOLD', 488, 66);
  } else if (d?.doorsDone && d.dep >= 0) {
    c.fillStyle = C.ink;
    c.font = `bold 40px ${FONT}`;
    c.fillText(String(Math.max(0, Math.floor(d.dep - now))), 488, 68);
  }

  // 右上发车指示（用户确认 2026-12-11：仅停站显示，满足 departureCue 亮黄箭头、否则打叉，动车后隐藏）+ 门控模式
  if (t.v < 0.05) departureMark(c, 676, 46, departureCue(t, d, now));
  c.fillStyle = C.cyan;
  c.font = `bold 17px ${FONT}`;
  c.fillText('门控模式', 676, 112);
  c.fillStyle = C.ink;
  c.font = `bold 28px ${FONT}`;
  c.fillText(doorModeName(doorMode), 676, 166);

  // ---- 车门 / 屏蔽门（用户确认 2026-12-11：门使能或开门侧门叶+三角翼亮黄、另一侧白；关门锁闭及区间运行全白并隐去三角翼）
  const td = d?.trainDoor ?? (t.doors || t.doorSide ? 'open' : 'closed');
  const doorFault = td === 'fault' || td === 'isolated';
  const doorOpen = td === 'open' || td === 'opening' || td === 'closing' || t.doors || !!t.doorSide;
  const moving = td === 'closing' || td === 'opening';
  const openSide = t.doorSide || t.platSide;
  const leafW = 22, leafH = 60, doorTop = 124;
  const sep = doorOpen ? 16 : 3;
  const lx = 456 - sep / 2 - leafW, rx = 456 + sep / 2;

  c.fillStyle = C.cyan;
  c.font = `bold 17px ${FONT}`;
  c.fillText('车门', 456, 112);
  c.fillText('屏蔽门', 572, 112);

  if (doorFault) {
    const fc = td === 'fault' ? C.red : C.orange;
    doorLeaf(c, lx, doorTop, leafW, leafH, fc, false);
    doorLeaf(c, rx, doorTop, leafW, leafH, fc, false);
    c.strokeStyle = fc;
    c.lineWidth = 3.5;
    c.beginPath();
    c.moveTo(lx - 6, doorTop + leafH + 4); c.lineTo(rx + leafW + 6, doorTop - 4);
    if (td === 'fault') { c.moveTo(lx - 6, doorTop - 4); c.lineTo(rx + leafW + 6, doorTop + leafH + 4); }
    c.stroke();
  } else {
    const leftOpen = doorOpen && (openSide === 'L' || openSide === 'B');
    const rightOpen = doorOpen && (openSide === 'R' || openSide === 'B');
    const leftEnable = !doorOpen && t.v < 0.05 && !!t.doorEnable?.L;
    const rightEnable = !doorOpen && t.v < 0.05 && !!t.doorEnable?.R;
    const leftActive = leftOpen || leftEnable;
    const rightActive = rightOpen || rightEnable;
    if (leftActive || rightActive) {
      doorWing(c, lx - 2, doorTop, leafH, -1, leftActive ? C.yellow : C.ink);
      doorWing(c, rx + leafW + 2, doorTop, leafH, 1, rightActive ? C.yellow : C.ink);
    }
    const arrowL: 1 | -1 | undefined = !moving ? undefined : td === 'closing' ? 1 : -1;
    const arrowR: 1 | -1 | undefined = !moving ? undefined : td === 'closing' ? -1 : 1;
    doorLeaf(c, lx, doorTop, leafW, leafH, leftActive ? C.yellow : C.ink, doorOpen, arrowL);
    doorLeaf(c, rx, doorTop, leafW, leafH, rightActive ? C.yellow : C.ink, doorOpen, arrowR);
  }

  // 屏蔽门（用户确认 2026-12-11，对齐 2 号线）：门开好后出现亮黄、关门锁闭后隐藏；仅故障红/旁路橙常显
  const psd = d?.psd ?? 'none';
  const psdFault = psd === 'fault' || psd === 'bypass';
  const psdShow = psdFault || ((psd === 'open' || psd === 'closing') && !!d?.doorsDone);
  if (psdShow) {
    const psdCol = psd === 'fault' ? C.red : psd === 'bypass' ? C.orange : C.yellow;
    const psdSep = psdFault ? 4 : 14;
    const plx = 572 - psdSep / 2 - leafW, prx = 572 + psdSep / 2;
    for (const px of [plx, prx]) {
      c.strokeStyle = psdCol;
      c.lineWidth = 3;
      c.strokeRect(px, doorTop, leafW, leafH);
      c.fillStyle = psdCol;
      c.fillRect(px + 5, doorTop + 6, leafW - 10, leafH - 12);
    }
    if (psdFault) {
      c.strokeStyle = psdCol;
      c.lineWidth = 3.5;
      c.beginPath();
      c.moveTo(plx - 6, doorTop + leafH + 4); c.lineTo(prx + leafW + 6, doorTop - 4);
      if (psd === 'fault') { c.moveTo(plx - 6, doorTop - 4); c.lineTo(prx + leafW + 6, doorTop + leafH + 4); }
      c.stroke();
    }
  }

  // ---- 下一站 / 终点站 / 扣车 / 跳停
  c.textAlign = 'center';
  c.fillStyle = C.cyan;
  c.font = `bold 16px ${FONT}`;
  c.fillText('下一站', 456, 214);
  c.fillText('终点站', 646, 214);
  c.fillStyle = C.ink;
  c.font = `bold 21px ${FONT}`;
  c.fillText(d?.next ?? '—', 456, 244, 160);
  c.fillText(d?.dest ?? t.dest ?? '—', 646, 244, 164);

  c.fillStyle = C.cyan;
  c.font = `bold 16px ${FONT}`;
  c.fillText('扣车', 456, 276);
  c.fillText('跳停', 646, 276);
  const isHold = !!(t.hold || d?.stationHold);
  const isSkip = !!d?.skipNext;
  c.font = `bold 21px ${FONT}`;
  c.fillStyle = isHold ? C.yellow : C.ink;
  c.fillText(isHold ? '是' : '否', 456, 304);
  c.fillStyle = isSkip ? C.yellow : C.ink;
  c.fillText(isSkip ? '是' : '否', 646, 304);

  // ---- 可用最高级别与模式（间距清晰不粘连） + 定位 / 通信
  c.textAlign = 'left';
  c.fillStyle = C.ink;
  c.font = `bold 34px ${FONT}`;
  c.fillText(availLevel, 408, 366);
  c.fillText(avail, 536, 366);

  c.textAlign = 'center';
  c.fillStyle = C.cyan;
  c.font = `bold 15px ${FONT}`;
  c.fillText('定位', 654, 342);
  c.fillText('通信', 710, 342);
  const pos = t.comm && t.level === 'CBTC';
  c.font = `bold 20px ${FONT}`;
  c.fillStyle = pos ? C.ink : C.red;
  c.fillText(pos ? '有' : '无', 654, 368);
  c.fillStyle = t.comm ? C.ink : C.red;
  c.fillText(t.comm ? '有' : '无', 710, 368);

  // ---- 换向器方向六边形、静态正面车头图标、轮径校准
  reverserHexagon(c, 462, 418, t.reverser ?? 1);
  trainHeadFront(c, 524, 418);
  c.textAlign = 'center';
  c.fillStyle = C.ink;
  c.font = `bold 17px ${FONT}`;
  c.fillText('轮径', 682, 412);
  c.fillText('校准', 682, 434);

  // ---- 速度表盘 + 紧急制动红手掌
  dial(c, t);
  if (eb) palm(c, 350, 398, 0.85, C.red);

  // ---- 左下深底白框消息日志框（同 2 号线 CASCO，可翻页）
  const log = d?.log ?? [];
  syncLogScroll(log);
  c.fillStyle = C.logBg;
  c.fillRect(LOG.x, LOG.y, LOG.w, LOG.row * LOG.rows);
  c.strokeStyle = C.logBorder;
  c.lineWidth = 2;
  c.strokeRect(LOG.x, LOG.y, LOG.w, LOG.row * LOG.rows);
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.font = `16px ${FONT}`;
  for (let i = 0; i < LOG.rows; i++) {
    const e = log[logTop + i];
    if (!e) break;
    const ry = LOG.y + i * LOG.row;
    if (i === 0) {
      c.fillStyle = C.logHl;
      c.fillRect(LOG.x + 2, ry + 2, LOG.w - 4, LOG.row - 3);
      c.fillStyle = C.logHlText;
    } else {
      c.fillStyle = e.k === 'alarm' ? C.logAlarm : e.k === 'warn' ? C.logWarn : C.ink;
    }
    c.fillText(`${fmtTime(e.t, false)} ${e.m}`, LOG.x + 10, ry + LOG.row / 2, LOG.w - 20);
  }
  c.textBaseline = 'alphabetic';

  // ---- 直角浅蓝翻页键（实拍空心下箭头，支持点击循环滚动）
  c.fillStyle = C.key;
  c.fillRect(BTN.x, BTN.y, BTN.w, BTN.h);
  c.strokeStyle = C.keyBorder;
  c.lineWidth = 1.5;
  c.strokeRect(BTN.x + 0.5, BTN.y + 0.5, BTN.w - 1, BTN.h - 1);
  const bx = BTN.x + BTN.w / 2, by = BTN.y + BTN.h / 2;
  c.strokeStyle = C.keyInk;
  c.lineWidth = 2.6;
  c.lineJoin = 'miter';
  c.beginPath();
  c.moveTo(bx - 6, by - 12);
  c.lineTo(bx + 6, by - 12);
  c.lineTo(bx + 6, by);
  c.lineTo(bx + 13, by);
  c.lineTo(bx, by + 13);
  c.lineTo(bx - 13, by);
  c.lineTo(bx - 6, by);
  c.closePath();
  c.stroke();

  // ---- 右下直角亮度 / 音量合键（中间竖分隔线） + 菜单
  c.fillStyle = C.key;
  c.fillRect(KEYS.x, KEYS.y, KEYS.w, KEYS.h);
  c.strokeStyle = C.keyBorder;
  c.lineWidth = 1.5;
  c.strokeRect(KEYS.x + 0.5, KEYS.y + 0.5, KEYS.w - 1, KEYS.h - 1);
  const midX = KEYS.x + KEYS.w / 2;
  c.strokeStyle = C.keyInk;
  c.lineWidth = 1.8;
  c.beginPath(); c.moveTo(midX, KEYS.y + 4); c.lineTo(midX, KEYS.y + KEYS.h - 4); c.stroke();

  // 亮度太阳
  const sunX = KEYS.x + KEYS.w / 4, keyY = KEYS.y + KEYS.h / 2;
  c.lineWidth = 2.2;
  c.beginPath(); c.arc(sunX, keyY, 8, 0, Math.PI * 2); c.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    c.beginPath();
    c.moveTo(sunX + Math.cos(a) * 12, keyY + Math.sin(a) * 12);
    c.lineTo(sunX + Math.cos(a) * 17, keyY + Math.sin(a) * 17);
    c.stroke();
  }
  // 音量喇叭
  const spkX = midX + KEYS.w / 4;
  c.fillStyle = C.keyInk;
  c.fillRect(spkX - 15, keyY - 6, 6, 12);
  c.beginPath();
  c.moveTo(spkX - 9, keyY - 6); c.lineTo(spkX + 3, keyY - 15);
  c.lineTo(spkX + 3, keyY + 15); c.lineTo(spkX - 9, keyY + 6);
  c.closePath(); c.fill();
  c.lineWidth = 2.2;
  c.beginPath(); c.arc(spkX + 5, keyY, 8, -Math.PI / 3, Math.PI / 3); c.stroke();
  c.beginPath(); c.arc(spkX + 5, keyY, 13, -Math.PI / 3, Math.PI / 3); c.stroke();

  c.textAlign = 'center';
  c.fillStyle = C.ink;
  c.font = `bold 26px ${FONT}`;
  c.fillText('菜单', midX, 566);

  // ---- 底栏（各字段均分留白，C--- 块与日期间隔 20 px）
  c.textAlign = 'left';
  c.fillStyle = C.ink;
  c.font = `bold 18px ${FONT}`;
  c.fillText('L15', 24, 620);
  c.font = `17px ${FONT}`;
  c.fillText(d?.trainNo || 'T----', 74, 620);
  c.fillText('6编', 152, 620);
  const digits = (d?.trainNo ?? '').replace(/\D/g, '');
  c.fillStyle = C.key;
  c.fillRect(196, 598, 96, 28);
  c.fillStyle = C.keyInk;
  c.textAlign = 'center';
  c.font = `bold 18px ${FONT}`;
  c.fillText(digits ? `C${digits.slice(-3)}` : 'C---', 244, 619);
  c.textAlign = 'left';
  c.fillStyle = C.ink;
  c.font = `17px ${FONT}`;
  c.fillText((d?.date ?? '').replace(/\//g, '-'), 312, 620);
  c.fillText(fmtTime(now), 432, 620);
}

/** 点击日志某一行返回该条消息；点击翻页键循环向下翻阅历史日志。 */
export function cascoGreyAlarmAt(d: DmiData, x: number, y: number): DmiMsg | undefined {
  syncLogScroll(d.log);
  if (x >= BTN.x && x <= BTN.x + BTN.w && y >= BTN.y && y <= BTN.y + BTN.h) {
    const maxTop = Math.max(0, d.log.length - LOG.rows);
    logTop = maxTop === 0 ? 0 : (logTop >= maxTop ? 0 : logTop + 1);
    return undefined;
  }
  if (x < LOG.x || x > LOG.x + LOG.w || y < LOG.y || y > LOG.y + LOG.row * LOG.rows) return;
  return d.log[logTop + Math.floor((y - LOG.y) / LOG.row)];
}
