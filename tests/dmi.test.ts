import {describe,it,expect,beforeAll,afterAll,vi} from 'vitest';
import {Sim} from '../src/sim/engine';
import {computeDmi,dmiTick} from '../src/sim/dmi';
import {STATIONS} from '../src/data/current';
import {platformBerth,turnbackAt,serviceEnd} from '../src/sim/timetable';
import {setTripFromTasks} from '../src/sim/ats';
import {openDoors,closeDoors,doorMotionTick,DOOR_STAGGER_S,psdRepaired} from '../src/sim/psd';
import {DOOR_CLOSE_S} from '../src/sim/calibration';
import {capture} from '../src/sim/state';
import { fixtureTrain } from './helpers/fixture-train';

describe('Line 2 photographed cab content',()=>{
 it('publishes physical doors with offset opening and PSD-first closure, without changing the lock deadline',()=>{
  const s=new Sim({dayType:'weekday',dateLabel:'sequence',startTime:14400,seed:7,noPossessions:true});
  const t=fixtureTrain(s),b=s.topo.berths[platformBerth(s.topo,12,'DN')],ps=s.plat[b.platform];
  t.link=b.link;t.doorSide='';t.doorsOpen=false;t.vfault=null;
  openDoors(s,t,b.platform);const opened=s.t;
  expect(t.doorsOpen).toBe(true);expect(ps.psd).toBe('closed');
  s.t=opened+DOOR_STAGGER_S-.1;doorMotionTick(s);expect(ps.psd).toBe('closed');
  s.t=opened+DOOR_STAGGER_S;doorMotionTick(s);expect(ps.psd).toBe('open');
  expect(DOOR_STAGGER_S).toBeGreaterThan(0);expect(DOOR_STAGGER_S).toBeLessThanOrEqual(.5);
  const close=s.t;expect(closeDoors(s,t,b.platform)).toBe(0);
  const deadline=t.doorLockedAt!;expect(deadline-close).toBeCloseTo(DOOR_CLOSE_S);
  expect(t.doorsOpen).toBe(true);expect(ps.psd).toBe('open');
  expect(s.snapshot().trains.find(x=>x.id===t.id)).toMatchObject({doors:true,doorClosing:true});
  const cp=capture(s);s.t=deadline-DOOR_STAGGER_S;doorMotionTick(s);
  expect(ps.psd).toBe('closed');expect(t.doorsOpen).toBe(true);
  expect(computeDmi(s,t.id)).toMatchObject({trainDoor:'closing',psd:'closed'});
  expect(cp.trains.find(x=>x.id===t.id)?.doorMotion?.psdDone).toBeUndefined();
  s.t=deadline;doorMotionTick(s);expect(t.doorsOpen).toBe(false);expect(t.doorMotion).toBeUndefined();
  expect(s.snapshot().trains.find(x=>x.id===t.id)).toMatchObject({doors:false,doorClosing:false});
  expect(computeDmi(s,t.id)?.trainDoor).toBe('closed');
  openDoors(s,t,b.platform);s.t+=.3;doorMotionTick(s);ps.psdFault=true;
  expect(closeDoors(s,t,b.platform)).toBe(-1);expect(t.doorsOpen).toBe(true);expect(ps.psd).toBe('closeFail');
  psdRepaired(s,b.platform);expect(ps.psd).toBe('closed');expect(t.doorsOpen).toBe(true);
  s.t=t.doorLockedAt!;doorMotionTick(s);expect(t.doorsOpen).toBe(false);
  openDoors(s,t,b.platform);ps.psdFault=true;
  expect(closeDoors(s,t,b.platform)).toBe(0);expect(ps.psd).toBe('closed');
 });
 it('uses station data for cab spelling and marks only the actual change of ends',()=>{
  const s=new Sim({dayType:'weekday',date:'2026-10-21',dateLabel:'cab',startTime:14400,seed:7,noPossessions:true});
  for(let i=0;i<20;i++)s.step();
  const t=fixtureTrain(s);
  const airport=STATIONS.findIndex(st=>st.id==='PDA');
  const turn=turnbackAt(s.topo,airport,'DN')!;
  if(turn.kind!=='rear')throw Error('airport rear turnback');
  const berth=platformBerth(s.topo,airport,'DN'),depBerth=platformBerth(s.topo,airport,'UP');
  t.destStation=airport;
  t.tasks=[{k:'stop',station:airport,berth,trip:-1,arr:null,dep:null,doors:true,revenue:true},
   {k:'reverse',station:airport,berths:turn.berths,chosen:turn.berths[0],minTime:40}];
  t.phase='run';t.tripId=-1;
  expect(computeDmi(s,t.id)?.next).toBe('浦东1_2航站楼');
  expect(computeDmi(s,t.id)?.dest).toBe('浦东1_2航站楼');
  t.phase='dwell';t.link=s.topo.berths[berth].link;
  expect(computeDmi(s,t.id)?.next).toBe('浦东1_2航站楼折');
  expect(computeDmi(s,t.id)?.dest).toBe('浦东1_2航站楼折');
  const departure=s.plan.trips.find(p=>p.from===airport&&p.revenue)!;
  const rev=t.tasks[1];
  t.tasks=[rev,{k:'stop',station:airport,berth:depBerth,trip:departure.id,arr:null,dep:s.t+60,doors:true,revenue:true},
   {k:'stop',station:departure.to,berth:platformBerth(s.topo,departure.to,'UP'),trip:departure.id,arr:null,dep:null,doors:true,revenue:true}];
  t.phase='run';
  expect(computeDmi(s,t.id)?.next).toBe('浦东1_2航站楼折');
  // still moving into the tail: not yet changed
  t.link=s.topo.berths[turn.berths[0]].link;
  expect(computeDmi(s,t.id)?.next).toBe('浦东1_2航站楼折');
  expect(computeDmi(s,t.id)?.dest).toBe('浦东1_2航站楼折');
  // standing in the tail, and pulling out to the departure platform: that platform's station
  t.phase='reversing';t.lastStation=airport;
  expect(computeDmi(s,t.id)?.next).toBe('浦东1_2航站楼');
  expect(computeDmi(s,t.id)?.dest).toBe('浦东1_2航站楼');
  t.tasks.shift();t.tbStage='depart';t.phase='run';setTripFromTasks(s,t);
  expect(computeDmi(s,t.id)?.next).toBe('浦东1_2航站楼');
  expect(computeDmi(s,t.id)?.dest).toBe('浦东1_2航站楼');
  // standing at the departure platform: the real terminus
  t.link=s.topo.berths[depBerth].link;t.phase='dwell';t.tbStage='none';
  // 用户实拍（2026-11-02）：门开好以后才刷新下一站
  expect(computeDmi(s,t.id)?.next).toBe('');
  t.doorsOpen=true;
  expect(computeDmi(s,t.id)?.next).toBe(STATIONS[departure.to].dmiName??STATIONS[departure.to].name);
  t.doorsOpen=false;
  const end=serviceEnd(s.plan,departure);
  expect(end).toBeDefined();
  // 用户确认（2026-11-02）：终点站在站后折返的写「xxx折」
  const back=s.plan.blocks[departure.block].trips.slice(s.plan.blocks[departure.block].trips.indexOf(departure.id)+1).map(id=>s.plan.trips[id]).find(x=>!x.cancelled&&x.from===end);
  const fold=back&&back.revenue&&back.dir!==departure.dir&&turnbackAt(s.topo,end!,departure.dir)?.kind==='rear'?'折':'';
  expect(computeDmi(s,t.id)?.dest).toBe((STATIONS[end!].dmiName??STATIONS[end!].name)+fold);
  // stabled overnight in the tail: turned back there, the same until it stands at the platform
  t.link=s.topo.berths[turn.berths[0]].link;t.phase='run';t.tbStage='none';t.v=0;
  t.tasks=[{k:'stop',station:airport,berth:depBerth,trip:departure.id,arr:null,dep:s.t+3600,doors:true,revenue:true,stabledOut:true},
   {k:'stop',station:departure.to,berth:platformBerth(s.topo,departure.to,'UP'),trip:departure.id,arr:null,dep:null,doors:true,revenue:true}];
  expect(computeDmi(s,t.id)).toMatchObject({next:'浦东1_2航站楼',dest:'浦东1_2航站楼'});
  // standing at the departure platform, doors not yet open: 下一站 blank (用户实拍 2026-11-02)
  t.link=s.topo.berths[depBerth].link;
  expect(computeDmi(s,t.id)?.next).toBe('');
  t.tasks=[{k:'stop',station:airport,berth,trip:-1,arr:null,dep:null,doors:true,revenue:true}];t.destStation=airport;t.tripId=-1;
  expect(computeDmi(s,t.id)?.next).toBe('浦东1_2航站楼');
  expect(computeDmi(s,t.id)?.dest).toBe('浦东1_2航站楼');
  const other=STATIONS.findIndex(st=>st.id==='SHR');
  t.tasks[0]={...t.tasks[0],k:'stop',station:other,berth:platformBerth(s.topo,other,'UP'),trip:-1,arr:null,dep:null,doors:true,revenue:true};
  t.destStation=other;
  expect(computeDmi(s,t.id)?.next).toBe(STATIONS[other].name);
  t.dmiPrev=null; t.dmiLog=[]; t.dmiContext=undefined; t.dmiQueue=[];
  dmiTick(s);
  expect(t.dmiLog.map(m=>m.m)).toEqual(['DMI激活']);
  s.t+=15;dmiTick(s);
  expect(t.dmiLog.map(m=>m.m)).toContain('定位已确认');
  s.t+=15;dmiTick(s);
  expect(t.dmiLog.map(m=>m.m)).toContain('ATPM模式可用');
  const n=t.dmiLog.length;dmiTick(s);expect(t.dmiLog).toHaveLength(n);
 });
 it('keeps train doors independent of PSD and shows PSD only on a platform',()=>{
  const s=new Sim({dayType:'weekday',dateLabel:'doors',startTime:14400,seed:7,noPossessions:true});
  const t=fixtureTrain(s),b=s.topo.berths[platformBerth(s.topo,12,'DN')];
  t.link=b.link;t.phase='run';t.v=8;t.doorsOpen=false;t.doorSide='';
  s.plat[b.platform].psd='open';
  expect(computeDmi(s,t.id)).toMatchObject({trainDoor:'closed',psd:'open'});
  t.doorsOpen=true;s.plat[b.platform].psd='closed';
  expect(computeDmi(s,t.id)).toMatchObject({trainDoor:'open',psd:'closed'});
  t.doorsOpen=false;t.doorLockedAt=s.t+12;
  expect(computeDmi(s,t.id)?.trainDoor).toBe('closing');
  t.vfault={kind:'door',sev:1,stage:'stuck',until:s.t+60,fault:-1,recover:false,car:1,door:1};
  s.plat[b.platform].psdFault=true;
  expect(computeDmi(s,t.id)).toMatchObject({trainDoor:'fault',psd:'fault'});
  t.link=s.topo.links.find(l=>l.platform<0&&l.track==='DN')!.id;
  expect(computeDmi(s,t.id)).toMatchObject({trainDoor:'fault',psd:'none'});
 });
 it('shows no fold for a platform change of ends and derives signs from each departure signal',()=>{
  const s=new Sim({dayType:'weekday',dateLabel:'platform',startTime:14400,seed:7,noPossessions:true});
  const t=fixtureTrain(s),turn=turnbackAt(s.topo,6,'UP')!;
  if(turn.kind!=='front')throw Error('front turnback');
  const trip=s.plan.trips.find(p=>p.dir==='DN'&&p.revenue)!;
  t.phase='reversing';t.link=s.topo.berths[turn.arrBerth].link;
  t.tasks=[{k:'reverse',station:6,berths:[turn.arrBerth],chosen:turn.arrBerth,minTime:30},
   {k:'stop',station:6,berth:turn.depBerth,trip:trip.id,arr:null,dep:s.t+60,doors:true,revenue:true},
   {k:'stop',station:7,berth:platformBerth(s.topo,7,'DN'),trip:trip.id,arr:null,dep:null,doors:true,revenue:true}];
  expect(computeDmi(s,t.id)?.next).toBe(STATIONS[7].name);
  expect(computeDmi(s,t.id)?.dest).not.toBe(`${STATIONS[6].dmiName??STATIONS[6].name}折`);
  for(const p of s.topo.platforms){
   const b=s.topo.berths.find(b=>b.platform===p.id&&!b.reverse)!;
   if(!b)continue;
   t.tasks=[{k:'stop',berth:b.id,station:b.station,trip:-1,arr:null,dep:s.t+28,doors:true,revenue:true}];
   t.dwellUntil=s.t+28;
   const board=computeDmi(s,t.id)!.departureBoard;
   expect(board, p.name).toBeDefined();expect(board!.signalOffset).toBeGreaterThanOrEqual(0);
   expect(board!.at).toBe(s.t+28);
  }
 });
 it('uses the ATS departure clock for both displays after a late arrival and retains it on departure',()=>{
  const s=new Sim({dayType:'weekday',dateLabel:'late-board',startTime:14400,seed:7,noPossessions:true});
  const t=fixtureTrain(s),b=s.topo.berths[platformBerth(s.topo,12,'DN')];
  t.link=b.link;t.off=b.offset;t.dir=b.dir;t.hist=[{link:b.link,dir:b.dir}];t.phase='dwell';
  const stop={k:'stop' as const,berth:b.id,station:b.station,trip:-1,arr:s.t-5,dep:s.t-15,doors:true,revenue:true};
  t.tasks=[stop];t.dwellUntil=s.t+14;t.departureDisplay=undefined;
  const d=computeDmi(s,t.id)!;expect(d.dep-s.t).toBe(14);expect(d.departureBoard!.at).toBe(d.dep);
  t.hold=true;t.dwellUntil+=9;expect(computeDmi(s,t.id)!.departureBoard).toMatchObject({at:t.dwellUntil,held:true});
  t.phase='run';t.tasks=[];t.departureDisplay={stop,at:t.dwellUntil,remaining:0,side:'L'};
  expect(computeDmi(s,t.id)).toMatchObject({dep:t.dwellUntil,departureBoard:{at:t.dwellUntil}});
 });
});

