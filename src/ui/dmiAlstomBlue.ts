/** Alstom 风格司机显示器（10 号线实拍，用户 2026-12-11 指定独立实现，不动 2/11/14 号线 DMI）。
 *
 * 依据 reference/line10/Measured_Data/DMI/ 8 张实拍（work/line10/ui-photos.md）：
 * 浅天蓝渐变底、顶栏列车号/任务/当前与目标速度/日期时间/终点站/下一站；左侧对数目标距离条
 * （0 / 30 / 100 / 300 / 1000 与底部数字米数）；中央 0–120 km/h 表盘（绿/黄/红弧、深蓝指针、
 * 圆心白底数字）；表盘下 3 格与模式框；中右区屏蔽门、进站状态、发车信息、车门状态与
 * 「CBTC 模式」框；白底中文消息日志；底栏网压/风压占位与功能图标。
 *
 * 模式字样：FAM 态左下角 FAM（表盘下方格 F【假设】）、ATO 态 ATO（格 A）、ATPM 态 CM、RM 态 RM。
 * 实拍读不出的细节按通用 Alstom Urbalis 司机屏布局补齐，列在 work/line10/ui-photos.md 的【假设】里。
 */
import type { DmiData, DmiMsg, TrainSnap } from '../sim/model';
import { FONT_CN, fmtTime } from './theme';
import { formatDrivingMode } from './drivingMode';

const CW = 760, CH = 640;
const FONT = `Arial, "Helvetica Neue", Helvetica, ${FONT_CN}`;
const C = {
  top: '#dff1ff', topEdge: '#9cc8e8', bg1: '#bfe4f8', bg2: '#e9f7ff',
  panel: '#ffffff', line: '#2c6f9e', text: '#123a5c', dim: '#5c7f99',
  blue: '#0b4f8a', dial: '#0d3f6b', green: '#1c9c48', yellow: '#e5c400', red: '#d42a2a',
  logText: '#1b1b1b', btn: '#d7e9f5', btnEdge: '#7fa9c6', white: '#ffffff',
};

/** 实拍为近似对数刻度的目标距离条：0 / 30 / 100 / 300 / 1000 m */
const DIST_TICKS = [0, 30, 100, 300, 1000];
const distY = (m: number) => {
  const v = Math.max(0, Math.min(1000, m));
  const t = Math.log10(1 + v / 3) / Math.log10(1 + 1000 / 3);
  return 492 - t * 300;
};

/** 消息日志点击不翻页：实拍屏的确认键未建模，返回 undefined。 */
export function alstomAlarmAt(_d: DmiData, _x: number, _y: number): DmiMsg | undefined {
  return undefined;
}

