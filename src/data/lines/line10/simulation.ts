import type { SimulationData, ServiceData } from '../../simulation';
import type { Period, Template } from '../../../sim/timetable';
import { LINE10_PHYSICS, LINE10_ENERGY } from './physics';

const H = (h: number, m = 0) => h * 3600 + m * 60;

/** 官方间隔（reference/line10/official-timetable.md，2026-12-11）：
 * 工作日早高峰 核心 2'30"、虹桥—龙溪路 3–5'、航中路—龙溪路 6'45"–9'、江湾体育场—基隆路 3'45"–6'；
 * 平峰 核心 4'、虹桥 6'、支线 12'、东段 6'；晚高峰 核心 3'、虹桥 4'30"、支线 9'、东段 4'30"。
 * 双休日核心 3'45"、虹桥 6'、支线 10'、江湾体育场—新江湾城 5'、新江湾城—基隆路 10'。
 *
 * 交路（用户决定 2026-12-11）：主线贯通（虹桥火车站—基隆路）、支线贯通（航中路—基隆路）交替，
 * 工作日高峰加开虹桥/航中路—江湾体育场小交路（江湾体育场两条中间折返线），周末短交路收到
 * 新江湾城（双岛夹单线折返），使各分段间隔贴合官方表。
 * 八槽一轮（每个模板 8 槽）：工作日 big×3 + branch×2 + shortHQT×2 + shortHZL×1，
 * 平衡算出虹桥 5/8、支线 3/8、东段 5/8；周末另用 extHQT/extHZL 到新江湾城，让
 * 江湾体育场—新江湾城 12 班/时、新江湾城—基隆路 6 班/时。 */
const WEEKDAY_PATTERN = ['big', 'branch', 'shortHQT', 'big', 'branch', 'shortHQT', 'big', 'shortHZL'];
// 双休日三条到新江湾城终到的交路放到槽位 1、4、7（间隔 675/675/450 s）：新江湾城只有一条
// 中间折返线，到发占用从到站算到下一班发车，两条终到车 225 s 挨着到会重叠（实测校验期）。
const WEEKEND_PATTERN = ['big', 'extHQT', 'shortHQT', 'branch', 'extHQT', 'shortHZL', 'big', 'extHZL'];
const templates: Record<string, Template> = {
  opening: { id: 'opening', name: '早间过渡', desc: '虹桥火车站、航中路两条支线往基隆路，逐渐接近高峰【假设】', pattern: ['big', 'branch'], headway: 600 },
  morning: { id: 'morning', name: '工作日早高峰', desc: '八槽：虹桥 5、航中路 3，江湾体育场小交路 3；核心段平均2分30秒', pattern: WEEKDAY_PATTERN, headway: 150, peak: true },
  morningTail: { id: 'morningTail', name: '工作日早高峰', desc: '同早高峰八槽，放到3分30秒退峰', pattern: WEEKDAY_PATTERN, headway: 210, peak: true, continuePattern: true },
  // 早高峰开始的一段：上行小交路车还没到江湾体育场（第一列下行小交路要 40 分钟后才到），
  // 先只开全程车，等下行短交路把车送到后再并入八槽【假设，同 11 号线 morningUpEarly 的做法】。
  morningUpBuild: { id: 'morningUpBuild', name: '工作日早高峰', desc: '早高峰上行先开的一段：只开全程车，等江湾体育场有车再接小交路', pattern: ['big', 'branch'], headway: 300 },
  // 双休日 07:00 一开门就到 3'45" 的核心密度，但虹桥火车站的短交路车要等港城路早间调车
  // 到位（08:20 前），先开全程车【假设，同工作日早高峰建段】。
  weekendBuild: { id: 'weekendBuild', name: '双休日早间', desc: '双休日开门后先开全程车，等车到位再接小交路', pattern: ['big', 'branch'], headway: 300 },
  offpeak: { id: 'offpeak', name: '工作日平峰', desc: '八槽：虹桥 5、航中路 3、江湾体育场小交路 3；核心段平均4分', pattern: WEEKDAY_PATTERN, headway: 240 },
  evening: { id: 'evening', name: '工作日晚高峰', desc: '八槽：核心段平均3分，虹桥4分30秒、支线9分、东段4分30秒', pattern: WEEKDAY_PATTERN, headway: 180, peak: true },
  weekend: { id: 'weekend', name: '双休日日间', desc: '八槽：虹桥 5、航中路 3；江湾体育场—新江湾城5分、新江湾城—基隆路10分', pattern: WEEKEND_PATTERN, headway: 225 },
  closing: { id: 'closing', name: '夜间过渡', desc: '全程车，至末班逐渐放疏【假设】', pattern: ['big', 'branch'], headway: 600 },
  late: { id: 'late', name: '末班前', desc: '全程车至末班逐渐放疏', pattern: ['big', 'branch'], headway: 600 },
};
const dayPeriods: Record<'weekday' | 'weekend', Period[]> = {
  weekday: [
    { from: H(4), to: H(6), template: 'opening', label: '早间过渡', headway: 600 },
    { from: H(6), to: H(7, 30), template: 'opening', label: '早间过渡', headway: 600, headwayTo: 300 },
    { from: H(7, 30), to: H(9), template: 'morning', label: '早高峰' },
    { from: H(9), to: H(9, 30), template: 'morningTail', label: '早高峰退峰' },
    { from: H(9, 30), to: H(17, 30), template: 'offpeak', label: '平峰' },
    { from: H(17, 30), to: H(20), template: 'evening', label: '晚高峰' },
    { from: H(20), to: H(22, 30), template: 'closing', label: '夜间过渡', headway: 300, headwayTo: 420 },
    { from: H(22, 30), to: H(24), template: 'closing', label: '末班前', headway: 420 },
  ],
  weekend: [
    { from: H(4), to: H(6), template: 'opening', label: '早间过渡', headway: 600 },
    { from: H(6), to: H(7), template: 'opening', label: '早间过渡', headway: 600, headwayTo: 420 },
    { from: H(7), to: H(8, 20), template: 'weekendBuild', label: '日间建段' },
    { from: H(8, 20), to: H(22, 30), template: 'weekend', label: '日间' },
    // 周五、周六核心段延时到 00:00 由 FIXED_LATE_TRAINS（WEEKEND_EXT）覆盖，常规末班仍按 22:30 收；
    // 西段、支线、新江湾城—基隆路东段不再生成 22:30 后的常规车。
  ],
};
const weekdayPeaks: ServiceData['peaks'] = {
  morning: { DN: H(7, 30), UP: H(7, 30) },
  evening: { DN: H(17, 30), UP: H(17, 30) },
};
const service = (lateHeadway = 900): ServiceData => ({ peaks: {}, overrides: [], openingSupplements: [], lateHeadway, standby: [] });

