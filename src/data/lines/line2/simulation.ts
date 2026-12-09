/** 2 号线原有运行图、训练场景数据；搬迁保持逐项不变。 */
import type { DayType } from '../../../sim/model';
import type { Template, Period, OverlayPreset } from '../../../sim/timetable';
import type { ClockBand, ServiceData, SimulationData } from '../../simulation';
import { SIMULATION_EXTRAS } from './simulationExtras';
import { INSTRUCTOR_DATA } from './scenarios';
import { OFFPEAK_SECTION_RUN_BANDS } from './running';
const H = (h: number, m = 0) => h * 3600 + m * 60;
/** 一个发车时隙一格：数字格是那一格的车次种类，其余开到机场 */
const slots = (count: number, at: Record<number, string>) => Array.from({ length: count }, (_, k) => at[k] ?? 'big');
// 工作日晚间回库车次（D270，用户决定 2026-12-06）：东行每 3'00" 一班，其中几班在龙阳路或远东大道终到、直接入段；
// 下标是该班在淞虹路的发车时隙（19:46:45 起每 3'00"，21:05 起每 4'00"），注释写它过淞虹路的钟点。
// 依据 docs/field/*：龙阳路回库约 20:30、20:42–45、20:54–21:01、21:12；远东大道约 19:56、20:48–55、21:07、21:22（±3 min）。
const RETURNS_EARLY = slots(27, {
  4: 'returnYDD', // 19:58
  15: 'returnLYL', // 20:31
  19: 'returnLYL', // 20:43
  21: 'returnYDD', // 20:49
  23: 'returnYDD', // 20:55
});
const RETURNS_LATE = slots(6, {
  0: 'returnYDD', // 21:08
  1: 'returnLYL', // 21:12
  4: 'returnYDD', // 21:24
});
// 西行（广兰路发车时隙，21:02 起每 4'00"）：浦东机场 20:34、20:57 发的两班在淞虹路终到入北翟路，其余开到蟠祥路。
// 依据 docs/field/field-2026-11-13-12-04-pis.md 世纪大道西行 20:53–21:06 全部开往蟠祥路；10-21、10-26、11-13 龙阳路西行 21:02–21:19 同。
const RETURNS_UP = slots(10, {
  3: 'returnSHR', // 机场 20:34
  9: 'returnSHR', // 机场 20:58
});
const TEMPLATES: Record<string, Template> = {
  weekdayAM: {
    id: 'weekdayAM', name: '工作日早高峰', desc: '大小交路交替：大—大—小，淞虹路—广兰路 2\'30"，外段平均 3\'45"',
    pattern: ['big', 'big', 'small'], headway: 150, peak: true, openingAlternation: true, phase: { DN: 2 },
  },
  weekdayPM: {
    id: 'weekdayPM', name: '工作日晚高峰', desc: '大小交路交替：大—大—小，淞虹路—广兰路 3\'00"，外段 4\'30"',
    pattern: ['big', 'big', 'small'], headway: 180, peak: true, phase: { UP: 2 },
  },
  weekdayAMTail: {
    id: 'weekdayAMTail', name: '早高峰退出', desc: '2:1 交路逐步退出早高峰', // 【假设】
    pattern: ['big', 'big', 'small'], headway: 210,
  },
  weekdayOff: {
    id: 'weekdayOff', name: '工作日平峰', desc: '单一大交路 5\'00"', pattern: ['big'], headway: 300,
  },
  weekdayEvening: {
    id: 'weekdayEvening', name: '工作日夜间平峰', desc: '单一大交路 7\'00"', pattern: ['big'], headway: 420,
  },
  weekdayPMTail: {
    id: 'weekdayPMTail', name: '晚高峰延续', desc: '2:1 延至约20:55，间隔由2\'45"逐步增至4\'00"', // 【假设】 piecewise-linear interpolation
    pattern: ['big', 'big', 'small'], headway: 165, continuePattern: true,
  },
  weekdayNight: {
    id: 'weekdayNight', name: '晚间大交路', desc: '21:00附近原小交路时隙改开机场车，3\'00"向末班8\'00"插值', // 【假设】
    pattern: ['big'], headway: 180,
  },
  weekdayReturns: {
    id: 'weekdayReturns', name: '晚间回库车次', desc: '东行 3\'00"，部分班次龙阳路、远东大道终到入段', pattern: RETURNS_EARLY, headway: 180,
  },
  weekdayReturnsTail: {
    id: 'weekdayReturnsTail', name: '晚间回库车次（4 分间隔）', desc: '东行 4\'00"，部分班次龙阳路、远东大道终到入段', pattern: RETURNS_LATE, headway: 240,
  },
  weekdayUpReturns: {
    id: 'weekdayUpReturns', name: '晚间西行回库车次', desc: '西行 4\'00"，机场发两班淞虹路终到入段', pattern: RETURNS_UP, headway: 240,
  },
  weekend: {
    // D173：官方双休日08:30–20:30平均4'00"。
    id: 'weekend', name: '双休日/节假日', desc: '全天单一大交路，日间 4\'00"', pattern: ['big'], headway: 240,
  },
  firstLast: {
    id: 'firstLast', name: '首末班及收车', desc: '首班 05:25 起 7\'00"；21:57 后蟠祥路—广兰路 8\'00"，末班后回段/存车',
    pattern: ['big'], headway: 420,
  },
};

