/** 15 号线卡斯柯 DMI，版面按 2026-12-10 司机室两张实拍重排：
 * 左上当前级别/模式，顶中停准标志与站停倒计时，右上发车指示与中文门控模式；
 * 左侧 0–120 表盘，右侧车门/屏蔽门、下一站/终点站、扣车/跳停与可用最高级别；
 * 底部白框日志、单枚翻页键、亮度/音量合键与菜单。
 * 底色取 LCD 黑位的深蓝灰：白天驾驶室可读所需的高对比，照片里的发灰来自相机曝光与玻璃反光。 */
import type { DmiData, DmiMsg, TrainSnap } from '../sim/model';
import { FONT_CN, fmtTime } from './theme';

const W = 760;
const H = 640;
const FONT = `Arial, "Helvetica Neue", Helvetica, "Liberation Sans", ${FONT_CN}`;
const CX = 206;
const CY = 266;
const R = 150;
const VMAX = 120;
const SWEEP = (270 * Math.PI) / 180;
const ATP_TOL = 5 / 3.6;

/** 屏的实际观感是深色底：相机曝光和玻璃反光把实拍黑位抬到了中灰，白天可读性也要求高对比。
 * 底色取 LCD 黑位的深蓝灰（约 30,38,54），白字为亮部；反光与曝光不入界面。 */
const C = {
  top: '#1d2434',
  mid: '#212939',
  bottom: '#252e42',
  edge: 'rgba(0,0,0,.38)',
  ink: '#e6f7ff',
  cyan: '#c4e6fe',
  red: '#e2574c',
  yellow: '#dfe07c',
  green: '#8fdf7f',
  orange: '#ecab55',
  key: '#c9dcec',
  keyInk: '#2a4661',
};
const LOG = { x: 43, y: 466, w: 348, row: 34, rows: 3 };
const BTN = { x: 401, y: 515, w: 60, h: 64 };
const KEYS = { x: 633, y: 501, w: 115, h: 70 };
const SHADOW = 'rgba(22,38,58,.62)';

const modeName = (mode: TrainSnap['mode']) => mode === 'DTO' ? 'FAM' : mode === 'AM' ? 'ATO' : mode === 'CM' ? 'ATP' : 'RM';
const doorModeName = (mode: TrainSnap['mode']) => mode === 'DTO' ? '自动' : mode === 'AM' ? '半自动' : '人工';

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function ink(c: CanvasRenderingContext2D, colour: string, size: number, bold = false) {
  c.fillStyle = colour;
  c.font = `${bold ? 'bold ' : ''}${size}px ${FONT}`;
  c.shadowColor = SHADOW;
  c.shadowBlur = 2.4;
  c.shadowOffsetY = 1.2;
}

function flat(c: CanvasRenderingContext2D) {
  c.shadowColor = 'transparent';
  c.shadowBlur = 0;
  c.shadowOffsetY = 0;
}

/** 均匀背光的深色底；实拍反光与曝光不画进界面，四角轻微压暗。 */
function backlight(c: CanvasRenderingContext2D) {
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, C.top);
  g.addColorStop(.5, C.mid);
  g.addColorStop(1, C.bottom);
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  const r = c.createRadialGradient(W * .5, H * .44, H * .38, W * .5, H * .5, W * .8);
  r.addColorStop(0, 'rgba(0,0,0,0)');
  r.addColorStop(1, C.edge);
  c.fillStyle = r;
  c.fillRect(0, 0, W, H);
}

