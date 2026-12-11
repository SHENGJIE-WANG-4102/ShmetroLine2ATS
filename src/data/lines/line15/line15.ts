import type { CoreLineData, StationData } from '../../types';

/** 里程、配线：全网配线 V2025.26.2 第 1 页，6 倍逐站复核见 reference/line15/line15-layout-pdf.md。
 * dwell 是【假设】：官方 30 站首末班联合约束，5 秒粒度；普通站 20～30 秒、换乘站 40～60 秒。
 * demand 是【假设】：两端和大学城较低、上海南站和娄山关路较高，未移用其他线路客流。 */
export const STATIONS: StationData[] = [
  { id: 'ZZG', name: '紫竹高新区', interM: null, transfers: [], dwell: 30, demand: 0.55 },
  { id: 'YDL', name: '永德路', interM: 1849.260, transfers: [], dwell: 20, demand: 0.45 },
  { id: 'YJL', name: '元江路', interM: 2855.650, transfers: [], dwell: 20, demand: 0.5 },
  { id: 'SBL', name: '双柏路', interM: 2466.973, transfers: [], dwell: 30, demand: 0.6 },
  { id: 'SJL', name: '曙建路', interM: 923.389, transfers: [], dwell: 20, demand: 0.5 },
  { id: 'JXL', name: '景西路', interM: 1189.930, transfers: [], dwell: 20, demand: 0.55 },
  { id: 'HMN', name: '虹梅南路', interM: 1443.423, transfers: [], dwell: 20, demand: 0.7 },
  { id: 'JHL', name: '景洪路', formerName: '华泾西', interM: 1683.277, transfers: [], dwell: 25, demand: 0.6 },
  { id: 'ZML', name: '朱梅路', interM: 1224.108, transfers: [], dwell: 20, demand: 0.55 },
  { id: 'LXL', name: '罗秀路', interM: 866.157, transfers: [], dwell: 20, demand: 0.6 },
  { id: 'HDL', name: '华东理工大学', dmiName: '华东理工', interM: 1550.212, transfers: [], dwell: 25, demand: 0.8 },
  { id: 'SHN', name: '上海南站', interM: 1623.404, transfers: ['1', '3', '国铁'], dwell: 60, demand: 1.6 },
  { id: 'GLP', name: '桂林公园', interM: 1827.893, transfers: ['12'], dwell: 35, demand: 0.9 },
  { id: 'GLL', name: '桂林路', interM: 861.997, transfers: ['9'], dwell: 40, demand: 1.1 },
  { id: 'WZL', name: '吴中路', interM: 1022.748, transfers: [], dwell: 25, demand: 0.8 },
  { id: 'YHL', name: '姚虹路', interM: 1275.027, transfers: [], dwell: 20, demand: 0.7 },
  { id: 'HBS', name: '红宝石路', interM: 1396.878, transfers: [], dwell: 25, demand: 0.8 },
  { id: 'LSG', name: '娄山关路', interM: 1606.302, transfers: ['2'], dwell: 45, demand: 1.3 },
  { id: 'CFG', name: '长风公园', interM: 1487.237, transfers: [], dwell: 25, demand: 0.7, sidePlatform: ['DN'] },
  { id: 'DDH', name: '大渡河路', interM: 783.777, transfers: ['13'], dwell: 45, demand: 1.0 },
  { id: 'MLB', name: '梅岭北路', interM: 1221.322, transfers: [], dwell: 20, demand: 0.8 },
  { id: 'TCL', name: '铜川路', interM: 861.953, transfers: ['14'], dwell: 40, demand: 0.9 },
  { id: 'SHX', name: '上海西站', interM: 1416.117, transfers: ['11', '国铁'], dwell: 50, demand: 1.3 },
  { id: 'WWD', name: '武威东路', interM: 1656.940, transfers: [], dwell: 20, demand: 0.6 },
  { id: 'GLU', name: '古浪路', interM: 1035.416, transfers: [], dwell: 35, demand: 0.8, sidePlatform: ['DN'] },
  { id: 'QAL', name: '祁安路', interM: 1292.866, transfers: [], dwell: 20, demand: 0.5 },
  { id: 'NDL', name: '南大路', interM: 1182.188, transfers: [], dwell: 20, demand: 0.5 },
  { id: 'FXL', name: '丰翔路', interM: 994.445, transfers: [], dwell: 20, demand: 0.45 },
  { id: 'JQL', name: '锦秋路', interM: 1327.683, transfers: [], dwell: 25, demand: 0.55 },
  { id: 'GCP', name: '顾村公园', interM: 2799.239, transfers: ['7'], dwell: 40, demand: 1.2 },
];
export const STATION_EN: Record<string, string> = {
  ZZG: 'Zizhu Hi-tech Park', YDL: 'Yongde Road', YJL: 'Yuanjiang Road', SBL: 'Shuangbai Road',
  SJL: 'Shujian Road', JXL: 'Jingxi Road', HMN: 'South Hongmei Road', JHL: 'Jinghong Road',
  ZML: 'Zhumei Road', LXL: 'Luoxiu Road', HDL: 'East China University of Science and Technology',
  SHN: 'Shanghai South Railway Station', GLP: 'Guilin Park', GLL: 'Guilin Road', WZL: 'Wuzhong Road',
  YHL: 'Yaohong Road', HBS: 'Hongbaoshi Road', LSG: 'Loushanguan Road', CFG: 'Changfeng Park',
  DDH: 'Daduhe Road', MLB: 'North Meiling Road', TCL: 'Tongchuan Road', SHX: 'Shanghai West Railway Station',
  WWD: 'East Wuwei Road', GLU: 'Gulang Road', QAL: "Qi'an Road", NDL: 'Nanda Road', FXL: 'Fengxiang Road',
  JQL: 'Jinqiu Road', GCP: 'Gucun Park',
};