const DAY_PERIODS: Record<DayType, Period[]> = {
  weekday: [
    { from: H(4), to: H(6, 5), template: 'firstLast', label: '首班/早间' },
    { from: H(6, 5), to: H(7, 40), template: 'weekdayOff', headway: 300, label: '早高峰前过渡' },
    { from: H(7, 40), to: H(10), template: 'weekdayAM', label: '早高峰' },
    { from: H(10), to: H(10, 40), template: 'weekdayAMTail', headway: 190, headwayTo: 270, label: '早高峰退出' }, // 【假设】
    { from: H(10, 40), to: H(18, 15), template: 'weekdayOff', label: '平峰' },
    { from: H(18, 15), to: H(19, 30), template: 'weekdayPM', label: '晚高峰' },
    // D72: 19:44 observed ~165 s, 20:43 observed ~240 s. The
    // interpolation between observations is 【假设】, with a 12-min 2:1
    // cycle by 20:45. This band does not pre-position a second peak wave.
    { from: H(19, 30), to: H(19, 45), template: 'weekdayPMTail', label: '晚高峰延续' },
    { from: H(19, 45), to: H(20, 45), template: 'weekdayPMTail', headway: 165, headwayTo: 240, label: '晚高峰间隔渐长' },
    { from: H(20, 45), to: H(20, 55), template: 'weekdayNight', headway: 240, label: '小交路收车后' },
    { from: H(20, 55), to: H(21), template: 'weekdayNight', headway: 240, headwayTo: 180, label: '机场车接替时隙' }, // 【假设】
    { from: H(21), to: H(21, 40), template: 'weekdayNight', headway: 240, label: '晚间大交路' }, // 【假设】
    { from: H(21, 40), to: H(28), template: 'firstLast', headway: 240, label: '末班/收车' },
  ],
  weekend: [
    { from: H(4), to: H(6, 40), template: 'firstLast', label: '首班/早间' },
    { from: H(6, 40), to: H(7, 40), template: 'weekend', headway: 360, label: '早间过渡' },
    { from: H(7, 40), to: H(21), template: 'weekend', label: '双休日日间' },
    { from: H(21), to: H(21, 40), template: 'weekdayEvening', label: '夜间' },
    { from: H(21, 40), to: H(28), template: 'firstLast', headway: 480, label: '末班/收车' },
  ],
};

const SHOWN_PERIODS: Record<DayType, Period[]> = {
  weekday: [
    { from: H(4), to: H(6, 5), template: 'firstLast', label: '首班/早间' },
    { from: H(6, 5), to: H(6, 45), template: 'weekdayOff', label: '早高峰前过渡' },
    { from: H(6, 45), to: H(10), template: 'weekdayAM', label: '早高峰' },
    { from: H(10), to: H(10, 45), template: 'weekdayAMTail', label: '早高峰退出' },
    { from: H(10, 45), to: H(17), template: 'weekdayOff', label: '平峰' },
    { from: H(17), to: H(17, 30), template: 'weekdayOff', label: '晚高峰前过渡' },
    { from: H(17, 30), to: H(20, 30), template: 'weekdayPM', label: '晚高峰' },
    { from: H(20, 30), to: H(21, 30), template: 'weekdayPMTail', label: '晚高峰退出' },
    { from: H(21, 30), to: H(22, 30), template: 'weekdayNight', label: '夜间' },
    { from: H(22, 30), to: H(28), template: 'firstLast', label: '末班/收车' },
  ],
  weekend: DAY_PERIODS.weekend,
};

