import type { CoreLineData, CrossoverDef, DepotDef, LoopDef, PairDef, SidingDef, StationData, TailDef } from '../../types';

/** 10号线：虹桥火车站—基隆路主线，航中路—紫藤路—龙柏新村支线在龙溪路汇入（Y 形）。
 *
 * 站序、站间距、站台型式、配线：reference/line10/line10-layout-pdf.md（全网配线 V2025.26.2 逐站读图）。
 * 支线写在主线前面（同 L11-06）：航中路→紫藤路→龙柏新村，龙柏新村 joins 龙溪路；
 * 主线从虹桥火车站写到基隆路。整张表从头到尾为下行方向（DN 往基隆路，UP 往虹桥火车站/航中路）。
 *
 * dwell：12-04、12-09 两趟实测的停站统计（work/line10/perf.md）给出的本线图定值；
 * 换乘站按实测上浮。demand 是【假设】，只用于客流形状。
 *
 * 站间距取配线图文字层（主线以虹桥火车站为 0 的相对里程，支线 Z 里程）：
 * 主线站中心里程 虹桥火车站-764.709 起算，逐站加图上标的整数站间距。
 */
export const STATIONS: StationData[] = [
  // ---- 航中路支线（0～2），龙柏新村 joins 龙溪路 ----
  { id: 'HZL', name: '航中路', interM: null, transfers: [], dwell: 34, demand: 0.55 },
  { id: 'ZTL', name: '紫藤路', interM: 1120.79, transfers: [], dwell: 29, demand: 0.5 },
  { id: 'LBXC', name: '龙柏新村', interM: 1285.82, transfers: [], dwell: 29, demand: 0.55,
    // 支线到达线沿岛式站台西面到站，站后并入主线下行；支线出发线在站台北端从主线
    // 上行分出、跨过下行向西。偏移按站台半长折算【假设】，接法以配线图为准。
    joins: { station: 'LXL', interM: 2253.287, DN: { at: 190, platform: true }, UP: { at: -190 } } },

  // ---- 主线（3～36），虹桥火车站→基隆路 ----
  { id: 'HQT', name: '虹桥火车站', interM: null, transfers: ['2', '17', '机场联络线'], dwell: 38, demand: 1.3, sidePlatform: ['DN', 'UP'] },
  { id: 'HQ2', name: '虹桥2号航站楼', interM: 695.621, transfers: ['2'], dwell: 34, demand: 0.8, sidePlatform: ['DN'] },
  { id: 'HQ1', name: '虹桥1号航站楼', interM: 2025.848, transfers: [], dwell: 29, demand: 0.6 },
  { id: 'DWY', name: '上海动物园', interM: 1833.348, transfers: [], dwell: 29, demand: 0.55 },
  { id: 'LXL', name: '龙溪路', interM: 1243.727, transfers: [], dwell: 34, demand: 0.7, sidePlatform: ['UP'] },
  { id: 'SCL', name: '水城路', interM: 1302.837, transfers: [], dwell: 29, demand: 0.65 },
  { id: 'YLL', name: '伊犁路', interM: 1167.087, transfers: [], dwell: 29, demand: 0.6 },
  { id: 'SYL', name: '宋园路', interM: 799.809, transfers: [], dwell: 29, demand: 0.6, sidePlatform: ['DN', 'UP'] },
  { id: 'HQL', name: '虹桥路', interM: 1052.539, transfers: ['3', '4'], dwell: 34, demand: 0.9 },
  { id: 'JTD', name: '交通大学', interM: 1287.584, transfers: ['11'], dwell: 34, demand: 0.95 },
  { id: 'TSG', name: '上海图书馆', interM: 1145.403, transfers: [], dwell: 29, demand: 0.8 },
  { id: 'SXNL', name: '陕西南路', interM: 1618.300, transfers: ['1', '12'], dwell: 38, demand: 1.3 },
  { id: 'XTD', name: '一大会址·新天地', interM: 1590.610, transfers: ['13'], dwell: 38, demand: 1.5, sidePlatform: ['DN', 'UP'] },
  { id: 'LXM', name: '老西门', interM: 879.944, transfers: ['8'], dwell: 34, demand: 1.1 },
  { id: 'YY', name: '豫园', interM: 1401.245, transfers: ['14'], dwell: 38, demand: 1.4 },
  { id: 'NJDL', name: '南京东路', interM: 1196.851, transfers: ['2'], dwell: 38, demand: 1.6 },
  { id: 'TTL', name: '天潼路', interM: 672.070, transfers: ['12'], dwell: 34, demand: 1.0 },
  { id: 'SCBL', name: '四川北路', interM: 973.009, transfers: [], dwell: 29, demand: 0.85, sidePlatform: ['DN', 'UP'] },
  { id: 'HLL', name: '海伦路', interM: 944.109, transfers: ['4'], dwell: 34, demand: 1.0 },
  { id: 'YDXC', name: '邮电新村', interM: 1181.452, transfers: [], dwell: 29, demand: 0.75, sidePlatform: ['DN', 'UP'] },
  { id: 'SPL', name: '四平路', interM: 980.005, transfers: ['8'], dwell: 34, demand: 0.95, sidePlatform: ['DN', 'UP'] },
  { id: 'TJDX', name: '同济大学', interM: 973.564, transfers: [], dwell: 29, demand: 0.8 },
  { id: 'GQL', name: '国权路', interM: 843.418, transfers: ['18'], dwell: 34, demand: 0.8 },
  { id: 'WJC', name: '五角场', interM: 1030.093, transfers: [], dwell: 34, demand: 1.1 },
  { id: 'JWTC', name: '江湾体育场', interM: 628.887, transfers: [], dwell: 29, demand: 0.8 },
  { id: 'SML', name: '三门路', interM: 1263.640, transfers: [], dwell: 29, demand: 0.6 },
  { id: 'YGL', name: '殷高东路', interM: 990.391, transfers: [], dwell: 29, demand: 0.55 },
  { id: 'XJWC', name: '新江湾城', interM: 814.872, transfers: [], dwell: 34, demand: 0.7 },
  { id: 'GFL', name: '国帆路', interM: 1324.029, transfers: [], dwell: 29, demand: 0.5 },
  { id: 'SJL', name: '双江路', interM: 3536.616, transfers: [], dwell: 29, demand: 0.4, sidePlatform: ['DN', 'UP'] },
  { id: 'GQX', name: '高桥西', interM: 971.879, transfers: [], dwell: 29, demand: 0.45, sidePlatform: ['DN', 'UP'] },
  { id: 'GQ', name: '高桥', interM: 1307.357, transfers: [], dwell: 29, demand: 0.5, sidePlatform: ['DN', 'UP'] },
  { id: 'GCL', name: '港城路', interM: 1145.719, transfers: ['6'], dwell: 34, demand: 0.6, sidePlatform: ['DN', 'UP'] },
  { id: 'JLL', name: '基隆路', interM: 1547.785, transfers: [], dwell: 34, demand: 0.5, sidePlatform: ['DN', 'UP'] },
];

