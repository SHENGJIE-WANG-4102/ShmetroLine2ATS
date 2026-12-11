import type { SourceRef, StationData, CrossoverDef, SidingDef, PairDef, LoopDef, TailDef, DepotDef } from '../../types';
export type { SourceRef, StationData, CrossoverKind, CrossoverDef, LeadDef, SidingDef, SidingLane, PairStubDef, PairDef, LoopDef, TailDef, DepotDef, FixedRun } from '../../types';
/**
 * 上海轨道交通2号线 线路基础数据
 *
 * All real-world facts (station order, names, inter-station distances, depot
 * junction stations, terminus first/last trains) are taken from the public
 * sources listed in SOURCES. Everything flagged `approx: true` (or living in
 * the LAYOUT / OPERATIONS blocks) is a plausible approximation because the
 * real values are not public — see README "近似处理" for the full list.
 *
 * Nothing in this file is used directly for drawing; the topology builder
 * (src/sim/topology.ts) turns it into a track graph that both the simulation
 * worker and the renderer consume.
 */



export const SOURCES: SourceRef[] = [
  {
    id: 'pdf-peixian',
    title: '上海轨道交通全网配线 V2025.26.2（reference/上海轨道交通全网配线V2025.26.2.pdf）',
    url: 'reference/上海轨道交通全网配线V2025.26.2.pdf',
    used: '各站配线型式（渡线、尽头线、中间线、存车线）、广兰路中间线站台折返、车辆段/停车场8A列位（北翟路36、龙阳路24、川沙32）；示意图不按比例，见 docs/layout-pdf.md',
  },
  {
    id: 'wiki-zh',
    title: '上海轨道交通2号线 — 维基百科（车站列表：站间距、里程）',
    url: 'https://zh.wikipedia.org/zh-hans/%E4%B8%8A%E6%B5%B7%E8%BD%A8%E9%81%93%E4%BA%A4%E9%80%9A2%E5%8F%B7%E7%BA%BF',
    used: '31座车站顺序、各站站间距（米）、以蟠祥路·国家会计学院为0点的里程、全长62.2 km',
  },
  {
    id: 'jtw-20251027',
    title: '上海市交通委：定了！2号线蟠祥路·国家会计学院站11月1日首班车起开通初期运营',
    url: 'https://jtw.sh.gov.cn/xwfb2/20251027/14557ac7aeaa4e95a61cce023ce01a55.html',
    used: '西端新终点站开通日期；首班05:25、往浦东1号2号航站楼末班21:57、往广兰路末班22:42；浦东1号2号航站楼始发末班到达蟠祥路00:05；大小交路方式',
  },
  {
    id: 'thepaper-20251101',
    title: '澎湃新闻：上海地铁2号线“上新”，蟠祥路·国家会计学院站正式开通',
    url: 'https://www.thepaper.cn/newsDetail_forward_31871679',
    used: '西延伸长约1.67 km、地下二层岛式站台；工作日高峰大小交路（小交路淞虹路—广兰路），平峰及双休日大交路',
  },
  {
    id: 'thepaper-20240921',
    title: '澎湃新闻：上海9座地铁站改名（2024-09-21）',
    url: 'https://www.thepaper.cn/newsDetail_forward_28825374',
    used: '徐泾东→国家会展中心、东昌路→浦东南路、浦东国际机场→浦东1号2号航站楼',
  },
  {
    id: 'shgov-20240227',
    title: '上海市政府：2号线“双套信号系统”就像手机的“双卡双待”',
    url: 'https://www.shanghai.gov.cn/nw4411/20240227/180dcb4ed7aa4c48b38cf0761062580c.html',
    used: 'CBTC 主用 + TBTC 备用的双系统、可一键切换',
  },
  {
    id: 'jtw-20240129',
    title: '上海市交通委：轨道交通2号线信号系统完成阶段性改造平稳投运',
    url: 'https://jtw.sh.gov.cn/xydt/20240129/723ad1281785433db88e237f2c0748a0.html',
    used: 'CBTC 于2024-01-27投入运行；TBTC 作为降级/备用系统',
  },
  {
    id: 'wiki-depots',
    title: '上海轨道交通车辆基地 — 维基百科',
    url: 'https://zh.wikipedia.org/zh-hans/%E4%B8%8A%E6%B5%B7%E8%BD%A8%E9%81%93%E4%BA%A4%E9%80%9A%E8%BD%A6%E8%BE%86%E5%9F%BA%E5%9C%B0',
    used: '北翟路基地接轨淞虹路（淞虹路西北）、龙阳路车辆段接轨龙阳路（龙阳路东北）、川沙停车场接轨远东大道（远东大道东）',
  },
  {
    id: 'china-emu-02a05',
    title: '02A05 型列车资料（6M2T，8辆编组，最高运营速度80 km/h）',
    url: 'https://www.china-emu.cn/Trains/Cityrails/Model/M-203-T.html',
    used: '8辆A型车编组、最高运营速度 80 km/h；02A05 编号 02086—02116（31列）',
  },
  {
    id: 'wiki-02a01',
    title: '上海地铁02A01型电动列车 — 维基百科',
    url: 'https://zh.wikipedia.org/zh-hans/%E4%B8%8A%E6%B5%B7%E5%9C%B0%E9%93%8102A01%E5%9E%8B%E7%94%B5%E5%8A%A8%E5%88%97%E8%BD%A6',
    used: '02A01（原AC02）16列，编号 0201—0216',
  },
  {
    id: 'wiki-02a02',
    title: '上海地铁02A02型电动列车 — 维基百科',
    url: 'https://zh.wikipedia.org/zh-hans/%E4%B8%8A%E6%B5%B7%E5%9C%B0%E9%93%8102A02%E5%9E%8B%E7%94%B5%E5%8A%A8%E5%88%97%E8%BD%A6',
    used: '02A02（原AC08）21列，编号 0233—0253',
  },
  {
    id: 'wiki-02a03-04',
    title: '上海地铁02A03型、02A04型电动列车 — 维基百科',
    url: 'https://zh.wikipedia.org/wiki/%E4%B8%8A%E6%B5%B7%E5%9C%B0%E9%93%8102A03%E5%9E%8B%E3%80%8102A04%E5%9E%8B%E7%94%B5%E5%8A%A8%E5%88%97%E8%BD%A6',
    used: '02A03（原AC17a）16列，编号 0254—0269；02A04（原AC17b，已扩编为8辆）16列，编号 0270—0285',
  },
  {
    id: 'whb-100th',
    title: '文汇报：地铁2号线喜提第100列列车（2020-06-02）',
    url: 'https://wenhui.whb.cn/third/zaker/202006/02/352215.html',
    used: '2号线配属列车总数 100 列（末列增购车 02116）',
  },
];