/** PDF 示意不按比例。所有道岔偏移、存车线有效长度均为【假设】，按 141 米 6A 列车、145 米站台建模。
 * 单渡线只核到“有”，左右开向按常规布置取 '/'【假设】；交叉渡线用 'X'。 */
export const LAYOUT: CoreLineData['LAYOUT'] = {
  tails: [],
  pairs: [
    // 紫竹高新区：站南交叉渡线接两条平行折返/存车线，站北单渡线另列；南延不做，止于南延分界前。
    // 配线图不按比例，按常规 380 m 尽头线建模以保证 141 m 列车清咽喉与连挂救援净空【假设】。
    { id: 'ZZG', station: 0, side: 'west', at: -210, stubs: [
      { id: 'ZZG1', name: '紫竹高新区1道折返线', length: 380, turnbackDistance: 150 },
      { id: 'ZZG2', name: '紫竹高新区2道折返线', length: 380, turnbackDistance: 150 },
    ] },
    // 双柏路：站南交叉渡线引出双线进元江路车辆段（本、远期 32+20 列位，按 32 计）。
    { id: 'SBL', station: 3, side: 'west', at: -210, stubs: [
      { id: 'SBL1', name: '元江路车辆段1道出入段线', length: 320, lead: { depot: 'YJL' } },
      { id: 'SBL2', name: '元江路车辆段2道出入段线', length: 320, lead: { depot: 'YJL' } },
    ] },
    // 景洪路：站南两条平行中线，北端双 Y、南端各自出岔回两正线，可折返也可存车。
    { id: 'JHL', station: 7, side: 'west', at: -210, stubs: [
      { id: 'JHL1', name: '景洪路1道存车线', length: 420, link: { main: 'UP', at: 375 } },
      { id: 'JHL2', name: '景洪路2道存车线', length: 420, link: { main: 'DN', at: 375 } },
    ] },
    // 顾村公园：站北交叉渡线接两条平行折返/存车线，站南单渡线另列。
    { id: 'GCP', station: 29, side: 'east', at: 210, stubs: [
      { id: 'GCP1', name: '顾村公园1道折返线', length: 420, turnbackDistance: 150 },
      { id: 'GCP2', name: '顾村公园2道折返线', length: 420, turnbackDistance: 150 },
    ] },
  ],
  // 陈太路停车场双线接在锦秋路北侧：下行入段、上行出段，按正常方向分工【假设】。
  sidings: [
    { id: 'CTL1', name: '陈太路停车场上行出段线', station: 28, side: 'east', at: 260, length: 330,
      connect: 'UP', lane: 'outUP', turnback: false, lead: { depot: 'CTL', flow: 'out' } },
    { id: 'CTL2', name: '陈太路停车场下行入段线', station: 28, side: 'east', at: 400, length: 330,
      connect: 'DN', lane: 'outDN', turnback: false, lead: { depot: 'CTL', flow: 'in' } },
  ],
  loops: [
    // 桂林路：站北一条双端连通中间存车线，两端各八字接两正线。岔尖在 140/480 m，
    // 最近一端距站台端 35 m，道岔与站台区不重叠。
    { id: 'GLL', name: '桂林路中间存车线', station: 13, west: 180, east: 440 },
    // 长风公园（18）、古浪路（24）：一岛一侧三线站，中间线兼作小交路折返，共享岛式站台的上行面。
    { id: 'CFG', name: '长风公园中间线', station: 18, west: -260, east: 260, platform: true, island: 'UP' },
    { id: 'GLU', name: '古浪路中间线', station: 24, west: -260, east: 260, platform: true, island: 'UP' },
  ],
  crossovers: [
    { station: 0, offset: 230, kind: '/' }, // 紫竹高新区站北单渡线
    { station: 5, offset: 230, kind: '/' }, // 景西路东侧单渡线（往虹梅南路）
    { station: 10, offset: -230, kind: '/' }, // 华东理工大学站南单渡线
    { station: 15, offset: -230, kind: '/' }, // 姚虹路西侧单渡线（往吴中路）
    { station: 20, offset: -230, kind: '/' }, // 梅岭北路站南单渡线
    { station: 28, offset: 160, kind: 'X' }, // 锦秋路站北交叉渡线（站台半长 105 m 外，出入段线在其北侧）
    { station: 29, offset: -230, kind: '/' }, // 顾村公园站南单渡线
  ],
  depots: [
    { id: 'YJL', name: '元江路车辆段', short: '元江路', station: 3, stablingTracks: 32, capacity: 32, exitTime: 210,
      work: { daily: true, monthly: true, overhaul: true },
      source: 'pdf-peixian：32+20 (6A)，远期 +20 不计；双线南接双柏路；32 条存车线数按容量取【假设】' },
    { id: 'CTL', name: '陈太路停车场', short: '陈太路', station: 28, stablingTracks: 26, capacity: 26, exitTime: 210,
      work: { daily: true, monthly: false, overhaul: false },
      source: 'pdf-peixian：26 (6A)；双线北接锦秋路；同址 7 号线 58 列位不计；26 条存车线数按容量取【假设】' },
  ],
  // 【假设】按道岔/存车线站把全线分成四个近似均衡的控制区，不是实线 ZC 边界。
  zones: [
    { id: 'ZC1', name: 'ZC1 紫竹高新区—景洪路', fromStation: 0, toStation: 7 },
    { id: 'ZC2', name: 'ZC2 朱梅路—桂林公园', fromStation: 8, toStation: 12 },
    { id: 'ZC3', name: 'ZC3 桂林路—长风公园', fromStation: 13, toStation: 18 },
    { id: 'ZC4', name: 'ZC4 大渡河路—顾村公园', fromStation: 19, toStation: 29 },
  ],
  maxSectionLength: 420, // 【假设】计轴区段离散化尺度，非实线闭塞分区长度。
};