/** 英文站名以官网英文页为准（reference/line10/official-timetable.md）；
 * Rd. / Road 写法按 PIS 实拍核对。 */
export const STATION_EN: Record<string, string> = {
  HZL: 'Hangzhong Road',
  ZTL: 'Ziteng Road',
  LBXC: 'Longbai Xincun',
  HQT: 'Hongqiao Railway Station',
  HQ2: 'Hongqiao Airport Terminal 2',
  HQ1: 'Hongqiao Airport Terminal 1',
  DWY: 'Shanghai Zoo',
  LXL: 'Longxi Road',
  SCL: 'Shuicheng Road',
  YLL: 'Yili Road',
  SYL: 'Songyuan Road',
  HQL: 'Hongqiao Road',
  JTD: 'Jiao Tong University',
  TSG: 'Shanghai Library',
  SXNL: 'South Shaanxi Road',
  XTD: 'Site of the First CPC National Congress · Xintiandi',
  LXM: 'Laoximen',
  YY: 'Yuyuan Garden',
  NJDL: 'East Nanjing Road',
  TTL: 'Tiantong Road',
  SCBL: 'North Sichuan Road',
  HLL: 'Hailun Road',
  YDXC: 'Youdian Xincun',
  SPL: 'Siping Road',
  TJDX: 'Tongji University',
  GQL: 'Guoquan Road',
  WJC: 'Wujiaochang',
  JWTC: 'Jiangwan Stadium',
  SML: 'Sanmen Road',
  YGL: 'East Yingao Road',
  XJWC: 'Xinjiangwancheng',
  GFL: 'Guofan Road',
  SJL: 'Shuangjiang Road',
  GQX: 'West Gaoqiao',
  GQ: 'Gaoqiao',
  GCL: 'Gangcheng Road',
  JLL: 'Jilong Road',
};