/**
 * Stations, west → east. `interM` values are the 站间距 column of the
 * Chinese Wikipedia station table. The 蟠祥路·国家会计学院—国家会展中心 value
 * (1640 m) is derived from the difference between the table's chainage
 * (zero at 蟠祥路·国家会计学院) and the pre-extension chainage (zero at
 * 徐泾东), which differ by a constant 1640 m; the official extension length
 * is quoted as "约1.67 km". Summing the table gives 61 941 m to the eastern
 * terminus versus 61 940 m in the table (1 m rounding).
 */
export const STATIONS: StationData[] = [
  { id: 'PXL', name: '蟠祥路·国家会计学院', dmiName: '蟠祥路', interM: null, transfers: [], dwell: 20, demand: 0.35, pisLayout: 'wide' },
  { id: 'GJH', name: '国家会展中心', formerName: '徐泾东', interM: 1640, transfers: ['17'], dwell: 20, demand: 0.7, pisLayout: 'wide' },
  { id: 'HQZ', name: '虹桥火车站', interM: 1842, transfers: ['10', '17', '机场联络线', '国铁'], dwell: 25, demand: 1.6 },
  { id: 'HQ2', name: '虹桥2号航站楼', interM: 690, transfers: ['10', '机场联络线'], dwell: 20, demand: 1.0, doubleSided: ['DN'] },
  { id: 'SHR', name: '淞虹路', interM: 5921, transfers: [], dwell: 20, demand: 0.8 },
  { id: 'BXJ', name: '北新泾', interM: 1367, transfers: [], dwell: 20, demand: 0.9 },
  { id: 'WNL', name: '威宁路', interM: 1260, transfers: [], dwell: 20, demand: 0.9 },
  { id: 'LSG', name: '娄山关路', interM: 1661, transfers: ['15'], dwell: 20, demand: 1.1 },
  { id: 'ZSG', name: '中山公园', interM: 1618, transfers: ['3', '4'], dwell: 25, demand: 1.5 },
  { id: 'JSL', name: '江苏路', interM: 1466, transfers: ['11'], dwell: 20, demand: 1.2 },
  { id: 'JAS', name: '静安寺', interM: 1425, transfers: ['7', '14'], dwell: 25, demand: 1.5 },
  { id: 'NJX', name: '南京西路', interM: 1490, transfers: ['12', '13'], dwell: 25, demand: 1.5 },
  { id: 'RMG', name: '人民广场', interM: 1330, transfers: ['1', '8'], dwell: 25, demand: 2.0 },
  { id: 'NJD', name: '南京东路', interM: 1125, transfers: ['10'], dwell: 25, demand: 1.6 },
  { id: 'LJZ', name: '陆家嘴', interM: 1834, transfers: ['14'], dwell: 25, demand: 1.6 },
  { id: 'PDN', name: '浦东南路', formerName: '东昌路', interM: 1367, transfers: ['14'], dwell: 20, demand: 1.0 },
  { id: 'SJD', name: '世纪大道', interM: 1245, transfers: ['4', '6', '9'], dwell: 25, demand: 2.0 },
  { id: 'KJG', name: '上海科技馆', interM: 1810, transfers: [], dwell: 20, demand: 0.8 },
  { id: 'SJG', name: '世纪公园', interM: 1454, transfers: [], dwell: 20, demand: 0.8 },
  { id: 'LYL', name: '龙阳路', interM: 1100, transfers: ['7', '16', '18', '磁浮'], dwell: 25, demand: 1.4 },
  { id: 'ZJG', name: '张江高科', interM: 2940, transfers: [], dwell: 20, demand: 1.2 },
  { id: 'JKL', name: '金科路', interM: 1393, transfers: [], dwell: 20, demand: 0.9 },
  { id: 'GLL', name: '广兰路', interM: 2055, transfers: [], dwell: 20, demand: 1.0, sidePlatform: ['DN'] },
  { id: 'TZ', name: '唐镇', interM: 3393, transfers: [], dwell: 20, demand: 0.9 },
  { id: 'CXZ', name: '创新中路', interM: 1788, transfers: [], dwell: 20, demand: 0.5, sidePlatform: ['DN', 'UP'] },
  { id: 'HXD', name: '华夏东路', interM: 2100, transfers: [], dwell: 20, demand: 0.6, sidePlatform: ['DN', 'UP'] },
  { id: 'CS', name: '川沙', interM: 2756, transfers: [], dwell: 20, demand: 0.8, sidePlatform: ['DN', 'UP'] },
  { id: 'LKL', name: '凌空路', interM: 2595, transfers: [], dwell: 20, demand: 0.4, sidePlatform: ['DN', 'UP'] },
  { id: 'YDD', name: '远东大道', interM: 3070, transfers: [], dwell: 20, demand: 0.3 },
  { id: 'HTS', name: '海天三路', interM: 5918, transfers: [], dwell: 20, demand: 0.3 },
  { id: 'PDA', name: '浦东1号2号航站楼', dmiName: '浦东1_2航站楼', formerName: '浦东国际机场', interM: 2287, transfers: ['磁浮', '机场联络线'], dwell: 20, demand: 0.9, sidePlatform: ['DN', 'UP'] },
];

