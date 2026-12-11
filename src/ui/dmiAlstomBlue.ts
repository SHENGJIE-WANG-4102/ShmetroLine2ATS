/** Alstom 风格司机显示器（10 号线实拍，用户 2026-12-11 指定独立实现，不动 2/11/14 号线 DMI）。
 *
 * 严格对照 reference/line10/Measured_Data/DMI/ 实拍还原：
 * - 天蓝渐变底 + 顶部列车号/列车任务/大号当前速/日期时间/终点站/下一站；
 * - 横贯屏幕的 6 节编组 A/B 侧门格与 1/2 端标（每节 5 门格，开门/故障实时着色）；
 * - 左侧对数目标距离柱（0/30/100/300/1000 m，红/白液柱 + 底部数字米数）；
 * - 中央 0–120 km/h 表盘（动态绿/黄/红许可与超速弧 + 深蓝锥形指针 + 白底圆心速度）；
 * - 表盘下方 3 格模式指示（F/A/M）与停准状态格；
 * - 中右区车门双叶图形 + 停站时屏蔽门/发车倒计时，最右「后备模式/CBTC模式」框；
 * - 白底中文消息日志框（支持点击告警行确认）；
 * - 底栏左下角模式色块（FAM/ATO/CM/RM）、受电弓网压/风压占位与 6 枚功能图标键。
 */
import type { DmiData, DmiMsg, TrainSnap } from '../sim/model';
import { FONT_CN, fmtTime } from './theme';
import { formatDrivingMode } from './drivingMode';