/** 配线以 reference/上海轨道交通全网配线V2025.26.2.pdf 逐站核对（2026-12-11）。
 * 方向口径：side 'west' 是下行后方（里程小的一端），'east' 是下行前方。
 * - tails：虹桥火车站站西两正线延长到车挡（不折返）；基隆路站东两正线延长到车挡，
 *   站东一组 X。
 * - pairs：虹桥火车站站西两条平行中间折返线（双Y 接入）；江湾体育场站北两条平行中间折返线（双Y 接入）。
 * - loops：龙溪路两正线间一条双端中间存车线（支线汇入站）；宋园路、一大会址·新天地、
 *   四川北路各一条双端中间存车线；新江湾城双岛夹一条单端中间折返线。
 * - sidings：吴中路定修段两条出入段线接支线紫藤路—龙柏新村间两正线；港城路停车场
 *   两条出入段线接高桥西站东 X 以东两正线。
 * - crossovers：航中路站东 X（站前折返）；虹桥火车站站东单渡线；龙溪路站内（支线汇入咽喉）；
 *   宋园路、一大会址·新天地、四川北路中间线两端各双Y（由 loop 生成）；基隆路站东 X；高桥西站东 X。
 * 长度与偏移是【假设】，图不按比例；接法、哪侧、先后次序按原图。
 */