/** English station names as on the platform screens (Shanghai Metro sign style, approximation) */
export const STATION_EN: Record<string, string> = {
  PXL: 'Panxiang Rd. • SNAI', GJH: 'National Exhibition and Convention Center', HQZ: 'Hongqiao Railway Station',
  HQ2: 'Hongqiao Airport Terminal 2', SHR: 'Songhong Rd.', BXJ: 'Beixinjing', WNL: 'Weining Rd.', LSG: 'Loushanguan Rd.',
  ZSG: 'Zhongshan Park', JSL: 'Jiangsu Rd.', JAS: "Jing'an Temple", NJX: 'West Nanjing Rd.', RMG: "People's Square",
  NJD: 'East Nanjing Rd.', LJZ: 'Lujiazui', PDN: 'South Pudong Rd.', SJD: 'Century Avenue', KJG: 'Shanghai Science & Technology Museum',
  SJG: 'Century Park', LYL: 'Longyang Rd.', ZJG: 'Zhangjiang Hi-Tech Park', JKL: 'Jinke Rd.', GLL: 'Guanglan Rd.', TZ: 'Tangzhen',
  CXZ: 'Middle Chuangxin Rd.', HXD: 'East Huaxia Rd.', CS: 'Chuansha', LKL: 'Lingkong Rd.', YDD: 'Yuandong Ave.',
  HTS: 'Haitian 3rd Rd.', PDA: 'Pudong Airport Terminal 1&2',
};

/** Station chainage (platform centre) in metres from 蟠祥路·国家会计学院. */


export const LINE_INFO = {
  name: '上海轨道交通2号线',
  shortName: '2号线',
  color: 0x8cc220,
  colorCss: '#8cc220',
  /** 8-car A-type train length (m) — 02A05 etc. ~185 m over couplers (approx). */
  trainLength: 186,
  /** platform length used for drawing/berths (approx) */
  platformLength: 190,
  maxSpeedKmh: 80,
  /** Rated 2480: Shanghai planning research tables; crush 3200 is a simulation assumption (D29). */
  capacity: 2480,
  crushCapacity: 3200,
  /** total fleet size: 100 trains, see FLEET */
  fleet: 100,
};

/**
 * Line 2 fleet by type with the real train numbers (sources: wiki-02a01,
 * wiki-02a02, wiki-02a03-04, china-emu-02a05, whb-100th). The older types
 * are numbered in the 4-digit form (0201), 02A05 in the 5-digit form (02086).
 * All types are 8-car A-type trains with an 80 km/h maximum operating speed
 * (the sim uses one performance model for all of them).
 */
export const FLEET_TYPES: { type: string; from: number; to: number; digits: 4 | 5; source: string }[] = [
  { type: '02A01', from: 1, to: 16, digits: 4, source: 'wiki-02a01' },
  { type: '02A02', from: 33, to: 53, digits: 4, source: 'wiki-02a02' },
  { type: '02A03', from: 54, to: 69, digits: 4, source: 'wiki-02a03-04' },
  { type: '02A04', from: 70, to: 85, digits: 4, source: 'wiki-02a03-04' },
  { type: '02A05', from: 86, to: 116, digits: 5, source: 'china-emu-02a05' },
];

/** every train of the fleet in number order: { no: '0201' | '02086', type } */
export const FLEET: { no: string; type: string; n: number }[] = FLEET_TYPES.flatMap((ft) =>
  Array.from({ length: ft.to - ft.from + 1 }, (_, i) => {
    const n = ft.from + i;
    return { no: ft.digits === 5 ? `02${String(n).padStart(3, '0')}` : `02${String(n).padStart(2, '0')}`, type: ft.type, n };
  }));

/** fleet entry for a train number, or undefined */


/**
 * 上行 / 下行 labels shown in the UI. User-confirmed (2026-11-02): towards
 * 浦东1号2号航站楼 is 上行, towards 国家会展中心 / 蟠祥路 is 下行. The internal
 * DN / UP codes only mean increasing / decreasing station index.
 */
export const DIRECTIONS = {
  DN: { label: '上行', towards: '往浦东1号2号航站楼', prefix: 'S' },
  UP: { label: '下行', towards: '往蟠祥路·国家会计学院', prefix: 'X' },
} as const;

// ---------------------------------------------------------------------------
// Track layout (APPROXIMATIONS — real positions of switches, crossovers,
// turnback tracks and sidings are not public)
// ---------------------------------------------------------------------------





/** a stub track's far end runs on into a depot (出入段线) */






/** one of the two tracks behind a double Y */


/**
 * Two middle tracks joined to both mains by a double Y with a diamond
 * crossing (双Y形道岔＋菱形交叉, the PDF's common end-of-platform layout): a
 * turnout on each main leads to a splitting turnout, each splitting turnout
 * reaches both middle tracks, and the two crossing legs cross on a diamond.
 * Either middle track is reachable from either main; UP → upper and DN →
 * lower can be used at the same time.
 */


/**
 * Middle track between the mains joined at both ends to both mains through a
 * Y (待避/存车线). With `platform` it runs past an island platform shared with
 * the UP main, and small-loop trains reverse at that platform (广兰路).
 */






/** 用户决定2026-11-02：沿用机场单车清咽喉停点合同，186+6+1 m。
 * 只分离普通近位，不改变深位、道岔/中间线30km/h或轨道实长。 */