/** 官网首班车在始发站的钟点（reference/line10/official-timetable.md）：航中路 05:30 往基隆路；
 * 新江湾城 05:25 往虹桥火车站、05:30 往航中路（首班由港城路停车场出段）；基隆路 05:30 往航中路。
 * 虹桥火车站 05:25、基隆路 05:25 往虹桥火车站由 trunk 首班曲线自然生成，不另列。 */
const firstOrigins: SimulationData['timetable']['firstOrigins'] = [
  { dir: 'DN', from: 'HZL', to: 'JLL', dep: H(5, 30) },
  { dir: 'UP', from: 'XJWC', to: 'HQT', dep: H(5, 25) },
  { dir: 'UP', from: 'XJWC', to: 'HZL', dep: H(5, 30) },
  { dir: 'UP', from: 'JLL', to: 'HZL', dep: H(5, 30) },
];

/** 运营前巡道车（用户决定 2026-12-11）：从吴中路定修段覆盖支线与主线西段，港城路停车场覆盖
 * 东段与主线；跑完在终点等第一趟发车。出车与走行按 POSSESSIONS.morningUntil 与排图自然排。 */
const patrols: SimulationData['timetable']['patrols'] = [
  { depot: 'WZL', via: ['LBXC', 'HZL'] },             // 支线：吴中路→龙柏新村→航中路，接航中路首班
  { depot: 'GCL', via: ['GQX', 'JLL'] },              // 主线东段：港城路→高桥西→基隆路
  { depot: 'GCL', via: ['GQX', 'HQT'] },              // 主线西段：港城路→高桥西→虹桥火车站
];