const NORMAL_TURNBACK_DISTANCE_M = 147;
const tails: TailDef[] = [
  // 虹桥火车站（配线图 H1_hq_tails）：站西两正线直通车挡（无交叉渡线），两正线之间为双Y菱形交叉
  // 接两条平行中间折返线（pairs HQT，同 2 号线蟠祥路）；站东另有一条单渡线。
  { station: 3, side: 'west', length: 420, scissors: false, turnback: false },
  // 基隆路：站东两正线延长到车挡，车挡间一组 X；高架尽头站。折返停在车挡前约 10 m：
  // 配线图不按比例，200 m 尾轨扣掉岔区后只剩约 155 m 可停，147 m 的停点会让 140 m
  // 车尾压在岔区上（排图判为不能长候）。
  { station: 36, side: 'east', length: 200, scissors: true, scissorsSpacing: 0, turnbackDistance: 190 },
];
const pairs: PairDef[] = [
  // 虹桥火车站：站西双Y菱形交叉接两条平行中间折返线（配线图 H1_hq_tails）。
  { id: 'HQT', station: 3, side: 'west', at: -205, stubs: [
    { id: 'HQT1', name: '虹桥火车站1道折返线', length: 380, turnbackDistance: NORMAL_TURNBACK_DISTANCE_M },
    { id: 'HQT2', name: '虹桥火车站2道折返线', length: 380, turnbackDistance: NORMAL_TURNBACK_DISTANCE_M },
  ] },
  // 江湾体育场：站北（数据 east，往基隆路端）两条平行中间折返线，北端车挡、南端双Y互交，
  // 任一正线可进任一条；用户观察：晚高峰部分下行车在此终到清客后空放回港城路停车场。
  { id: 'JWTC', station: 27, side: 'east', at: 260, stubs: [
    { id: 'JWTC1', name: '江湾体育场1道折返线', length: 217, turnbackDistance: NORMAL_TURNBACK_DISTANCE_M },
    { id: 'JWTC2', name: '江湾体育场2道折返线', length: 217, turnbackDistance: NORMAL_TURNBACK_DISTANCE_M },
  ] },
];
const sidings: SidingDef[] = [
  // 吴中路定修段：接在支线紫藤路—龙柏新村之间两正线（龙柏新村站南端），两条出入段线在站南
  // 交叉后进段；两条线都按双向使用（图上不标作业方向）。容量 40(6A)，库内 7 股。
  { id: 'WZL1', name: '吴中路定修段出入段线1', station: 2, side: 'west', at: -420, length: 380, connect: 'UP', lane: 'outUP', turnback: false, lead: { depot: 'WZL', entryDir: 'UP' } },
  { id: 'WZL2', name: '吴中路定修段出入段线2', station: 2, side: 'west', at: -760, length: 320, connect: 'DN', lane: 'outDN', turnback: false, lead: { depot: 'WZL', entryDir: 'DN' } },
  // 港城路停车场：接在高桥西站东 X 以东两正线（数据 east），两条线都按双向使用。
  // 容量 36(6A)，灰色 +12 为远期，库内 4 股。
  { id: 'GCL1', name: '港城路停车场出入段线1', station: 33, side: 'east', at: 320, length: 360, connect: 'DN', lane: 'outDN', turnback: false, lead: { depot: 'GCL', entryDir: 'DN' } },
  { id: 'GCL2', name: '港城路停车场出入段线2', station: 33, side: 'east', at: 520, length: 320, connect: 'UP', lane: 'outUP', turnback: false, lead: { depot: 'GCL', entryDir: 'UP' } },
];
const loops: LoopDef[] = [
  // 龙溪路：主线两正线之间一条双端中间存车线（双端双Y），支线在站内汇入；不是折返线。
  // 支线汇入岔尖在 ±190，中间线两端收在 ±110，避免两处岔群叠在一起【假设，图不按比例】。
  { id: 'LXL', name: '龙溪路中间存车线', station: 7, west: -110, east: 110, localEntryShunt: true, turnback: false },
  // 宋园路、一大会址·新天地、四川北路：站内两正线之间一条双端中间存车线。
  { id: 'SYL', name: '宋园路中间存车线', station: 10, west: -170, east: 170, localEntryShunt: true, turnback: false },
  { id: 'XTD', name: '一大会址·新天地中间存车线', station: 15, west: -170, east: 170, localEntryShunt: true, turnback: false },
  { id: 'SCBL', name: '四川北路中间存车线', station: 20, west: -170, east: 170, localEntryShunt: true, turnback: false },
  // 新江湾城：双岛式站台夹一条单端中间折返线；东端（往基隆路）双Y接两正线，西端车挡；
  // 两岛内侧面为站台面，属站前折返。
  { id: 'XJWC', name: '新江湾城中间折返线', station: 30, west: -170, east: 170, platform: true, island: 'both', localEntryShunt: true, turnback: true },
];
const crossovers: CrossoverDef[] = [
  { station: 0, offset: 271, kind: 'X' },   // 航中路站东交叉渡线（站前折返；站西两正线直接车挡）
  { station: 3, offset: 215, kind: '\\' },  // 虹桥火车站站东单渡线（配线图 H2_hq_east）
  // 虹桥1号—上海动物园间两正线为上下层立体交叉换位（配线图 X_shanghai_zoo），无渡线。
  { station: 32, offset: 190, kind: '\\' }, // 双江路站东单渡线
  { station: 33, offset: 190, kind: 'X' },  // 高桥西站东（停车场出入段线接轨处）
  // 基隆路站东交叉渡线已由 tails[station=36, scissors=true] 生成，不重复建渡线
];
const depots: DepotDef[] = [
  { id: 'WZL', name: '吴中路定修段', short: '吴中路', station: 2, stablingTracks: 7, capacity: 40, exitTime: 240,
    work: { daily: true, monthly: true, overhaul: true }, source: 'pdf-peixian：支线紫藤路—龙柏新村间 40(6A)；图上有出入段线与列检/定修设施，股道数按 40 列位折算【假设】' },
  { id: 'GCL', name: '港城路停车场', short: '港城路', station: 33, stablingTracks: 4, capacity: 36, exitTime: 240,
    work: { daily: true, monthly: false, overhaul: false }, source: 'pdf-peixian：高桥西站东 36+12(6A)，灰字 +12 为远期不计（同 L14-01）；股道数按 36 列位折算【假设】' },
];