const NORMAL_TURNBACK_DISTANCE_M = 193;
export const LAYOUT = {
  /** terminal tail tracks (站后尾轨). Layout per the 配线图 PDF, see docs/layout-pdf.md */
  tails: [
    // 蟠祥路: the mains run on past the double Y to buffers (storage, no scissors;
    // trains reverse in the two middle tracks)
    { station: 0, side: 'west', length: 465, scissors: false, turnback: false },
    // 航站楼: scissors right behind the platform, both mains on to buffers;
    // a true 交叉渡线, the diagonals cross on one centre (user, 2026-11-05).
    // Assumed usable rescue length: two 186 m consists plus stopping margin.
    // 【假设】D164 视频标定正常折返；450 m 容量仍供连挂救援。
    { station: 30, side: 'east', length: 450, bufferFromStation: 785, scissorsApproach: 2, scissorsSpacing: 0, scissorsHalfSpan: 10, turnbackDistance: NORMAL_TURNBACK_DISTANCE_M },
  ] as TailDef[],
  /** two middle tracks behind a double Y (蟠祥路, 国家会展中心, 淞虹路, 上海科技馆) */
  // (PXL: 420 m, model value — holds a coupled rescue pair clear of the throat)
  pairs: [
    { id: 'PXL', station: 0, side: 'west', at: -205, stubs: [
      { id: 'PXL1', name: '蟠祥路1道折返线', length: 420, turnbackDistance: NORMAL_TURNBACK_DISTANCE_M },
      { id: 'PXL2', name: '蟠祥路2道折返线', length: 420, turnbackDistance: NORMAL_TURNBACK_DISTANCE_M },
    ] },
    { id: 'GJH', station: 1, side: 'west', at: -205, stubs: [
      { id: 'GJH1', name: '国家会展中心1道尽头线', length: 400 },
      { id: 'GJH2', name: '国家会展中心2道尽头线', length: 400 },
    ] },
    // the two 北翟路 出入段线, both ways: 1道 runs straight onto the UP main,
    // 2道 onto the DN main (the diamond reaches the other one). They double as
    // the 淞虹路 turnback tracks.
    { id: 'SHR', station: 4, side: 'west', at: -205, stubs: [
      { id: 'SHR1', name: '淞虹路1道（出入段线）', length: 260, lead: { depot: 'BZL' }, turnbackDistance: NORMAL_TURNBACK_DISTANCE_M },
      { id: 'SHR2', name: '淞虹路2道（出入段线）', length: 260, lead: { depot: 'BZL' }, turnbackDistance: NORMAL_TURNBACK_DISTANCE_M },
    ] },
    { id: 'KJG', station: 17, side: 'east', at: 205, stubs: [
      { id: 'KJG1', name: '上海科技馆1道折返线', length: 350 },
      { id: 'KJG2', name: '上海科技馆2道折返线', length: 350 },
    ] },
  ] as PairDef[],
  /** stub sidings (尽头线) and single depot leads */
  sidings: [
    { id: 'WNL', name: '威宁路存车线', station: 6, side: 'west', at: 110, length: 300, connect: 'UP', lane: 'outUP', turnback: false },
    { id: 'RMG', name: '人民广场存车线', station: 12, side: 'east', at: -110, length: 300, connect: 'DN', lane: 'outDN', turnback: false },
    // 龙阳路: middle track behind a Y off both mains; a connector climbs from it
    // to the UP main, so eastbound trains reach the depot leads on the UP main
    { id: 'LYL', name: '龙阳路折返线', station: 19, side: 'east', at: 170, length: 400, link: { main: 'UP', at: 120 } },
    { id: 'LYD1', name: '龙阳路入段线', station: 19, side: 'east', at: 490, length: 300, connect: 'UP', lane: 'outUP', turnback: false, lead: { depot: 'LYD', flow: 'in' } },
    { id: 'LYD2', name: '龙阳路出段线', station: 19, side: 'east', at: 640, length: 300, connect: 'UP', lane: 'outUP', turnback: false, lead: { depot: 'LYD', flow: 'out' } },
    // 远东大道: the middle track behind a Y is a 川沙 lead (it passes the UP
    // main on a flyover); the exit lead leaves the UP main
    // two-way: the only lead that reaches the DN main
    { id: 'YDD1', name: '远东大道出入段线', station: 28, side: 'east', at: 170, length: 300, lead: { depot: 'CSD' } },
    { id: 'YDD2', name: '远东大道出段线', station: 28, side: 'east', at: 230, length: 240, connect: 'UP', lane: 'outUP', turnback: false, lead: { depot: 'CSD', flow: 'out' } },
    // 海天三路: middle stub west of the platform behind a Y (PDF; not in earlier notes)
    { id: 'HTS', name: '海天三路尽头线', station: 29, side: 'west', at: -170, length: 300 },
  ] as SidingDef[],
  loops: [
    { id: 'GLL', name: '广兰路中间线', station: 22, west: -170, east: 170, platform: true },
    // 用户决定（2026-11-16，D203）：中间线也作折返线，川沙出段去机场方向的车先到这里换端（比广兰路近两站）。
    { id: 'CXZ', name: '创新中路中间线', station: 24, west: -170, east: 170, localEntryShunt: true },
  ] as LoopDef[],
  /** single crossovers (渡线) '/' '\'; 'X' a scissors (交叉渡线: both diagonals on one centre, crossing) */
  crossovers: [
    // 虹桥火车站: none — the PDF draws none (it does draw minor ones such as
    // 威宁路 / 凌空路); trains for the 虹桥 hub turn at 国家会展中心
    { station: 6, offset: 215, kind: '/' },
    // 中山公园: scissors right behind the platform (towards 江苏路), a true
    // 交叉渡线 as the 配线图 draws it (user, 2026-11-05)
    { station: 8, offset: 175, kind: 'X' },
    { station: 12, offset: -215, kind: '/' },
    { station: 27, offset: -215, kind: '\\' },
  ] as CrossoverDef[],
  depots: [
    {
      id: 'BZL', name: '北翟路车辆段', short: '北翟路', station: 4,
      work: { daily: true, monthly: true, overhaul: true },
      stablingTracks: 14, capacity: 36, exitTime: 240, source: 'wiki-depots（接轨淞虹路，淞虹路西北）; pdf-peixian（两条出入段线在淞虹路站台西端经双Y接两正线）',
    },
    {
      id: 'LYD', name: '龙阳路车辆段', short: '龙阳路', station: 19,
      work: { daily: true, monthly: true, overhaul: false },
      stablingTracks: 12, capacity: 24, exitTime: 240, source: 'wiki-depots（接轨龙阳路，龙阳路东北）; pdf-peixian（出入段线接上行正线）',
    },
    {
      id: 'CSD', name: '川沙停车场', short: '川沙', station: 28,
      work: { daily: true, monthly: false, overhaul: false },
      stablingTracks: 8, capacity: 32, exitTime: 200, source: 'wiki-depots（接轨远东大道，远东大道东）; pdf-peixian',
    },
  ] as DepotDef[],
  /** ZC (zone controller) / TBTC control areas, by station index boundaries */
  zones: [
    { id: 'ZC1', name: 'ZC1 蟠祥路—娄山关路', fromStation: 0, toStation: 7 },
    { id: 'ZC2', name: 'ZC2 中山公园—浦东南路', fromStation: 8, toStation: 15 },
    { id: 'ZC3', name: 'ZC3 世纪大道—广兰路', fromStation: 16, toStation: 22 },
    { id: 'ZC4', name: 'ZC4 唐镇—浦东1号2号航站楼', fromStation: 23, toStation: 30 },
  ],
  /** maximum plain-line axle-counter section length (m) */
  maxSectionLength: 450,
};

/**
 * Permanent speed restrictions (km/h) by chainage range, both tracks.
 * Line maximum is 80 km/h (source: china-emu-02a05); local restrictions
 * below are approximations for curves / river crossing / terminal approach.
 */