export function drawAlstomBlue(c: CanvasRenderingContext2D, t: TrainSnap, d: DmiData | null, now: number) {
  const text = (s: string, x: number, y: number, size = 16, color: string = C.text, bold = false,
    align: CanvasTextAlign = 'left', max = 1000) => {
    c.fillStyle = color; c.font = `${bold ? 'bold ' : ''}${size}px ${FONT}`; c.textAlign = align;
    c.fillText(s, x, y, max);
  };
  const box = (x: number, y: number, w: number, h: number, fill: string = C.panel, edge: string = C.line, lw = 1.5) => {
    c.fillStyle = fill; c.fillRect(x, y, w, h);
    c.strokeStyle = edge; c.lineWidth = lw; c.strokeRect(x, y, w, h);
  };
  const line = (x1: number, y1: number, x2: number, y2: number, lw = 1.5, color: string = C.line) => {
    c.strokeStyle = color; c.lineWidth = lw; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
  };

  // 浅天蓝渐变底
  const g = c.createLinearGradient(0, 0, 0, CH);
  g.addColorStop(0, C.bg1); g.addColorStop(1, C.bg2);
  c.fillStyle = g; c.fillRect(0, 0, CW, CH);
  c.textBaseline = 'alphabetic';

  // ---- 顶栏：列车号 / 任务 / 当前与目标速度 / 日期时间 / 终点站 / 下一站
  box(8, 6, CW - 16, 64, C.top, C.topEdge, 2);
  text('列车号', 18, 24, 11, C.dim);
  text(t.vehicle, 18, 48, 25, C.blue, true);
  text('列车任务', 118, 24, 11, C.dim);
  text(t.task || t.trip || '—', 118, 47, 17, C.text, true, 'left', 140);
  text('当前', 268, 24, 11, C.dim);
  text(String(Math.round(t.v * 3.6)), 268, 52, 30, C.blue, true);
  text('目标', 330, 24, 11, C.dim);
  text(d ? String(Math.round(Math.max(0, d.targetSpeed) * 3.6)) : '—', 330, 52, 30, C.green, true);
  text(d?.date ?? '', 402, 30, 13, C.dim);
  const clock = Number.isFinite(now) ? fmtTime(now % 86400) : '';
  text(clock, 402, 54, 20, C.text, true);
  text('终点站', 500, 24, 11, C.dim);
  text(d?.dest ?? t.dest, 500, 47, 18, C.blue, true, 'left', 110);
  text('下一站', 620, 24, 11, C.dim);
  text(d?.next ?? '—', 620, 47, 17, C.text, true, 'left', 130);

  // ---- 左侧：对数目标距离条
  box(8, 78, 86, 436, '#f4fbff', C.topEdge);
  text('目标距离', 51, 97, 12, C.dim, false, 'center');
  line(60, 492, 60, 122, 2.5, C.line);
  for (const m of DIST_TICKS) {
    const y = distY(m);
    line(54, y, 66, y, 2, C.line);
    text(String(m), 50, y + 4, 11, C.dim, false, 'right');
  }
  const targetDist = d?.targetDistance ?? -1;
  if (targetDist >= 0) {
    const y = distY(targetDist);
    c.fillStyle = C.blue; c.beginPath(); c.moveTo(52, y); c.lineTo(40, y - 7); c.lineTo(40, y + 7); c.closePath(); c.fill();
    text(String(Math.round(targetDist)), 51, 515, 15, C.blue, true, 'center');
  } else text('—', 51, 515, 15, C.dim, false, 'center');

  // ---- 中央：0–120 km/h 表盘
  const cx = 248, cy = 300, r = 150;
  const ang = (v: number) => (135 + Math.max(0, Math.min(120, v)) / 120 * 270) * Math.PI / 180;
  c.lineCap = 'round';
  c.strokeStyle = '#d9dde0'; c.lineWidth = 18; c.beginPath(); c.arc(cx, cy, r, ang(0), ang(120)); c.stroke();
  c.strokeStyle = C.green; c.lineWidth = 8; c.beginPath(); c.arc(cx, cy, r, ang(0), ang(70)); c.stroke();
  c.strokeStyle = C.yellow; c.lineWidth = 8; c.beginPath(); c.arc(cx, cy, r, ang(70), ang(90)); c.stroke();
  c.strokeStyle = C.red; c.lineWidth = 8; c.beginPath(); c.arc(cx, cy, r, ang(90), ang(120)); c.stroke();
  for (let v = 0; v <= 120; v += 10) {
    const a = ang(v), major = v % 20 === 0;
    line(cx + Math.cos(a) * (r - (major ? 28 : 20)), cy + Math.sin(a) * (r - (major ? 28 : 20)),
      cx + Math.cos(a) * (r - 12), cy + Math.sin(a) * (r - 12), major ? 2.5 : 1.2, C.dial);
    if (major) text(String(v), cx + Math.cos(a) * (r - 48), cy + Math.sin(a) * (r - 48) + 5, 15, C.dial, true, 'center');
  }
  const va = ang(t.v * 3.6);
  line(cx, cy, cx + Math.cos(va) * (r - 32), cy + Math.sin(va) * (r - 32), 7, t.eb ? C.red : C.blue);
  c.fillStyle = C.white; c.beginPath(); c.arc(cx, cy, 44, 0, Math.PI * 2); c.fill();
  c.strokeStyle = C.line; c.lineWidth = 2; c.stroke();
  text(String(Math.round(t.v * 3.6)), cx, cy + 14, 40, C.blue, true, 'center');
  text('km/h', cx, cy + 34, 12, C.dim, false, 'center');

  // ---- 表盘下方：F / A / M 三格与模式框
  const cells: [string, string, string][] = [
    ['F', t.mode === 'DTO' ? 'FAM' : '', t.mode === 'DTO' ? C.green : '#b9c7d1'],
    ['A', t.mode === 'AM' ? formatDrivingMode('AM') : '', t.mode === 'AM' ? C.green : '#b9c7d1'],
    ['M', t.mode === 'CM' ? 'CM' : t.mode === 'RM' ? 'RM' : '', t.mode === 'CM' || t.mode === 'RM' ? C.blue : '#b9c7d1'],
  ];
  cells.forEach(([mark, label, color], i) => {
    const x = 150 + i * 66, y = 492;
    box(x, y, 58, 48, C.panel, label ? color : '#b9c7d1', 2);
    text(mark, x + 10, y + 20, 14, C.dim, true);
    text(label, x + 29, y + 38, 14, color, true, 'center', 52);
  });
  box(150, 550, 196, 42, C.panel, C.line);
  text('模式', 160, 577, 14, C.dim);
  text(formatDrivingMode(t.mode), 250, 580, 24, C.blue, true, 'center', 90);

  // ---- 中右区：屏蔽门 / 进站状态 / 发车信息 / 车门状态 / CBTC 模式
  const px = 470;
  box(px, 78, 282, 150, C.panel, C.line);
  text('屏蔽门', px + 10, 98, 13, C.dim);
  text(['open', 'opening'].includes(d?.psd ?? '') ? '开门' : ['closing'].includes(d?.psd ?? '') ? '关门中' : d?.psd === 'fault' ? '故障' : '关闭',
    px + 10, 122, 20, d?.psd === 'fault' ? C.red : C.text, true);
  text('车门', px + 150, 98, 13, C.dim);
  text(['open', 'opening'].includes(d?.trainDoor ?? '') ? '开门' : ['closing'].includes(d?.trainDoor ?? '') ? '关门中' : d?.trainDoor === 'fault' ? '故障' : '关闭',
    px + 150, 122, 20, d?.trainDoor === 'fault' ? C.red : C.text, true);
  text('进站状态', px + 10, 150, 13, C.dim);
  const stopText = d?.stopWin === 'aligned' ? '已对准停车点' : d?.stopWin === 'ahead' ? '前方有停车点' : d?.stopWin === 'short' ? '未到停车点' : d?.stopWin === 'over' ? '越过停车点' : '—';
  text(stopText, px + 10, 174, 17, C.text, true);
  text('发车信息', px + 10, 202, 13, C.dim);
  const depText = d && d.dep > 0 ? `发车 ${fmtTime(d.dep % 86400)}` : d?.departureBoard?.remaining !== undefined ? `倒计时 ${Math.max(0, Math.ceil(d.departureBoard.remaining))} s` : '—';
  text(depText, px + 80, 202, 16, C.blue, true);

  box(px, 236, 282, 96, C.panel, C.line);
  text('车门状态', px + 10, 256, 13, C.dim);
  text(`${t.doorSide ? (t.doorSide === 'L' ? '左侧' : t.doorSide === 'R' ? '右侧' : '双侧') : '—'} ${t.doors ? '开门' : t.doorClosing ? '关门中' : '关闭'}`,
    px + 10, 280, 17, C.text, true);
  text('发车顺序', px + 10, 306, 13, C.dim);
  text(d?.startReady ? '可发车' : d?.manualReady ? '人工可发车' : '等待', px + 80, 306, 17, d?.startReady || d?.manualReady ? C.green : C.dim, true);
  text('停站倒计时', px + 10, 328, 13, C.dim);
  text(d && d.dep >= 0 ? `${Math.max(0, Math.ceil(d.dep - now))} s` : '—', px + 100, 328, 16, C.blue, true);

  box(px, 340, 282, 52, '#eef8ff', C.line);
  text('CBTC 模式', px + 10, 362, 15, C.dim);
  text(t.comm && t.level === 'CBTC' ? 'CBTC' : t.level === 'CBTC' ? 'CBTC（通信中断）' : t.level, px + 110, 372, 20, C.blue, true);
  text('后备模式', px + 10, 384, 12, C.dim);
  text('—', px + 110, 384, 14, C.dim);

  // ---- 白底中文消息日志框
  box(px, 400, 282, 152, C.white, C.line);
  text('消息', px + 10, 420, 13, C.dim);
  const rows = (d?.log ?? []).slice(0, 5);
  if (!rows.length) text('—', px + 10, 446, 15, C.logText);
  rows.forEach((m, i) => {
    const color = m.k === 'alarm' ? C.red : m.k === 'warn' ? '#a06a00' : C.logText;
    text(`${fmtTime(m.t % 86400)} ${m.m}`, px + 10, 444 + i * 21, 13, color, false, 'left', 262);
  });

  // ---- 底栏：网压 / 风压 / 功能图标（实拍有表值，仿真不建模，占位）
  box(8, 570, CW - 16, 62, '#f4fbff', C.topEdge);
  text('网压', 22, 594, 12, C.dim); text('DC 1500 V', 22, 614, 15, C.text, true);
  text('风压', 140, 594, 12, C.dim); text('— kPa', 140, 614, 15, C.text, true);
  text('牵引', 250, 594, 12, C.dim); text(t.a > .05 ? 'M' : t.notch < 0 ? 'B' : '—', 250, 614, 15, C.text, true);
  text('速度', 320, 594, 12, C.dim); text(`${Math.round(t.v * 3.6)} km/h`, 320, 614, 15, C.text, true);
  const icons = ['主页', '车辆', '故障', '帮助'];
  icons.forEach((label, i) => {
    const x = 470 + i * 66;
    box(x, 580, 58, 40, C.btn, C.btnEdge, 1.5);
    text(label, x + 29, 605, 12, C.text, false, 'center');
  });
}