/** 区间对：支线按 joins 写，主线相邻；限流表与排图诊断共用。 */
const RUN_PAIRS: [string, string][] = [
  ['HZL', 'ZTL'], ['ZTL', 'LBXC'], ['LBXC', 'LXL'],
  ['HQT', 'HQ2'], ['HQ2', 'HQ1'], ['HQ1', 'DWY'], ['DWY', 'LXL'], ['LXL', 'SCL'], ['SCL', 'YLL'],
  ['YLL', 'SYL'], ['SYL', 'HQL'], ['HQL', 'JTD'], ['JTD', 'TSG'], ['TSG', 'SXNL'], ['SXNL', 'XTD'],
  ['XTD', 'LXM'], ['LXM', 'YY'], ['YY', 'NJDL'], ['NJDL', 'TTL'], ['TTL', 'SCBL'], ['SCBL', 'HLL'],
  ['HLL', 'YDXC'], ['YDXC', 'SPL'], ['SPL', 'TJDX'], ['TJDX', 'GQL'], ['GQL', 'WJC'], ['WJC', 'JWTC'],
  ['JWTC', 'SML'], ['SML', 'YGL'], ['YGL', 'XJWC'], ['XJWC', 'GFL'], ['GFL', 'SJL'], ['SJL', 'GQX'],
  ['GQX', 'GQ'], ['GQ', 'GCL'], ['GCL', 'JLL'],
];

const H = (h: number, m = 0) => h * 3600 + m * 60;

