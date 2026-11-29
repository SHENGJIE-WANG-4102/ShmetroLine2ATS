/** Calibrated service assumptions; factual sources are recorded in D29–D31. */
import type { DayType, TrackDir } from './model';
import { dayRandom } from './dayRandom';
import { DOOR_REFERENCE_TIMING } from '../data/audio/doorbank';
import { OPERATIONS, STATIONS, SIMULATION } from '../data/current';
import { ahead } from './topology';
const C = SIMULATION.calibration;
export const RIDERSHIP_TARGET = C.ridershipTarget;
/** 【假设】每日目标在中心值的 ±5% 内均匀抽取，两种日型共用规则。 */
export const RIDERSHIP_RANGE = Object.fromEntries(Object.entries(RIDERSHIP_TARGET).map(([day,center])=>[day,{min:Math.round(center*.95),max:Math.round(center*1.05)}])) as Record<DayType,{min:number;max:number}>;
export function drawDailyRidership(day: DayType, seed: number): number {
 const range=RIDERSHIP_RANGE[day];
 return Math.round(range.min+dayRandom(seed,0x71de2026)()*(range.max-range.min));
}
/** Where and when the reported peak section load (高峰最大断面) is taken: weekdays,
 * 淞虹路–广兰路, the morning and evening peak hours (h). */
export const PEAK_SECTION = C.peakSection;
export function inPeakSection(day: DayType, station: number, t: number): boolean {
 const peak=PEAK_SECTION;
 if (!peak) return false;
 const id=(x: string)=>STATIONS.findIndex(st=>st.id===x), h=t/3600;
 return day===peak.day && !ahead('DN', station, id(peak.from)) && !ahead('DN', id(peak.to), station)
  && peak.hours.some(([a,b])=>h>=a && h<b);
}
/** One physical clock shared by simulation, PSD, DMI and audio. */
export const DOOR_CLOSE_S = DOOR_REFERENCE_TIMING.warningToMotionS + DOOR_REFERENCE_TIMING.motionToLockedS;
export const meanRange = (r: readonly [number, number]) => (r[0] + r[1]) / 2;
export const DOOR_CYCLE = meanRange(OPERATIONS.autoDoorOpenDelay) + DOOR_REFERENCE_TIMING.openingS
  + DOOR_CLOSE_S + meanRange(OPERATIONS.autoStartDelay);
/** D73图定停站原值保留：旧门序列预算15秒，关门至起车预算12秒。
 * 物理门序列用区间期望12.2秒；差额2.8秒留作原图定客流作业余量。 */
export const PLANNED_DOOR_BUDGET = C.plannedDoorBudget; // D73图定门作业预算，D119保持
export const PLANNED_CLOSE_BUDGET = C.plannedCloseBudget;
/** Seconds a revenue origin departure at `t` stands at its platform beyond the turnback
 * (OPERATIONS.originStandS): off-peak only; in a peak period the diagram decides. */
export function originStandAt(dayType: DayType, t: number): number {
 const stand=OPERATIONS.originStandS;
 if (!stand) return 0;
 const periods=SIMULATION.timetable.dayPeriods[dayType];
 const p=periods.find(x=>t>=x.from&&t<x.to) ?? (t<periods[0].from?periods[0]:periods[periods.length-1]);
 return SIMULATION.timetable.templates[p.template]?.peak?0:stand;
}
const RULE = C.driverCloseRule;
/** Seconds from the start of closing to the train moving, on average (closing, lamp delay, lamp-to-start). */
const MEAN_DEPARTURE_DELAY_S = RULE ? DOOR_CLOSE_S + RULE.lampDelayS + meanRange(RULE.startAfterLampS) : 0;
/** Mean seconds of countdown remaining when the doors start closing: a flat band, plus a late tail whose
 * density falls linearly to zero `overrunMaxS` after zero. */
const MEAN_CLOSE_REMAINING_S = RULE
  ? (1 - RULE.lateProbability) * meanRange([RULE.typicalToS, RULE.closeFromS])
    + RULE.lateProbability * (-RULE.overrunMaxS + (RULE.typicalToS + RULE.overrunMaxS) * 2 / 3)
  : 0;
/** Seconds the departure countdown shows zero before the planned (mean) departure (driverCloseRule). */
export const COUNTDOWN_LEAD_S = MEAN_DEPARTURE_DELAY_S - MEAN_CLOSE_REMAINING_S;
/** The (simulated) driver leaves by the countdown, never as soon as the doors lock. */
export const DRIVER_WAITS_COUNTDOWN = !!RULE;
/** Mean seconds before the planned departure that the doors start closing. */
export function plannedCloseBudget(): number {
 return RULE ? MEAN_DEPARTURE_DELAY_S : PLANNED_CLOSE_BUDGET;
}
/** This stop's driver: seconds of countdown remaining when the doors start closing (negative: after
 * zero) and seconds from the lamp to moving. A pure function of the stop (seed, train, arrival), so a
 * replay draws the same values without any stored state. */