export const SPEED_LIMITS: { from: number; to: number; kmh: number; reason: string }[] = [
  { from: -1000, to: 250, kmh: 55, reason: '终点站区域' },
  { from: 3200, to: 3800, kmh: 60, reason: '虹桥枢纽曲线' },
  { from: 14800, to: 15500, kmh: 65, reason: '中山公园站曲线' },
  { from: 17200, to: 17800, kmh: 65, reason: '静安寺曲线' },
  { from: 22500, to: 23400, kmh: 70, reason: '南京东路—陆家嘴（越江段）' },
  { from: 23400, to: 25600, kmh: 65, reason: '越江隧道及陆家嘴曲线' },
  { from: 30900, to: 31500, kmh: 65, reason: '龙阳路站曲线' },
  // 用户更正（2026-11-02）：出洞后的高架60，海天三路—机场50；两种范围重叠取严。
  { from: 52500, to: 60900, kmh: 60, reason: '凌空路—远东大道出洞至海天三路（用户确认）' },
  { from: 59653, to: 61940, kmh: 50, reason: '海天三路—机场（用户确认）' },
  { from: 61650, to: 63000, kmh: 55, reason: '终点站区域' },
];

/** diverging speeds (km/h) — approximations for 9号 / 12号 turnouts */
export const TURNOUT_SPEEDS = {
  crossover: 35,
  siding: 30,
  depot: 25,
  tail: 40,
};

// ---------------------------------------------------------------------------
// Operations (published anchors + approximations)
// ---------------------------------------------------------------------------

/** 用户决定（2026-10-28，D148）：大交路两端白天的热备窗口。from 起留一列，need 起
 * 可被高峰取用，to 后归队；峰后的下一窗口把它补回来。【假设】时刻按早晚高峰。 */
const TERMINAL_STANDBY_WINDOWS = {
  weekday: [
    { from: 6 * 3600, need: 7 * 3600 + 15 * 60, to: 9 * 3600 },
    { from: 9 * 3600, need: 16 * 3600 + 45 * 60, to: 19 * 3600 + 30 * 60 },
    { from: 19 * 3600 + 30 * 60, need: 22 * 3600, to: 22 * 3600 },
  ],
  weekend: [{ from: 6 * 3600, need: 21 * 3600, to: 21 * 3600 }],
};

/** 用户决定（2026-11-07，D188）：终到清客 60 s，排图和运行时共用。【假设】未实测；
 * 旁证：11-02 E05 机场停稳 6023 s、开门 6027 s，录到 6089 s 未见关门警示。 */
const TERMINAL_CLEAR_S = 60;
/** 用户决定（2026-11-07，D188）：广兰路中间线站台换端 26 s。 */
const GLL_CHANGE_ENDS_S = 26;
/** D171：所有站后折返共用11-02机场视频的三段作业。 */
const REAR_TURNBACK = { entryRunS: 41, changeEndsS: 56, exitRunS: 38 };
// D171【规划预算假设】：用户确认30km/h近位的站后三段约150s（PIS约151s）。
// 它已排除前清客60s和后始发22.7s；共同包络向上取10s为240，不按站另写物理时分。
const REAR_TURNBACK_MIN = Math.ceil((TERMINAL_CLEAR_S + 22.7 + 150) / 10) * 10;