/** 用户决定（2026-12-11）的运营口径见 docs/design-decisions-line10.md L10-xx。 */
export const OPERATIONS: CoreLineData['OPERATIONS'] = {
  autoDoorOpenDelay: [0.5, 1.5], // 【假设】自动门动作延迟预算
  reverseKmh: 5,
  atoRandomOverrunProbability: .00002, // 【假设】每次进站十万分之二（同 2/11/14 号线量级）
  uto: { crewLabel: '随车人员', doorWarningS: 3, turnbackS: 15, wakeLeadS: 900,
    powerS: 20, pantographS: 15, selfTestS: 45, clearS: 30, washEvery: 4, washS: 180,
    // 【假设】接管步骤与随机接管量级沿用 14 号线同一套 UTO 流程；10 号线无逐项 SOP 公开资料。
    takeoverStepS: [5, 3, 2, 3, 5], randomTakeoversPerDay: 3, randomTakeoverFromS: 7 * 3600,
    randomTakeoverSpacingS: 1800, manualDurationS: 1200, resetS: 30, resetSuccess: .7 },
  maintenance: { dailyLimit: 14, monthlyPeriod: 55, monthlyLimit: 85, monthlyDays: 1, overhaulDays: 28, overhaulCount: 1 }, // 【假设】缺 10 号线检修周期公开资料
  intervalTrainLimits: RUN_PAIRS.map(([from, to]) => ({ from, to, limit: 1 })), // 【假设】每方向每区间 1 列
  randomFaults: {
    // 用户决定（2026-12-11）：独立故障池；含全自动功能故障与 ATO 故障（权重 0.1 倍），不含 DTO 故障。
    // 【假设】故障预算沿用 14 号线的量级，不是故障率统计。东段高架风雨由 weather 类事件进入随机池。
    levels: [{ count: 3, majorProbability: .08 }, { count: 7, majorProbability: .2 }, { count: 12, majorProbability: .4 }],
    crowdWindows: [[H(7), H(9, 30)], [H(17, 30), H(19, 30)]],
    kinds: [
      { kind: 'door', weight: 4, scope: 'passenger', vehicle: true, minLevel: 1 },
      { kind: 'psd', weight: 4, scope: 'passenger', minLevel: 1 },
      { kind: 'pecu', weight: 3, scope: 'passenger', vehicle: true, minLevel: 1 },
      { kind: 'surge', weight: 3, scope: 'peak', minLevel: 1 },
      { kind: 'trainComm', weight: 2, scope: 'passenger', vehicle: true, minLevel: 1 },
      { kind: 'trainUto', weight: 3, scope: 'passenger', vehicle: true, minLevel: 1 },
      { kind: 'trainAto', weight: .3, scope: 'passenger', vehicle: true, minLevel: 1 },
      { kind: 'switch', weight: 1, scope: 'all', minLevel: 2 },
      { kind: 'axle', weight: 1, scope: 'all', minLevel: 2 },
      { kind: 'signal', weight: 1, scope: 'all', minLevel: 2 },
      { kind: 'zcFail', weight: .5, scope: 'all', minLevel: 3 },
      // 东段高架风雨：随机池的 wind / rain 事件只对有露天段的线生效（WEATHER_RULES 的 elevatedOnly）。
      { kind: 'wind', weight: .5, scope: 'all', minLevel: 2 },
      { kind: 'rain', weight: .5, scope: 'all', minLevel: 2 },
    ],
    majorKinds: ['traction', 'brake'],
  },
  // 官方首末班（reference/line10/official-timetable.md）：虹桥火车站 05:25 往基隆路、
  // 基隆路 05:25 往虹桥火车站；末班两端 22:30。航中路支线 05:30/22:25。
  firstWestTerminusDep: H(5, 25),
  firstEastTerminusDep: H(5, 25),
  lastBigEastboundDep: H(22, 30),
  lastLateEastboundDep: H(22, 30),
  lastBigWestboundDep: H(22, 30),
  lastBigWestboundArrival: H(23, 42),
  peakCoreHeadway: 150, // 官方核心段早高峰平均 2 分 30 秒
  minTurnback: { HQT: 150, HZL: 180, JLL: 150, LXL: 240, XJWC: 150, JWTC: 150 }, // 【假设】UTO 全自动折返最小 150 s（站后/中间线），航中路站前 180 s
  originStandS: 240, // 【假设】始发站平峰在站台候车，不算长候班；航中路支线 9–10 分间隔，换端后在站台候 6–7 分钟是常态
  longWaitPlatformStations: ['XJWC'], // 新江湾城折返线是站台面，终到换端车在站台候发；航中路站前折返的单岛两面要留给前后两列车，过长候班不行
  // D285：折返运营准入。新江湾城中间线站台只有一条，长候班同时只能一列；航中路站前折返的单岛
  // 两面要留给前后两列车，不设长候（见 longWaitPlatformStations 说明）。
  turnbackPolicies: [
    { station: 'XJWC', fromDir: 'DN', normalUse: true, standCapacity: 1, maxStandS: 1500, evidence: 'C' },
    // D286：运行图实际折返方向 + 配线图股道（证据 B）；不填未核实的容量与最长候班。
    { station: 'HQT', fromDir: 'UP', normalUse: true, evidence: 'B' },
    { station: 'HZL', fromDir: 'UP', normalUse: true, evidence: 'B' },
    { station: 'JLL', fromDir: 'DN', normalUse: true, evidence: 'B' },
    { station: 'JWTC', fromDir: 'DN', normalUse: true, evidence: 'B' },
  ],
  routeCatalog: { entries: [
    { station: 'XJWC', fromDir: 'DN', toDir: 'UP', use: 'normal', evidence: 'C' },
    { station: 'HQT', fromDir: 'UP', toDir: 'DN', use: 'normal', evidence: 'B' },
    { station: 'HZL', fromDir: 'UP', toDir: 'DN', use: 'normal', evidence: 'B' },
    { station: 'JLL', fromDir: 'DN', toDir: 'UP', use: 'normal', evidence: 'B' },
    { station: 'JWTC', fromDir: 'DN', toDir: 'UP', use: 'normal', evidence: 'B' },
  ] },
  platformTurnClear: {},
  // 回段：吴中路接支线（入口龙柏新村），港城路接主线东段（入口高桥西）。
  depotReturns: [
    { depot: 'WZL', dir: 'DN', station: 'LBXC' },
    // 上行回吴中路的车在龙柏新村截短会砍掉紫藤路—航中路的西行服务：截短只在航中路
    // 到达间隔仍不超过原图与官方间隔（18 号线同款 service 规则，见 2 号线淞虹路）。
    { depot: 'WZL', dir: 'UP', station: 'LBXC', service: { terminal: 'HZL', intervalMultiplier: 1, withinOfficial: true } },
    { depot: 'GCL', dir: 'DN', station: 'GQX' },
    { depot: 'GCL', dir: 'UP', station: 'GQX' },
  ],
  // 用户决定（2026-12-11）：正线不过夜，全线收车回两场。
  overnightStabling: [],
  // 用户决定（2026-12-11）：必配 6 处各 1 列。新江湾城只有 1 条中间折返线，工作日高峰让给
  // 小交路折返，平峰驻位（峰后补回）；其余 5 处全天白天驻位。航中路站前折返无尾轨，不放终点热备。
  // 双休日吴中路库存白天会被服务车抽空（17:20 到 0），这 5 处同时接受港城路出段、上行进入的
  // 备车（中间存车线两端都接正线；折返线双Y 也是两头通）。
  hotStandby: [
    // 龙溪路中间存车线在支线汇入道岔以西，支线车（吴中路出段）进不去，只能从主线东侧
    // 上行进入（港城路停车场出段）【假设，按配线图接法】。工作日早高峰港城路全部出库
    // （约 07:25/07:54 库存为 0），热备车要等首轮回段（08:27 起）才能出段，09:00 到位。
    { station: 'LXL', track: 'storage', berth: 0, depot: 'GCL', incoming: 'UP', windows: {
      weekday: [{ from: H(9, 45), need: H(10, 30), to: H(22) }], weekend: [{ from: H(6), need: H(8), to: H(22) }] } },
    { station: 'SYL', track: 'storage', berth: 0, depot: 'WZL', incoming: 'DN', alternatives: [{ depot: 'GCL', incoming: 'UP' }], windows: {
      weekday: [{ from: H(6), need: H(7), to: H(22) }], weekend: [{ from: H(6), need: H(8), to: H(22) }] } },
    { station: 'XTD', track: 'storage', berth: 0, depot: 'WZL', incoming: 'DN', alternatives: [{ depot: 'GCL', incoming: 'UP' }], windows: {
      weekday: [{ from: H(6), need: H(7), to: H(22) }], weekend: [{ from: H(6), need: H(8), to: H(22) }] } },
    { station: 'SCBL', track: 'storage', berth: 0, depot: 'WZL', incoming: 'DN', alternatives: [{ depot: 'GCL', incoming: 'UP' }], windows: {
      weekday: [{ from: H(6), need: H(7), to: H(22) }], weekend: [{ from: H(6), need: H(8), to: H(22) }] } },
    // 江湾体育场两条中间折返线北端车挡，只能从西侧下行进入、原地换端上行出清，
    // 由吴中路出段沿下行开来【假设】。
    { station: 'JWTC', track: 'turnback', berth: 0, depot: 'WZL', incoming: 'DN', windows: {
      weekday: [{ from: H(6), need: H(7), to: H(22) }], weekend: [{ from: H(6), need: H(8), to: H(22) }] } },
    // 新江湾城中间折返线西端车挡、东端双Y；由吴中路出段下行进入，换端后上行回段。
    { station: 'XJWC', track: 'turnback', berth: 0, depot: 'WZL', incoming: 'DN', alternatives: [{ depot: 'GCL', incoming: 'UP' }], windows: {
      // 高峰让给小交路折返，平峰驻位
      weekday: [{ from: H(9, 30), need: H(11), to: H(16, 30) }, { from: H(20), need: H(21), to: H(22, 30) }],
      // 双休日 07:00–22:30 新江湾城只有一条折返线、全程给小交路折返，热备只能在开门前驻位
      weekend: [{ from: H(6), need: H(6, 30), to: H(7) }] } },
  ],
  // 虹桥火车站、基隆路尾轨可存 4 列，晚平峰 10 分钟间隔下候发车在尾轨等；新江湾城折返线
  // 双休日延时小交路间隔 14–15 分，终到换端车要等到下一班（同 11 号线 南翔 长候班口径）
  lineEndLayover: { HQT: 1500, JLL: 900, XJWC: 1500 },
  platformPassKmh: 45,
  platformStopKmh: Infinity,
  depotDoorTests: { WZL: { beforeSignal: 5 }, GCL: { beforeSignal: 5 } }, // 【假设】未建库内试验线
  // 【假设】12-04/12-09 实测物理最短之上统一富余；按官方末班 22:30 基隆路→虹桥火车站 23:42
  // （72.1 min）标定，用于联合拟合官方首末班；不逐段写死。
  sectionRunAllowanceS: 15.5,
  sectionCruiseMinKmh: 12,
  sectionCoastMinKmh: 60,
  passRunMargin: .16,
  autoStartDelay: [1, 2], // 【假设】FAM 自动发车确认延时
  atoDriverWork: { postLockExtraS: 0, turnbackExtraS: { rear: 0, front: 0 }, turnbackDoorCycles: { rear: 1, front: 1 }, legacyEndChangeS: 45 },
};