const CW = 760, CH = 640;
const FONT = `Arial, "Helvetica Neue", Helvetica, ${FONT_CN}`;
const C = {
  bg1: '#72b0ea', bg2: '#89c0f2', topLine: '#1b4772',
  ink: '#0d2d4d', dim: '#1f4970', white: '#ffffff',
  panel: '#f7fbff', logBg: '#f4f8fc', border: '#183f66',
  green: '#2fb64a', greenDark: '#1b7a32', yellow: '#e8c400', red: '#d93030',
  blue: '#103e73', btn: '#d9ecfb', btnEdge: '#275580',
  doorClosed: '#3b6a48', doorOpen: '#f5d226', doorFault: '#d93030',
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
  const vtKmh = d ? Math.max(0, Math.min(vpKmh, d.targetSpeed * 3.6)) : vpKmh;
  const over = (!t.eb && vKmh > vpKmh + 0.5) || (t.eb && t.ebCause === 'overspeed');

  // ---- 顶栏（列车号 / 列车任务 / 中间大号速度 / 日期时间 / 终点站 / 下一站）
  txt(`列车号: ${t.vehicle || '----'}`, 14, 30, 15, C.ink, true);
  txt(`列车任务: ${t.svc || t.trip || '----'}`, 164, 30, 15, C.ink, true, 'left', 165);
  // 中间大号速度区
  c.strokeStyle = C.topLine; c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(336, 4); c.lineTo(336, 76); c.moveTo(432, 4); c.lineTo(432, 76); c.stroke();
  txt(String(Math.round(vKmh)), 384, 48, 38, over || t.eb ? C.red : C.ink, true, 'center');
  txt('Km/h', 384, 68, 15, C.ink, false, 'center');
  // 右上日期时间 + 终点站 + 下一站表格
  c.beginPath();
  c.moveTo(432, 26); c.lineTo(CW - 8, 26);
  c.moveTo(432, 51); c.lineTo(CW - 8, 51);
  c.moveTo(626, 4); c.lineTo(626, 26);
  c.moveTo(8, 76); c.lineTo(CW - 8, 76);
  c.stroke();
  txt((d?.date ?? '').replace(/\//g, '-'), 529, 21, 16, C.ink, false, 'center');
  txt(Number.isFinite(now) ? fmtTime(now % 86400).slice(0, 5) : '', 690, 21, 16, C.ink, false, 'center');
  txt('终点站：', 442, 45, 16, C.ink);
  txt(d?.dest ?? t.dest ?? '—', 520, 45, 17, C.ink, true, 'left', 226);
  txt('下一站：', 442, 70, 16, C.ink);
  txt(d?.next ?? '—', 520, 70, 17, C.ink, true, 'left', 226);

  // ---- 6 节编组 A/B 侧门格与 1/2 端标（实拍最醒目区域）
  const td = d?.trainDoor ?? (t.doors || t.doorSide ? 'open' : 'closed');
  const doorOpen = td === 'open' || td === 'opening' || td === 'closing' || t.doors || !!t.doorSide;
  const openA = doorOpen && (t.doorSide === 'L' || t.doorSide === 'B' || !t.doorSide);
  const openB = doorOpen && (t.doorSide === 'R' || t.doorSide === 'B');
  const doorCol = (opened: boolean) => td === 'fault' ? C.doorFault : td === 'isolated' ? '#e58822' : opened ? C.doorOpen : C.doorClosed;
  const trainY = 104, trainH = 42, carW = 108, gap = 6, startX = 40;
  // 上下蓝色短标尺点（站台门/门使能条）
  for (let i = 0; i < 6; i++) {
    const cx0 = startX + i * (carW + gap);
    for (let m = 0; m < 5; m++) {
      c.fillStyle = openB ? C.yellow : '#26588c';
      c.fillRect(cx0 + 8 + m * 20, trainY - 12, 12, 6);
      c.fillStyle = openA ? C.yellow : '#26588c';
      c.fillRect(cx0 + 8 + m * 20, trainY + trainH + 6, 12, 6);
    }
  }
  txt('B', 16, trainY - 4, 15, C.ink, true);
  txt('A', 16, trainY + trainH + 17, 15, C.ink, true);
  txt('B', CW - 28, trainY - 4, 15, C.ink, true);
  txt('A', CW - 28, trainY + trainH + 17, 15, C.ink, true);
  // 1 端与 2 端头罩
  strokeBox(14, trainY + 2, 22, trainH - 4, C.panel, C.border, 1.5);
  c.fillStyle = C.green; c.fillRect(15, trainY + 4, 5, trainH - 8);
  txt('1', 27, trainY + 27, 15, C.ink, true, 'center');
  strokeBox(startX + 6 * (carW + gap) - gap + 4, trainY + 2, 22, trainH - 4, C.panel, C.border, 1.5);
  c.fillStyle = C.yellow; c.fillRect(startX + 6 * (carW + gap) - gap + 20, trainY + 4, 5, trainH - 8);
  txt('2', startX + 6 * (carW + gap) - gap + 13, trainY + 27, 15, C.ink, true, 'center');
  // 6 节车厢与每侧 5 扇门格
  for (let i = 0; i < 6; i++) {
    const x = startX + i * (carW + gap);
    strokeBox(x, trainY, carW, trainH, C.white, C.border, 1.5);
    for (let m = 0; m < 5; m++) {
      c.fillStyle = doorCol(openB);
      c.fillRect(x + 8 + m * 20, trainY + 5, 11, 12);
      c.fillStyle = doorCol(openA);
      c.fillRect(x + 8 + m * 20, trainY + trainH - 17, 11, 12);
    }
  }

  // ---- 左侧：对数目标距离柱（0 / 30 / 100 / 300 / 1000 + 底部米数）
  strokeBox(BAR.x, BAR.y, BAR.w, BAR.h, C.white, C.border, 1.8);
  const targetDist = d?.targetDistance ?? -1;
  if (targetDist >= 0) {
    const frac = distFrac(targetDist);
    const fillH = Math.round(BAR.h * frac);
    c.fillStyle = targetDist <= 100 ? C.red : targetDist <= 300 ? C.yellow : C.green;
    c.fillRect(BAR.x + 1.5, BAR.y + BAR.h - fillH, BAR.w - 3, fillH);
  }
  c.strokeStyle = C.border; c.lineWidth = 1.6;
  for (const m of DIST_TICKS) {
    const y = BAR.y + BAR.h - distFrac(m) * BAR.h;
    c.beginPath(); c.moveTo(BAR.x, y); c.lineTo(BAR.x + BAR.w + 8, y); c.stroke();
    txt(String(m), BAR.x + BAR.w + 11, y + 5, 14, C.ink, false, 'left');
  }
  txt(targetDist >= 0 ? `${Math.round(targetDist)} m` : '-- m', BAR.x + 18, BAR.y + BAR.h + 24, 17, C.ink, true, 'center');

  // ---- 中央：0–120 km/h 表盘（动态绿/黄/红弧 + 深蓝锥形指针 + 白底圆心）
  const cx = 216, cy = 304, r = 104;
  const ang = (v: number) => (135 + (Math.max(0, Math.min(120, v)) / 120) * 270) * Math.PI / 180;
  // 底弧与动态授权绿/黄/红弧
  c.lineCap = 'butt';
  c.strokeStyle = C.red; c.lineWidth = 14;
  c.beginPath(); c.arc(cx, cy, r, ang(0), ang(120)); c.stroke();
  if (vpKmh > 0.5) {
    c.strokeStyle = C.yellow;
    c.beginPath(); c.arc(cx, cy, r, ang(0), ang(vpKmh)); c.stroke();
  }
  if (vtKmh > 0.5) {
    c.strokeStyle = C.green;
    c.beginPath(); c.arc(cx, cy, r, ang(0), ang(vtKmh)); c.stroke();
  }
  // 内外细黑边线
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

  // ---- 表盘下方：3 格模式框（F / A / M）与停准状态格（不与底栏重叠）
  const gridX = 148, gridY = 432, cellW = 46, cellH = 38;
  const cells: [string, boolean][] = [
    ['F', t.mode === 'DTO'],
    ['A', t.mode === 'AM'],
    ['M', t.mode === 'CM' || t.mode === 'RM'],
  ];
  cells.forEach(([mark, active], i) => {
    const x = gridX + i * cellW;
    strokeBox(x, gridY, cellW, cellH, active ? '#c9f3d2' : undefined, C.border, 1.4);
    txt(mark, x + cellW / 2, gridY + 25, 17, active ? C.greenDark : C.dim, active, 'center');
  });
  strokeBox(gridX, gridY + cellH, cellW * 3, 40, undefined, C.border, 1.4);
  // 停准指示菱形/圆圈（实拍在 3 格正下方）
  const stopCol = d?.stopWin === 'aligned' ? C.green : d?.stopWin === 'short' || d?.stopWin === 'over' ? C.yellow : C.ink;
  strokeBox(gridX + cellW, gridY + cellH + 5, cellW, 30, undefined, C.border, 1.2);
  c.strokeStyle = stopCol; c.lineWidth = 2.2;
  c.beginPath(); c.ellipse(gridX + cellW * 1.5, gridY + cellH + 20, 14, 9, 0, 0, Math.PI * 2); c.stroke();
  // 下方绿色细条（实拍 3 格下面有 3 段绿色底条）
  for (let i = 0; i < 3; i++) {
    strokeBox(gridX + i * cellW, gridY + cellH + 44, cellW - 2, 10, t.eb ? C.red : C.green, C.border, 1);
  }

  // ---- 中右区：车门框 + 停站时屏蔽门/发车信息 + 最右「后备模式/CBTC模式」框
  const dx = 376, dy = 212;
  strokeBox(dx, dy, 84, 114, undefined, C.border, 1.6);
  txt('车门', dx + 42, dy + 24, 16, C.ink, false, 'center');
  const dCol = td === 'fault' ? C.red : doorOpen ? C.yellow : C.greenDark;
  const sep = doorOpen ? 16 : 6;
  strokeBox(dx + 42 - sep / 2 - 17, dy + 42, 17, 48, dCol, C.border, 1.4);
  strokeBox(dx + 42 + sep / 2, dy + 42, 17, 48, dCol, C.border, 1.4);

  // 停站时在中右车门右侧显示屏蔽门与发车倒计时
  const psd = d?.psd ?? 'none';
  if (t.v < 0.1 || psd !== 'none') {
    const sx = 474;
    strokeBox(sx, dy, 134, 114, '#e9f5ff', C.border, 1.4);
    const psdTxt = psd === 'open' || psd === 'opening' ? '屏蔽门：开' : psd === 'closing' ? '屏蔽门：关中' : psd === 'fault' ? '屏蔽门：故障' : '屏蔽门：关';
    txt(psdTxt, sx + 10, dy + 26, 14, psd === 'fault' ? C.red : C.ink, true);
    const stopTxt = d?.stopWin === 'aligned' ? '已对准停车点' : d?.stopWin === 'short' ? '欠标' : d?.stopWin === 'over' ? '冲标' : '进站/运行';
    txt(stopTxt, sx + 10, dy + 52, 14, C.dim);
    const hold = t.hold || !!d?.stationHold || !!d?.turnHold;
    const depTxt = hold ? '扣车 HOLD' : d?.doorsDone && d.dep >= 0 ? `发车 ${Math.max(0, Math.floor(d.dep - now))}s` : d?.startReady ? '允许发车' : '等待发车';
    txt(depTxt, sx + 10, dy + 80, 15, hold ? C.red : C.blue, true);
    if (d?.doorsDone && d.dep >= 0) txt(`DEP ${fmtTime(d.dep % 86400)}`, sx + 10, dy + 103, 13, C.dim);
  }

  // 最右「后备模式/CBTC模式」框（实拍清晰可见）
  const cxBox = 648, cyBox = 266;
  txt('后备模式/CBTC', cxBox + 46, cyBox - 18, 12, C.ink, false, 'center', 102);
  txt('模式', cxBox + 46, cyBox - 4, 12, C.ink, false, 'center');
  strokeBox(cxBox, cyBox + 4, 92, 74, t.comm && t.level === 'CBTC' ? undefined : '#ffd9d9', C.border, 1.6);
  txt(t.comm ? t.level : '失联', cxBox + 46, cyBox + 48, 22, t.comm ? C.ink : C.red, true, 'center');

  // ---- 白底中文消息日志框（实拍左侧带黑箭头）
  c.fillStyle = C.border;
  c.beginPath(); c.moveTo(LOG.x - 16, LOG.y + 8); c.lineTo(LOG.x - 6, LOG.y + 15); c.lineTo(LOG.x - 16, LOG.y + 22); c.closePath(); c.fill();
  strokeBox(LOG.x, LOG.y, LOG.w, LOG.row * LOG.rows, C.logBg, C.border, 1.5);
  const rows = (d?.log ?? []).slice(0, LOG.rows);
  if (!rows.length) {
    txt(`${formatDrivingMode(t.mode)} 模式运行`, LOG.x + 10, LOG.y + 19, 14, C.dim);
  } else {
    rows.forEach((m, i) => {
      const col = m.k === 'alarm' ? C.red : m.k === 'warn' ? '#9e6200' : C.ink;
      txt(`${fmtTime(m.t % 86400, false)} ${m.m}`, LOG.x + 8, LOG.y + 18 + i * LOG.row, 13.5, col, m.k === 'alarm', 'left', LOG.w - 16);
    });
  }

  // ---- 底栏（左下模式绿块 + 受电弓网压/风压 + 6 枚功能图标按钮）
  const botY = 566;
  c.strokeStyle = C.topLine; c.lineWidth = 1.6;
  c.beginPath(); c.moveTo(8, botY); c.lineTo(CW - 8, botY); c.stroke();
  // 左下模式块（用户决定：FAM / ATO / CM / RM）
  const modeLabel = formatDrivingMode(t.mode);
  const modeBg = t.mode === 'RM' ? C.yellow : C.green;
  strokeBox(12, botY + 34, 62, 26, modeBg, C.border, 1.4);
  txt(modeLabel, 43, botY + 53, 16, C.ink, true, 'center');
  // 受电弓与网压/风压（实拍 1612 伏 / 9.2 巴）
  c.strokeStyle = C.ink; c.lineWidth = 2;
  c.beginPath();
  c.moveTo(86, botY + 54); c.lineTo(106, botY + 54);
  c.moveTo(96, botY + 54); c.lineTo(88, botY + 38); c.lineTo(104, botY + 38); c.lineTo(96, botY + 54);
  c.moveTo(82, botY + 36); c.lineTo(110, botY + 36);
  c.stroke();
  txt('1580 伏', 122, botY + 28, 17, C.ink, true);
  txt('9.1 巴', 130, botY + 54, 17, C.ink, true);
  // 制动风缸小图标（实拍紧邻风压右侧）
  strokeBox(212, botY + 18, 18, 22, undefined, C.ink, 1.6);
  strokeBox(209, botY + 42, 24, 16, C.btn, C.ink, 1.5);
  c.beginPath(); c.moveTo(212, botY + 25); c.lineTo(230, botY + 25); c.moveTo(212, botY + 32); c.lineTo(230, botY + 32); c.stroke();

  // 6 枚功能图标键（实拍：设置 / 乘客信息 / 旁路 / 准备 / 维护 / ATC）
  const btns = ['设置', '乘客信息', '旁路', '准备', '维护', 'ATC'] as const;
  btns.forEach((label, i) => {
    const x = 264 + i * 80, y = botY + 8, w = 72, h = 52;
    strokeBox(x, y, w, h, C.btn, C.btnEdge, 1.5);
    const ix = x + w / 2, iy = y + 20;
    c.strokeStyle = C.blue; c.fillStyle = C.blue; c.lineWidth = 1.7;
    if (i === 0) {
      // 设置：齿轮
      c.beginPath(); c.arc(ix, iy, 6.5, 0, Math.PI * 2); c.stroke();
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4;
        c.beginPath(); c.moveTo(ix + Math.cos(a) * 6.5, iy + Math.sin(a) * 6.5);
        c.lineTo(ix + Math.cos(a) * 10, iy + Math.sin(a) * 10); c.stroke();
      }
    } else if (i === 1) {
      // 乘客信息：扬声器 + 声波
      c.beginPath();
      c.moveTo(ix - 10, iy - 4); c.lineTo(ix - 4, iy - 4); c.lineTo(ix + 2, iy - 9);
      c.lineTo(ix + 2, iy + 9); c.lineTo(ix - 4, iy + 4); c.lineTo(ix - 10, iy + 4); c.closePath(); c.stroke();
      c.beginPath(); c.arc(ix + 4, iy, 5, -0.7, 0.7); c.stroke();
      c.beginPath(); c.arc(ix + 4, iy, 9, -0.7, 0.7); c.stroke();
    } else if (i === 2) {
      // 旁路：嵌套方框开关
      c.strokeRect(ix - 10, iy - 10, 20, 20);
      c.strokeRect(ix - 5, iy - 5, 10, 10);
    } else if (i === 3) {
      // 准备：列车正视图小图标
      c.strokeRect(ix - 8, iy - 10, 16, 16);
      c.strokeRect(ix - 5, iy - 7, 10, 6);
      c.beginPath(); c.moveTo(ix - 6, iy + 10); c.lineTo(ix - 4, iy + 6); c.moveTo(ix + 6, iy + 10); c.lineTo(ix + 4, iy + 6); c.stroke();
    } else if (i === 4) {
      // 维护：斜置扳手
      c.beginPath(); c.moveTo(ix - 8, iy + 8); c.lineTo(ix + 5, iy - 5); c.stroke();
      c.beginPath(); c.arc(ix + 7, iy - 7, 4, 0.8, Math.PI * 2 - 0.3); c.stroke();
      c.beginPath(); c.arc(ix - 8, iy + 8, 2.5, 0, Math.PI * 2); c.stroke();
    } else {
      // ATC：微型速度表盘
      c.beginPath(); c.arc(ix, iy, 10, 0, Math.PI * 2); c.stroke();
      c.beginPath(); c.moveTo(ix, iy); c.lineTo(ix + 6, iy - 5); c.stroke();
    }
    txt(label, ix, y + 46, 12, C.ink, false, 'center', w - 6);
  });
}