export const OPERATIONS = {
  atoRandomOverrunProbability: 0,
  // 用户决定（2026-11-08）：DTO/ATO 对标不会每次都正好，国标 ±0.3 m 内随机浮动，过标八成、欠标两成
  atoStopAccuracy: { maxM: .3, overshootShare: .8 },
  /** 【假设】均衡修简化：任何有列检能力的车场过夜即列检；正线过夜不算。
   * 交接资料：列检不超过15天、月检不超过3个月；月检计划60天、占库1天。
   * 交接来源：02A05首批23列（2025-02至2026-12）架修招标、解放日报2026-09-25均衡修报道；同时1列、30天为模拟假设。
   * 累计里程只显示，不据此停用；检修库不占停车列位（D112）。 */
  // D170 用户决定：检修库常年有车，不占停车列位。
  // 【假设】100列/60天月检约1–2列/日，加常驻架修1列，通常2–3列在修；最低取2。
  maintenance: { dailyLimit: 15, monthlyPeriod: 60, monthlyLimit: 90, monthlyDays: 1, overhaulDays: 30, overhaulCount: 1, minimumWorkshopStock: 2 },
  /** 【假设】每个方向的站间区间最多一列；过江段同样取一列。 */
  intervalTrainLimits: STATIONS.slice(0, -1).map((s, i) => ({ from: s.id, to: STATIONS[i + 1].id, limit: 1 })),
  /** 【假设】全天训练故障预算、相对权重与大部件故障日概率；不是实测故障率。 */
  randomFaults: {
    levels: [{ count: 4, majorProbability: .1 }, { count: 8, majorProbability: .25 }, { count: 15, majorProbability: .5 }],
    crowdWindows: [[7*3600,9.5*3600],[17*3600,19.5*3600]],
    kinds: [
      {kind:'door',weight:5,scope:'passenger',vehicle:true,minLevel:1},
      {kind:'psd',weight:5,scope:'passenger',minLevel:1},
      {kind:'pecu',weight:5,scope:'passenger',minLevel:1},
      {kind:'surge',weight:4,scope:'peak',minLevel:1},
      {kind:'trainComm',weight:4,scope:'passenger',vehicle:true,minLevel:1},
      {kind:'trainDto',weight:3,scope:'passenger',vehicle:true,minLevel:1},
      {kind:'trainAto',weight:.3,scope:'passenger',vehicle:true,minLevel:1}, // 用户决定（2026-11-15）：车载功能故障的0.1倍
      {kind:'switch',weight:1,scope:'all',minLevel:2},
      {kind:'axle',weight:1,scope:'all',minLevel:2},
      {kind:'signal',weight:1,scope:'all',minLevel:2},
      {kind:'zcFail',weight:.5,scope:'all',minLevel:3},
      {kind:'wind',weight:.5,scope:'all',minLevel:3},
      {kind:'rain',weight:.5,scope:'all',minLevel:3},
    ] as {kind:string;weight:number;scope:'passenger'|'peak'|'all';vehicle?:boolean;minLevel:number}[],
    majorKinds: ['traction','brake'],
  },
  /** published: first train from 蟠祥路·国家会计学院 05:25 */
  firstWestTerminusDep: 5 * 3600 + 25 * 60,
  /** published: first westbound from 浦东1号2号航站楼 06:00 */
  firstEastTerminusDep: 6 * 3600,
  /** published: last 蟠祥路 → 浦东1号2号航站楼 21:57 */
  lastBigEastboundDep: 21 * 3600 + 57 * 60,
  /** published: last 蟠祥路 → 广兰路 22:42 */
  lastLateEastboundDep: 22 * 3600 + 42 * 60,
  /** published: last westbound departure from 浦东1号2号航站楼 22:30 */
  lastBigWestboundDep: 22 * 3600 + 30 * 60,
  /** published arrival, checked independently of the origin departure */
  lastBigWestboundArrival: 24 * 3600 + 5 * 60,
  /** reference headways (late 2025): core 2'30", outer ≈3'45" average */
  peakCoreHeadway: 150,
  /** minimum turnback (arrival → departure) at each terminal (approx) */
  // GLL reverses on its middle-track platform (配线图 PDF): a change of ends
  // on the platform without a run into a tail.
  minTurnback: { ...Object.fromEntries([
    ...LAYOUT.pairs, ...LAYOUT.tails.filter(tail => tail.turnback !== false), ...LAYOUT.sidings.filter(siding => siding.turnback !== false),
  ].map(place => [STATIONS[place.station].id, REAR_TURNBACK_MIN])), GLL: Math.max(TERMINAL_CLEAR_S, GLL_CHANGE_ENDS_S) + 30 } as Record<string, number>,
  // GLL：清客与换端同时进行（用户），再开门上客约30 s【假设】；D188 前按 30＋40＋30＝100 依次相加
  platformChangeEndsS: { GLL: GLL_CHANGE_ENDS_S } as Record<string, number>,
  terminalClearS: TERMINAL_CLEAR_S,
  rearTurnback: REAR_TURNBACK,
  // 小交路折返在中间线站台换端候发；不作为日间或过夜存车点（D170）。
  longWaitPlatformStations: ['GLL'] as const,
  // D286：运营准入只登记运行图实际使用、配线图上有折返股道的站与到达方向（证据 B：
  // 运行图 + 配线图）；股道、进路仍由 LAYOUT/topology 推导，不另抄一遍，也不填未核实的容量。
  turnbackPolicies: [
    { station: 'PXL', fromDir: 'UP', normalUse: true, evidence: 'B' },
    { station: 'PDA', fromDir: 'DN', normalUse: true, evidence: 'B' },
    { station: 'GLL', fromDir: 'DN', normalUse: true, evidence: 'B' },
    { station: 'SHR', fromDir: 'UP', normalUse: true, evidence: 'B' },
    { station: 'GJH', fromDir: 'UP', normalUse: true, evidence: 'B' },
  ] as const,
  routeCatalog: { entries: [
    { station: 'PXL', fromDir: 'UP', toDir: 'DN', use: 'normal', evidence: 'B' },
    { station: 'PDA', fromDir: 'DN', toDir: 'UP', use: 'normal', evidence: 'B' },
    { station: 'GLL', fromDir: 'DN', toDir: 'UP', use: 'normal', evidence: 'B' },
    { station: 'SHR', fromDir: 'UP', toDir: 'DN', use: 'normal', evidence: 'B' },
    { station: 'GJH', fromDir: 'UP', toDir: 'DN', use: 'normal', evidence: 'B' },
  ] as const },
  /** platform turnback track: minimum time from one turning train's departure
   *  to the next turning train's arrival on the same track (s). The leaving
   *  train must clear the shared west throat before the next entry route
   *  sets, and the next train then runs over the turnout at about 25 km/h.
   *  【假设】 from the simulator (2026-10-15), real values are not published:
   *  turns 68 s and 90 s apart run clean with the next train arriving at
   *  speed; the D72 morning plan's 40 s gaps lost about 60 s per turn,
   *  and once queued (next train standing at the signal) a cycle took 3'30". */
  platformTurnClear: { GLL: 60 } as Record<string, number>,
  /** Direct passenger retirement boundaries, from the depot portal topology.
   * A daily circulation chooses homes within the yards' balanced quotas. */
  // 用户决定（2026-12-05，D268）：出入段只走出入段线自然接入正线的方向，任何时段都不在站台换端，
  // 也不先越站到别处换端再回来（取代 2026-11-08「出库方向就是运行方向」、D203）：北翟路只向东出段、只收西行到淞虹路的车，
  // 龙阳路、川沙只向西出段、只收东行到龙阳路 / 远东大道的车；终点站（蟠祥路、浦东机场）的折返照常。
  naturalDepotMoves: true,
  // 用户决定（2026-12-05，D268）：同一车场的出段和回段不在同一时段交叉进行（边出边回）。
  // 【假设】「同一时段」= 两类走行的占线窗口相距不到 20 min；依据：12/2 实拍川沙早上出段 06:39–07:47、回段 10:14 起，两段相隔 2 h 以上。
  depotMoveGapS: 1200,
  // 用户决定（2026-12-05，D268）：夜间回段的车先在淞虹路截断往蟠祥路的西行车；截不够的回段车走在服务车之间，
  // 只有该时段服务间隔大于官方间隔的地方才载客，其余不上客（高德晚间没有这些多出来的班次）。
  positioningBoardsWhereWanted: true,
  // 用户决定（2026-12-05，D268）：龙阳路、川沙的车只能向西出段，先开到蟠祥路折返再向东开；这一段只是把车送到位，
  // 只在需要一列车的地方上客。北翟路向东出段的车是东行的服务车，照常上客。
  // 【假设】分法依据：高德周末早上东行（世纪公园 07:00–08:00 每 15 分钟 4 列）要靠北翟路向东出段的车上客才对得上，
  // 三个车场都按「只在需要处上客」排，周末高德不合格格 35，只龙阳路、川沙这样排 29。能推翻它的证据：实拍北翟路早上向东出段的车厢里没有客。
  positioningExits: ['LYD', 'CSD'],
  // 用户决定（2026-11-08）：出库的车早高峰结束（官方 10:00）前不回库，车场间调车放到早高峰后或夜间，
  // 不在同一车场一进一出。
  noDepotReturnBefore: '10:00',
  depotReturns: [
    // 【假设】D178：高德淞虹路上行（往蟠祥路）全天、夜间 22:30 后 18 列，往蟠祥路的车基本不在淞虹路截下入段；
    // 截短后蟠祥路到达间隔不超过所跨原图最大间隔。
    // 用户决定（2026-12-09）：最后一班载客到淞虹路的是 1432（23:31:19，12-08 世纪大道 PIS 先后为淞虹路、蟠祥路、
    // 蟠祥路）。此后不再把载客车截在淞虹路：再往西的载客车照开到蟠祥路，回段车空放。revenueUntil = 1432 到站 + 2 min。
    // days 只限工作日：12-08 是工作日；周末的最后一班载客到淞虹路本来更早（1436，22:30），套用会顶掉本该回北翟路的车。
    { depot: 'BZL', dir: 'UP', station: 'SHR', revenueUntil: 23 * 3600 + 33 * 60, days: ['weekday'], service: { terminal: 'PXL', intervalMultiplier: 1, withinOfficial: true } },
    { depot: 'LYD', dir: 'DN', station: 'LYL' },
    // 用户决定：通常直接回库，服务需要时先到机场，再折返远东大道入库。
    // 【假设】收车后的服务间隔不超过所跨原图最大间隔的两倍，随当日原图变化。
    { depot: 'CSD', dir: 'DN', station: 'YDD', service: { terminal: 'PDA', intervalMultiplier: 2 } },
  ] as { depot: string; dir: 'UP' | 'DN'; station: string; revenueUntil?: number; days?: ('weekday' | 'weekend')[]; service?: { terminal: string; intervalMultiplier: number; withinOfficial?: boolean } }[],
  /** 用户决定（2026-12-09，12-08 现场）：两列正线过夜存车，取代 D170/D178「正线不过夜」对这两处的规定。
   * - 上海科技馆：往浦东机场方向终到上海科技馆的末班短交路车（基准 3013，23:12:48 到）清客后进站东折返线，
   *   停在 1 道；次日由该车接一班原龙阳路出段西行（上海科技馆 05:32 发）投入运营。'origin' 标注
   *   它接的是哪类出段车（龙阳路出段）；'terminal' 使末班到站和次日首班都由这里配对。
   *   依据：docs/field/field-2026-12-08-night.md（视频 231421 23:14:29 车头进线、23:14:55 车尾通过、X1703 转红；
   *   用户确认过夜）。
   * - 广兰路：往浦东机场方向终到广兰路的末班车（基准 3021，23:44:06 到）停中间线站台过夜；次日由它接
   *   一班广兰路西行（现为 05:35 发）。官方 05:28 西行首班仍由另一列车担当。
   *   依据：用户 12-08 现场确认（浦东南路视频 232458/232538，终到广兰路）。
   * 【假设】具体接哪一班由次日运行图定（现为科技馆 05:32、广兰路 05:35），不是现场观察；能推翻它的证据：次日早班车从别的
   * 车场出车、或存车位置另有指定。其余列车夜间照旧回车场（D178）。
   * 只排工作日：12-08 是工作日；双休日没有现场依据，仍按 D170/D178 全部回车场。 */
  overnightStabling: [
    { station: 'KJG', count: 1, departure: 'UP', kind: 'terminal', origin: 'LYL', days: ['weekday'] },
    { station: 'GLL', count: 1, departure: 'UP', kind: 'terminal', days: ['weekday'] },
  ] as { station: string; count: number; departure: 'UP' | 'DN'; kind: 'terminal' | 'platform' | 'origin' | 'feeder'; origin?: string; track?: 'turnback'; nightAfter?: number; days?: ('weekday' | 'weekend')[] }[],
  /** D178：正线不过夜以后，中途热备（科技馆、创新中路，原为【假设】，靠夜间存车担当）取消，只留两端。 */
  // 用户决定（2026-10-28，D148）：白天大交路两端固定一列热备、只用一条折返线；
  // 高峰可先取用，峰后补回。【假设】窗口按早晚高峰划分。
  hotStandby: [
    { station: 'PXL', track: 'turnback', berth: 0, windows: TERMINAL_STANDBY_WINDOWS, firstReady: true },
    { station: 'PDA', track: 'turnback', berth: 0, windows: TERMINAL_STANDBY_WINDOWS, firstReady: true },
  ] as { station: string; track: 'turnback' | 'storage'; berth: number; depot?: string; incoming?: 'UP' | 'DN'; emptyCalloutToFirstPlatform?: boolean;
    windows?: typeof TERMINAL_STANDBY_WINDOWS; firstReady?: boolean }[],
  /** 用户决定（2026-10-28，D149）：站后折返只用一条主用折返线；另一条只在运行图
   * 要求（长候班、热备）、占用冲突或调度调整时才用。主用的是直通出发正线、出发不
   * 过渡线的那条（用户按蟠祥路配线图标注）；其余各站按同一规律推得【假设】。 */
  mainTurnback: {
    PXL: '蟠祥路2道折返线',
    GJH: '国家会展中心2道尽头线',
    SHR: '淞虹路2道（出入段线）',
    KJG: '上海科技馆1道折返线',
    PDA: '浦东1号2号航站楼下行尾轨',
  } as Record<string, string>,
  /** a train passing a platform without stopping (跨站/跳停) runs through it at no more than this (km/h) */
  platformPassKmh: 45,
  /** a train entering or leaving a platform it stops at runs at no more than this (km/h) */
  platformStopKmh: Infinity, // 用户决定：停站列车进出站均不另设平台限速
  /** 【用户观察】停稳到自动开门，每站按种子抽取（秒）。 */
  autoDoorOpenDelay: [0.5, 1.5] as const,
  /** 用户决定（2026-10-23）：人工退行限速。 */
  reverseKmh: 5,
  /** 【假设】库线未建模，以各段出段信号前5米、±1米代替试验库线。 */
  depotDoorTests: { BZL: { beforeSignal: 5 }, LYD: { beforeSignal: 5 }, CSD: { beforeSignal: 5 } } as Record<string, { beforeSignal: number }>,
  // 【假设】 30 s each for the fixed work; the existing 15 s non-passenger
  // stop is the lower bound, with allowance for the work itself. Exit uses
  // the existing door-test position instead of a second stopping point.
  depotLeadWork: {
    BZL: { exitS: 30, entryS: 30, entryPosition: 'lead' },
    LYD: { exitS: 30, entryS: 30, entryPosition: 'platform' },
    CSD: { exitS: 30, entryS: 30, entryPosition: 'lead' },
  } as const,
  // User-confirmed separate normal entry/exit; a reverse exit still shares
  // the actual entry path. Other yards retain their existing slot model.
  depotLeadConflictScope: { CSD: 'path' } as const,
  /** Fixed seconds allowance over the minimum ATO run per stopping section (s). */
  // 用户决定（2026-10-23）：停站区间统一固定富余秒数（当时22.5 s，与原最短走行合成实测/官方区间时分）。
  // D173：软起步、软停车让最短 ATO 走行每区间平均多 3.8 s（2.6～4.1 s），富余相应减为 18.7 s，图上区间时分不变。
  // D249：按加速度计实测改加速度、冲击率和软起停，最短走行每区间少 2.6～3.2 s（平均 2.91），富余加回为 21.6 s，图上区间时分不变。
  // D257：保速带宽滑行使一级最短走行每区间平均多 2.43 s，富余扣回为 19.2 s，图上区间时分不变。
  sectionRunAllowanceS: 19.2,
  // 【假设】沿用原ATS试探规则的12km/h，避免用极低速消耗富余；非ATP最低速度。
  sectionCruiseMinKmh: 12,
  /** D173 用户决定（2026-11-04）：ATO 限速调整与临时限速只用固定档，5 km/h 步进；进站制动曲线不套档位。 */
  atoSpeedStepsKmh: [80, 75, 70, 65, 60, 55, 50, 45, 40, 35, 30, 25, 20, 15, 10, 5, 0],
  /** D251 用户决定（2026-12-02）：惰行最多比本区间运行速度低 10 km/h（用户给 5–10，取 10）。
   * 实测 02A05 七段惰行掉速 0–8 km/h，最长区间 16 km/h（reference/line2/Measured_Data/Train_Performance/intervals.csv）。 */
  sectionCoastDropKmh: 10,
  passRunMargin: 0.16, // 通过站速度仍45km/h，沿用通过走行余量
  /** DTO锁闭后起步；保留同一份种子采样，AM司机作业在它之上增加。 */
  autoStartDelay: [2.5, 3.5] as const,
  /** 用户决定（2026-11-05，D179）：AM 只是在 DTO 给出发车许可后由司机按 ATO 启动，
   * 锁门后比 DTO 多约 5 s（D138 按论文取的 20 s 作废）。折返到站→下班发出总差仍取
   * 孟锦程/袁月2026论文中值（D138）。
   * 物理关门5.7s另计，折返总差包含清客/发车门作业，不能再重复叠加。
   * doorCycles为现有任务组成；legacy保留CM/RM及玩家换端原流程【假设】。 */
  atoDriverWork: {
    postLockExtraS: 5,
    turnbackExtraS: { rear: 67.5, front: 30 },
    turnbackDoorCycles: { rear: 2, front: 1 },
    legacyEndChangeS: 45,
  },

};