/** 顶中停准标志（实拍）：车头轮廓 + 停车点立柱，三角标按停准偏差变色。 */
function stopMark(c: CanvasRenderingContext2D, x: number, y: number, win: DmiData['stopWin']) {
  const col = win === 'over' ? C.red : win === 'short' || win === 'ahead' ? C.yellow : C.ink;
  flat(c);
  c.strokeStyle = C.ink;
  c.fillStyle = C.ink;
  c.lineWidth = 3;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.beginPath();
  c.moveTo(x - 20, y - 16);
  c.lineTo(x - 3, y - 16);
  c.quadraticCurveTo(x + 7, y - 16, x + 7, y - 5);
  c.lineTo(x + 7, y + 4);
  c.stroke();
  c.beginPath();
  c.moveTo(x - 20, y - 16); c.lineTo(x - 20, y + 4);
  c.moveTo(x - 21, y + 4); c.lineTo(x - 8, y + 4);
  c.stroke();
  roundRect(c, x - 15, y - 10, 6, 9, 2); c.fill();
  roundRect(c, x - 6, y - 10, 6, 9, 2); c.fill();
  c.beginPath(); c.moveTo(x + 7, y + 4); c.lineTo(x + 8, y + 18); c.stroke();
  c.fillStyle = col;
  c.beginPath();
  c.moveTo(x + 8, y + 16); c.lineTo(x + 14, y + 27); c.lineTo(x + 2, y + 27);
  c.closePath();
  c.fill();
  c.lineCap = 'butt';
}

/** 右上发车指示（实拍）：可发车为实心上行箭头，否则浅青 X 中间挖出车头剪影。 */
function departureMark(c: CanvasRenderingContext2D, x: number, y: number, ready: boolean) {
  flat(c);
  c.fillStyle = C.ink;
  c.strokeStyle = C.ink;
  c.lineCap = 'round';
  if (ready) {
    c.beginPath();
    c.moveTo(x, y - 22);
    c.lineTo(x + 13, y - 6);
    c.lineTo(x + 5, y - 6);
    c.lineTo(x + 5, y + 20);
    c.lineTo(x - 5, y + 20);
    c.lineTo(x - 5, y - 6);
    c.lineTo(x - 13, y - 6);
    c.closePath();
    c.fill();
  } else {
    c.lineWidth = 8;
    c.beginPath();
    c.moveTo(x - 18, y - 17); c.lineTo(x + 18, y + 17);
    c.moveTo(x + 18, y - 17); c.lineTo(x - 18, y + 17);
    c.stroke();
    c.fillStyle = C.mid;
    c.beginPath();
    c.arc(x, y - 1, 6, Math.PI, 0);
    c.lineTo(x + 6, y + 6);
    c.lineTo(x + 9, y + 16);
    c.lineTo(x - 9, y + 16);
    c.lineTo(x - 6, y + 6);
    c.closePath();
    c.fill();
    c.strokeStyle = C.ink;
    c.lineWidth = 1.5;
    c.stroke();
  }
  c.lineCap = 'butt';
}

/** 单扇门叶（实拍）：粗描边的空心圆角门叶；先铺底色盖住后面的箭头根部。 */
function doorLeaf(c: CanvasRenderingContext2D, x: number, y: number, colour: string, w: number, h: number) {
  flat(c);
  c.fillStyle = C.mid;
  roundRect(c, x, y, w, h, 4);
  c.fill();
  c.strokeStyle = colour;
  c.lineWidth = 4;
  c.lineJoin = 'round';
  roundRect(c, x, y, w, h, 4);
  c.stroke();
}

/** 站台方向箭头：tipX 为尖端，dir=-1 向左、1 向右。 */
function sideArrow(c: CanvasRenderingContext2D, tipX: number, y: number, dir: -1 | 1, colour: string) {
  flat(c);
  c.fillStyle = colour;
  c.beginPath();
  c.moveTo(tipX, y);
  c.lineTo(tipX - dir * 14, y - 9);
  c.lineTo(tipX - dir * 14, y + 9);
  c.closePath();
  c.fill();
}

/** CBTC FAM 下方的标记（实拍）：绿上三角 + 浅色带 + 白下三角。 */
function stopPlate(c: CanvasRenderingContext2D, x: number, y: number) {
  flat(c);
  c.fillStyle = C.green;
  c.beginPath();
  c.moveTo(x, y - 21); c.lineTo(x + 12, y - 7); c.lineTo(x - 12, y - 7);
  c.closePath(); c.fill();
  c.fillStyle = 'rgba(196,230,254,.62)';
  c.fillRect(x - 12, y - 7, 24, 12);
  c.fillStyle = C.ink;
  c.beginPath();
  c.moveTo(x - 12, y + 5); c.lineTo(x + 12, y + 5); c.lineTo(x, y + 21);
  c.closePath(); c.fill();
}