/** 高峰间隔只此一处。官方工作日间隔为分段值，核心段取平均【假设】：早 3:00–3:40、晚 4:30。 */
export const HEADWAYS = { morning: { DN: 400, UP: 450 }, evening: 540, offPeak: 480, weekend: 390 } as const;

export const OPERATIONS: CoreLineData['OPERATIONS'] = {
  // 【假设】15A01 缺公开检修周期；仅仿真调度预算，按同为 6A 的全自动线占位。
  maintenance: { dailyLimit: 14, monthlyPeriod: 55, monthlyLimit: 85, monthlyDays: 1, overhaulDays: 28, overhaulCount: 1 },
  intervalTrainLimits: STATIONS.slice(0, -1).map((s, i) => ({ from: s.id, to: STATIONS[i + 1].id, limit: 1 })), // 【假设】每方向每区间 1 列
  randomFaults: {
    // 【假设】全地下 UTO 训练故障预算，不是故障率统计；没有高架风雨与 DTO 故障。
    levels: [{ count: 3, majorProbability: .08 }, { count: 7, majorProbability: .2 }, { count: 12, majorProbability: .4 }],
    crowdWindows: [[(7 * 60 + 20) * 60, (9 * 60 + 20) * 60], [(16 * 60 + 30) * 60, 20 * 3600]],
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
    ],
    majorKinds: ['traction', 'brake'],
  },
  // 官方：两端首末班均 05:30–22:30，无周五周六延时；末班到对端 23:36。
  firstWestTerminusDep: 5.5 * 3600, firstEastTerminusDep: 5.5 * 3600,
  lastBigEastboundDep: 22.5 * 3600, lastLateEastboundDep: 22.5 * 3600,
  lastBigWestboundDep: 22.5 * 3600, lastBigWestboundArrival: (23 * 60 + 36) * 60,
  peakCoreHeadway: HEADWAYS.morning.DN / 2,
  // 【假设】6A 折返整备：紫竹高新区/顾村公园 240 秒、双柏路 180 秒、古浪路中间线 150 秒，含到发、换端与门作业。
  minTurnback: { ZZG: 240, GCP: 240, SBL: 180, GLU: 150 },
  // 【假设】古浪路兼作小交路终点，折返等待留在中间站台，避免与存车泊位冲突。
  longWaitPlatformStations: ['GLU'],
  // D286：运营准入只登记运行图实际使用、配线图有折返股道的站与到达方向（证据 B：
  // 运行图 + 配线图）；股道、进路仍由 LAYOUT/topology 推导，不填未核实的容量。
  turnbackPolicies: [
    { station: 'GCP', fromDir: 'DN', normalUse: true, evidence: 'B' },
    { station: 'ZZG', fromDir: 'UP', normalUse: true, evidence: 'B' },
    { station: 'SBL', fromDir: 'UP', normalUse: true, evidence: 'B' },
    { station: 'GLU', fromDir: 'DN', normalUse: true, evidence: 'B' },
    { station: 'GLU', fromDir: 'UP', normalUse: true, evidence: 'B' },
  ],
  routeCatalog: { entries: [
    { station: 'GCP', fromDir: 'DN', toDir: 'UP', use: 'normal', evidence: 'B' },
    { station: 'ZZG', fromDir: 'UP', toDir: 'DN', use: 'normal', evidence: 'B' },
    { station: 'SBL', fromDir: 'UP', toDir: 'DN', use: 'normal', evidence: 'B' },
    { station: 'GLU', fromDir: 'DN', toDir: 'UP', use: 'normal', evidence: 'B' },
    { station: 'GLU', fromDir: 'UP', toDir: 'DN', use: 'normal', evidence: 'B' },
  ] },
  platformTurnClear: { GLU: 60 },
  terminalClearS: 60,
  platformChangeEndsS: { GLU: 30 },
  naturalDepotMoves: true, // 用户决定（2026-12-05）：出入段按自然方向，不在接轨站台换端
  depotReturns: [{ depot: 'YJL', dir: 'UP', station: 'SBL' }, { depot: 'CTL', dir: 'DN', station: 'JQL' }],
  // 用户决定：正线不过夜，夜间全部回元江路车辆段与陈太路停车场。
  overnightStabling: [],
  hotStandby: [
    // 景洪路、长风公园、古浪路的中间线在本模型里是折返/存车两用股道（pairs/loops），
    // 泊位登记在 turnbackBerths；桂林路是不带站台面的纯存车线，泊位在 storageBerths。
    { station: 'JHL', track: 'turnback', berth: 0, depot: 'YJL', incoming: 'DN', alternatives: [{ depot: 'CTL', incoming: 'UP' }] },
    { station: 'GLL', track: 'storage', berth: 0, depot: 'YJL', incoming: 'DN', alternatives: [{ depot: 'CTL', incoming: 'UP' }] },
    { station: 'CFG', track: 'turnback', berth: 0, depot: 'CTL', incoming: 'UP', alternatives: [{ depot: 'YJL', incoming: 'DN' }] },
    // 古浪路中间线高峰要让给双柏路—古浪路小交路折返：平峰驻、晚高峰前让出，晚高峰后再驻。
    { station: 'GLU', track: 'turnback', berth: 0, depot: 'CTL', incoming: 'UP', alternatives: [{ depot: 'YJL', incoming: 'DN' }],
      windows: { weekday: [
        { from: (9 * 60 + 30) * 60, need: (16 * 60 + 20) * 60, to: (16 * 60 + 25) * 60 },
        { from: 20 * 3600, need: 22 * 3600, to: 22 * 3600 },
      ] } },
    // 紫竹高新区只有两条折返线；早晚高峰两端折返要两条同时用，热备只落在平峰与晚平峰。
    { station: 'ZZG', track: 'turnback', berth: 1, optional: true, depot: 'YJL', incoming: 'UP', alternatives: [{ depot: 'CTL', incoming: 'UP' }],
      windows: { weekday: [
        { from: (9 * 60 + 30) * 60, need: (16 * 60 + 20) * 60, to: (16 * 60 + 25) * 60 },
        { from: 20 * 3600, need: 22 * 3600, to: 22 * 3600 },
      ], weekend: [
        // 双休日没有晚高峰，20:00 后折返仍按日间隔占用两条线，热备只驻日间平峰。
        { from: (9 * 60 + 30) * 60, need: (16 * 60 + 20) * 60, to: (16 * 60 + 25) * 60 },
      ] } },
    { station: 'GCP', track: 'turnback', berth: 1, optional: true, depot: 'CTL', incoming: 'DN', alternatives: [{ depot: 'YJL', incoming: 'DN' }] },
  ],
  platformPassKmh: 45, platformStopKmh: Infinity,
  autoDoorOpenDelay: [0.5, 1.5], // 【假设】6A 自动门动作预算，同全自动线通用值
  reverseKmh: 5,
  depotDoorTests: { YJL: { beforeSignal: 5 }, CTL: { beforeSignal: 5 } }, // 【假设】未建库内试验线
  serialReversingEntries: ['YJL', 'CTL'],
  // 【假设】物理最短走行之上统一富余，依据 12-08 实测区间时分与官方首末班联合约束；不是逐段补时刻。
  sectionRunAllowanceS: 8.0,
  sectionCruiseMinKmh: 12, sectionCoastMinKmh: 60, passRunMargin: .16,
  autoStartDelay: [1, 2], // 【假设】FAM 自动发车确认延时
  atoDriverWork: { postLockExtraS: 0, turnbackExtraS: { rear: 0, front: 0 }, turnbackDoorCycles: { rear: 1, front: 1 }, legacyEndChangeS: 45 },
  atoStopAccuracy: { maxM: .3, overshootShare: .8 }, // 国标 ATO 停车精度 ±0.3 m；过标占 80%【假设】
  atoRandomOverrunProbability: .00002, // 【假设】每次进站十万分之二
  // 所有秒数/概率均【假设】，流程依据全自动运行口径，不是实线 SOP。
  uto: { crewLabel: '随车人员', doorWarningS: 3, turnbackS: 15, wakeLeadS: 900,
    powerS: 20, pantographS: 15, selfTestS: 45, clearS: 30, washEvery: 4, washS: 180,
    takeoverStepS: [5, 3, 2, 3, 5], randomTakeoversPerDay: 3, randomTakeoverFromS: 7 * 3600,
    randomTakeoverSpacingS: 1800, manualDurationS: 1200, resetS: 30, resetSuccess: .7 },
};