/**
 * A fixed-time special train run (定点班车 / 加班车): from `from` to `to` at
 * the listed departures, boarding only at `board`, setting down only at
 * `alight` (and at `to`), passing the other stations at the platform pass
 * limit. The train comes from `depotFrom`'s side and goes into `depotTo`.
 */


// ---------------------------------------------------------------------------
// Environment (APPROXIMATIONS)
// ---------------------------------------------------------------------------

/**
 * Exposed parts: the paired portal symbols between 龙阳路—张江高科 and
 * the portal between 凌空路—远东大道 in pdf-peixian; user correction 2026-10-19.
 * 金科路—凌空路 is underground. The PDF is schematic, not a distance scale.
 * 【假设】first portals K32.7–33.2: about 500 m, consistent with the recorded
 * 25.50 s outside at 60–80 km/h (docs/field/recordings.md). Eastern portal K52.5;
 * exact portal chainages and the airport ground transition remain approximate.
 */
export const EXPOSED: { from: number; to: number; kind: 'elevated' | 'ground'; name: string }[] = [
  { from: 32700, to: 33200, kind: 'elevated', name: '龙阳路—张江高科 区间露天段' },
  { from: 52500, to: 60900, kind: 'elevated', name: '凌空路—远东大道出洞至海天三路 高架段' },
  { from: 60900, to: 63000, kind: 'ground', name: '浦东1号2号航站楼 地面段' },
];