const DWELL_BANDS: Record<DayType, ClockBand[]> = {
  weekday: [
    // D171 用户决定2026-11-03：首末班只压客流项；沿用既有收班低客流系数【假设】。
    { from: 0, to: H(6, 5), value: 0.418 },
    { from: H(6, 5), to: H(6, 50), value: 1 },
    { from: H(6, 50), to: H(9, 30), value: 0.8 },
    { from: H(9, 30), to: H(16, 50), value: 1 },
    { from: H(16, 50), to: H(19, 30), value: 0.8 },
    // D138【假设】: existing evening band fitted to the seven ride-east samples.
    { from: H(19, 30), to: H(20, 30), value: 1.2 },
    // D163【假设】: field dwell after 20:30, median 47.55 s (n=11, D129); factor 1 averages 47.5 s.
    { from: H(20, 30), to: H(22, 30), value: 1 },
    { from: H(22, 30), to: Infinity, value: 0.418 },
  ],
  weekend: [
    { from: 0, to: H(6, 40), value: 0.418 },
    { from: H(6, 40), to: H(21), value: 1.05 },
    { from: H(21), to: H(21, 40), value: 0.918 },
    { from: H(21, 40), to: Infinity, value: 0.418 },
  ],
};

const RUN_BANDS: Record<DayType, ClockBand[]> = {
  weekday: [
    // D163【假设】: field runs 20:30–21:45 are 31.5% over the level-1 physical run
    // (median, n=11, D129); level 4 budgets 32.6%, level 1 18.2% (evening peak field 18.3%).
    // The published last trains (from 21:57) fit level 1 with ~45 s dwells (D129), so
    // level 1 again from 21:40, where the existing level-4 band had no sample.
    // D171平峰另按running.ts逐区间标定；未覆盖处仍用原一级。
    { from: 0, to: H(20, 30), value: 1 },
    { from: H(20, 30), to: H(21, 40), value: 4 },
    { from: H(21, 40), to: Infinity, value: 1 },
  ],
  weekend: [
    { from: 0, to: H(21, 40), value: 1 },
    { from: H(21, 40), to: Infinity, value: 4 },
  ],
};