export function driverCloseDraw(seed: number, train: number, arrivedAt: number): { remainingS: number; startS: number } | undefined {
 if (!RULE) return undefined;
 let h=2166136261;
 for (const c of `${train}|${Math.round(arrivedAt*10)}|`) h=Math.imul(h^c.charCodeAt(0),16777619);
 const r=dayRandom(seed,h>>>0); r(); r();
 const late=r()<RULE.lateProbability, u=r(), [lo,hi]=RULE.startAfterLampS;
 const remainingS=late?-RULE.overrunMaxS+(RULE.typicalToS+RULE.overrunMaxS)*Math.sqrt(u):RULE.typicalToS+u*(RULE.closeFromS-RULE.typicalToS);
 return { remainingS, startS: lo+r()*(hi-lo) };
}
/** Seconds from the start of closing until this driver moves. */
export function driverDepartureDelayS(draw: { startS: number }): number {
 return DOOR_CLOSE_S + RULE!.lampDelayS + draw.startS;
}
export const MIN_DWELL = C.minDwell; // D73保留的停站下限；物理门序列改用DOOR_CYCLE期望值
export const MAX_DWELL_BUSY = C.maxDwellBusy; // 【假设】 peak ceiling, calibrated against fleet counts (D73)
export const MAX_DWELL = C.maxDwell;
export const DOORS_PER_SIDE = C.doorsPerSide; // eight cars, five doors per car
export const EXCHANGE_PER_DOOR = C.exchangePerDoor; // persons/s, calibrated aggregate exchange (assumption)
export function profile(day: DayType, t: number): number {
 const h=t/3600, p=C.profiles[day];
 for(let i=0;i+1<p.length;i++)if(h>=p[i][0]&&h<p[i+1][0])return p[i][1]+(p[i+1][1]-p[i][1])*(h-p[i][0])/(p[i+1][0]-p[i][0]);
 return 0;
}
/** Both directions sum to two: tides redistribute station demand, not its daily total. */
export function directionShare(day: DayType, station: number, dir: TrackDir, t: number): number {
 const tide=C.tides[day], west=tide.stationWeights[station] ?? 0;
 if (!tide.amplitude || !west) return 1;
 const h=t/3600;
 const am=Math.max(0,1-Math.abs(h-tide.morning)/tide.width),pm=Math.max(0,1-Math.abs(h-tide.evening)/tide.width);
 const dn=1+tide.amplitude*west*(am-pm);
 return dir==='DN'?dn:2-dn;
}
export function rawDemand(day: DayType, station: number, dir: TrackDir, t: number): number {
 return STATIONS[station].demand*profile(day,t)*directionShare(day,station,dir,t);
}
/** Boarding demand of a platform. At a line end everyone boards towards the
 * line, so the one departing direction carries the station's whole weight. */
export function boardingDemand(day: DayType, station: number, dir: TrackDir, t: number): number {
 const end=station===0?'DN':station===STATIONS.length-1?'UP':undefined;
 if(end)return dir===end?STATIONS[station].demand*profile(day,t)*2:0;
 return rawDemand(day,station,dir,t);
}
/** Interchanges include transfer boardings in the demand weight. Smooth time variation
 * avoids artificial time jumps when a train straddles a template boundary. */
export function plannedDwell(day: DayType, station: number, dir: TrackDir, t: number, factor = 1): number {
 // Explicit station budgets are line data; no direction/day-specific station exceptions.
 if (C.dwellModel === 'station') return Math.max(MIN_DWELL, Math.min(MAX_DWELL, STATIONS[station].dwell * factor));
 const busy=STATIONS[station].demand>=1.4;
 const exchange=(rawDemand(day,station,dir,t)+rawDemand(day,station,dir==='DN'?'UP':'DN',t))/2;
 // D138【假设】: shared platform exchange window, calibrated to paper AM trips.
 // The fixed door budget stays separate; directional demand still drives passengers.
 return Math.max(MIN_DWELL, Math.min(busy ? MAX_DWELL_BUSY : MAX_DWELL,
  PLANNED_DOOR_BUDGET + (32 + exchange * 2) * factor));
}
export function passengerMinimum(board: number, alight: number, crowded: boolean, surge=1): number {
 const rate=DOORS_PER_SIDE*EXCHANGE_PER_DOOR*(crowded?.75:1);
 const exchange=Math.max(7,(board+alight)/rate);
 return Math.max(MIN_DWELL,DOOR_CYCLE+exchange)+Math.min(30,Math.max(0,surge-1)*6);
}
/** Dwell at an intermediate stop: a late train gives up its delay, down to
 * `minimum`; an early one waits for its departure (`holdEarly`, D245) or else
 * keeps its planned dwell. Origins, turnback/depot positioning and dispatcher
 * holds keep their own rules. */
export function regulatedDwell(planned: number, minimum: number, arrivalDelay: number, holdEarly: boolean): number {
 return Math.max(minimum,planned-(arrivalDelay>0||holdEarly?arrivalDelay:0));
}