describe('Line 10 Alstom blue DMI', () => {
 let drawAlstomBlue: typeof import('../src/ui/dmiAlstomBlue').drawAlstomBlue;
 let alstomAlarmAt: typeof import('../src/ui/dmiAlstomBlue').alstomAlarmAt;
 beforeAll(async () => {
  vi.stubEnv('ATS_LINE', '10');
  vi.resetModules();
  ({ drawAlstomBlue, alstomAlarmAt } = await import('../src/ui/dmiAlstomBlue'));
 });
 afterAll(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
 });

 function mockCtx() {
  const texts: { s: string; x: number; y: number; col: string; font: string }[] = [];
  const noop = () => {};
  const grad = { addColorStop: noop };
  const state = {
   fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left', textBaseline: 'alphabetic', lineCap: 'butt',
   createLinearGradient: () => grad,
   fillRect: noop, strokeRect: noop, beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop,
   quadraticCurveTo: noop, arc: noop, fill: noop, stroke: noop,
   fillText: (s: string, x: number, y: number) => { texts.push({ s, x, y, col: String(state.fillStyle), font: state.font }); },
  };
  const c = state as unknown as CanvasRenderingContext2D;
  return { c, texts };
 }

 function snap(over: Record<string, unknown> = {}) {
  return {
   id: 1, dto: '', vehicle: '1029', svc: '1036', trip: '1036', tripId: 1,
   vehicleNote: '', dest: '虹桥火车站', link: 0, off: 0, dir: 1, body: [],
   v: 0, level: 'CBTC', comm: true, mode: 'CM', eb: false, ebCause: '',
   phase: 'run', tbStage: 'none', depotStage: 'none', delay: 0, load: 0.3,
   hold: false, failed: false, doors: false, doorClosing: false, doorSide: '',
   doorsAwait: false, platSide: 'L', inService: true, hot: false, chain: 0,
   maReason: '', maDist: 500, vPermit: 80 / 3.6, nextSig: 1, task: '', kind: '',
   rm: false, vTarget: 80 / 3.6, runStartedAt: 0, tgtV: 80 / 3.6, tgtD: 400,
   tgtReason: '', grade: 0, slip: '', stopDist: 0, a: 0, manual: false,
   notch: 0, dwellLeft: 0, nextStation: 1, ebReason: '', halt: null,
   stopErr: NaN, drv: null, len: 140,
   ...over,
  } as unknown as Parameters<typeof drawAlstomBlue>[1];
 }

 function dmiData(over: Record<string, unknown> = {}) {
  return {
   targetSpeed: 80 / 3.6, targetDistance: 400, speedWarning: false,
   train: 1, trainNo: 'T1036', vehicleType: '10A01', dest: '虹桥火车站',
   next: '天潼路站',
   log: [
    { t: 44340, k: 'info', m: 'CM/AM模式可用' },
    { t: 44320, k: 'alarm', m: '紧急制动：超速' },
   ],
   dep: -1, dwellTotal: 0, avail: { mode: 'DTO', level: 'CBTC' },
   psd: 'none', trainDoor: 'closed', doorsDone: false, turnHold: false,
   startReady: false, manualReady: false, stopErr: null, stopWin: 'none',
   vEbi: 85 / 3.6, maDist: 500, date: '2026/09/01',
   ...over,
  } as unknown as NonNullable<Parameters<typeof drawAlstomBlue>[2]>;
 }

 it('switches between minimal running layout and 5-box dwelling layout', () => {
  const run = mockCtx();
  drawAlstomBlue(run.c, snap({ v: 42 / 3.6, mode: 'CM' }), dmiData({ targetDistance: 97 }), 43020);
  const runLabels = run.texts.map(t => t.s);
  expect(runLabels).toContain('车门');
  expect(runLabels).toContain('天潼路站');
  const ebRow = run.texts.find(t => t.s === '紧急制动：超速');
  expect(ebRow).toBeDefined();
  expect(ebRow?.col).toBe('#0d2d4d');
  expect(ebRow?.font.startsWith('bold')).toBe(false);
  expect(runLabels).not.toContain('站台屏蔽门');
  expect(runLabels).not.toContain('停站状态');
  expect(runLabels).not.toContain('发车信息');
  expect(runLabels).not.toContain('发车顺序');

  const dwell = mockCtx();
  drawAlstomBlue(dwell.c, snap({ v: 0, mode: 'CM', doors: true, doorSide: 'L', phase: 'dwell' }),
   dmiData({ targetDistance: 0, psd: 'open', trainDoor: 'open', doorsDone: true, dep: 44375, stopWin: 'aligned', next: '天潼路站' }), 44350);
  const dwellLabels = dwell.texts.map(t => t.s);
  expect(dwellLabels).toContain('站台屏蔽门');
  expect(dwellLabels).toContain('车门');
  expect(dwellLabels).toContain('停站状态');
  expect(dwellLabels).toContain('发车信息');
  expect(dwellLabels).toContain('发车顺序');
  expect(dwellLabels).toContain('25');
  expect(dwellLabels).not.toContain('25 s');
  expect(dwellLabels).not.toContain('天潼路站');

  // 运行中即便距下一站 < 600 m（stopWin === 'ahead'），也不得提前切入停站 5 格视图
  const approaching = mockCtx();
  drawAlstomBlue(approaching.c, snap({ v: 72 / 3.6, mode: 'CM', phase: 'run' }),
   dmiData({ targetDistance: 501, psd: 'none', trainDoor: 'closed', stopWin: 'ahead', dep: 44418, next: '国帆路' }), 44350);
  const approachingLabels = approaching.texts.map(t => t.s);
  expect(approachingLabels).not.toContain('站台屏蔽门');
  expect(approachingLabels).not.toContain('停站状态');
  expect(approachingLabels).not.toContain('发车信息');
  expect(approachingLabels).not.toContain('发车顺序');
  expect(approachingLabels).toContain('车门');

  // 区间静止（非站台，psd === 'none' 且 stopWin === 'ahead'）同样保持运行态
  const tunnelStop = mockCtx();
  drawAlstomBlue(tunnelStop.c, snap({ v: 0, mode: 'CM', phase: 'run' }),
   dmiData({ targetDistance: 120, psd: 'none', trainDoor: 'closed', stopWin: 'ahead', next: '国帆路' }), 44350);
  expect(tunnelStop.texts.map(t => t.s)).not.toContain('站台屏蔽门');

  // 计时结束后发车信息显示两条杠
  const dwellDone = mockCtx();
  drawAlstomBlue(dwellDone.c, snap({ v: 0, mode: 'CM', doors: false, phase: 'dwell', dwellLeft: 0 }),
   dmiData({ targetDistance: 0, psd: 'closed', trainDoor: 'closed', doorsDone: true, dep: 44350, stopWin: 'aligned', next: '天潼路站' }), 44350);
  expect(dwellDone.texts.map(t => t.s)).toContain('—  —');
 });

 it('renders mode slots without F/A/M placeholders and hits alarm rows via alstomAlarmAt', () => {
  for (const [mode, slotMark, badge] of [
   ['CM', null, 'CM'],
   ['AM', 'A', 'ATO'],
   ['DTO', 'A', 'ATO'],
   ['RM', 'RM', 'RM'],
  ] as const) {
   const { c, texts } = mockCtx();
   drawAlstomBlue(c, snap({ v: 60 / 3.6, mode }), dmiData(), 45000);
   const gridTexts = texts.filter(t => t.x >= 148 && t.x <= 286 && t.y >= 428 && t.y <= 510).map(t => t.s);
   expect(gridTexts).not.toContain('F');
   expect(gridTexts).not.toContain('M');
   if (slotMark) expect(gridTexts).toContain(slotMark);
   else expect(gridTexts).toEqual([]);
   expect(texts.some(t => t.s === badge && t.y > 590)).toBe(true);
  }
  const d = dmiData();
  expect(alstomAlarmAt(d, 400, 405)?.m).toBe('CM/AM模式可用');
  expect(alstomAlarmAt(d, 400, 430)?.m).toBe('紧急制动：超速');
  expect(alstomAlarmAt(d, 100, 405)).toBeUndefined();
 });
});


