import {describe,it,expect} from 'vitest';
import {Sim} from '../src/sim/engine';
import {platformBerth} from '../src/sim/timetable';
import {driverDoor,doorEnable,updateTrainTasks,answerOverrun,atoStartReady} from '../src/sim/ats';
import {computeBody,indexBodies,updateTrainMotion,reversePermission,scanAhead,refreshAuthority} from '../src/sim/movement';
import {answerCall} from '../src/sim/radio';
import {doorMotionTick} from '../src/sim/psd';
import {capture,restore} from '../src/sim/state';
import {carryWorld,nextOperatingConfig,DAY_S} from '../src/sim/operatingDay';
import {dmiTick,availableMode,computeDmi} from '../src/sim/dmi';
import {classify,HALT} from '../src/sim/halt';
import {DOOR_CLOSE_S} from '../src/sim/calibration';
import {sectionCruise,sectionPlan,computeRunTimes} from '../src/sim/dynamics';
import {closeDoors} from '../src/sim/psd';
import {OPERATIONS,STATIONS} from '../src/data/current';
import {setMode,turnbackDwell} from '../src/sim/onboard';
import {checkSafety} from '../src/sim/invariants';
import {driveOverrun,reverseToMark} from './helpers/driver-approach';
import {stopError,advance,sectionBudget} from '../src/sim/movement';
import {LEVEL_LATE} from '../src/sim/energy';
import { fixtureTrain } from './helpers/fixture-train';
const make=()=>new Sim({dayType:'weekday',date:'2026-10-22',dateLabel:'driver',startTime:14400,seed:7,noPossessions:true,autoRadio:false});
function fixture(st=12){
 const s=make(),t=fixtureTrain(s),b=s.topo.berths[platformBerth(s.topo,st,'DN')];
 for(const other of [...s.trainList])if(other!==t)s.removeTrain(other);
 Object.assign(t,{link:b.link,off:b.offset,dir:b.dir,hist:[{link:b.link,dir:b.dir}],recentBody:undefined,
  phase:'dwell',phaseSince:s.t,arrivedAt:s.t,v:0,a:0,manual:true,mode:'CM',doorsAwait:true,doorsOpen:false,doorSide:'',
  doorMotion:undefined,doorLockedAt:0,vfault:null,eb:false,failed:false,hold:false,block:-1,tripId:-1,lastStation:b.station,
  tbStage:'none',depotStage:'none',reverser:1,stopUntil:0,stopDist:0,maDist:1000,maFar:1000,lastMa:Infinity,lastDs:0});
 t.tasks=[{k:'stop',station:b.station,berth:b.id,trip:-1,arr:s.t,dep:s.t+60,doors:true,revenue:true},
  {k:'stop',station:st+1,berth:platformBerth(s.topo,st+1,'DN'),trip:-1,arr:s.t+200,dep:s.t+250,doors:true,revenue:true}];
 // the stand target ATS gives a manual train at standstill (arriveAtBerth)
 t.dwellUntil=t.depReadyAt=s.t+60;
 computeBody(s,t);indexBodies(s);return {s,t,b,side:doorEnable(s,t).L?'L' as const:'R' as const};
}
describe('driver controls and physical enable',()=>{
 it('a main with a platform on both sides enables and opens both sides; the other main one side',()=>{
  const st=STATIONS.findIndex(x=>x.doubleSided?.length);expect(st).toBeGreaterThanOrEqual(0);
  const {s,t}=fixture(st);
  expect(doorEnable(s,t)).toEqual({L:true,R:true,depot:false});
  expect(driverDoor(s,t,'L').ok).toBe(true);expect(t.doorSide).toBe('L');
  expect(driverDoor(s,t,'R').ok).toBe(true);expect(t.doorSide).toBe('B');
  s.t+=.3;doorMotionTick(s);
  // a driver closes one side at a time; the last side completes the close
  expect(driverDoor(s,t,'R').ok).toBe(true);expect(t.doorSide).toBe('L');expect(t.doorsOpen).toBe(true);
  expect(driverDoor(s,t,'L').ok).toBe(true);
  s.t=t.doorLockedAt!;doorMotionTick(s);expect(t.doorSide).toBe('');expect(t.doorsOpen).toBe(false);
  const faces=s.topo.platforms.filter(p=>p.station===st&&p.pool===undefined&&p.from===undefined);
  for(const p of faces)expect(p.face==='NS').toBe(STATIONS[st].doubleSided!.includes(p.track));
 });
 it.each(['CM','AM'] as const)('%s retains the ATS countdown through early closing, hold and authorised early departure',mode=>{
  const {s,t,side}=fixture();t.mode=mode;t.manual=mode==='CM';t.atoDriver=mode==='AM';
  expect(s.command({c:'door',train:t.id,side}).ok).toBe(true);
  s.t+=.3;doorMotionTick(s);
  const before=computeDmi(s,t.id)!,target=before.dep;
  expect(s.command({c:'door',train:t.id,side}).ok).toBe(true);
  const lock=t.doorLockedAt!;expect(lock).toBeLessThan(target);
  expect(computeDmi(s,t.id)!).toMatchObject({dep:target,dwellTotal:before.dwellTotal});
  s.t=lock-.01;doorMotionTick(s);updateTrainTasks(s,t);expect(t.phase).toBe('dwell');
  if(mode==='AM')expect(s.command({c:'atoButton',train:t.id,button:'f',down:true}).ok).toBe(false);
  s.t=lock;doorMotionTick(s);
  expect(s.command({c:'trainHold',train:t.id,on:true}).ok).toBe(true);
  updateTrainTasks(s,t);expect(t.phase).toBe('dwell');
  expect(computeDmi(s,t.id)?.departureBoard).toMatchObject({at:target,held:true});
  expect(s.command({c:'trainHold',train:t.id,on:false}).ok).toBe(true);
  if(mode==='AM') {
   t.maDist=0;expect(s.command({c:'atoButton',train:t.id,button:'f',down:true}).ok).toBe(false);t.maDist=1000;
   for(const button of ['f','g'] as const)expect(s.command({c:'atoButton',train:t.id,button,down:true}).ok).toBe(true);
  }
  updateTrainTasks(s,t);expect(t.phase).toBe('run');expect(s.t).toBeLessThan(target);
  expect(computeDmi(s,t.id)?.dep).toBe(target);
  if(mode==='CM')s.drive(t.id,4);
  for(let n=0;n<100&&t.v===0;n++)s.step();
  expect(t.v,`${t.maCode}: ${t.maReason}`).toBeGreaterThan(0);expect(t.eb,t.ebReason).toBe(false);
  expect(s.t).toBeLessThan(target);
 });
 it.each(['CM','AM'] as const)('%s late closing keeps the elapsed departure target, and a later ATS adjustment replaces it',mode=>{
  const {s,t,side}=fixture();t.mode=mode;t.manual=mode==='CM';t.atoDriver=mode==='AM';
  expect(s.command({c:'door',train:t.id,side}).ok).toBe(true);
  const target=computeDmi(s,t.id)!.dep;s.t=target+5;doorMotionTick(s);
  expect(s.command({c:'door',train:t.id,side}).ok).toBe(true);
  expect(computeDmi(s,t.id)?.dep).toBe(target);
  expect(Math.max(0,computeDmi(s,t.id)!.dep-s.t)).toBe(0);
  // ATS publishes a new dwell target after the driver's close command.
  t.dwellUntil=s.t+30;
  expect(computeDmi(s,t.id)!).toMatchObject({dep:t.dwellUntil,dwellTotal:t.dwellUntil-t.phaseSince});
 });
 it.each(['CM','AM'] as const)('%s closing target survives simulated-driver handback, takeover and reopening',mode=>{
  const {s,t,side}=fixture();t.mode=mode;t.manual=mode==='CM';t.atoDriver=mode==='AM';
  expect(s.command({c:'lineAto',on:true}).ok).toBe(true);
  expect(s.command({c:'door',train:t.id,side}).ok).toBe(true);
  s.t+=.3;doorMotionTick(s);const target=computeDmi(s,t.id)!.dep;
  expect(s.command({c:'door',train:t.id,side}).ok).toBe(true);
  const lock=t.doorLockedAt!;
  expect(s.command({c:'manual',train:t.id,mode:'AUTO'}).ok).toBe(true);
  expect(t.dwellUntil).toBeGreaterThan(lock);expect(computeDmi(s,t.id)?.dep).toBe(target);
  s.t=lock;doorMotionTick(s);
  expect(s.command({c:'manual',train:t.id,mode:'AM'}).ok).toBe(true);
  expect(t.dwellUntil).toBe(lock);expect(computeDmi(s,t.id)?.dep).toBe(target);
  expect(s.command({c:'door',train:t.id,side}).ok).toBe(true);
  s.t+=.3;doorMotionTick(s);
  expect(s.command({c:'door',train:t.id,side}).ok).toBe(true);
  expect(computeDmi(s,t.id)?.dep).toBe(target);
  // A real ATS target update still wins when the cab is handed back again.
  t.dwellUntil=target+30;
  expect(s.command({c:'manual',train:t.id,mode:'AUTO'}).ok).toBe(true);
  expect(computeDmi(s,t.id)?.dep).toBe(target+30);
 });
 it('saves the closing countdown independently and shifts both clocks across the operating day',()=>{
  const {s,t,side}=fixture();s.t=99900;t.phaseSince=s.t;
  t.tasks=t.tasks.map(task=>task.k==='stop'?{...task,arr:s.t,dep:s.t+60}:task);t.dwellUntil=t.depReadyAt=s.t+60;
  expect(s.command({c:'door',train:t.id,side}).ok).toBe(true);
  s.t+=.3;doorMotionTick(s);const target=computeDmi(s,t.id)!.dep;
  expect(s.command({c:'door',train:t.id,side}).ok).toBe(true);
  const ready=t.dwellUntil,cp=capture(s);t.departureDisplay!.at=1;
  restore(s,cp);const restored=s.trains.get(t.id)!;
  expect(restored.departureDisplay).toMatchObject({at:target,readyAt:ready});
  expect(restored.departureDisplay).not.toBe(cp.trains.find(tr=>tr.id===t.id)!.departureDisplay);
  expect(computeDmi(s,t.id)?.dep).toBe(target);
  const next=new Sim(nextOperatingConfig(s));carryWorld(next,s);
  const carried=next.trains.get(t.id)!;
  expect(carried.departureDisplay).toMatchObject({at:target-DAY_S,readyAt:ready-DAY_S});
  expect(carried.dwellUntil).toBe(ready-DAY_S);expect(computeDmi(next,t.id)?.dep).toBe(target-DAY_S);
  // Checkpoints predating the optional readiness marker retain their old fallback.
  delete carried.departureDisplay!.readyAt;
  expect(computeDmi(next,t.id)?.dep).toBe(carried.dwellUntil);
 });
 it('keeps a late train\'s countdown when the driver opens the doors after standing',()=>{
  const {s,t,side}=fixture();
  // arrived with less than the minimum dwell left: the stand target is the minimum dwell
  t.tasks=t.tasks.map((task,i)=>i===0&&task.k==='stop'?{...task,arr:s.t-50,dep:s.t+10}:task);
  t.dwellUntil=t.depReadyAt=s.t+22;
  const target=computeDmi(s,t.id)!.dep;
  expect(target).toBe(s.t+22);
  s.t+=6;
  expect(s.command({c:'door',train:t.id,side}).ok).toBe(true);
  expect(computeDmi(s,t.id)?.dep).toBe(target);
  // opening late still lengthens the real stand
  expect(t.dwellUntil).toBeGreaterThan(target);
 });
 it('keeps the TDT departure target stable across mode changes, simulated-AM closing and ESP',()=>{
  const {s,t,side}=fixture();
  t.mode='DTO';t.manual=false;t.atoDriver=false;t.doorsAwait=true;t.doorsOpen=false;t.doorSide='';
  t.tasks=t.tasks.map((task,i)=>i===0&&task.k==='stop'?{...task,arr:s.t,dep:s.t+40}:task);
  t.dwellUntil=t.depReadyAt=s.t+40;
  const st=t.tasks[0];if(st.k!=='stop')throw new Error('stop');
  const p=s.topo.berths[st.berth].platform;
  t.departureDisplay={stop:st,at:s.t+40,readyAt:t.dwellUntil,side};
  const target=computeDmi(s,t.id)!.dep;
  expect(target).toBe(s.t+40);
  // 站台 ESP 不推动已锁定的 TDT 倒计时
  s.plat[p].esp=true;updateTrainTasks(s,t);
  expect(computeDmi(s,t.id)?.dep).toBe(target);
  expect(computeDmi(s,t.id)?.departureBoard?.at).toBe(target);
  s.plat[p].esp=false;
  // 停稳未开门时切 CM 再恢复自动重跑 prepareDoorCycle，TDT 不跳
  expect(s.command({c:'manual',train:t.id,mode:'CM'}).ok).toBe(true);
  expect(computeDmi(s,t.id)?.dep).toBe(target);
  expect(s.command({c:'manual',train:t.id,mode:'RM'}).ok).toBe(true);
  expect(computeDmi(s,t.id)?.dep).toBe(target);
  expect(s.command({c:'manual',train:t.id,mode:'AUTO'}).ok).toBe(true);
  updateTrainTasks(s,t);
  expect(computeDmi(s,t.id)?.dep).toBe(target);
  // 模拟司机 AM 关门后接管 AM、再切回 AUTO，TDT 全程不变
  expect(s.command({c:'lineAto',on:true}).ok).toBe(true);
  for(let i=0;i<35;i++)s.step();
  expect(t.mode).toBe('AM');
  expect(driverDoor(s,t,side).ok).toBe(true);
  expect(computeDmi(s,t.id)?.dep).toBe(target);
  expect(computeDmi(s,t.id)?.departureBoard?.at).toBe(target);
  s.t=t.doorLockedAt!;doorMotionTick(s);
  expect(s.command({c:'manual',train:t.id,mode:'AM'}).ok).toBe(true);
  expect(computeDmi(s,t.id)?.dep).toBe(target);
  expect(s.command({c:'manual',train:t.id,mode:'AUTO'}).ok).toBe(true);
  expect(computeDmi(s,t.id)?.dep).toBe(target);
 });
 it('keeps the rear swept path across multiple one-metre links instead of retaining one link',()=>{
  const {s,t,b}=fixture();
  // Boundary geometry fixture: a legal train footprint extends behind the
  // stopping link. Actual traversal, not a filled-in unvisited return path.
  const lengths=[100,1,1,200];
  s.topo={...s.topo,nodes:Array.from({length:5},(_,i)=>({...s.topo.nodes[0],id:i,kind:'joint' as const,
    links:[...(i>0?[i-1]:[]),...(i<4?[i]:[])]})),
   links:lengths.map((len,i)=>({...s.topo.links[b.link],id:i,a:i,b:i+1,len,section:i})),
   berths:[{...b,id:0,link:3,offset:184,dir:1}]};
  for(let i=0;i<4;i++)Object.assign(s.sec[i],{lockRoute:-1,blocked:false,envTsr:0,directionEsp:false,disturbed:false});
  Object.assign(t,{link:3,dir:1,off:180,phase:'run',hist:lengths.map((_,link)=>({link,dir:1})),recentBody:undefined,
   retreat:undefined,overrun:0,stopDist:4});
  t.tasks=[{k:'stop',berth:0,station:b.station,trip:-1,arr:s.t,dep:s.t+30,doors:true,revenue:true}];
  computeBody(s,t);expect(advance(s,t,7)).toBe(true);computeBody(s,t);indexBodies(s);
  t.retreat={distance:3,authorised:true};
  expect(t.hist.map(h=>h.link)).toEqual([0,1,2,3]);
  expect(reversePermission(s,t)).toMatchObject({ok:true});
  const cp=capture(s);t.recentBody![0].from=99;restore(s,cp);
  expect(s.trains.get(t.id)!.recentBody).toEqual(cp.trains.find(x=>x.id===t.id)!.recentBody);
 });
 it.each([4,8])('returns across link boundaries after a physical %sm overrun, with consent above 5m',metres=>{
  const {s,t,berth}=driveOverrun(metres,true);
  expect(-stopError(s,t)).toBeGreaterThan(metres-1);
  expect(t.link).not.toBe(berth.link);
  if(metres>5) {
   expect(reversePermission(s,t).ok).toBe(false);
   const call=s.calls.find(c=>c.state==='ringing'&&c.kind==='overrun')!;
   expect(s.command({c:'radio',call:call.id,option:'back'}).ok).toBe(true);
  }
  expect(reversePermission(s,t).ok).toBe(true);
  reverseToMark(s,t);expect(t.phase).toBe('dwell');expect(Math.abs(stopError(s,t))).toBeLessThanOrEqual(1);
  // the reverser stays in reverse after the return: no reverse authority, so the permitted speed is 0
  refreshAuthority(s);expect(t.reverser).toBe(-1);expect(t.vPermit).toBe(0);
  expect(s.command({c:'reverser',train:t.id,position:1}).ok).toBe(true);refreshAuthority(s);expect(t.vPermit).toBeGreaterThan(0);
  const side=doorEnable(s,t).L?'L':'R';expect(s.command({c:'door',train:t.id,side}).ok).toBe(true);
  expect(t.doorsOpen).toBe(true);expect(t.eb,t.ebReason).toBe(false);
 });
 it.each(['route','train'] as const)('requests dispatch when a rear %s denies return; skip alone clears forward inhibition',blocker=>{
  const {s,t}=driveOverrun();
  const section=s.topo.links[t.link].section;
  if(blocker==='route'){s.sec[section].lockRoute=0;s.routes.set(0,{owner:999,route:0,state:'locked'} as any);}
  else {const end=s.topo.links[t.link].len;s.linkBodies.get(t.link)!.push({train:999,from:end-1,to:end});}
  updateTrainTasks(s,t);
  const permit=reversePermission(s,t);expect(permit.ok).toBe(false);
  const call=s.calls.find(c=>c.kind==='overrun'&&c.state==='ringing')!;
  expect(call.text).toContain(permit.detail);expect(call.options.map(x=>x.key)).toContain('skip');
  s.command({c:'reverser',train:t.id,position:1});s.drive(t.id,4);updateTrainMotion(s,t,.1);expect(t.v).toBe(0);
  if(blocker==='route')expect(s.routes.get(0)?.owner).toBe(999);
  expect(s.command({c:'radio',call:call.id,option:'skip'}).ok).toBe(true);expect(t.retreat).toBeUndefined();
 });
 it('an automatic answer cannot clear a physically blocked return: it passes the stop instead',()=>{
  const {s,t}=driveOverrun();
  const end=s.topo.links[t.link].len;
  s.linkBodies.get(t.link)!.push({train:999,from:end-1,to:end});
  updateTrainTasks(s,t);
  expect(reversePermission(s,t)).toMatchObject({ok:false,train:999});
  const call=s.calls.find(c=>c.kind==='overrun'&&c.state==='ringing')!;
  expect(call.auto).toBe('back');
  const tasks=t.tasks.length;
  expect(answerCall(s,call.id,call.auto,true).ok).toBe(true);
  // the impossible retreat is not authorised; the call's other answer runs
  expect(t.retreat).toBeUndefined();
  expect(t.tasks.length).toBe(tasks-1);
  expect(s.metrics.callsAnswered).toBe(0);
 });
 it('the same refusal holds when the overrunning train is running automatically, not under manual driving',()=>{
  const {s,t}=driveOverrun();
  const end=s.topo.links[t.link].len;
  s.linkBodies.get(t.link)!.push({train:999,from:end-1,to:end});
  t.manual=false;t.mode='DTO';
  updateTrainTasks(s,t);
  expect(reversePermission(s,t)).toMatchObject({ok:false,train:999});
  const call=s.calls.find(c=>c.kind==='overrun'&&c.state==='ringing')!;
  const tasks=t.tasks.length,off=t.off;
  expect(answerCall(s,call.id,call.auto,true).ok).toBe(true);
  // the blocked return is not authorised and the train does not back into the follower
  expect(t.retreat).toBeUndefined();
  expect(t.off).toBe(off);
  expect(t.tasks.length).toBe(tasks-1);
 });
 it('a direction association alone permits return, but overlapping issued or retained MA still refuses it',()=>{
  const {s,t}=driveOverrun(4,true);
  const steps=t.body.map(b=>({link:b.link,dir:t.hist.find(h=>h.link===b.link)!.dir}));
  s.topo={...s.topo,routes:s.topo.routes.map((r,i)=>i===0?{...r,steps}:r)};
  const route={owner:-1,arsTrain:-1,committed:-1,directionTrain:999,route:0,state:'locked',fleeting:true} as any;
  s.routes.set(0,route);for(const b of t.body)s.sec[s.topo.links[b.link].section].lockRoute=0;
  // Isolate MA geometry from the independently tested physical occupancy check.
  const b=t.body.find(b=>b.to-b.from>2)!;
  const follower={...t,id:999,mode:'DTO' as 'DTO'|'RM',link:b.link,off:(b.from+b.to)/2,dir:1 as const,maDist:0,lastMa:0,lastDs:0};
  s.trains.set(follower.id,follower);
  const before=structuredClone(route),footprint=structuredClone(t.body);
  expect(reversePermission(s,t)).toMatchObject({ok:true});
  follower.maDist=1;
  expect(reversePermission(s,t)).toMatchObject({ok:false,train:999});
  follower.maDist=0;follower.lastMa=2;follower.lastDs=.5;
  expect(reversePermission(s,t)).toMatchObject({ok:false,train:999});
  follower.lastDs=2;
  expect(reversePermission(s,t)).toMatchObject({ok:true});
  follower.mode='RM';
  expect(reversePermission(s,t)).toMatchObject({ok:false,train:999,detail:'关联列车RM无授权边界'});
  follower.mode='DTO';follower.maDist=Infinity;follower.lastMa=NaN;
  expect(reversePermission(s,t)).toMatchObject({ok:false,train:999});
  follower.maDist=0;follower.lastMa=0;follower.lastDs=0;
  s.topo.routes[0]={...s.topo.routes[0],steps:steps.map(s=>({...s,dir:s.dir===1?-1:1}))};
  expect(reversePermission(s,t).ok).toBe(false);
  expect(route).toEqual(before);expect(t.body).toEqual(footprint);
 });
 it.each([1,-1] as const)('keeps newly scanned follower MA outside the remaining return after authorised physical retreat (dir %s)',dir=>{
  const {s,t,b}=fixture();
  // Long single-link geometry isolates MA admission from signal and route
  // limits. The head actually travels past the mark before consent is given.
  s.topo={...s.topo,links:s.topo.links.map(l=>l.id===b.link?{...l,len:2000}:l),
   berths:s.topo.berths.map(x=>x.id===b.id?{...x,offset:1000,dir}:x)};
  Object.assign(t,{off:1000,dir,hist:[{link:b.link,dir}],recentBody:undefined,
   phase:'run',manual:true,mode:'CM',doorsAwait:false,doorsOpen:false,doorSide:'',
   doorLockedAt:0,stopUntil:0,retreat:undefined,overrun:0,eb:false,v:0,a:0});
  s.sec[s.topo.links[b.link].section].lockRoute=-1;
  computeBody(s,t);expect(advance(s,t,40)).toBe(true);computeBody(s,t);indexBodies(s);
  updateTrainTasks(s,t);expect(t.overrun).toBeCloseTo(40);
  expect(answerOverrun(s,t,'back').ok).toBe(true);
  expect(reversePermission(s,t).ok).toBe(true);
  s.command({c:'reverser',train:t.id,position:-1});s.drive(t.id,1);
  for(let i=0;i<40;i++){s.t+=.1;updateTrainMotion(s,t,.1);indexBodies(s);}
  expect((t.off-1000)*dir).toBeLessThan(40);expect((t.off-1000)*dir).toBeGreaterThan(1);
  // This is an observer's actual fresh scan; its body is not injected into
  // the return section, which would independently deny return admission.
  const follower={...t,id:999,off:1000-dir*(t.len+100),dir,mode:'DTO' as const,
   manual:false,body:[],tasks:[],retreat:undefined,lastMa:0,lastDs:0,maDist:0};
  const scan=scanAhead(s,follower,-1);
  expect(scan).toMatchObject({maCode:'TRAIN_AHEAD',maTrain:t.id});
  expect(scan.maDist).toBeCloseTo(80,6); // final tail minus existing 20 m CBTC margin
  const opposite={...follower,off:1000+dir*140,dir:(-dir) as 1|-1};
  const clearedSide=scanAhead(s,opposite,-1).maDist;
  const indexed=structuredClone(s.linkBodies.get(t.link));
  t.retreat=undefined;
  const released=scanAhead(s,follower,-1);
  expect(released.maDist).toBeGreaterThan(scan.maDist);
  expect(scanAhead(s,opposite,-1).maDist).toBe(clearedSide); // completed side is not frozen
  expect(s.linkBodies.get(t.link)).toEqual(indexed);
 });
 it('keeps a post-consent rear blocker visible without reopening a day-long overrun incident',()=>{
  const {s,t}=driveOverrun(8,true);
  const section=s.topo.links[t.link].section;
  const originalRoute=s.routes.get(0),originalLock=s.sec[section].lockRoute;
  s.sec[section].lockRoute=0;s.routes.set(0,{owner:999,route:0,state:'locked'} as any);
  const call=s.calls.find(c=>c.kind==='overrun'&&c.state==='ringing')!;
  expect(s.command({c:'radio',call:call.id,option:'back'}).ok).toBe(true);
  const calls=s.calls.length;
  s.command({c:'reverser',train:t.id,position:-1});t.notch=0;
  for(let i=0;i<20;i++){s.t+=.1;updateTrainMotion(s,t,.1);indexBodies(s);updateTrainTasks(s,t,.1);}
  expect(t.v).toBe(0);expect(t.overrun).toBe(0);expect(t.stopUntil).toBe(0);expect(s.calls).toHaveLength(calls);
  expect(classify(s,t)).toMatchObject({code:'TRAIN_AHEAD',train:999,plannedUntil:0});
  const cp=capture(s);restore(s,cp);const restored=s.trains.get(t.id)!;
  expect(restored.retreat?.reported).toBe(true);updateTrainTasks(s,restored);
  expect(restored.overrun).toBe(0);expect(classify(s,restored)).toMatchObject({code:'TRAIN_AHEAD',train:999,plannedUntil:0});
  if(originalRoute)s.routes.set(0,originalRoute);else s.routes.delete(0);
  s.sec[section].lockRoute=originalLock;
  expect(reversePermission(s,restored)).toMatchObject({ok:true});
  reverseToMark(s,restored);expect(restored.phase).toBe('dwell');
 });
 it('keeps a post-consent protection or unowned opposing route refusal non-exempt',()=>{
  const {s,t}=driveOverrun(8,true);expect(answerOverrun(s,t,'back').ok).toBe(true);
  const sec=s.sec[s.topo.links[t.link].section];
  for(const flag of ['blocked','envTsr','directionEsp','disturbed'] as const){
   const before=sec[flag];Object.assign(sec,{[flag]:flag==='envTsr'?-1:true});
   const h=classify(s,t);expect(h).toMatchObject({code:'ROUTE_CONFLICT',train:-1,plannedUntil:0});
   expect(HALT[h.code].exempt).toBe(false);Object.assign(sec,{[flag]:before});
  }
  // 本车自身反向进路置位的 directionEsp（tdTrain === t.id）不应锁死本车冲标退行；他车占有的仍阻断
  const prevEsp=sec.directionEsp, prevTdTrain=sec.tdTrain;
  Object.assign(sec,{directionEsp:true,tdTrain:t.id});
  expect(reversePermission(s,t)).toMatchObject({ok:true});
  Object.assign(sec,{directionEsp:true,tdTrain:t.id+1});
  expect(reversePermission(s,t)).toMatchObject({ok:false,code:'ROUTE_CONFLICT'});
  Object.assign(sec,{directionEsp:prevEsp,tdTrain:prevTdTrain});
  s.topo={...s.topo,routes:s.topo.routes.map((r,i)=>i===0?{...r,steps:[{link:t.link,dir:t.dir===1?-1:1}]}:r)};
  sec.lockRoute=0;s.routes.set(0,{owner:-1,arsTrain:-1,committed:-1,route:0,state:'locked'} as any);
  expect(classify(s,t)).toMatchObject({code:'ROUTE_CONFLICT',train:-1,plannedUntil:0});
 });
 it('missing historical stop location still requests dispatch with the actual path refusal',()=>{
  const {s,t}=driveOverrun(4,true);t.hist=[{link:t.link,dir:t.dir}];t.stopDist=Infinity;
  expect(Number.isNaN(stopError(s,t))).toBe(true);updateTrainTasks(s,t);
  const permit=reversePermission(s,t);expect(permit).toMatchObject({ok:false,detail:'退行停车点不在本车已走路径内'});
  expect(s.calls.find(c=>c.kind==='overrun'&&c.state==='ringing')?.text).toContain(permit.detail);
  s.command({c:'reverser',train:t.id,position:-1});s.drive(t.id,4);updateTrainMotion(s,t,.1);
  expect(t.v).toBe(0);expect(t.stopDist).toBe(Infinity);expect(t.lastMa).toBe(0);expect(t.lastDs).toBe(0);
 });
 it('describes manual door, reverser and authority inhibitions instead of an empty MANUAL reason',()=>{
  const {s,t}=fixture();t.phase='run';t.doorsAwait=false;t.reverser=1;t.notch=4;t.stopUntil=0;
  t.doorLockedAt=s.t+1;expect(classify(s,t).detail).toContain('锁闭');
  t.doorLockedAt=0;t.reverser=0;expect(classify(s,t).detail).toContain('零位');
  t.reverser=1;t.maDist=0;t.maCode='ROUTE_WAIT';t.maReason='出站信号关闭';
  expect(classify(s,t)).toMatchObject({code:'ROUTE_WAIT',detail:'出站信号关闭'});
 });
 it('automatic completion of a real overrun clears the retreat before switching back to CM',()=>{
  const {s,t}=driveOverrun();expect(t.retreat).toBeDefined();
  expect(s.command({c:'manual',train:t.id,mode:'AUTO'}).ok).toBe(true);
  for(let n=0;n<1000;n++) {
   for(const call of s.calls.filter(c=>c.state==='ringing'&&c.kind==='overrun'))
    s.command({c:'radio',call:call.id,option:'back'});
   s.step();
   if(t.phase==='dwell')break;
  }
  expect(t.phase).toBe('dwell');expect(t.retreat).toBeUndefined();
  for(let n=0;n<1000&&t.phase==='dwell';n++)s.step();
  expect(t.phase).toBe('run');expect(s.command({c:'manual',train:t.id,mode:'CM'}).ok).toBe(true);
  s.drive(t.id,4);for(let n=0;n<30;n++)s.step();expect(t.v).toBeGreaterThan(0);
 });
 it('after a completed return the reverser left in reverse is the stated reason, not the dispatcher',()=>{
  const {s,t}=driveOverrun();
  expect(reverseToMark(s,t)).toBeGreaterThanOrEqual(-1);
  expect(t.phase).toBe('dwell');expect(t.retreat).toBeUndefined();expect(t.reverser).toBe(-1);
  expect(reversePermission(s,t)).toMatchObject({ok:false,detail:'换向器在后位',code:'MANUAL'});
 });
 it.each(['DTO','AM'] as const)('%s → CM and CM → automatic → CM can depart before/after door completion',mode=>{
  for(const locked of [false,true]) {
   const {s,t,side,b}=fixture();t.mode=mode;t.manual=false;t.doorsAwait=false;t.dwellUntil=s.t+10;
   if(!locked){t.manual=true;driverDoor(s,t,side);t.manual=false;}
   expect(s.command({c:'manual',train:t.id,mode:'CM'}).ok).toBe(true);
   expect(s.command({c:'manual',train:t.id,mode:'AUTO'}).ok).toBe(true);
   expect(s.command({c:'manual',train:t.id,mode:'CM'}).ok).toBe(true);
   if(!locked){s.t+=.3;doorMotionTick(s);expect(driverDoor(s,t,side).ok).toBe(true);}
   s.t=Math.max(s.t+11,t.doorLockedAt??0);doorMotionTick(s);updateTrainTasks(s,t);
   expect(t.phase).toBe('run');expect(t.tasks[0]).not.toHaveProperty('berth',b.id);
   s.drive(t.id,4);for(let n=0;n<20;n++){s.t+=.1;updateTrainMotion(s,t,.1);}
   expect(t.v).toBeGreaterThan(0);expect(t.retreat).toBeUndefined();
  }
 });
 it('adds the existing driver turnback budget when DTO converts to AM during reversal, only once',()=>{
  const {s,t,b}=fixture();t.mode='DTO';t.manual=false;t.level='CBTC';t.phase='reversing';t.phaseSince=s.t-10;
  t.tasks=[{k:'reverse',station:b.station,berths:[b.id],chosen:b.id,minTime:40}];t.dwellUntil=t.phaseSince+40;
  expect(setMode(s,t,'AM','CBTC','')).toBe(true);
  expect(t.dwellUntil).toBe(t.phaseSince+turnbackDwell('AM',40,'front',true));
  const ready=t.dwellUntil;s.t+=1;expect(setMode(s,t,'AM','CBTC','')).toBe(true);expect(t.dwellUntil).toBe(ready);
 });
 it.each(['CM','RM'] as const)('%s reopens without a second passenger exchange or wrong-door event',mode=>{
  const {s,t,b,side}=fixture();t.mode=mode;
  expect(driverDoor(s,t,side).ok).toBe(true);
  const load=t.load,served=s.passengersServed,wrong=s.metrics.safety.wrongDoor;
  s.t+=.3;doorMotionTick(s);expect(driverDoor(s,t,side).ok).toBe(true);
  const locked=t.doorLockedAt!;expect(driverDoor(s,t,side).ok).toBe(false);
  s.t=locked;doorMotionTick(s);expect(doorEnable(s,t)[side]).toBe(true);
  expect(driverDoor(s,t,side).ok).toBe(true);expect(t.load).toBe(load);expect(s.passengersServed).toBe(served);
  expect(s.metrics.safety.wrongDoor).toBe(wrong);s.t+=.3;doorMotionTick(s);
  expect(driverDoor(s,t,side).ok).toBe(true);expect(t.doorLockedAt).toBeGreaterThan(locked);
  expect(b.platform).toBeGreaterThanOrEqual(0);
 });
 it('a train still standing in the window after its departure is booked can reopen doors without a new exchange',()=>{
  const {s,t,side}=fixture();expect(driverDoor(s,t,side).ok).toBe(true);s.t+=.3;doorMotionTick(s);
  s.t=t.tasks[0].k==='stop'?t.tasks[0].dep!+1:s.t;expect(driverDoor(s,t,side).ok).toBe(true);
  s.t=t.doorLockedAt!+.1;doorMotionTick(s);updateTrainTasks(s,t,.1);
  expect(t.phase).toBe('run');expect(t.tasks[0]).toHaveProperty('station',13);expect(t.v).toBe(0);
  const load=t.load,served=s.passengersServed;
  expect(doorEnable(s,t)[side]).toBe(true);expect(driverDoor(s,t,side).ok).toBe(true);expect(t.doorsOpen).toBe(true);
  expect(classify(s,t).detail).toContain('门');
  s.t+=.3;doorMotionTick(s);expect(driverDoor(s,t,side).ok).toBe(true);
  expect(t.load).toBe(load);expect(s.passengersServed).toBe(served);expect(s.metrics.safety.wrongDoor).toBe(0);
 });
 it.each(['BZL','LYD','CSD'])('%s enables the exit test point only, both sides, without PSD or passengers',key=>{
  const {s,t}=fixture();t.phase='run';t.depotStage='out';const load=t.load;
  const depot=s.topo.depots.find(d=>d.key===key)!;
   const path=depot.transferPaths.find(p=>p.exitSignal===depot.exitSignal)!;
   const sig=s.topo.signals[path.exitSignal];
   const link=path.links.map(id=>s.topo.links[id]).find(l=>l.id!==sig.link&&(l.a===sig.node||l.b===sig.node))!;
   t.link=link.id;t.dir=link.b===sig.node?1:-1;
   t.off=t.dir===1?link.len-OPERATIONS.depotDoorTests[key].beforeSignal:OPERATIONS.depotDoorTests[key].beforeSignal;
   expect(doorEnable(s,t)).toEqual({L:true,R:true,depot:true});
   for(const side of ['L','R'] as const){expect(driverDoor(s,t,side).ok).toBe(true);expect(t.doorMotion).toBeUndefined();
    expect(driverDoor(s,t,side).ok).toBe(true);s.t=t.doorLockedAt!;doorMotionTick(s);}
   t.dir=t.dir===1?-1:1;expect(doorEnable(s,t)).toEqual({L:false,R:false,depot:false});t.dir=t.dir===1?-1:1;
   t.off-=t.dir*10;expect(doorEnable(s,t)).toEqual({L:false,R:false,depot:false});expect(driverDoor(s,t,'L').ok).toBe(false);
  expect(t.load).toBe(load);expect(s.metrics.safety.wrongDoor).toBe(0);
 });
 it('reverser is zero-speed only, a 3m overrun moves physically and arrival waits for standstill',()=>{
  const {s,t,b}=fixture();t.phase='run';t.off=b.offset-8;computeBody(s,t);t.off=b.offset+3;computeBody(s,t);indexBodies(s);
  updateTrainTasks(s,t);expect(t.phase).toBe('run');expect(t.off).toBe(b.offset+3);expect(t.retreat?.authorised).toBe(true);
  expect(s.command({c:'reverser',train:t.id,position:-1}).ok).toBe(true);expect(s.inputLog.at(-1)).toHaveProperty('cmd.c','reverser');
  expect(reversePermission(s,t),JSON.stringify(reversePermission(s,t))).toMatchObject({ok:true});t.notch=1;let moved=false;
  for(let i=0;i<120&&t.phase==='run';i++){
   if(t.off<=b.offset+1.5)t.notch=-7;s.t+=.1;updateTrainMotion(s,t,.1);indexBodies(s);updateTrainTasks(s,t,.1);if(t.v>=.05){moved=true;expect(s.command({c:'reverser',train:t.id,position:1}).ok).toBe(false);}
  }
  expect(moved).toBe(true);expect(t.phase).toBe('dwell');expect(Math.abs(t.off-b.offset)).toBeLessThanOrEqual(1);
  expect(t.drv.stops.at(-1)?.note).toBe('过标退行');expect(t.eb,t.ebReason).toBe(false);
  // Departing with the reverser still in reverse must not reach the next station on the spot.
  const next=t.tasks[1];t.tasks.shift();t.phase='run';t.notch=0;
  for(let i=0;i<20;i++){s.t+=.1;updateTrainMotion(s,t,.1);indexBodies(s);updateTrainTasks(s,t,.1);}
  expect(t.phase).toBe('run');expect(t.tasks[0]).toBe(next);expect(t.stopDist).not.toBe(0);
 });
 it('8m overrun calls dispatch and only grants driving permission, with no teleport',()=>{
  const {s,t,b}=fixture();t.phase='run';t.off=b.offset-20;computeBody(s,t);t.off=b.offset+8;computeBody(s,t);indexBodies(s);
  updateTrainTasks(s,t);expect(s.calls.some(c=>c.kind==='overrun')).toBe(true);expect(reversePermission(s,t).ok).toBe(false);
  expect(answerOverrun(s,t,'back').ok).toBe(true);expect(t.off).toBe(b.offset+8);expect(t.phase).toBe('run');
  expect(reversePermission(s,t), JSON.stringify(reversePermission(s,t))).toMatchObject({ok:true});expect(s.metrics.safety.overrun).toBe(1);
 });
 it('reverse overspeed/overtravel trigger EB; a foreign rear occupant or route cannot be displaced',()=>{
  const {s,t,b}=fixture();t.phase='run';t.off=b.offset-20;computeBody(s,t);t.off=b.offset+8;computeBody(s,t);indexBodies(s);
  updateTrainTasks(s,t);answerOverrun(s,t,'back');t.reverser=-1;t.v=6/3.6;updateTrainMotion(s,t,.1);expect(t.eb).toBe(true);expect(t.ebReason).toContain('退行超速');
  t.eb=false;t.v=0;t.off=b.offset-1.1;updateTrainMotion(s,t,.1);expect(t.eb).toBe(true);expect(t.ebReason).toContain('退行越过');
  t.off=b.offset+8;t.eb=false;t.v=0;
  const sec=s.topo.links[t.link].section;s.sec[sec].lockRoute=0;
  s.routes.set(0,{owner:999,route:0,state:'locked'} as any);expect(reversePermission(s,t).ok).toBe(false);expect(s.routes.get(0)?.owner).toBe(999);
  s.routes.set(0,{owner:-1,arsTrain:999,route:0,state:'locked'} as any);expect(reversePermission(s,t)).toMatchObject({ok:false,train:999});
  s.routes.clear();s.sec[sec].lockRoute=-1;s.linkBodies.set(t.link,[{train:999,from:0,to:1}]);expect(reversePermission(s,t)).toMatchObject({ok:false,train:999});
 });
 it('AM waits for two current buttons, rejects early input and resets for each stop',()=>{
  const {s,t,b}=fixture();t.manual=false;t.doorsAwait=false;t.atoDriver=true;t.mode='AM';t.dwellUntil=s.t+2;t.doorsOpen=false;
  expect(s.command({c:'atoButton',train:t.id,button:'f',down:true}).ok).toBe(false);s.t+=3;
  t.tasks[0]={...t.tasks[0],dep:s.t-20} as typeof t.tasks[0];
  updateTrainTasks(s,t);expect(t.phase).toBe('dwell');expect(t.delay).toBe(20);expect(classify(s,t).detail).toBe('等待司机按 ATO 启动');
  expect(s.command({c:'atoButton',train:t.id,button:'g',down:true}).ok).toBe(true);updateTrainTasks(s,t);expect(t.phase).toBe('dwell');
  expect(s.command({c:'atoButton',train:t.id,button:'f',down:true}).ok).toBe(true);updateTrainTasks(s,t);expect(t.phase).toBe('run');
  expect(t.atoButtons).toEqual({f:false,g:false});expect(s.plat[b.platform].lastDep).toBe(s.t);
 });
 it('seeded automatic opening follows standstill by .5–1.5s without moving the departure target',()=>{
  const run=()=>{const {s,t}=fixture();t.phase='run';t.manual=false;t.mode='DTO';t.stopDist=0;
   updateTrainTasks(s,t);const arr=s.t,open=t.autoOpenAt!,ready=t.dwellUntil;expect(t.doorsOpen).toBe(false);
   s.t=open-.01;updateTrainTasks(s,t);expect(t.doorsOpen).toBe(false);s.t=open;updateTrainTasks(s,t);expect(t.doorsOpen).toBe(true);
   expect(t.dwellUntil).toBe(ready);return open-arr;};
  const a=run();expect(a).toBeGreaterThanOrEqual(.5);expect(a).toBeLessThanOrEqual(1.5);expect(run()).toBe(a);
 });
 it('queues cab/task messages every 15s, coalesces simultaneous changes and carries queues independently',()=>{
  // (the fixture train ran out of its yard first: its queued messages go too)
  const {s,t}=fixture();t.dmiLog=[];t.dmiPrev=null;t.dmiContext=undefined;t.dmiQueue=undefined;dmiTick(s);
  const start=s.t;expect(t.dmiLog.map(m=>m.m)).toEqual(['DMI激活']);
  s.t=start+15;dmiTick(s);s.t=start+30;dmiTick(s);expect(t.dmiLog.map(m=>m.m)).toEqual(['DMI激活','定位已确认','ATPM模式可用']);
  t.dmiLog=[];t.depotStage='out';dmiTick(s);expect(t.dmiLog.map(m=>m.m)).toEqual(['定位已确认']);
  s.t+=15;dmiTick(s);expect(t.dmiLog.map(m=>m.m)).toEqual(['定位已确认','ATPM模式可用']);
  t.dmiLog=[];t.dmiCab=1;t.tbStage='reverse';t.depotStage='none';dmiTick(s);expect(t.dmiQueue).toHaveLength(2);
  const cp=capture(s);s.t+=15;dmiTick(s);expect(cp.trains[0].dmiQueue).toHaveLength(2);restore(s,cp);
  s.t=99900;const restored=s.trains.get(t.id)!;restored.dmiQueue=[{at:99915,message:'located'},{at:99930,message:'available'}];
  const next=new Sim(nextOperatingConfig(s));carryWorld(next,s);const carried=next.trains.get(t.id)!;
  expect(carried.dmiQueue?.map(m=>m.at)).toEqual([99915-DAY_S,99930-DAY_S]);next.t=99915-DAY_S;dmiTick(next);
  expect(carried.dmiLog.at(-1)).toMatchObject({t:99915-DAY_S,m:'定位已确认'});
 });
 it.each(['AM','DTO'] as const)('%s uses the same seeded base after lock, with paper driver work only for AM',mode=>{
  const sample=()=>{const {s,t,side}=fixture();driverDoor(s,t,side);s.t+=.3;doorMotionTick(s);
   t.manual=false;t.mode=mode;t.doorSide='';t.doorsAwait=false;t.dwellUntil=s.t;t.depReadyAt=s.t;
   const began=s.t;updateTrainTasks(s,t);expect(t.doorLockedAt!-began).toBeCloseTo(DOOR_CLOSE_S);
   const wait=t.autoStartAt!-t.doorLockedAt!,extra=mode==='AM'?OPERATIONS.atoDriverWork.postLockExtraS:0;
   expect(wait-extra).toBeGreaterThanOrEqual(1.5);expect(wait-extra).toBeLessThanOrEqual(3.5);
   s.t=t.doorLockedAt!;doorMotionTick(s);updateTrainTasks(s,t);expect(t.phase).toBe('dwell');
   s.t=t.autoStartAt!-.01;updateTrainTasks(s,t);expect(t.phase).toBe('dwell');
   s.t=t.autoStartAt!;updateTrainTasks(s,t);expect(t.phase).toBe('run');return wait;};
  expect(sample()).toBe(sample());
 });
 it('taken AM waits only for lock and F/G, with no automatic random start timer',()=>{
  const {s,t,b,side}=fixture();driverDoor(s,t,side);s.t+=.3;doorMotionTick(s);t.manual=false;t.mode='AM';t.atoDriver=true;t.doorSide='';
  closeDoors(s,t,b.platform);expect(t.autoStartAt).toBeUndefined();t.dwellUntil=t.doorLockedAt!;
  s.t=t.doorLockedAt!;doorMotionTick(s);updateTrainTasks(s,t);expect(t.phase).toBe('dwell');
  expect(s.command({c:'atoButton',train:t.id,button:'f',down:true}).ok).toBe(true);
  expect(s.command({c:'atoButton',train:t.id,button:'g',down:true}).ok).toBe(true);updateTrainTasks(s,t);expect(t.phase).toBe('run');
 });
 it('spends the diagram running budget in the section, retaining the precision braking curve',()=>{
  const plan=sectionPlan(1000,0,100,80/3.6);expect(plan.cutoff).toBeLessThanOrEqual(80/3.6);
  // D173 fixed ATO steps: never late, early by less than one step. With the
  // measured physics (D249/D256/D257/D264) the 45->50 km/h step at this budget
  // is worth 6.8 s (45 km/h arrives exactly on 100.0 s, 50 km/h at 93.2 s), so
  // the early bound is one such step; it was >95 when a step was assumed ~5 s.
  expect(plan.eta).toBeLessThanOrEqual(100.5);expect(plan.eta).toBeGreaterThan(93);
  expect(plan.completed).toBe(true);expect(plan.coastValid).toBe(true);
  expect(sectionCruise(1000,0,20,80/3.6)).toBe(80/3.6);
  expect(sectionCruise(20,10,50,80/3.6)).toBe(80/3.6);
  const slower=sectionPlan(1000,15,110,80/3.6);
  // D249: fixed 5 km/h steps (D173) let it arrive up to one step's gain early, never late
  // (was toBeCloseTo(110, 0); with the measured traction and stop it arrives 2.2 s early)
  expect(slower.cutoff).toBeLessThan(15);expect(slower.eta).toBeLessThanOrEqual(110.5);expect(slower.eta).toBeGreaterThan(102);expect(slower.completed).toBe(true);
  // (D173 fixed steps: the lowest step at or above the minimum cruise)
  const steps=OPERATIONS.atoSpeedStepsKmh,floor=steps?Math.min(...steps.filter(k=>k>=OPERATIONS.sectionCruiseMinKmh)):OPERATIONS.sectionCruiseMinKmh;
  expect(sectionCruise(1000,15,10000,80/3.6)).toBeCloseTo(floor/3.6,2);
  expect(sectionCruise(1000,0,10000,5/3.6)).toBe(5/3.6);
  const s=make(),minimum=computeRunTimes(s.topo,186,Infinity,1,true);
  const capped=computeRunTimes(s.topo,186,50,1,true);
  // D136 airport 60 km/h already changed this physical gap in the frozen
  // baseline (3833.4 - 3692.8); D137 padding leaves both minimum tables intact.
  // D171 portal at 52500 m and the elevated 60/HTS–airport 50 limits: 148.4 s.
  // D173 soft stop: the final release already approaches the platform slowly,
  // so the 50 km/h platform cap costs less: 122.2 s. D249 measured traction 0.93 and a 1.25 s
  // final release (faster approach, so the cap costs more again): 130.6 s.
  // After D251/D256/D257/D264 (coast floor 10 km/h under the section speed, speed-dependent
  // coast drag, in-band coasting, per-model acceleration from the 12-04 runs): 137.1 s.
  expect(capped.dn.reduce((a,b)=>a+b,0)-minimum.dn.reduce((a,b)=>a+b,0)).toBeCloseTo(137.1, 1);
  expect(OPERATIONS.platformPassKmh).toBe(45);expect(OPERATIONS.platformStopKmh).toBe(Infinity);
 });
 it('ATO far ahead of time spends only the planned section run; behind a late follower it spends none',()=>{
  const {s,t}=fixture();
  const trip=s.plan.trips.find(x=>!x.cancelled&&x.stops.length>2&&x.stops[0].stop&&x.stops[1].stop)!;
  const here=trip.stops[1],prev=trip.stops[0];
  const berth=platformBerth(s.topo,here.st,trip.dir);
  const stop:any={k:'stop',station:here.st,berth,trip:trip.id,stopIndex:1,arr:s.t+1000,dep:s.t+1030,doors:true,revenue:true};
  const fastest=(trip.dir==='DN'?s.rt.dn:s.rt.up)[Math.min(prev.st,here.st)]-OPERATIONS.sectionRunAllowanceS;
  const cap=60*Math.max(1,(here.arr-prev.dep)/fastest);
  t.inService=true;t.delay=0;
  expect(cap).toBeLessThan(200);
  expect(sectionBudget(s,t,stop,()=>60)).toBeCloseTo(cap,6);
  // on time (within the tolerance): the diagram's own budget
  stop.arr=s.t+cap+3;expect(sectionBudget(s,t,stop,()=>60)).toBeCloseTo(cap+3,6);
  // the next train due at that platform runs late: no slack spent at all
  const o={...t,id:t.id+1000,delay:LEVEL_LATE+10,tasks:[{...stop,arr:stop.arr+300,dep:stop.arr+330}]};s.trainList.push(o);
  expect(sectionBudget(s,t,stop,()=>60)).toBe(0);
  o.delay=LEVEL_LATE-1;expect(sectionBudget(s,t,stop,()=>60)).toBeCloseTo(cap+3,6);
  // order swapped: the late train drawn before this one now runs behind it (28291) and still counts
  o.delay=LEVEL_LATE+120;o.tasks=[{...stop,arr:stop.arr-60,dep:stop.arr-30}];
  expect(sectionBudget(s,t,stop,()=>60)).toBe(0);
 });
 it('RM retains the TBTC AM offer when CBTC is unavailable',()=>{
  const {s,t}=fixture();t.mode='RM';t.comm=false;
  expect(availableMode(s,t)).toEqual({mode:'AM',level:'TBTC'});
 });
 it('uses the normal stop shape when the depot boundary authority extends beyond its berth',()=>{
  const s=make(),base=capture(s);
  for(const b of s.topo.berths.filter(b=>b.kind==='depot'&&b.name.includes('入段'))){
   const route=s.topo.routes.find(r=>r.steps.some(st=>st.link===b.link&&st.dir===b.dir))!;
   const history=route.steps.slice(0,route.steps.findIndex(st=>st.link===b.link)+1);
   for(const initial of [{off:b.dir===1?0:s.topo.links[b.link].len,v:0},{off:b.offset-65*b.dir,v:4}]){
   restore(s,base);const t=fixtureTrain(s),id=t.id;
   for(const other of [...s.trainList])if(other!==t)s.removeTrain(other);
   for(const block of s.plan.blocks)s.blockDone.add(block.id);
   Object.assign(t,{link:b.link,off:initial.off,dir:b.dir,hist:history.map(st=>({...st})),
    v:initial.v,a:0,phase:'run',manual:false,mode:'DTO',level:'CBTC',inService:false,eb:false,failed:false,
    hold:false,stopUntil:0,block:-1,tripId:-1,ato:undefined,atoMove:undefined,lastMa:Infinity,lastDs:0,
    depotStage:'none',tbStage:'none',tasks:[{k:'depot',depot:b.depot,berth:b.id}]});
   computeBody(s,t);indexBodies(s);
   updateTrainMotion(s,t,.1);indexBodies(s); // Populate real ATP curves for this moving fixture.
   checkSafety(s); // Seed the constructed normal state before observing none → in.
   const end=s.t+80;let emergency=t.eb;
   while(s.trains.has(id)&&s.t<end){s.step();emergency ||= t.eb;}
   expect(s.trains.has(id),b.name).toBe(false);
   expect(emergency,b.name).toBe(false);
   expect(s.integrity.violations,b.name).toEqual([]);
   }
  }
 });

 it('taking AM after automatic lock removes simulated confirmation delay; a refused handback retains the driver',()=>{
  const {s,t,b}=fixture();t.manual=false;t.mode='DTO';t.doorsAwait=false;t.doorsOpen=false;
  t.doorLockedAt=s.t-.1;t.autoStartAt=s.t+3;t.dwellUntil=t.autoStartAt;
  expect(s.command({c:'manual',train:t.id,mode:'AM'}).ok).toBe(true);
  expect(t.autoStartAt).toBeUndefined();expect(t.dwellUntil).toBe(s.t);
  t.comm=false;expect(s.command({c:'manual',train:t.id,mode:'AUTO'}).ok).toBe(false);expect(t.atoDriver).toBe(true);
  t.comm=true;expect(s.command({c:'manual',train:t.id,mode:'CM'}).ok).toBe(true);expect(t.manual).toBe(true);
  expect(s.plat[b.platform].hold).toBe(false);
 });

 it.each(['CBTC','TBTC'] as const)('%s simulated AM closes its terminal service into the same stable berth without traction authority',level=>{
  const {s,t,b}=fixture();Object.assign(t,{manual:false,atoDriver:false,mode:'AM',level,doorsAwait:false,
   arrivedAt:s.t-30,dwellUntil:s.t,depReadyAt:s.t-1,doorLockedAt:s.t-1,autoStartAt:s.t-1,
   maDist:0,maCode:'ROUTE_WAIT',maReason:'出站信号关闭',maTrain:-1});
  t.tasks=[{...t.tasks[0],dep:null} as typeof t.tasks[0],{k:'stable',berth:b.id,reason:'存车',station:b.station}];
  const position={link:t.link,off:t.off,dir:t.dir},departures=s.depLog.length;
  expect(atoStartReady(s,t)).toMatchObject({ready:true});
  updateTrainTasks(s,t);expect(t.tasks[0]?.k).toBe('stable');
  updateTrainMotion(s,t,.1);indexBodies(s);updateTrainTasks(s,t,.1);
  expect(t.phase).toBe('stabled');expect(t.tasks).toEqual([]);expect(t.v).toBe(0);
  expect({link:t.link,off:t.off,dir:t.dir}).toEqual(position);expect(s.depLog).toHaveLength(departures);
 });
 it('keeps AM movement authority for a real departure, another stable berth, a tail or a depot',()=>{
  const {s,t,b}=fixture();Object.assign(t,{manual:false,atoDriver:false,mode:'AM',doorsAwait:false,
   arrivedAt:s.t-30,dwellUntil:s.t,depReadyAt:s.t-1,doorLockedAt:s.t-1,autoStartAt:s.t-1,
   maDist:0,maCode:'ROUTE_WAIT',maReason:'出站信号关闭',maTrain:-1});
  const stop={...t.tasks[0],dep:null} as typeof t.tasks[0];
  const tail=s.topo.berths.find(x=>x.kind==='tail')!;
  const nexts=[t.tasks[1],{k:'stable',berth:platformBerth(s.topo,13,'DN'),reason:'存车'},
   {k:'reverse',berths:[tail.id],chosen:tail.id,station:tail.station,minTime:40},{k:'depot',depot:0}] as typeof t.tasks;
  for(const next of nexts){t.tasks=[stop,next];expect(atoStartReady(s,t)).toMatchObject({ready:false,code:'ROUTE_WAIT'});}
  // changing ends on the berth it stands at is no movement (D173)
  t.tasks=[stop,{k:'reverse',berths:[b.id],chosen:b.id,station:b.station,minTime:40}] as typeof t.tasks;
  expect(atoStartReady(s,t)).toMatchObject({ready:true});
  t.tasks=[{...stop,dep:s.t} as typeof stop,{k:'stable',berth:b.id,reason:'存车'}];
  expect(atoStartReady(s,t)).toMatchObject({ready:false,code:'ROUTE_WAIT'});
 });
 it('a manual train past the tail stopping point changes ends where it stands; short of it, it moves up',()=>{
  const {s,t}=fixture();
  const tail=s.topo.berths.find(x=>x.kind==='tail'&&(x.dir===1?s.topo.links[x.link].len-x.offset:x.offset)>25)!;
  const place=(beyond:number)=>{
   Object.assign(t,{link:tail.link,off:tail.offset+beyond*tail.dir,dir:tail.dir,hist:[{link:tail.link,dir:tail.dir}],recentBody:undefined,
    phase:'run',v:0,a:0,doorsAwait:false,tbStage:'arrive'});
   t.tasks=[{k:'reverse',berths:[tail.id],chosen:tail.id,station:tail.station,minTime:40}] as typeof t.tasks;
   computeBody(s,t);indexBodies(s);updateTrainTasks(s,t,.1);
  };
  place(-10);expect(t.phase).toBe('run');
  place(20);expect(t.phase).toBe('reversing');
 });
 it('does not bypass terminal door locks, dwell, hold or EB while completing AM stabling',()=>{
  const {s,t,b}=fixture();Object.assign(t,{manual:false,atoDriver:false,mode:'AM',doorsAwait:false,
   arrivedAt:s.t-30,dwellUntil:s.t,depReadyAt:s.t-1,doorLockedAt:s.t-1,autoStartAt:s.t-1,maDist:0});
  t.tasks=[{...t.tasks[0],dep:null} as typeof t.tasks[0],{k:'stable',berth:b.id,reason:'存车'}];
  const saved=capture(s);
  for(const patch of [{doorLockedAt:s.t+1},{doorsOpen:true},{dwellUntil:s.t+1},{hold:true},{eb:true}]){
   restore(s,saved);const tr=s.trains.get(t.id)!;Object.assign(tr,patch);
   expect(atoStartReady(s,tr).ready).toBe(false);updateTrainTasks(s,tr);expect(tr.phase).toBe('dwell');
  }
 });
 it('red departure authority keeps its real wait reason and EB prevents a previously confirmed ATO departure',()=>{
  const {s,t}=fixture();t.manual=false;t.mode='AM';t.atoDriver=true;t.doorsAwait=false;t.dwellUntil=s.t;
  t.maDist=0;t.maReason='出站信号关闭';
  expect(classify(s,t).detail).not.toBe('等待司机按 ATO 启动');
  t.maDist=100;t.atoButtons={f:true,g:true};t.eb=true;updateTrainTasks(s,t);expect(t.phase).toBe('dwell');
 });

 it('a later task switch queues behind an unfinished cab sequence without dropping its messages',()=>{
  const {s,t}=fixture();t.dmiContext=undefined;t.dmiLog=[];t.dmiQueue=[];dmiTick(s);
  const at=s.t;s.t+=2;t.depotStage='out';dmiTick(s);
  expect(t.dmiQueue?.map(m=>m.at)).toEqual([at+15,at+30,at+45,at+60]);
  s.t=at+60;dmiTick(s);
  expect(t.dmiLog.map(m=>m.m)).toEqual(['DMI激活','定位已确认','ATPM模式可用','定位已确认','ATPM模式可用']);
 });

 it('computes the final crowded stop target before opening and commits passengers only when doors open',()=>{
  const {s,t,b}=fixture();t.manual=false;t.phase='run';t.mode='DTO';t.load=1900;
  s.plat[b.platform].waiting=1300;t.tasks[0]={...t.tasks[0],arr:s.t-7,dep:s.t+23} as typeof t.tasks[0];
  const served=s.passengersServed;updateTrainTasks(s,t);
  expect(t.dwellUntil-s.t).toBeGreaterThan(30);const ready=t.dwellUntil;
  expect(t.load).toBe(1900);expect(s.passengersServed).toBe(served);expect(t.doorsOpen).toBe(false);
  const cp=capture(s);s.t=t.autoOpenAt!;updateTrainTasks(s,t);
  expect(t.dwellUntil).toBe(ready);expect(t.doorsOpen).toBe(true);expect(s.passengersServed).toBeGreaterThan(served);
  expect(cp.trains.find(x=>x.id===t.id)?.doorExchange).toBeDefined();expect(t.doorExchange).toBeUndefined();
 });
 it.each(['DTO','AM','CM','RM'] as const)('%s accrues departure lateness during a hold without takeover-specific logic',mode=>{
  const {s,t,b}=fixture();t.mode=mode;t.manual=mode==='CM'||mode==='RM';t.atoDriver=false;t.doorsAwait=false;t.hold=true;
  t.tasks[0]={...t.tasks[0],dep:s.t-20} as typeof t.tasks[0];t.delay=-7;
  updateTrainTasks(s,t);expect(t.delay).toBe(20);s.t+=5;updateTrainTasks(s,t);expect(t.delay).toBe(25);
  expect(s.plat[b.platform].psd).toBe('closed');
 });
 it('buttons and halt use the same first ATO readiness failure, without arming vehicle work in a read',()=>{
  const {s,t,b}=fixture();t.manual=false;t.mode='AM';t.atoDriver=true;t.doorsAwait=false;t.dwellUntil=s.t;
  const cases:{patch:object;code:string;halt?:string}[]=[
   // the halt names the brake's cause as for a running train: without auto radio it waits on the dispatcher (D235)
   {patch:{eb:true,ebReason:'测试紧急制动'},code:'EB',halt:'DISPATCHER'},
   {patch:{pendingMode:'CM'},code:'MODE_CHANGE'},
   {patch:{hold:true},code:'HOLD'},
   {patch:{doorsOpen:true},code:'DWELL'},
   {patch:{maDist:0,maCode:'ROUTE_WAIT',maReason:'出站信号关闭'},code:'ROUTE_WAIT'},
  ];const cp=capture(s);
  for(const c of cases){restore(s,cp);const tr=s.trains.get(t.id)!;Object.assign(tr,c.patch);
   const ready=atoStartReady(s,tr);expect(ready.ready).toBe(false);expect(ready.code).toBe(c.code);
   expect(classify(s,tr)).toMatchObject({code:c.halt??ready.code,detail:ready.detail});
   const r=s.command({c:'atoButton',train:tr.id,button:'f',down:true});expect(r.ok).toBe(false);expect(r.msg).toContain(ready.detail);
  }
  restore(s,cp);const tr=s.trains.get(t.id)!;
  tr.vfault={kind:'brake',stage:'armed',sev:1,car:1,door:1,until:0,fault:-1,recover:true};
  expect(atoStartReady(s,tr).ready).toBe(false);expect(tr.vfault!.stage).toBe('armed');expect(classify(s,tr).detail).toContain('制动缓解');
  expect(s.plat[b.platform].hold).toBe(false);
 });

});