const SERVICE_DATA: Record<DayType, ServiceData> = {
  weekday: {
    openingUp: { at: H(5, 35) + 30, headway: 450, template: 'weekdayOff', label: '西行开班疏班' }, // 【假设】
    denseUp: H(6, 55),
    openingDn: [{ to: H(6, 10), headway: 225 }, { to: Infinity, headway: 180 }],
    peaks: { weekdayAM: {}, weekdayPM: { DN: H(17), UP: H(17, 24), upEnd: H(20, 20) } },
    overrides: [
      { dir: 'UP', from: H(18, 55), to: H(19, 25), template: 'weekdayNight', headway: 180, label: '西段退峰前三分钟连续大交路' }, // 【假设】由实拍S1/S2反推参考站波次
      // D173：10-16淞虹路东行PIS 20:55～21:07约3分钟（含两列淞虹路起机场车），21:07后3.6～4分钟；高德世纪公园3分钟至21:44。
      { dir: 'DN', from: H(19, 45), to: H(21, 5), template: 'weekdayReturns', headway: 180, label: '西段东行三分钟延续' },
      { dir: 'DN', from: H(21, 5), to: H(21, 28), template: 'weekdayReturnsTail', headway: 240, label: '东行四分钟回库延续' },
      // 广兰路小交路末班约 20:30（用户观察）：晚高峰延续的 2:1 间隔渐长到此为止，之后西行全开机场车，间隔接着渐长到 4'00"
      { dir: 'UP', from: H(20, 26), to: H(20, 45), template: 'weekdayNight', headway: 216, headwayTo: 240, label: '西行小交路收车后' },
      { dir: 'UP', from: H(21), to: H(21, 40), template: 'weekdayUpReturns', headway: 240, label: '西行回库车次' },
      // D173：官方早高峰到10:00。高德9:45–10:45东行核心段与西段外段车数相当（北新泾17、虹桥2号航站楼18～19），
      // 即退峰时东行全开大交路、不再从淞虹路发小交路；起点取官方外段3'45"，渐变到平峰5'00"。
      { dir: 'DN', from: H(10), to: H(10, 40), template: 'weekdayOff', headway: 225, headwayTo: 300, label: '东行早高峰退出' },
    ],
    // 【假设】 LYL depot origins fill the western opening wave while GLL is sparse.
    openingSupplements: [
      { from: 0, to: H(5, 35), headway: 450, terminal: 'PXL' },
      { from: H(5, 35), to: H(5, 50), headway: 225, terminal: 'PXL' },
      { from: H(5, 50), to: H(6, 10), headway: 225, terminal: 'PXL' },
      { from: H(6, 10), to: H(6, 30), headway: 225, terminal: 'PXL' },
      { from: H(6, 30), to: H(6, 40), headway: 225, terminal: 'SHR' },
      { from: H(6, 40), to: H(7, 10), headway: 150, terminal: 'SHR' },
    ],
    lateHeadway: 240,
    // 12-08 实拍：空车 23:23:04 低速通过浦东南路，浦东机场始发，经淞虹路回北翟路。
    followingReturns: [{ from: 'PDA', depot: 'BZL', reference: 'PDN', pass: H(23, 23) + 4 }],
    standby: [{ from: H(11, 30), need: H(16), to: H(20, 30) }],
  },
  weekend: {
    peaks: {}, overrides: [], openingSupplements: [], lateHeadway: 480,
    standby: [{ from: H(9), need: H(21), to: H(21) }],
  },
};

const OPENING = {
  defaultStableDeparture: H(6),
  outerAlternation: H(7, 10),
  stockUntil: H(10), redirectFrom: H(7), emptyFeedersFrom: H(20),
  feederUntil: H(26), stableUntil: H(10), dayStart: H(4),
};

const OVERLAY_PRESETS: OverlayPreset[] = [
  { id: 'ciie', label: '进博会保障加开', from: H(9, 30), to: H(17, 30), a: 1, b: 22, headway: 900, desc: '国家会展中心 ↔ 广兰路 区间加开，平峰每15分钟一列（各方向）' },
  { id: 'hongqiao', label: '虹桥枢纽大客流加开', from: H(20), to: H(22, 30), a: 2, b: 22, headway: 720, desc: '虹桥火车站 ↔ 广兰路 区间加开，夜间每12分钟一列（虹桥火车站无折返条件，加开车延至国家会展中心折返）' },
];