describe('Line 15 casco grey DMI', () => {
 let drawCascoGrey: typeof import('../src/ui/dmiCascoGrey').drawCascoGrey;
 let cascoGreyAlarmAt: typeof import('../src/ui/dmiCascoGrey').cascoGreyAlarmAt;
 let data: typeof import('../src/data/current');
 let formatDrivingMode: typeof import('../src/ui/drivingMode').formatDrivingMode;
 beforeAll(async () => {
  vi.stubEnv('ATS_LINE', '15');
  vi.resetModules();
  ({ drawCascoGrey, cascoGreyAlarmAt } = await import('../src/ui/dmiCascoGrey'));
  data = await import('../src/data/current');
  ({ formatDrivingMode } = await import('../src/ui/drivingMode'));
 });
 afterAll(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
 });

 function mockCtx() {
  const texts: { s: string; x: number; y: number; col: string }[] = [];
  const rects: { x: number; y: number; w: number; h: number; col: string }[] = [];
  const noop = () => {};
  const grad = { addColorStop: noop };
  const state: Record<string, unknown> = {
   fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left', textBaseline: 'alphabetic', lineCap: 'butt',
   createLinearGradient: () => grad, createRadialGradient: () => grad,
   fillRect: (x: number, y: number, w: number, h: number) => { rects.push({ x, y, w, h, col: String(state.fillStyle) }); },
   fillText: (s: string, x: number, y: number) => { texts.push({ s, x, y, col: String(state.fillStyle) }); },
  };
  const c = new Proxy(state, {
   get(target, prop) {
    if (prop in target) return target[prop as string];
    return noop;
   },
   set(target, prop, value) { target[prop as string] = value; return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { c, texts, rects };
 }

 function snap(over: Record<string, unknown> = {}) {
  return {
   id: 1, dto: '', vehicle: '15A01', svc: '15001', trip: '15001', tripId: 1,
   vehicleNote: '', dest: '顾村公园', link: 0, off: 0, dir: 1, body: [],
   v: 0, level: 'CBTC', comm: true, mode: 'DTO', eb: false, ebCause: '',
   phase: 'dwell', tbStage: 'none', depotStage: 'none', delay: 0, load: 0.2,
   hold: false, failed: false, doors: true, doorClosing: false, doorSide: 'L',
   doorsAwait: false, platSide: 'L', inService: true, hot: false, chain: 0,
   maReason: '', maDist: 100, vPermit: 40 / 3.6, nextSig: -1, task: '', kind: '',
   rm: false, vTarget: 0, runStartedAt: 0, tgtV: 0, tgtD: 0, tgtReason: '', grade: 0,
   slip: '', stopDist: 0, a: 0, manual: false, notch: 0, dwellLeft: 40, nextStation: 12,
   ebReason: '', halt: null, stopErr: 0, drv: null, len: 141,
   ...over,
  } as unknown as Parameters<typeof drawCascoGrey>[1];
 }

 function dmiData(over: Record<string, unknown> = {}) {
  return {
   targetSpeed: 0, targetDistance: 100, speedWarning: false, train: 1, trainNo: 'T0150',
   vehicleType: '15A01', dest: '顾村公园', next: '上海南站',
   log: [
    { t: 7 * 3600, k: 'alarm', m: '紧急制动：车门未锁闭' },
    { t: 7 * 3600 + 1, k: 'info', m: 'ATC初始化测试成功' },
    { t: 7 * 3600 + 2, k: 'info', m: '定位已确认' },
    { t: 7 * 3600 + 3, k: 'warn', m: '车辆制动已缓解' },
   ],
   dep: 7 * 3600 + 20, dwellTotal: 40, avail: { mode: 'DTO', level: 'CBTC' },
   psd: 'open', trainDoor: 'open', doorsDone: true, turnHold: false, startReady: false,
   manualReady: false, stopErr: 0, stopWin: 'aligned', vEbi: 45 / 3.6, maDist: 100,
   date: '2026/12/11', stationHold: false, skipNext: false,
   ...over,
  } as unknown as NonNullable<Parameters<typeof drawCascoGrey>[2]>;
 }

 it('is registered for line 15 with the FAM/ATO/ATPM/RM wording', () => {
  expect(data.LINE_ID).toBe('15');
  expect(data.LINE.ui.dmiStyle).toBe('cascoGrey');
  expect(formatDrivingMode('DTO')).toBe('FAM');
  expect(formatDrivingMode('AM')).toBe('ATO');
  expect(formatDrivingMode('CM')).toBe('ATPM');
  expect(formatDrivingMode('RM')).toBe('RM');
 });

 it('draws the Line 15 panel and pages the log through the hitbox', () => {
  const run = mockCtx();
  expect(() => drawCascoGrey(run.c, snap(), dmiData(), 7 * 3600 + 5)).not.toThrow();
  const labels = run.texts.map(t => t.s);
  for (const s of ['门控模式', '车门', '屏蔽门', '下一站', '终点站', '扣车', '跳停', '菜单', 'L15', '6编']) {
   expect(labels, s).toContain(s);
  }
  // 顶栏模式用中文门控字样，时间与车号按实拍排版
  expect(labels).toContain('自动');
  expect(labels).toContain('T0150');
  expect(labels).toContain('CBTC');
  expect(labels).toContain('FAM');
  expect(labels).toContain('15'); // 站停倒计时

  // 日志行命中与翻页：4 条消息占两页，翻到底后循环回顶部
  const d = dmiData();
  expect(cascoGreyAlarmAt(d, 100, 478)?.m).toBe('紧急制动：车门未锁闭');
  expect(cascoGreyAlarmAt(d, 430, 540)).toBeUndefined();
  expect(cascoGreyAlarmAt(d, 100, 478)?.m).toBe('ATC初始化测试成功');
  expect(cascoGreyAlarmAt(d, 430, 540)).toBeUndefined();
  expect(cascoGreyAlarmAt(d, 100, 478)?.m).toBe('紧急制动：车门未锁闭');
  expect(cascoGreyAlarmAt(d, 20, 478)).toBeUndefined(); // 框外
 });

 it('aligns Line 15 icon visibility with Line 2 and maps the hexagon to reverser position', () => {
  // 区间运行：无倒计时、无「--」、无黄屏蔽门、无黄门叶
  const moving = mockCtx();
  drawCascoGrey(moving.c, snap({ v: 15, phase: 'run', doors: false, doorSide: '', platSide: '', reverser: 1 }),
   dmiData({ psd: 'closed', trainDoor: 'closed', doorsDone: false, dep: -1 }), 7 * 3600 + 5);
  expect(moving.texts.map(t => t.s)).not.toContain('--');
  expect(moving.rects.some(r => r.x > 540 && r.x < 610 && r.y >= 120 && r.y <= 190)).toBe(false);
  // 换向器前位：六边形上半（y < 418）涂绿，下半不涂绿
  expect(moving.rects.some(r => r.col === '#2ccd3b' && r.y < 405 && r.y + r.h <= 410)).toBe(true);
  expect(moving.rects.some(r => r.col === '#2ccd3b' && r.y >= 425)).toBe(false);

  // 换向器后位：六边形下半涂绿，上半不涂绿
  const revBack = mockCtx();
  drawCascoGrey(revBack.c, snap({ reverser: -1, doors: false, doorSide: '' }), dmiData({ psd: 'closed', trainDoor: 'closed', doorsDone: false }), 7 * 3600 + 5);
  expect(revBack.rects.some(r => r.col === '#2ccd3b' && r.y < 405 && r.y + r.h <= 410)).toBe(false);
  expect(revBack.rects.some(r => r.col === '#2ccd3b' && r.y >= 425)).toBe(true);

  // 换向器零位：两端均不涂绿
  const revZero = mockCtx();
  drawCascoGrey(revZero.c, snap({ reverser: 0, doors: false, doorSide: '' }), dmiData({ psd: 'closed', trainDoor: 'closed', doorsDone: false }), 7 * 3600 + 5);
  expect(revZero.rects.some(r => r.col === '#2ccd3b' && r.x >= 440 && r.x <= 480 && r.y >= 390 && r.y <= 450)).toBe(false);
 });
});
