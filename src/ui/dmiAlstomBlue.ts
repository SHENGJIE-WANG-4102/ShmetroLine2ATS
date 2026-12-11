/** Alstom 风格司机显示器（10 号线实拍，用户 2026-12-11 指定独立实现，不动 2/11/14 号线 DMI）。
 *
 * 严格对照 reference/line10/Measured_Data/DMI/ 及用户实拍还原：
 * - 天蓝渐变底 + 顶部列车号/列车任务/大号当前速/日期时间/终点站/下一站（停站开门时下一站留空）；
 * - 横贯屏幕的 6 节编组 A/B 侧门格与 1/2 端切角梯形头罩（关闭深绿，开门浅亮绿，故障红）；
 * - 左侧对数目标距离柱（0/30/100/300/1000 m，0 m 纯白空柱，>0 红色实心液柱）；
 * - 中央 0–120 km/h 表盘（0→vpKmh 绿、vpKmh→120 红）；
 * - 表盘下方 2 行模式区：第 1 行 3 格正常全空；第 2 行左(RM)/中(CM 监控眼+3绿条)/右(ATO/FAM 均显示 A)；
 * - 中右区严格区分运行中（仅居中「车门」+ 右侧「CBTC」）与停站（5 格：站台屏蔽门/车门/停站状态/发车信息/发车顺序 + 右下 CBTC）；
 * - 白底中文消息日志框（左侧浅灰底黑箭头方块 [▶]，全行统一深色常规字体，支持点击告警行确认）；
 * - 通透底栏（无横贯黑线）：左下模式色块（CM 亮绿、ATO/FAM 均显示 ATO 浅青绿、RM 黄）、网压风压与 6 枚功能图标键。
 */
import type { DmiData, DmiMsg, TrainSnap } from '../sim/model';
import { FONT_CN, fmtTime } from './theme';
import { formatDrivingMode } from './drivingMode';
import { departureCue } from './departCue';

const CW = 760, CH = 640;
const FONT = `Arial, "Helvetica Neue", Helvetica, ${FONT_CN}`;
const C = {
  bg1: '#72b0ea', bg2: '#8ec4f4', topLine: '#1b4772',
  ink: '#0d2d4d', dim: '#1f4970', white: '#ffffff',
  panel: '#f7fbff', logBg: '#f4f8fc', border: '#183f66',
  green: '#38c448', greenDark: '#1b7a32', yellow: '#e8c400', red: '#de3333',
  blue: '#103e73', btn: '#d9ecfb', btnEdge: '#275580',
  doorClosed: '#2f5b3f', doorOpen: '#8ee67e', doorFault: '#d93030',
  modeCm: '#84dd6a', modeAuto: '#a8e6b8', modeRm: '#e8c400',
};

const DIST_TICKS = [0, 30, 100, 300, 1000] as const;
const BAR = { x: 18, y: 236, w: 30, h: 274 };
const LOG = { x: 356, y: 394, w: 286, row: 25, rows: 6 };

function distFrac(m: number): number {
  const v = Math.max(0, Math.min(1000, m));
  return Math.log10(1 + v / 3) / Math.log10(1 + 1000 / 3);
}

/** 点击白底中文消息日志框内告警行，返回对应消息供确认。 */
export function alstomAlarmAt(d: DmiData, x: number, y: number): DmiMsg | undefined {
  if (x < LOG.x || x > LOG.x + LOG.w || y < LOG.y || y > LOG.y + LOG.row * LOG.rows) return;
  const row = Math.floor((y - LOG.y) / LOG.row);
  return d.log[row];
}