/** D171：高架起点与用户确认的凌空路—远东大道出洞位置一致。
 * 【假设】高程和坡度仍为合成纵断面，不代表实测纵断面。 */
export const PROFILE_ANCHORS = { elevatedFrom:52500, groundFrom:60900 };

/**
 * Weather restrictions for exposed sections (approximation of typical
 * operating rules): wind level index 1..4 ≈ 7/8/9/≥10 级 (Beaufort), rain = 暴雨.
 * 0 km/h = service suspended on viaducts.
 */
export const WEATHER_RULES = {
  wind: [
    { level: 1, label: '大风蓝色（7级）', kmh: 60, elevatedOnly: true },
    { level: 2, label: '大风黄色（8级）', kmh: 45, elevatedOnly: true },
    { level: 3, label: '大风橙色（9级）', kmh: 25, elevatedOnly: true },
    { level: 4, label: '大风红色（≥10级）', kmh: 0, elevatedOnly: true },
  ],
  rain: { label: '暴雨', kmh: 60, elevatedOnly: false },
};

/**
 * Night engineering possessions (施工封锁): candidate station intervals
 * (west station index; the interval runs to the next station) and the
 * usual time window. Approximation — real 施工计划 are not public.
 */
export const POSSESSIONS = {
  candidates: [5, 6, 9, 13, 17, 20, 23, 24, 26],
  /** possessions active at the start of the operating day, released before the first trains */
  morningUntil: 4 * 3600 + 20 * 60,
  /** late-night window (must finish before the 03:45 day rollover) */
  nightFrom: 24 * 3600 + 50 * 60,
  nightTo: 27 * 3600 + 30 * 60,
};