/** 车头带受电弓图标（实拍 CBTC FAM 下方）。 */
function trainGlyph(c: CanvasRenderingContext2D, x: number, y: number) {
  flat(c);
  c.strokeStyle = C.ink;
  c.lineWidth = 3;
  c.lineJoin = 'round';
  c.beginPath();
  c.moveTo(x - 9, y - 9);
  c.quadraticCurveTo(x, y - 25, x + 9, y - 9);
  c.stroke();
  roundRect(c, x - 13, y - 9, 26, 26, 5); c.stroke();
  c.beginPath();
  c.moveTo(x - 4, y - 5); c.lineTo(x + 4, y - 5);
  c.moveTo(x - 4, y - 5); c.lineTo(x - 4, y + 12);
  c.moveTo(x + 4, y - 5); c.lineTo(x + 4, y + 12);
  c.stroke();
  c.beginPath();
  c.moveTo(x - 9, y + 2); c.lineTo(x - 9, y + 12);
  c.moveTo(x + 9, y + 2); c.lineTo(x + 9, y + 12);
  c.stroke();
}

/** 0–120 表盘：白色刻度、红色许可速度三角、CM 黄/绿辅助标。 */
function dial(c: CanvasRenderingContext2D, t: TrainSnap) {
  const v = Math.max(0, Math.min(VMAX, t.v * 3.6));
  const vp = Math.max(0, Math.min(VMAX, t.vPermit * 3.6));
  const ang = (s: number) => -Math.PI / 2 - SWEEP / 2 + (Math.max(0, Math.min(VMAX, s)) / VMAX) * SWEEP;
  const pt = (a: number, r: number): [number, number] => [CX + Math.cos(a) * r, CY + Math.sin(a) * r];
  ink(c, C.ink, 1);
  c.strokeStyle = C.ink;
  c.lineWidth = 2;
  c.beginPath(); c.arc(CX, CY, R, ang(0), ang(VMAX)); c.stroke();
  for (let s = 0; s <= VMAX; s += 2) {
    const a = ang(s);
    const long = s % 10 === 0;
    const [x1, y1] = pt(a, R);
    const [x2, y2] = pt(a, R - (s % 20 === 0 ? 22 : long ? 16 : 9));
    c.lineWidth = long ? 4 : 2;
    c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
  }
  c.font = `bold 22px ${FONT}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (let s = 0; s <= VMAX; s += 20) {
    const [x, y] = pt(ang(s), R - 42);
    c.fillText(String(s), x, y + 1);
  }
  const marker = (speed: number, colour: string) => {
    const a = ang(speed);
    const [tx, ty] = pt(a, R + 4);
    const [b1x, b1y] = pt(a - .07, R + 24);
    const [b2x, b2y] = pt(a + .07, R + 24);
    c.fillStyle = colour;
    flat(c);
    c.beginPath(); c.moveTo(tx, ty); c.lineTo(b1x, b1y); c.lineTo(b2x, b2y); c.closePath(); c.fill();
  };
  const recSpeed = t.vRecommended ?? NaN;
  const recommendation = t.manual && t.mode === 'CM' && Number.isFinite(recSpeed)
    ? Math.max(0, Math.min(t.vPermit, recSpeed)) * 3.6 : null;
  if (t.phase !== 'failed' && !(v < .5 && vp < 1)) {
    marker(recommendation !== null ? Math.min(VMAX, vp + ATP_TOL * 3.6) : vp, C.red);
    if (recommendation !== null) marker(vp, C.green);
  }
  if (recommendation !== null) marker(recommendation, C.yellow);
  const na = ang(v);
  const [nx, ny] = pt(na, R - 24);
  const [l1x, l1y] = pt(na - Math.PI / 2, 6);
  const [l2x, l2y] = pt(na + Math.PI / 2, 6);
  ink(c, C.ink, 1);
  c.beginPath(); c.moveTo(l1x, l1y); c.lineTo(nx, ny); c.lineTo(l2x, l2y); c.closePath(); c.fill();
  flat(c);
  c.fillStyle = C.mid;
  c.beginPath(); c.arc(CX, CY, 32, 0, Math.PI * 2); c.fill();
  ink(c, C.ink, 1);
  c.strokeStyle = C.ink;
  c.lineWidth = 3;
  c.beginPath(); c.arc(CX, CY, 32, 0, Math.PI * 2); c.stroke();
  c.font = `bold 26px ${FONT}`;
  c.fillText(String(Math.round(v)), CX, CY + 1);
  c.font = `bold 17px ${FONT}`;
  c.fillText('km/h', CX, CY + 70);
  c.textBaseline = 'alphabetic';
}

export function drawCascoGrey(c: CanvasRenderingContext2D, t: TrainSnap, d: DmiData | null, now: number) {
  backlight(c);
  c.textBaseline = 'alphabetic';
  c.textAlign = 'left';
  const mode = !t.comm ? 'RM' : modeName(t.mode);
  const doorMode = !t.comm ? 'RM' : t.mode;
  const avail = modeName(d?.avail.mode ?? t.mode);
  const availLevel = d?.avail.level ?? t.level;

  // ---- 顶栏
  ink(c, C.ink, 38, true);
  c.fillText(t.level, 48, 84);
  c.fillText(mode === 'FAM' ? 'FAM' : mode === 'ATO' ? 'ATO' : mode === 'ATP' ? 'ATP' : 'RM', 220, 84);
  stopMark(c, 387, 58, d?.stopWin ?? 'none');
  c.textAlign = 'center';
  const held = t.hold || !!d?.stationHold || !!d?.turnHold || !!d?.departureBoard?.held;
  if (held) {
    ink(c, C.ink, 30, true);
    c.fillText('HOLD', 498, 82);
  } else if (d?.doorsDone && d.dep >= 0) {
    ink(c, C.ink, 40, true);
    c.fillText(String(Math.max(0, Math.floor(d.dep - now))), 498, 84);
  } else {
    ink(c, C.ink, 34, true);
    c.fillText('--', 498, 82);
  }
  c.textAlign = 'left';
  const canDepart = !!(d?.startReady || d?.atoStart || d?.manualReady);
  departureMark(c, 678, 55, canDepart);
  ink(c, C.cyan, 15);
  c.fillText('门控模式', 650, 124);
  ink(c, C.ink, 25, true);
  c.fillText(doorModeName(doorMode), 650, 190);

  // ---- 车门 / 屏蔽门（实拍）：关门时两叶并拢、两侧黄箭头示站台方向、屏蔽门白；
  // 开门时开启侧门叶与箭头黄、另一侧白、屏蔽门黄；关门中箭头朝中间黄。
  const td = d?.trainDoor ?? (t.doors || t.doorSide ? 'open' : 'closed');
  const fault = td === 'fault' || td === 'isolated';
  const doorState = td === 'closing' ? 'closing' : td === 'open' || td === 'opening' ? 'open' : 'closed';
  const openSide: 'L' | 'R' = t.doorSide === 'R' ? 'R' : 'L';
  const faultColour = td === 'fault' ? C.red : C.orange;
  const leafW = 16, leafH = 58, doorTop = 138;
  const sep = doorState === 'closed' ? 2 : 24;
  const lx = 455 - sep / 2 - leafW, rx = 455 + sep / 2;
  c.textAlign = 'center';
  ink(c, C.cyan, 15);
  c.fillText('车门', 455, 124);
  c.fillText('屏蔽门', 578, 124);
  if (fault) {
    doorLeaf(c, lx, doorTop, faultColour, leafW, leafH);
    doorLeaf(c, rx, doorTop, faultColour, leafW, leafH);
    flat(c);
    c.strokeStyle = faultColour;
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(lx - 6, doorTop + leafH + 4); c.lineTo(rx + leafW + 6, doorTop - 4);
    if (td === 'fault') { c.moveTo(lx - 6, doorTop - 4); c.lineTo(rx + leafW + 6, doorTop + leafH + 4); }
    c.stroke();
  } else {
    if (doorState === 'closing') {
      sideArrow(c, 455 - 1, doorTop + leafH / 2, 1, C.yellow);
      sideArrow(c, 455 + 1, doorTop + leafH / 2, -1, C.yellow);
    } else {
      // 关门时黄箭头指向站台侧；开门时开启侧黄、另一侧白
      const sideHint = t.platSide === 'R' || t.platSide === 'L' ? t.platSide : t.doorSide;
      const bySide = (s: 'L' | 'R') => doorState === 'closed' ? s === sideHint : s === openSide;
      sideArrow(c, lx - 14, doorTop + leafH / 2, -1, bySide('L') ? C.yellow : C.ink);
      sideArrow(c, rx + leafW + 14, doorTop + leafH / 2, 1, bySide('R') ? C.yellow : C.ink);
    }
    doorLeaf(c, lx, doorTop, doorState === 'open' && openSide === 'L' ? C.yellow : C.ink, leafW, leafH);
    doorLeaf(c, rx, doorTop, doorState === 'open' && openSide === 'R' ? C.yellow : C.ink, leafW, leafH);
  }
  // 屏蔽门：关门白、开门/关门中黄
  const psd = d?.psd ?? (doorState === 'closed' ? 'closed' : 'open');
  const psdOpen = psd === 'open' || psd === 'opening' || psd === 'closing';
  const psdColour = psd === 'fault' ? C.red : psd === 'bypass' ? C.orange : psdOpen ? C.yellow : C.ink;
  const psdSep = psdOpen ? 10 : 2;
  const plx = 578 - psdSep / 2 - leafW, prx = 578 + psdSep / 2;
  doorLeaf(c, plx, doorTop, psdColour, leafW, leafH);
  doorLeaf(c, prx, doorTop, psdColour, leafW, leafH);
  if (psd === 'fault' || psd === 'bypass') {
    flat(c);
    c.strokeStyle = psdColour;
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(plx - 6, doorTop + leafH + 4); c.lineTo(prx + leafW + 6, doorTop - 4);
    if (psd === 'fault') { c.moveTo(plx - 6, doorTop - 4); c.lineTo(prx + leafW + 6, doorTop + leafH + 4); }
    c.stroke();
  }

  // ---- 下一站 / 终点站 / 扣车 / 跳停
  ink(c, C.cyan, 15);
  c.fillText('下一站', 455, 240);
  c.fillText('终点站', 655, 240);
  ink(c, C.ink, 20);
  c.fillText(d?.next ?? '—', 455, 270, 140);
  c.fillText(d?.dest ?? t.dest ?? '—', 655, 270, 150);
  ink(c, C.cyan, 15);
  c.fillText('扣车', 455, 303);
  c.fillText('跳停', 655, 303);
  ink(c, C.ink, 20);
  c.fillText(t.hold || d?.stationHold ? '是' : '否', 455, 335);
  c.fillText(d?.skipNext ? '是' : '否', 655, 335);

  // ---- 可用最高级别与模式、定位/通信
  c.textAlign = 'left';
  ink(c, C.ink, 42, true);
  c.fillText(availLevel, 414, 396);
  c.fillText(avail, 538, 396);
  ink(c, C.cyan, 13);
  c.fillText('定位', 657, 372);
  c.fillText('通信', 714, 372);
  ink(c, C.ink, 19);
  const pos = t.comm && t.level === 'CBTC';
  c.fillText(pos ? '有' : '无', 657, 399);
  c.fillText(t.comm ? '有' : '无', 714, 399);

  // ---- 停准标记、车头图标与轮径校准
  stopPlate(c, 469, 430);
  trainGlyph(c, 530, 430);
  c.textAlign = 'center';
  ink(c, C.ink, 16);
  c.fillText('轮径', 675, 428);
  c.fillText('校准', 675, 451);

  dial(c, t);

  // ---- 消息日志、翻页、亮度/音量/菜单
  const log = d?.log ?? [];
  flat(c);
  c.strokeStyle = C.ink;
  c.lineWidth = 2;
  c.strokeRect(LOG.x, LOG.y, LOG.w, LOG.row * LOG.rows);
  if (log.length) {
    // 实拍第一行带浅蓝选中条
    c.fillStyle = 'rgba(214,232,252,.24)';
    c.fillRect(LOG.x + 2, LOG.y + 2, LOG.w - 4, LOG.row - 2);
  }
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  ink(c, C.ink, 16);
  for (let i = 0; i < LOG.rows; i++) {
    const e = log[i];
    if (!e) break;
    c.fillText(`${fmtTime(e.t, false)} ${e.m}`, LOG.x + 10, LOG.y + i * LOG.row + LOG.row / 2, LOG.w - 20);
  }
  c.textBaseline = 'alphabetic';
  flat(c);
  c.fillStyle = C.key;
  roundRect(c, BTN.x, BTN.y, BTN.w, BTN.h, 5); c.fill();
  c.strokeStyle = C.keyInk;
  c.lineWidth = 4;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  const bx = BTN.x + BTN.w / 2, by = BTN.y + BTN.h / 2 - 2;
  c.beginPath(); c.arc(bx, by, 13, 0, Math.PI * 2); c.stroke();
  c.beginPath();
  c.moveTo(bx - 7, by - 4); c.lineTo(bx, by + 4); c.lineTo(bx + 7, by - 4);
  c.stroke();
  c.lineCap = 'butt';
  c.fillStyle = C.key;
  roundRect(c, KEYS.x, KEYS.y, KEYS.w, KEYS.h, 7); c.fill();
  c.strokeStyle = C.keyInk;
  c.lineWidth = 2.5;
  const sunX = KEYS.x + 28, keyY = KEYS.y + KEYS.h / 2;
  c.beginPath(); c.arc(sunX, keyY, 9, 0, Math.PI * 2); c.stroke();
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    c.beginPath();
    c.moveTo(sunX + Math.cos(a) * 14, keyY + Math.sin(a) * 14);
    c.lineTo(sunX + Math.cos(a) * 20, keyY + Math.sin(a) * 20);
    c.stroke();
  }
  // 音量：箱体 + 喇叭锥 + 一道声波
  c.fillStyle = C.keyInk;
  c.fillRect(KEYS.x + 70, keyY - 12, 6, 24);
  c.beginPath();
  c.moveTo(KEYS.x + 76, keyY - 3); c.lineTo(KEYS.x + 88, keyY - 17); c.lineTo(KEYS.x + 88, keyY + 17); c.lineTo(KEYS.x + 76, keyY + 3);
  c.closePath(); c.fill();
  c.lineWidth = 2.5;
  c.beginPath(); c.arc(KEYS.x + 90, keyY, 10, -Math.PI / 3, Math.PI / 3); c.stroke();
  c.textAlign = 'center';
  ink(c, C.ink, 25, true);
  c.fillText('菜单', 675, 618);

  // ---- 底栏
  c.textAlign = 'left';
  ink(c, C.ink, 18, true);
  c.fillText('L15', 24, 626);
  ink(c, C.ink, 17);
  c.fillText(d?.trainNo || 'T----', 99, 626);
  c.fillText('6编', 185, 626);
  const digits = (d?.trainNo ?? '').replace(/\D/g, '');
  flat(c);
  c.fillStyle = C.key;
  c.fillRect(225, 600, 104, 30);
  c.fillStyle = C.keyInk;
  c.textAlign = 'center';
  c.font = `bold 18px ${FONT}`;
  c.fillText(digits ? `C${digits.slice(-3)}` : 'C---', 277, 622);
  c.textAlign = 'left';
  ink(c, C.ink, 16);
  c.fillText((d?.date ?? '').replace(/\//g, '-'), 330, 626);
  c.fillText(fmtTime(now), 440, 626);
}

/** 点中日志某一行返回该条消息，供 DMI 确认。 */
export function cascoGreyAlarmAt(d: DmiData, x: number, y: number): DmiMsg | undefined {
  if (x < LOG.x || x > LOG.x + LOG.w || y < LOG.y || y > LOG.y + LOG.row * LOG.rows) return;
  return d.log[Math.floor((y - LOG.y) / LOG.row)];
}