export const LINE15_CORE: CoreLineData = {
  SOURCES: [
    { id: 'pdf-peixian', title: '上海轨道交通全网配线V2025.26.2', url: 'reference/上海轨道交通全网配线V2025.26.2.pdf',
      used: '30 站里程、站台、道岔/存车线拓扑、元江路车辆段 32 与陈太路停车场 26；6 倍逐站复核' },
    { id: 'official-timetable', title: '15号线官方首末班、逐站时刻与运行间隔', url: 'reference/line15/official-timetable.md',
      used: '首末班、分时段间隔、英文站名；上海西站 PIS 实拍校验' },
    { id: 'signalling-table', title: '上海轨道交通各线信号与车辆总表', url: 'reference/line2/shanghai-lines-signalling-operations.md',
      used: '卡斯柯/阿尔斯通 Urbalis 888 全自动 CBTC、GoA4 UTO、6A、15A01 54 列、80 km/h、全地下、全高站台门' },
    { id: 'field-performance', title: '15号线 150451 列车性能实测（2026-12-08）', url: 'reference/line15/Measured_Data/Train_Performance/README.md',
      used: '起步 0.97–1.12 m/s²、常用制动 0.61–0.74 m/s²、停站 25–52 秒、区间时分与门铃时长' },
    { id: 'field-dmi', title: '15号线 DMI 实拍（2026-12-10）', url: 'reference/line15/Measured_Data/DMI/',
      used: '灰蓝底、中文字段、0–120 表盘、CBTC FAM/ATP 与门控模式版面' },
  ],
  STATIONS, STATION_EN,
  LINE_INFO: { name: '上海轨道交通15号线', shortName: '15号线', color: 0xbca886, colorCss: '#bca886',
    trainLength: 141, platformLength: 145, maxSpeedKmh: 80, capacity: 1460, crushCapacity: 2000, fleet: 54, cars: 6 },
  // 【假设】车号 15001–15054 按 5 位口径；载客容量按 6A 通用 AW2/AW3 占位，缺 15A01 定员资料。
  FLEET_TYPES: [{ type: '15A01', from: 15001, to: 15054, digits: 5, source: 'signalling-table：15A01 6A 54 列' }],
  FLEET: Array.from({ length: 54 }, (_, i) => ({ no: String(15001 + i), type: '15A01', n: 15001 + i })),
  DIRECTIONS: { DN: { label: '下行', towards: '顾村公园', prefix: '15' }, UP: { label: '上行', towards: '紫竹高新区', prefix: '15' } },
  LAYOUT, SPEED_LIMITS: [],
  TURNOUT_SPEEDS: { crossover: 35, siding: 30, depot: 25, tail: 40 }, // 【假设】9/12 号道岔通用仿真限速
  OPERATIONS,
  EXPOSED: [], // 官方工程资料：正线全地下
  PROFILE_ANCHORS: { elevatedFrom: Infinity, groundFrom: Infinity },
  WEATHER_RULES: { wind: [], rain: { label: '暴雨', kmh: 80, elevatedOnly: true } }, // 【假设】正线无露天段
  POSSESSIONS: { candidates: [5, 10, 13, 15, 18, 20, 24, 28], morningUntil: 4.5 * 3600, nightFrom: 24 * 3600, nightTo: 27 * 3600 }, // 【假设】
};
