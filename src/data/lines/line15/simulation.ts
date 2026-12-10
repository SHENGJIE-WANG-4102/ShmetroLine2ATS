import type { SimulationData, ServiceData } from '../../simulation';
import type { Period, Template } from '../../../sim/timetable';
import { LINE15_PHYSICS, LINE15_ENERGY } from './physics';
import { HEADWAYS } from './line15';
const H = (h: number, m = 0) => h * 3600 + m * 60;

/** 官方时段及大/小交路见 reference/line15/official-timetable.md：
 * 早高峰核心段 3:00–3:40（下行 200 秒、上行 225 秒），晚高峰核心段 4:30（270 秒）。 */
export const PEAK_HEADWAYS = {
  morning: { DN: HEADWAYS.morning.DN / 2, UP: HEADWAYS.morning.UP / 2 },
  evening: { DN: HEADWAYS.evening / 2, UP: HEADWAYS.evening / 2 },
};
const templates: Record<string, Template> = {
  opening: { id: 'opening', name: '早间过渡', desc: '全程车，逐渐接近高峰【假设】', pattern: ['big'], headway: 600 },
  morning: { id: 'morning', name: '工作日早高峰', desc: '全程/双柏路—古浪路 1:1；核心段下行 3 分 20 秒、上行 3 分 45 秒', pattern: ['big', 'small'], headway: PEAK_HEADWAYS.morning.DN, directionalHeadway: PEAK_HEADWAYS.morning, peak: true },
  offpeak: { id: 'offpeak', name: '工作日平峰', desc: '全程 8 分，官方表', pattern: ['big'], headway: HEADWAYS.offPeak },
  evening: { id: 'evening', name: '工作日晚高峰', desc: '全程/小交路 1:1；核心段 4 分 30 秒', pattern: ['big', 'small'], headway: PEAK_HEADWAYS.evening.DN, directionalHeadway: PEAK_HEADWAYS.evening, peak: true },
  weekend: { id: 'weekend', name: '双休日日间', desc: '全程 6 分 30 秒，无小交路', pattern: ['big'], headway: HEADWAYS.weekend },
  closing: { id: 'closing', name: '夜间过渡', desc: '全程车，至末班逐渐放疏【假设】', pattern: ['big'], headway: 600 },
};
const dayPeriods: Record<'weekday' | 'weekend', Period[]> = {
  weekday: [
    { from: H(4), to: H(7, 20), template: 'opening', label: '早间过渡', headway: 660, headwayTo: 400 },
    { from: H(7, 20), to: H(9, 20), template: 'morning', label: '早高峰' },
    { from: H(9, 20), to: H(16, 30), template: 'offpeak', label: '平峰' },
    { from: H(16, 30), to: H(20), template: 'evening', label: '晚高峰' },
    { from: H(20), to: H(24), template: 'closing', label: '夜间过渡', headway: 480, headwayTo: 780 },
  ],
  weekend: [
    { from: H(4), to: H(7), template: 'opening', label: '早间过渡', headway: 660, headwayTo: 390 },
    { from: H(7), to: H(21), template: 'weekend', label: '日间' },
    { from: H(21), to: H(24), template: 'closing', label: '夜间过渡', headway: 480, headwayTo: 900 },
  ],
};
const service = (): ServiceData => ({
  peaks: { morning: { DN: H(7, 20), UP: H(7, 20) }, evening: { DN: H(16, 30), UP: H(16, 30) } },
  overrides: [], openingSupplements: [], lateHeadway: 720, standby: [{ from: H(9, 30), need: H(22), to: H(22) }],
});
/** 无逐站客流实测。客流曲线与 35 万/25 万日目标均为【假设】，按通勤与休闲两种需求形状独立给出。 */
export const LINE15_SIMULATION: SimulationData = {
  physics: LINE15_PHYSICS, energy: LINE15_ENERGY,
  calibration: {
    dwellModel: 'station', // 图定停站按本线站表，5 秒粒度，官方首末班联合约束
    ridershipTarget: { weekday: 350000, weekend: 250000 }, // 【假设】无 15 号线客流公报
    peakSection: { day: 'weekday', from: 'SBL', to: 'GLU', hours: [[7 + 20 / 60, 9 + 20 / 60], [16.5, 20]] },
    profiles: {
      weekday: [[4, 0], [5.25, .1], [6, .35], [7.33, 1.8], [8.2, 3], [9.33, .7], [12, .6], [16, .7], [17.5, 2.4], [19, 1.3], [20, .6], [22, .2], [23.75, 0]],
      weekend: [[4, 0], [5.25, .08], [7, .4], [10, 1.1], [14, 1.2], [18, 1], [21, .5], [23.75, 0]],
    },
    tides: { weekday: { stationWeights: [], amplitude: 0, morning: 8, evening: 18, width: 2 }, weekend: { stationWeights: [], amplitude: 0, morning: 8, evening: 18, width: 2 } },
    // 【假设】自动门物理作业预算；6 节编组每侧 24 扇门。
    plannedDoorBudget: 12, plannedCloseBudget: 8, minDwell: 20,
    maxDwellBusy: 70, maxDwell: 60, doorsPerSide: 24, exchangePerDoor: 2.2,
  },
  // 全地下；无坡度资料，不模拟越江深槽，不继承其他线路地形。
  gradient: { depths: {}, stationDepth: 14, elevated: 12, ground: 1, flat: 115, ramp: .024, valley: .003, maxDip: 9, river: null },
  holiday: {
    calendar: [
      { from: '2026-05-01', to: '2026-05-05', name: '劳动节', days: 5, dayOffset: 1 },
      { from: '2026-09-30', to: '2026-09-30', name: '国庆', days: 7, dayOffset: 0 },
      { from: '2026-10-01', to: '2026-10-07', name: '国庆', days: 7, dayOffset: 1 },
    ],
    returnRuns: [],
    closure: null,
    surges: [],
  },
  pis: {
    timing: { pageMs: 8000, scrollingPageMs: 15000, footerMs: 3000, slideMs: 350, footerSlideMs: 300, englishWidthsPerSecond: .15 },
    defaults: { DN: 'GCP', UP: 'ZZG' },
    destinations: [
      { station: 'GCP', first: 'firstE', last: 'lastE', alternatives: [] },
      { station: 'ZZG', first: 'firstW', last: 'lastW', alternatives: [] },
      { station: 'GLU', first: 'firstE', last: 'lastE', alternatives: [] },
      { station: 'SBL', first: 'firstW', last: 'lastW', alternatives: [] },
    ],
    welcome: '欢迎乘坐上海轨道交通15号线', weatherNotice: '受设备或线路条件影响，列车限速运行',
  },
  topology: { wrapAfter: 'WZL' }, instructor: { previousIds: {}, events: [], scenarios: [] },
  timetable: {
    reference: { DN: 'WZL', UP: 'WZL' }, carryMainlineMoves: true, positioningRevenue: false, preserveRevenueRoutes: true,
    templates, dayPeriods, shownPeriods: dayPeriods,
    dwellBands: { weekday: [{ from: 0, to: Infinity, value: 1 }], weekend: [{ from: 0, to: Infinity, value: 1 }] },
    runBands: { weekday: [{ from: 0, to: Infinity, value: 1 }], weekend: [{ from: 0, to: Infinity, value: 1 }] },
    // 用户决定：正线不过夜；开运营前两列巡道车分别从元江路、陈太路出发。
    patrols: [{ depot: 'YJL', via: ['SBL', 'ZZG'] }, { depot: 'CTL', via: ['JQL', 'GCP'] }],
    serviceData: {
      weekday: service(),
      weekend: { ...service(), peaks: {} },
    },
    // 【假设】基地非载客整备及出车窗口，不代表新增营业首班。
    opening: { outerAlternation: 0, stockUntil: H(28), redirectFrom: H(4), emptyFeedersFrom: H(20), feederUntil: H(26), stableUntil: H(10), dayStart: H(4), defaultStableDeparture: H(6) },
    outerBandMargin: 0, overlays: [],
    terminals: {
      core: ['SBL', 'GLU'], circulate: ['SBL', 'GLU'],
      depot: { ZZG: 'YJL', GCP: 'CTL', SBL: 'YJL', GLU: 'CTL' },
      capacity: { ZZG: 3, GCP: 3, SBL: 2, GLU: 2 }, maxPresent: { ZZG: 3, GCP: 3, SBL: 2, GLU: 2 },
    },
    firstOrigins: [], openingGuards: [], closingDepotMoves: [],
  },
};