export const LINE10_SIMULATION: SimulationData = {
  physics: LINE10_PHYSICS, energy: LINE10_ENERGY,
  calibration: {
    dwellModel: 'station',
    // 10 号线日客流约 80–100 万人次【假设】；每日在中心值 ±5% 内抽。
    ridershipTarget: { weekday: Math.round(950000 / 1.05), weekend: Math.round(750000 / .95) },
    peakSection: { day: 'weekday', from: 'LXL', to: 'XJWC', hours: [[7, 9.5], [16.5, 19.5]] },
    profiles: {
      weekday: [[4, 0], [5.25, .1], [6, .35], [7, 1.8], [8, 3], [9.5, .7], [12, .6], [16, .7], [17.5, 2.3], [19, 1.2], [20, .6], [22, .2], [23.75, 0]],
      weekend: [[4, 0], [5.25, .08], [7, .4], [10, 1.1], [14, 1.2], [18, 1], [21, .5], [23.75, 0]],
    },
    tides: {
      weekday: { stationWeights: [], amplitude: 0, morning: 8, evening: 18, width: 2 },
      weekend: { stationWeights: [], amplitude: 0, morning: 8, evening: 18, width: 2 },
    },
    plannedDoorBudget: 12, plannedCloseBudget: 8, minDwell: 20,
    maxDwellBusy: 70, maxDwell: 60, doorsPerSide: 40, exchangePerDoor: 2.2,
  },
  // 全线地下，东部国帆路—双江路跨越黄浦江后出洞，双江路—基隆路为高架。越江深槽【假设】。
  gradient: { depths: {}, stationDepth: 14, elevated: 12, ground: 1, flat: 115, ramp: .024, valley: .003, maxDip: 9,
    river: { from: '国帆路', to: '双江路', depth: 34, grade: .027 } },
  holiday: { calendar: [], returnRuns: [], closure: null, surges: [] },
  pis: {
    timing: { pageMs: 8000, scrollingPageMs: 15000, footerMs: 3000, slideMs: 350, footerSlideMs: 300, englishWidthsPerSecond: .15 },
    defaults: { DN: 'JLL', UP: 'HQT' },
    destinations: [
      { station: 'JLL', first: 'firstE', last: 'lastE', alternatives: [{ station: 'XJWC' }] },
      { station: 'HQT', first: 'firstW', last: 'lastW', alternatives: [] },
      { station: 'HZL', first: 'firstW2', last: 'lastW2', alternatives: [] },
    ],
    welcome: '欢迎乘坐上海轨道交通10号线', weatherNotice: '受设备或线路条件影响，列车限速运行',
  },
  topology: { wrapAfter: 'NJDL' },
  instructor: { previousIds: {}, events: [], scenarios: [] },
  timetable: {
    reference: { DN: 'NJDL', UP: 'NJDL' },
    carryMainlineMoves: true,
    positioningRevenue: { from: H(7), to: H(21) },
    preserveRevenueRoutes: true,
    templates,
    dayPeriods, shownPeriods: dayPeriods,
    dwellBands: { weekday: [{ from: 0, to: Infinity, value: 1 }], weekend: [{ from: 0, to: Infinity, value: 1 }] },
    runBands: { weekday: [{ from: 0, to: Infinity, value: 1 }], weekend: [{ from: 0, to: Infinity, value: 1 }] },
    serviceData: {
      weekday: { ...service(900), peaks: weekdayPeaks, overrides: [
        { from: H(7, 30), to: H(8, 20), template: 'morningUpBuild', dir: 'UP', label: '早高峰' },
      ] },
      weekend: { ...service(720), peaks: {}, overrides: [] },
    },
    // 【假设】早间从吴中路向港城路调车（空车经龙溪路下行，约 65 min）：虹桥火车站只能由
    // 港城路方向下行到达，早高峰前的短交路回送要靠港城路库存；实测未见到空放，按运营需要排。
    // 双休日延时（虹桥火车站—新江湾城 22:47—00:00）把西端车都留在虹桥火车站，只有港城路能接；
    // 夜里再把港城路的车空送回吴中路，补次日西部早班的缺口（配线决定：反向到不了虹桥火车站）。
    depotTransfers: [
      { from: 'WZL', to: 'GCL', dep: [H(5, 30), H(5, 40), H(5, 50), H(6), H(6, 10), H(6, 20), H(6, 30)], days: ['weekday'] },
      // 双休日延时运营后东段车都留在港城路，夜里空 2 列回吴中路，补次日西部早班的缺口；
      // 放在最后一批正线车回段之后（00:57 以后），不和回段共用咽喉。
      { from: 'GCL', to: 'WZL', dep: [H(25, 10), H(25, 40)], days: ['weekend'] },
    ],
    opening: { outerAlternation: 0, stockUntil: H(12), redirectFrom: H(5), emptyFeedersFrom: H(20), feederUntil: H(26), stableUntil: H(10), dayStart: H(4), defaultStableDeparture: H(6) },
    outerBandMargin: 0,
    overlays: [],
    terminals: {
      trunk: ['HQT', 'JLL'],
      routes: {
        branch: ['HZL', 'JLL'],
        shortHQT: ['HQT', 'JWTC'],
        shortHZL: ['HZL', 'JWTC'],
        extHQT: ['HQT', 'XJWC'],
        extHZL: ['HZL', 'XJWC'],
      },
      core: ['LXL', 'XJWC'],
      circulate: ['HQT', 'HZL', 'LXL', 'XJWC', 'JLL'],
      // 虹桥火车站只能由港城路方向下行到达，从站西车挡也没法折返进支线（龙溪路支线汇入为
      // 单向），所以它的车只能回港城路停车场【按配线图接法】。
      depot: { HQT: 'GCL', HZL: 'WZL', XJWC: 'GCL', JWTC: 'GCL', JLL: 'GCL' },
      // 虹桥火车站：站台两线 + 站西两尾轨 + 两条中间线可同时停 6 列【假设，按配线图股道数折算】；
      // 新江湾城：中间折返线 + 两侧正线站台可同时停 3 列【假设】。
      capacity: { HQT: 6, HZL: 2, XJWC: 1, JWTC: 3, JLL: 4 },
      maxPresent: { HQT: 6, HZL: 2, XJWC: 3, JWTC: 3, JLL: 4 },
    },
    firstOrigins, patrols,
    openingGuards: [], closingDepotMoves: [],
  },
};