export const LINE10_CORE: CoreLineData = {
  SOURCES: [
    { id: 'pdf-peixian', title: '上海轨道交通全网配线V2025.26.2', url: 'reference/上海轨道交通全网配线V2025.26.2.pdf', used: '37站站序、里程、站台型式、道岔/存车线/折返线拓扑、两车场容量与接轨' },
    { id: 'official-timetable', title: '10号线官方首末班/运行间隔', url: 'reference/line10/official-timetable.md', used: '首末班、分时段运行间隔、英文站名' },
    { id: 'field-performance', title: '10号线列车性能实测（12-04、12-09）', url: 'reference/line10/Measured_Data/Train_Performance/README.md', used: '起步/制动曲线、停站时间、区间走行' },
    { id: 'field-dmi', title: '10号线 DMI/PIS 实拍', url: 'reference/line10/Measured_Data/DMI/', used: 'Alstom DMI 布局、横屏 PIS 英文写法' },
    { id: 'signalling-ops', title: '上海各线信号与驾驶模式整理', url: 'reference/line2/shanghai-lines-signalling-operations.md', used: 'Urbalis 888 CBTC、GoA4 UTO、6A、67列、最高80km/h' },
  ],
  STATIONS, STATION_EN,
  LINE_INFO: { name: '上海轨道交通10号线', shortName: '10号线', color: 0xc6afd4, colorCss: '#c6afd4',
    trainLength: 140, platformLength: 145, maxSpeedKmh: 80, capacity: 1860, crushCapacity: 2460, fleet: 67, cars: 6 },
  FLEET_TYPES: [
    { type: '10A01', from: 1001, to: 1041, digits: 4, source: 'signalling-ops：10A01 41列，6A，设计90/100 km/h，线路最高80' },
    { type: '10A02', from: 1042, to: 1067, digits: 4, source: 'signalling-ops：10A02 26列，6A；与10A01共用同一性能模型【假设】' },
  ],
  FLEET: Array.from({ length: 67 }, (_, i) => ({ no: String(1001 + i), type: i < 41 ? '10A01' : '10A02', n: 1001 + i })),
  DIRECTIONS: { DN: { label: '下行', towards: '基隆路', prefix: '10' }, UP: { label: '上行', towards: '虹桥火车站/航中路', prefix: '10' } },
  LAYOUT: {
    tails, pairs, sidings, loops, crossovers, depots,
    zones: [
      { id: 'ZC1', name: 'ZC1 航中路/虹桥火车站—龙溪路', fromStation: 0, toStation: 7, viewStation: 8 },
      { id: 'ZC2', name: 'ZC2 水城路—南京东路', fromStation: 8, toStation: 18 },
      { id: 'ZC3', name: 'ZC3 天潼路—新江湾城', fromStation: 19, toStation: 30 },
      { id: 'ZC4', name: 'ZC4 国帆路—基隆路', fromStation: 31, toStation: 36 },
    ],
    maxSectionLength: 420,
  },
  SPEED_LIMITS: [],
  TURNOUT_SPEEDS: { crossover: 35, siding: 30, depot: 25, tail: 40 },
  OPERATIONS,
  EXPOSED: [
    // 高架/地面：配线图蓝线在国帆路—双江路之间；双江路、高桥西、高桥、港城路、基隆路 5 站高架。
    { from: 41167, to: 43804, kind: 'elevated', name: '国帆路—双江路 出洞高架段' },
    { from: 43804, to: 49177, kind: 'elevated', name: '双江路—基隆路 高架段' },
  ],
  PROFILE_ANCHORS: { elevatedFrom: 41167, groundFrom: Infinity },
  WEATHER_RULES: {
    // 【假设】沿用通用高架风雨限速数值，无 10 号线逐级限速表。
    wind: [
      { level: 1, label: '大风蓝色（7级）', kmh: 60, elevatedOnly: true },
      { level: 2, label: '大风黄色（8级）', kmh: 45, elevatedOnly: true },
      { level: 3, label: '大风橙色（9级）', kmh: 25, elevatedOnly: true },
      { level: 4, label: '大风红色（≥10级）', kmh: 0, elevatedOnly: true },
    ],
    rain: { label: '暴雨', kmh: 60, elevatedOnly: true },
  },
  // 【假设】夜间施工窗与候选区段；周末核心段延时到 00:00 后收车，nightFrom 相应推后。
  POSSESSIONS: { candidates: [4, 9, 12, 15, 19, 23, 30, 34], morningUntil: 4 * 3600, nightFrom: 25.5 * 3600, nightTo: 28 * 3600 },
};