export function drawAlstomBlue(c: CanvasRenderingContext2D, t: TrainSnap, d: DmiData | null, now: number) {
  const txt = (s: string, x: number, y: number, size = 15, col: string = C.ink, bold = false, align: CanvasTextAlign = 'left', max = 1000) => {
    c.fillStyle = col;
    c.font = `${bold ? 'bold ' : ''}${size}px ${FONT}`;
    c.textAlign = align;
    c.fillText(s, x, y, max);
  };
  const strokeBox = (x: number, y: number, w: number, h: number, fill?: string, edge = C.border, lw = 1.5) => {
    if (fill) { c.fillStyle = fill; c.fillRect(x, y, w, h); }
    c.strokeStyle = edge; c.lineWidth = lw; c.strokeRect(x, y, w, h);
  };
  const drawArrow = (x1: number, yMid: number, x2: number, fill: string, edge: string) => {
    const dir = x2 >= x1 ? 1 : -1;
    const tipX = x2;
    const headBase = x2 - dir * 7;
    c.fillStyle = fill;
    c.strokeStyle = edge;
    c.lineWidth = 1.1;
    c.beginPath();
    c.moveTo(x1, yMid - 3.5);
    c.lineTo(headBase, yMid - 3.5);
    c.lineTo(headBase, yMid - 7);
    c.lineTo(tipX, yMid);
    c.lineTo(headBase, yMid + 7);
    c.lineTo(headBase, yMid + 3.5);
    c.lineTo(x1, yMid + 3.5);
    c.closePath();
    c.fill();
    c.stroke();
  };

  // ---- 天蓝渐变底
  const g = c.createLinearGradient(0, 0, 0, CH);
  g.addColorStop(0, C.bg1);
  g.addColorStop(0.55, C.bg2);
  g.addColorStop(1, C.bg1);
  c.fillStyle = g;
  c.fillRect(0, 0, CW, CH);
  c.textBaseline = 'alphabetic';

  const vKmh = Math.max(0, t.v * 3.6);
  const vpKmh = Math.max(0, Math.min(120, t.vPermit * 3.6));
  const over = (!t.eb && vKmh > vpKmh + 0.5) || (t.eb && t.ebCause === 'overspeed');

  const td = d?.trainDoor ?? (t.doors || t.doorSide ? 'open' : 'closed');
  const doorOpen = td === 'open' || td === 'opening' || td === 'closing' || t.doors || !!t.doorSide;
  const psd = d?.psd ?? 'none';
  // 与 2 号线 / 15 号线对齐：仅静止且在站台时切到 5 格停站视图，运行中（即使 stopWin==='ahead'）和区间停车都只显示运行态
  const stopped = t.v < 0.05;
  const atPlatform = psd !== 'none' || doorOpen || d?.stopWin === 'aligned' || d?.stopWin === 'short' || d?.stopWin === 'over';
  const atStation = stopped && atPlatform;

  // ---- 顶栏（列车号 / 列车任务 / 中间大号速度 / 日期时间 / 终点站 / 下一站）
  txt(`列车号：${t.vehicle || '----'}`, 14, 30, 15, C.ink, true);
  txt(`列车任务：${t.svc || t.trip || '----'}`, 164, 30, 15, C.ink, true, 'left', 166);
  c.strokeStyle = C.topLine; c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(336, 4); c.lineTo(336, 76); c.moveTo(432, 4); c.lineTo(432, 76); c.stroke();
  txt(String(Math.round(vKmh)), 384, 48, 38, over || t.eb ? C.red : C.ink, true, 'center');
  txt('Km/h', 384, 68, 15, C.ink, false, 'center');
  c.beginPath();
  c.moveTo(432, 26); c.lineTo(CW - 8, 26);
  c.moveTo(432, 51); c.lineTo(CW - 8, 51);
  c.moveTo(626, 4); c.lineTo(626, 26);
  c.moveTo(8, 76); c.lineTo(CW - 8, 76);
  c.stroke();
  txt((d?.date ?? '').replace(/\//g, '-'), 529, 21, 16, C.ink, false, 'center');
  txt(Number.isFinite(now) ? fmtTime(now % 86400).slice(0, 5) : '', 690, 21, 16, C.ink, false, 'center');
  txt('终点站：', 442, 45, 16, C.ink);
  txt(d?.dest ?? t.dest ?? '—', 524, 45, 17, C.ink, true, 'left', 222);
  txt('下一站：', 442, 70, 16, C.ink);
  const nextText = atStation && doorOpen ? '' : (d?.next ?? '—');
  if (nextText) txt(nextText, 524, 70, 17, C.ink, true, 'left', 222);

  // ---- 6 节编组 A/B 侧门格与 1/2 端切角梯形头罩
  const openA = doorOpen && (t.doorSide === 'L' || t.doorSide === 'B' || !t.doorSide);
  const openB = doorOpen && (t.doorSide === 'R' || t.doorSide === 'B');
  const doorCol = (opened: boolean) => td === 'fault' ? C.doorFault : td === 'isolated' ? '#e58822' : opened ? C.doorOpen : C.doorClosed;
  const trainY = 104, trainH = 42, carW = 108, gap = 6, startX = 40;
  for (let i = 0; i < 6; i++) {
    const cx0 = startX + i * (carW + gap);
    for (let m = 0; m < 5; m++) {
      c.fillStyle = '#244970';
      c.fillRect(cx0 + 8 + m * 20, trainY - 11, 11, 5);
      c.fillRect(cx0 + 8 + m * 20, trainY + trainH + 6, 11, 5);
    }
  }
  txt('B', 20, trainY - 3, 15, C.ink, true);
  txt('A', 20, trainY + trainH + 17, 15, C.ink, true);
  txt('B', CW - 30, trainY - 3, 15, C.ink, true);
  txt('A', CW - 30, trainY + trainH + 17, 15, C.ink, true);

  // 1 端切角梯形头罩 + 绿色端标边条
  const drawCabEnd = (isLeft: boolean, xEdge: number, label: string, accent: string) => {
    const xOuter = isLeft ? xEdge - 24 : xEdge + 24;
    const xMid = isLeft ? xEdge - 16 : xEdge + 16;
    c.fillStyle = C.panel;
    c.strokeStyle = C.border;
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(xEdge, trainY + 2);
    c.lineTo(xMid, trainY + 2);
    c.lineTo(xOuter, trainY + 12);
    c.lineTo(xOuter, trainY + trainH - 12);
    c.lineTo(xMid, trainY + trainH - 2);
    c.lineTo(xEdge, trainY + trainH - 2);
    c.closePath();
    c.fill();
    c.stroke();
    // 端标边条
    c.fillStyle = accent;
    c.strokeStyle = C.border;
    c.lineWidth = 1;
    const barX = isLeft ? xOuter + 1 : xOuter - 6;
    c.fillRect(barX, trainY + 11, 5, trainH - 22);
    c.strokeRect(barX, trainY + 11, 5, trainH - 22);
    txt(label, isLeft ? xEdge - 10 : xEdge + 10, trainY + 27, 15, C.ink, true, 'center');
  };
  drawCabEnd(true, startX - 4, '1', C.doorOpen);
  drawCabEnd(false, startX + 6 * (carW + gap) - gap + 4, '2', '#d7e356');

  // 6 节车厢与每侧 5 扇门格
  for (let i = 0; i < 6; i++) {
    const x = startX + i * (carW + gap);
    strokeBox(x, trainY, carW, trainH, C.white, C.border, 1.5);
    for (let m = 0; m < 5; m++) {
      const mx = x + 8 + m * 20;
      const colB = doorCol(openB);
      const colA = doorCol(openA);
      c.fillStyle = colB;
      c.fillRect(mx, trainY + 5, 11, 12);
      if (openB && td !== 'fault') { c.strokeStyle = '#367c44'; c.lineWidth = 0.8; c.strokeRect(mx, trainY + 5, 11, 12); }
      c.fillStyle = colA;
      c.fillRect(mx, trainY + trainH - 17, 11, 12);
      if (openA && td !== 'fault') { c.strokeStyle = '#367c44'; c.lineWidth = 0.8; c.strokeRect(mx, trainY + trainH - 17, 11, 12); }
    }
  }

  // ---- 左侧：对数目标距离柱（0 m 纯白空柱；>0 红色实心液柱）
  strokeBox(BAR.x, BAR.y, BAR.w, BAR.h, C.white, C.border, 1.8);
  const targetDist = d?.targetDistance ?? -1;
  if (targetDist > 0) {
    const frac = distFrac(targetDist);
    const fillH = Math.round(BAR.h * frac);
    c.fillStyle = C.red;
    c.fillRect(BAR.x + 1.5, BAR.y + BAR.h - fillH, BAR.w - 3, fillH);
  }
  c.strokeStyle = C.border; c.lineWidth = 1.6;
  for (const m of DIST_TICKS) {
    const y = BAR.y + BAR.h - distFrac(m) * BAR.h;
    c.beginPath(); c.moveTo(BAR.x, y); c.lineTo(BAR.x + BAR.w + 8, y); c.stroke();
    txt(String(m), BAR.x + BAR.w + 11, y + 5, 14, C.ink, false, 'left');
  }
  txt(targetDist >= 0 ? `${Math.round(targetDist)} m` : '-- m', BAR.x + 18, BAR.y + BAR.h + 24, 17, C.ink, true, 'center');

  // ---- 中央：0–120 km/h 表盘（0→vpKmh 绿色，vpKmh→120 红色，深蓝锥形指针）
  const cx = 216, cy = 304, r = 104;
  const ang = (v: number) => (135 + (Math.max(0, Math.min(120, v)) / 120) * 270) * Math.PI / 180;
  c.lineCap = 'butt';
  c.strokeStyle = C.red; c.lineWidth = 14;
  c.beginPath(); c.arc(cx, cy, r, ang(0), ang(120)); c.stroke();
  if (vpKmh > 0.5) {
    c.strokeStyle = C.green;
    c.beginPath(); c.arc(cx, cy, r, ang(0), ang(vpKmh)); c.stroke();
  }
  c.strokeStyle = C.border; c.lineWidth = 1.8;
  c.beginPath(); c.arc(cx, cy, r + 7, ang(0), ang(120)); c.stroke();
  c.beginPath(); c.arc(cx, cy, r - 7, ang(0), ang(120)); c.stroke();
  for (let v = 0; v <= 120; v += 10) {
    const a = ang(v), major = v % 20 === 0;
    c.strokeStyle = C.border; c.lineWidth = major ? 2.2 : 1.2;
    c.beginPath();
    c.moveTo(cx + Math.cos(a) * (r - (major ? 14 : 9)), cy + Math.sin(a) * (r - (major ? 14 : 9)));
    c.lineTo(cx + Math.cos(a) * (r + (major ? 10 : 7)), cy + Math.sin(a) * (r + (major ? 10 : 7)));
    c.stroke();
    if (major) {
      txt(String(v), cx + Math.cos(a) * (r - 32), cy + Math.sin(a) * (r - 32) + 5, 16, C.ink, false, 'center');
    }
  }
  // 深蓝/红锥形指针
  const va = ang(vKmh);
  c.fillStyle = over || t.eb ? C.red : C.blue;
  c.beginPath();
  c.moveTo(cx + Math.cos(va) * (r - 6), cy + Math.sin(va) * (r - 6));
  c.lineTo(cx + Math.cos(va - Math.PI / 2) * 5, cy + Math.sin(va - Math.PI / 2) * 5);
  c.lineTo(cx + Math.cos(va + Math.PI / 2) * 5, cy + Math.sin(va + Math.PI / 2) * 5);
  c.closePath(); c.fill();
  // 白底圆心数字
  c.fillStyle = C.white; c.beginPath(); c.arc(cx, cy, 31, 0, Math.PI * 2); c.fill();
  c.strokeStyle = over || t.eb ? C.red : C.border; c.lineWidth = 2; c.stroke();
  txt(String(Math.round(vKmh)), cx, cy + 7, 26, over || t.eb ? C.red : C.ink, true, 'center');
  txt('km/h', cx, cy + 23, 13, C.ink, false, 'center');

  // ---- 表盘下方：第 1 行 3 个空方格 + 第 2 行左/中/右三槽位模式指示
  const gridX = 148, gridY = 428, cellW = 46, cellH = 38;
  for (let i = 0; i < 3; i++) {
    strokeBox(gridX + i * cellW, gridY, cellW, cellH, undefined, C.border, 1.4);
  }
  const row2Y = gridY + cellH;
  const row2H = 40;
  strokeBox(gridX, row2Y, cellW * 3, row2H, undefined, C.border, 1.4);
  if (t.mode === 'CM') {
    // 中槽：带边框方格 + 眼睛/菱圆监控图标
    const bx = gridX + cellW + 5, by = row2Y + 5, bw = cellW - 10, bh = 30;
    strokeBox(bx, by, bw, bh, undefined, C.border, 1.2);
    const ex = bx + bw / 2, ey = by + bh / 2;
    c.strokeStyle = C.ink; c.lineWidth = 1.9;
    c.beginPath();
    c.moveTo(ex - 15, ey);
    c.quadraticCurveTo(ex, ey - 12, ex + 15, ey);
    c.quadraticCurveTo(ex, ey + 12, ex - 15, ey);
    c.closePath();
    c.stroke();
    c.beginPath();
    c.arc(ex, ey, 6.2, 0, Math.PI * 2);
    c.stroke();
    // 正下方 3 段绿色底条（EB 时变红）
    for (let i = 0; i < 3; i++) {
      strokeBox(gridX + i * cellW + 1, row2Y + row2H + 5, cellW - 4, 9, t.eb ? C.red : '#78dd65', C.border, 1.1);
    }
  } else if (t.mode === 'AM' || t.mode === 'DTO') {
    // 10 号线 Alstom DMI 的 ATO 泛指自动列车运行，不区分自动等级（FAM 与 AM 均显示右槽 A）
    txt('A', gridX + cellW * 2.5, row2Y + 30, 28, C.blue, true, 'center');
  } else if (t.mode === 'RM') {
    txt('RM', gridX + cellW * 0.5, row2Y + 27, 21, C.blue, true, 'center', cellW - 4);
  }

  // ---- 中右区：严格区分「停站（5 格图形化布局）」与「运行中（仅居中车门 + CBTC）」
  if (atStation) {
    // 1. 站台屏蔽门（紧邻车门左侧，与车门等高）
    const sx = 342, dy = 200, dh = 114;
    strokeBox(sx, dy, 80, dh, undefined, psd === 'fault' ? C.red : C.border, 1.6);
    txt('站台屏蔽门', sx + 40, dy + 22, 13.5, psd === 'fault' ? C.red : C.ink, false, 'center', 74);
    const psdOpen = (psd === 'open' || psd === 'opening') && (d?.doorsDone ?? false);
    const psdClosing = psd === 'closing' && (d?.doorsDone ?? false);
    const psdFill = psd === 'fault' ? '#ffd9d9' : psd === 'bypass' ? '#fff0b3' : '#96b8d8';
    const psdEdge = psd === 'fault' ? C.red : '#3c6288';
    const psdGap = psdOpen || psdClosing ? 12 : 4;
    strokeBox(sx + 40 - psdGap / 2 - 17, dy + 40, 17, 50, psdFill, psdEdge, 1.3);
    strokeBox(sx + 40 + psdGap / 2, dy + 40, 17, 50, psdFill, psdEdge, 1.3);
    if (psdOpen) {
      drawArrow(sx + 38, dy + 65, sx + 16, C.doorOpen, '#2f7a3e');
      drawArrow(sx + 42, dy + 65, sx + 64, C.doorOpen, '#2f7a3e');
    } else if (psdClosing) {
      drawArrow(sx + 16, dy + 65, sx + 38, C.doorOpen, '#2f7a3e');
      drawArrow(sx + 64, dy + 65, sx + 42, C.doorOpen, '#2f7a3e');
    }

    // 2. 车门（紧邻屏蔽门右侧）
    const dx = 428;
    strokeBox(dx, dy, 78, dh, undefined, td === 'fault' ? C.red : C.border, 1.6);
    txt('车门', dx + 39, dy + 22, 15, C.ink, false, 'center');
    const dCol = td === 'fault' ? C.red : doorOpen ? C.doorOpen : C.doorClosed;
    const dEdge = td === 'fault' ? '#8c1919' : doorOpen ? '#3b8c48' : C.border;
    const sep = doorOpen ? 14 : 5;
    strokeBox(dx + 39 - sep / 2 - 17, dy + 40, 17, 50, dCol, dEdge, 1.4);
    strokeBox(dx + 39 + sep / 2, dy + 40, 17, 50, dCol, dEdge, 1.4);

    // 3. 停站状态（上方小字标题 + 车头侧视图 + 与车头前端对齐的三角形对标指示）
    const stX = 514, smY = 200, smW = 66, smH = 66;
    const noseX = stX + 50;
    txt('停站状态', stX + smW / 2, smY - 6, 12, C.ink, false, 'center', smW + 8);
    strokeBox(stX, smY, smW, smH, undefined, C.border, 1.5);
    // 列车车头侧视图（车头最前端位于 noseX）
    c.fillStyle = '#c4cfe0';
    c.strokeStyle = C.border;
    c.lineWidth = 1.3;
    c.beginPath();
    c.moveTo(stX + 8, smY + 12);
    c.lineTo(stX + 37, smY + 12);
    c.quadraticCurveTo(noseX, smY + 14, noseX, smY + 38);
    c.lineTo(stX + 8, smY + 38);
    c.closePath();
    c.fill();
    c.stroke();
    // 驾驶室侧窗
    c.fillStyle = '#e8f1fa';
    c.beginPath();
    c.moveTo(stX + 12, smY + 16);
    c.lineTo(stX + 36, smY + 16);
    c.lineTo(stX + 42, smY + 26);
    c.lineTo(stX + 12, smY + 26);
    c.closePath();
    c.fill();
    c.stroke();
    // 下方对标三角形（停准时与车头前端 noseX 垂直对齐）
    const sw = d?.stopWin ?? 'none';
    const triX = sw === 'short' ? noseX + 7 : sw === 'over' ? noseX - 12 : noseX;
    const triCol = sw === 'short' ? C.yellow : sw === 'over' ? C.red : C.ink;
    c.fillStyle = triCol;
    c.strokeStyle = C.border;
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(triX, smY + 43);
    c.lineTo(triX - 6.5, smY + 56);
    c.lineTo(triX + 6.5, smY + 56);
    c.closePath();
    c.fill();
    if (sw === 'short' || sw === 'over') c.stroke();

    // 4. 发车信息（显示剩余站停时间，计时结束显示两条杠 — —）
    const depX = 586;
    txt('发车信息', depX + smW / 2, smY - 6, 12, C.ink, false, 'center', smW + 8);
    strokeBox(depX, smY, smW, smH, undefined, C.border, 1.5);
    const hold = t.hold || !!d?.stationHold || !!d?.turnHold;
    // 与 2 号线 / 15 号线对齐：仅车门开好后显示倒计时，计时结束显示两条杠
    const dwellRem = d?.doorsDone && d.dep >= 0 && now < d.dep ? Math.ceil(d.dep - now) : 0;
    if (hold) {
      txt('扣车', depX + smW / 2, smY + 40, 18, C.red, true, 'center', smW - 6);
    } else if (dwellRem > 0) {
      txt(String(dwellRem), depX + smW / 2, smY + 42, 22, C.ink, true, 'center', smW - 6);
    } else {
      txt('—  —', depX + smW / 2, smY + 40, 17, C.ink, true, 'center', smW - 6);
    }

    // 5. 发车顺序（位于「后备模式/CBTC模式」框正上方：开门向外双箭头 → 关门外侧向内双箭头 → 满足 departureCue 显示向前大绿箭头）
    const ordX = 660, ordW = 78;
    txt('发车顺序', ordX + ordW / 2, smY - 6, 12, C.ink, false, 'center', ordW + 8);
    strokeBox(ordX, smY, ordW, smH, undefined, C.border, 1.5);
    const seqClosing = td === 'closing' || t.doorClosing || psd === 'closing';
    const seqOpen = (td === 'open' || td === 'opening' || psdOpen || (doorOpen && !seqClosing)) && !seqClosing;
    if (seqOpen) {
      strokeBox(ordX + 20, smY + 14, 15, 38, '#9cbcd9', '#3c6288', 1.2);
      strokeBox(ordX + 43, smY + 14, 15, 38, '#9cbcd9', '#3c6288', 1.2);
      drawArrow(ordX + 37, smY + 33, ordX + 12, C.doorOpen, '#2f7a3e');
      drawArrow(ordX + 41, smY + 33, ordX + 66, C.doorOpen, '#2f7a3e');
    } else if (seqClosing) {
      strokeBox(ordX + 24, smY + 14, 13, 38, '#9cbcd9', '#3c6288', 1.2);
      strokeBox(ordX + 41, smY + 14, 13, 38, '#9cbcd9', '#3c6288', 1.2);
      drawArrow(ordX + 6, smY + 33, ordX + 25, C.doorOpen, '#2f7a3e');
      drawArrow(ordX + 72, smY + 33, ordX + 53, C.doorOpen, '#2f7a3e');
    } else if (departureCue(t, d, now)) {
      // 满足发车条件（与 2 号线 departureCue 一致），显示向前（向上）发车绿箭头
      const ax = ordX + ordW / 2;
      c.fillStyle = C.doorOpen;
      c.strokeStyle = '#2f7a3e';
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(ax, smY + 10);
      c.lineTo(ax + 15, smY + 29);
      c.lineTo(ax + 7, smY + 29);
      c.lineTo(ax + 7, smY + 56);
      c.lineTo(ax - 7, smY + 56);
      c.lineTo(ax - 7, smY + 29);
      c.lineTo(ax - 15, smY + 29);
      c.closePath();
      c.fill();
      c.stroke();
    } else {
      // 门已关但尚未满足发车条件（扣车/红灯/待开门）：仅显闭合门扇，不亮发车箭头
      strokeBox(ordX + 24, smY + 14, 14, 38, '#9cbcd9', '#3c6288', 1.2);
      strokeBox(ordX + 40, smY + 14, 14, 38, '#9cbcd9', '#3c6288', 1.2);
    }

    // 右下方：后备模式/CBTC 模式 + [CBTC]
    const cxBox = 660, cyBox = 304;
    txt('后备模式/CBTC', cxBox + 39, cyBox - 17, 11.5, C.ink, false, 'center', 94);
    txt('模式', cxBox + 39, cyBox - 4, 11.5, C.ink, false, 'center');
    strokeBox(cxBox, cyBox, 78, 68, t.comm && t.level === 'CBTC' ? undefined : '#ffd9d9', C.border, 1.6);
    txt(t.comm ? t.level : '失联', cxBox + 39, cyBox + 42, 21, t.comm ? C.ink : C.red, true, 'center');
  } else {
    // 运行中：只画 1 个居中「车门」方框 + 最右侧「后备模式/CBTC 模式」
    const dx = 456, dy = 212;
    strokeBox(dx, dy, 84, 114, undefined, td === 'fault' ? C.red : C.border, 1.6);
    txt('车门', dx + 42, dy + 24, 16, C.ink, false, 'center');
    const dCol = td === 'fault' ? C.red : doorOpen ? C.doorOpen : C.doorClosed;
    const dEdge = td === 'fault' ? '#8c1919' : doorOpen ? '#3b8c48' : C.border;
    const sep = doorOpen ? 14 : 5;
    strokeBox(dx + 42 - sep / 2 - 17, dy + 42, 17, 48, dCol, dEdge, 1.4);
    strokeBox(dx + 42 + sep / 2, dy + 42, 17, 48, dCol, dEdge, 1.4);

    const cxBox = 656, cyBox = 264;
    txt('后备模式/CBTC', cxBox + 41, cyBox - 18, 12, C.ink, false, 'center', 98);
    txt('模式', cxBox + 41, cyBox - 4, 12, C.ink, false, 'center');
    strokeBox(cxBox, cyBox, 82, 72, t.comm && t.level === 'CBTC' ? undefined : '#ffd9d9', C.border, 1.6);
    txt(t.comm ? t.level : '失联', cxBox + 41, cyBox + 44, 21, t.comm ? C.ink : C.red, true, 'center');
  }

  // ---- 白底中文消息日志框（左侧浅灰底黑箭头方块 [▶]）
  const btnX = LOG.x - 28, btnY = LOG.y + 4;
  strokeBox(btnX, btnY, 21, 21, '#cfd9e3', '#526a84', 1.3);
  c.fillStyle = C.ink;
  c.beginPath();
  c.moveTo(btnX + 7, btnY + 5);
  c.lineTo(btnX + 15, btnY + 10.5);
  c.lineTo(btnX + 7, btnY + 16);
  c.closePath();
  c.fill();

  strokeBox(LOG.x, LOG.y, LOG.w, LOG.row * LOG.rows, C.logBg, C.border, 1.5);
  const rows = (d?.log ?? []).slice(0, LOG.rows);
  const modeLabel = t.mode === 'DTO' || t.mode === 'AM' ? 'ATO' : t.mode === 'CM' ? 'CM' : t.mode === 'RM' ? 'RM' : formatDrivingMode(t.mode);
  if (!rows.length) {
    txt(`${modeLabel} 模式运行`, LOG.x + 10, LOG.y + 19, 14, C.dim, false, 'left', LOG.w - 20);
  } else {
    rows.forEach((m, i) => {
      txt(m.m, LOG.x + 8, LOG.y + 18 + i * LOG.row, 13.5, C.ink, false, 'left', LOG.w - 16);
    });
  }

  // ---- 底栏（无横贯黑线：紧贴左下角模式色块 + 受电弓网压/风压 + 6 枚功能图标按钮）
  const botY = 568;
  const modeBg = t.mode === 'RM' ? C.modeRm : t.mode === 'CM' ? C.modeCm : C.modeAuto;
  strokeBox(10, botY + 34, 62, 26, modeBg, C.border, 1.4);
  txt(modeLabel, 41, botY + 53, 16, C.ink, true, 'center');

  // 受电弓与网压/风压
  c.strokeStyle = C.ink; c.lineWidth = 2;
  c.beginPath();
  c.moveTo(84, botY + 56); c.lineTo(104, botY + 56);
  c.moveTo(94, botY + 56); c.lineTo(86, botY + 40); c.lineTo(102, botY + 40); c.lineTo(94, botY + 56);
  c.moveTo(80, botY + 38); c.lineTo(108, botY + 38);
  c.stroke();
  txt('1612 伏', 120, botY + 30, 17, C.ink, true);
  txt('9.2 巴', 128, botY + 56, 17, C.ink, true);
  // 制动风缸小图标
  strokeBox(210, botY + 20, 18, 22, undefined, C.ink, 1.6);
  strokeBox(207, botY + 44, 24, 16, C.btn, C.ink, 1.5);
  c.beginPath(); c.moveTo(210, botY + 27); c.lineTo(228, botY + 27); c.moveTo(210, botY + 34); c.lineTo(228, botY + 34); c.stroke();

  // 6 枚功能图标键（设置 / 乘客信息 / 旁路 / 准备 / 维护 / ATC）
  const btns = ['设置', '乘客信息', '旁路', '准备', '维护', 'ATC'] as const;
  btns.forEach((label, i) => {
    const x = 264 + i * 80, y = botY + 8, w = 72, h = 52;
    strokeBox(x, y, w, h, C.btn, C.btnEdge, 1.5);
    const ix = x + w / 2, iy = y + 20;
    c.strokeStyle = C.blue; c.fillStyle = C.blue; c.lineWidth = 1.7;
    if (i === 0) {
      c.beginPath(); c.arc(ix, iy, 6.5, 0, Math.PI * 2); c.stroke();
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4;
        c.beginPath(); c.moveTo(ix + Math.cos(a) * 6.5, iy + Math.sin(a) * 6.5);
        c.lineTo(ix + Math.cos(a) * 10, iy + Math.sin(a) * 10); c.stroke();
      }
    } else if (i === 1) {
      c.beginPath();
      c.moveTo(ix - 10, iy - 4); c.lineTo(ix - 4, iy - 4); c.lineTo(ix + 2, iy - 9);
      c.lineTo(ix + 2, iy + 9); c.lineTo(ix - 4, iy + 4); c.lineTo(ix - 10, iy + 4); c.closePath(); c.stroke();
      c.beginPath(); c.arc(ix + 4, iy, 5, -0.7, 0.7); c.stroke();
      c.beginPath(); c.arc(ix + 4, iy, 9, -0.7, 0.7); c.stroke();
    } else if (i === 2) {
      c.strokeRect(ix - 10, iy - 10, 20, 20);
      c.strokeRect(ix - 5, iy - 5, 10, 10);
    } else if (i === 3) {
      c.strokeRect(ix - 8, iy - 10, 16, 16);
      c.strokeRect(ix - 5, iy - 7, 10, 6);
      c.beginPath(); c.moveTo(ix - 6, iy + 10); c.lineTo(ix - 4, iy + 6); c.lineTo(ix + 4, iy + 6); c.lineTo(ix + 6, iy + 10); c.stroke();
    } else if (i === 4) {
      c.beginPath(); c.moveTo(ix - 8, iy + 8); c.lineTo(ix + 5, iy - 5); c.stroke();
      c.beginPath(); c.arc(ix + 7, iy - 7, 4, 0.8, Math.PI * 2 - 0.3); c.stroke();
      c.beginPath(); c.arc(ix - 8, iy + 8, 2.5, 0, Math.PI * 2); c.stroke();
    } else {
      c.beginPath(); c.arc(ix, iy, 10, 0, Math.PI * 2); c.stroke();
      c.beginPath(); c.moveTo(ix, iy); c.lineTo(ix + 6, iy - 5); c.stroke();
    }
    txt(label, ix, y + 46, 12, C.ink, false, 'center', w - 6);
  });
}