export const SIMULATION: SimulationData = {
  ...SIMULATION_EXTRAS,
  topology: { wrapAfter: 'LJZ' },
  timetable: {
    carryMainlineMoves: true,
    // 【假设】 Broad preferred windows are soft costs, not restrictions.
    duty: { yardPreferences: {
      exitDirections: [
        { depot: 'CSD', direction: 'UP', penalty: 3600 },
        { depot: 'LYD', direction: 'UP', penalty: 3600 },
        { depot: 'BZL', direction: 'DN', penalty: 3600 },
      ],
      movements: [
        { depot: 'CSD', kind: 'in', from: H(10), to: H(12), penalty: 3600 },
        { depot: 'CSD', kind: 'out', from: H(15), to: H(16,30), penalty: 3600 },
      ],
    } },
    diagnostics: {
      firstLastLabels: ['last→airport', 'last→蟠祥路', 'last→广兰路'],
      gaode: { directory: 'reference/timetable-gaode', checks: [['北新泾', 'UP'], ['世纪公园', 'UP'], ['世纪公园', 'DN'], ['张江高科', 'UP'], ['张江高科', 'DN']],
        windows: [[360,660],[960,1410]], reference: { stations: ['川沙','凌空路','远东大道','海天三路','浦东1号2号航站楼'], from: 8, to: 24 } },
    },
    templates: TEMPLATES, dayPeriods: DAY_PERIODS, shownPeriods: SHOWN_PERIODS,
    dwellBands: DWELL_BANDS, runBands: RUN_BANDS, serviceData: SERVICE_DATA,
    sectionRunBands: { weekday: OFFPEAK_SECTION_RUN_BANDS, weekend: OFFPEAK_SECTION_RUN_BANDS },
    // 用户决定（2026-11-05，D178）：下行末班官方远东大道 23:22 发、机场 23:31 到，按标定时分
    // （零余量）加最短停站仍晚 1 s；末班在远东大道→海天三路快 2 s。依据：该段录音比物理下界
    // 快约 15.9 s（running.ts D171 残差）。
    lastTrainRunGain: [{ from: 'YDD', to: 'HTS', s: 2 }],
    // 12-08 实拍：3013 次（世纪大道 23:10:06、上海科技馆 23:12:48）在上海科技馆终到，不再开到龙阳路。
    // 依据：视频 231421（23:14:29 车头进上海科技馆站东折返线、23:14:55 车尾通过、X1703 转红）、世纪大道 23:03 东行
    // PIS 第二班 23:10:15 上海科技馆、车内 PIS 23:12:42 到达上海科技馆。清客后在天窗内进折返线过夜（OPERATIONS.overnightStabling）。
    lateTermini: [{ from: 'PXL', to: 'KJG', arr: H(23, 12), days: ['weekday'] }],
    opening: OPENING, outerBandMargin: 1200, overlays: OVERLAY_PRESETS,
    terminals: {
      // 回库车次：蟠祥路发车，龙阳路 / 远东大道终到，车直接入龙阳路段 / 川沙停车场（D270）
      routes: { returnLYL: ['PXL', 'LYL'], returnYDD: ['PXL', 'YDD'], returnSHR: ['SHR', 'PDA'] },
      oneWay: { returnLYL: 'DN', returnYDD: 'DN', returnSHR: 'UP' },
      withdrawals: { returnLYL: 'LYD', returnYDD: 'CSD', returnSHR: 'BZL' },
      core: ['SHR', 'GLL'], insertOrigin: 'LYL', overflowWithdrawal: 'PDA', // D268：原为 YDD（经川沙收车），晚间川沙一边收车一边出段，改走到线路尽头
      // 用户决定（2026-11-08/11-10）：东端靠截短、延伸交路配平车，不在远东大道站台换端出入段
      balanceRoutes: true,
      circulate: ['SHR', 'GLL', 'GJH', 'LYL', 'YDD'],
      depot: { PXL: 'BZL', PDA: 'CSD', SHR: 'BZL', GLL: 'LYD', GJH: 'BZL', HQZ: 'BZL', LYL: 'LYD', YDD: 'CSD' },
      capacity: { PXL: 3, PDA: 3, SHR: 3, GJH: 3, HQZ: 2 },
      maxPresent: { PXL: 3, PDA: 3, SHR: 2, GJH: 3, HQZ: 2 },
    },
    // 【假设】2026-12-05（D268）：首班前三趟巡道车，每趟接终点站的第一趟发车，后面跟空放出段的车。
    // 依据：12/2 实拍（海天三路）05:39 一列巡道车往机场、其后 05:45、05:53、06:02 空车往机场；北翟路 → 机场约 58 min，
    // 与 05:39 过海天三路吻合。龙阳路 → 蟠祥路（上行线）、川沙 → 广兰路（上行线东段）的路线和时刻没有官方资料或实拍，
    // 按「每条正线首班前被走过」补；推翻它的证据：蟠祥路下行首班之前有别的车先走过上行线。
    patrols: [
      { depot: 'BZL', via: ['SHR', 'PDA'] },
      { depot: 'LYD', via: ['LYL', 'PXL'] },
      { depot: 'CSD', via: ['YDD', 'GLL'] },
    ],
    firstOrigins: [
      { dir: 'UP', from: 'LYL', to: 'PXL', dep: H(5, 20) },
      { dir: 'UP', from: 'GLL', to: 'PXL', dep: H(5, 28) },
      { dir: 'DN', from: 'GLL', to: 'PDA', dep: H(6) },
    ],
    openingGuards: [{ station: 'GLL', dir: 'DN', until: H(6) }],
    closingDepotMoves: [{ station: 'GLL', dir: 'DN', depot: 'CSD' }],
  },
  instructor: INSTRUCTOR_DATA,
};
