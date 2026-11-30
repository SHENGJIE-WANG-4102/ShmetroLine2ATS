/** Real vehicle stock, workshop occupancy and the shared duty selection rule (D112). */
import type { Sim } from './engine';
import type { Block, SimConfig, VehicleRecord, YardState } from './model';
import type { Topology } from './topology';
import { FLEET, LINE_INFO, OPERATIONS, unattended } from '../data/current';
import { depotMoves, yardNeed } from './timetable';
import { daySeed } from './dayRandom';

export type FleetState = Pick<Sim, 'topo' | 'plan' | 'yards' | 'vehicles' | 'depotStock' | 'config' | 't'> & Pick<Sim, 'log'>;
const RULE = OPERATIONS.maintenance;
/** Calendar days, independent of the local timezone and of the per-day simulation clock. */
export function dayNumber(config: Pick<SimConfig, 'date'>): number {
  return Math.floor(Date.parse(`${config.date ?? '2026-01-01'}T00:00:00Z`) / 86400000);
}
export function vehicleName(i: number): string { return FLEET[(i - 1) % FLEET.length].no; }

export function initYards(sim: Pick<Sim, 'topo'>, stock: number[], firstVehicle: number): YardState[] {
  let v = firstVehicle;
  return sim.topo.depots.map((d, i) => {
    const perTrack = Math.max(1, Math.ceil(d.capacity / d.stablingTracks));
    const tracks: string[][] = Array.from({ length: d.stablingTracks }, () => []);
    for (let k = 0; k < stock[i]; k++) {
      const t = tracks.reduce((best, tr, idx) => tr.length < tracks[best].length ? idx : best, 0);
      tracks[t].push(vehicleName(v)); v = (v % LINE_INFO.fleet) + 1;
    }
    return { tracks, perTrack };
  });
}
export function yardCount(y: YardState): number { return y.tracks.reduce((n, t) => n + t.length, 0); }

/** Own seeded stream: initialization/migration must not consume passenger or fault randomness. */
export function initVehicles(sim: FleetState, opening = false) {
  const today = dayNumber(sim.config);
  let seed = daySeed(sim.config) >>> 0;
  const shuffled = FLEET.map(v => v.no);
  for (let i = shuffled.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  shuffled.forEach((no, i) => {
    if (!sim.vehicles.has(no)) sim.vehicles.set(no, { daily: today, monthly: today - Math.floor(i * RULE.monthlyPeriod / (shuffled.length - 1)), km: 0, work: '', depot: -1, until: 0 });
  });
  // Only a new world's initial placement may change. Checkpoint migration
  // keeps real positions and inspection histories, even at an incapable yard.
  if (opening && (RULE.minimumWorkshopStock ?? 0) > 0) {
    const need = yardNeed(sim.topo, sim.plan);
    for (const source of sim.topo.depots.filter(depot => !depot.work.monthly)) {
      for (const track of sim.yards[source.id].tracks) for (let i = 0; i < track.length; i++) {
        const no = track[i], record = sim.vehicles.get(no)!;
        if (record.work || today - record.monthly < RULE.monthlyPeriod) continue;
        const candidates = sim.topo.depots.filter(depot => depot.work.monthly && yardCount(sim.yards[depot.id]) > need[depot.id])
          .flatMap(depot => sim.yards[depot.id].tracks.flatMap(other => other.map((vehicle, index) => ({ depot, other, index, vehicle }))))
          .filter(candidate => { const r = sim.vehicles.get(candidate.vehicle)!; return !r.work && today - r.monthly < RULE.monthlyPeriod; });
        const excess = (depot: typeof source) => Math.max(0, yardCount(sim.yards[depot.id]) - depot.capacity - (depot.work.overhaul ? RULE.overhaulCount : 0));
        const target = candidates.sort((a, b) => excess(b.depot) - excess(a.depot)
          || sim.vehicles.get(b.vehicle)!.monthly - sim.vehicles.get(a.vehicle)!.monthly || a.vehicle.localeCompare(b.vehicle))[0];
        if (!target) { sim.log('B', '车辆', `${no} 初始月检位置未安排：具备月检能力车场无备车余量`); continue; }
        track[i] = target.vehicle; target.other[target.index] = no;
        record.depot = target.depot.id; sim.vehicles.get(target.vehicle)!.depot = source.id;
        sim.log('I', '车辆运用', `初始月检停放：${no} 在${target.depot.name}，${target.vehicle} 在${source.name}`);
      }
    }
  }
}

/** One rule for live dispatch, overnight shunting and multi-day projection.
 * A duty returning to a workshop receives the oldest monthly examination;
 * other duties the youngest. Line stabling must leave a full inspection day spare. */
export function chooseVehicle(vehicles: ReadonlyMap<string, VehicleRecord>, candidates: readonly string[], topo: Topology, block: Block | undefined, today: number): string | null {
  const monthly = block?.end.kind === 'depot' && topo.depots[block.end.depot].work.monthly;
  const line = block?.end.kind === 'stable';
  return candidates.filter(no => {
    const r = vehicles.get(no);
    return r && !r.work && (!line || today - r.daily < RULE.dailyLimit - 1);
  }).sort((a, b) => {
    const x = vehicles.get(a)!, y = vehicles.get(b)!;
    return (monthly ? x.monthly - y.monthly : y.monthly - x.monthly)
      || (line ? y.daily - x.daily : x.daily - y.daily) || a.localeCompare(b);
  })[0] ?? null;
}

/** Only track heads can leave; all departures (including relief/extras) come here. */
export function peekVehicle(sim: Pick<FleetState, 'topo' | 'vehicles' | 'yards' | 'config'>, depot: number, block?: Block): string | null {
  return chooseVehicle(sim.vehicles, sim.yards[depot].tracks.flatMap(t => t.length && (!unattended('wakeSleep') || sim.vehicles.get(t[0])?.uto?.stage === 'ready') ? [t[0]] : []), sim.topo, block, dayNumber(sim.config));
}
export function takeVehicle(sim: FleetState, depot: number, block?: Block): string | null {
  const no = peekVehicle(sim, depot, block);
  if (!no) {
    sim.log('B', '车辆', `${sim.topo.depots[depot].name} 无符合列检余量的车辆，表号 ${block?.svc ?? '-'} 延迟出段`, { key: `fleet-short-${block?.id ?? depot}` });
    return null;
  }
  const y = sim.yards[depot], track = y.tracks.find(t => t[0] === no)!;
  track.shift(); sim.depotStock[depot] = yardCount(y);
  const r = sim.vehicles.get(no)!;
  r.depot = -1;
  if (dayNumber(sim.config) - r.monthly > RULE.monthlyLimit && !(block?.end.kind === 'depot' && sim.topo.depots[block.end.depot].work.monthly))
    sim.log('B', '车辆', `${no} 月检已超 ${RULE.monthlyLimit} 天；剩余表号 ${block?.svc ?? '-'} 不回具备月检能力的车场，继续运用等待回段检修`);
  return no;
}

function futureDuties(sim: Pick<FleetState, 'plan' | 't'>, depot: number): Block[] {
  return depotMoves(sim.plan.blocks, sim.plan.trips).filter(m => m.delta < 0 && m.time >= sim.t && m.depot === depot && sim.plan.blocks[m.block].train === undefined)
    .map(m => sim.plan.blocks[m.block]);
}
/** Predict departure order using the same selector, without mutating the diagram. */
function departureOrder(sim: FleetState, depot: number, candidates: string[]): string[] {
  const left = new Set(candidates), order: string[] = [], today = dayNumber(sim.config);
  for (const block of futureDuties(sim, depot)) {
    const no = chooseVehicle(sim.vehicles, [...left], sim.topo, block, today);
    if (no) { order.push(no); left.delete(no); }
  }
  return [...order, ...left];
}

/** Arrivals go behind vehicles with earlier predicted exits, respecting the existing track length. */
export function putVehicle(sim: FleetState, depot: number, vehicle: string) {
  const y = sim.yards[depot];
  const order = departureOrder(sim, depot, [...y.tracks.flat(), vehicle]);
  const rank = new Map(order.map((no, i) => [no, i]));
  // A full yard still takes a car coming home (a withdrawal to the nearest
  // depot at night): it stands over capacity, as the fleet above the rated
  // berths always has (D68), and the dispatcher is told.
  if (yardCount(y) >= sim.topo.depots[depot].capacity)
    sim.log('B', '车辆', `${sim.topo.depots[depot].name} 停车列位已满，${vehicle} 超容停放`, { key: `yard-over-${depot}` });
  const free = y.tracks.map((t, i) => ({ t, i })).filter(({ t }) => t.length < y.perTrack);
  const room = free.length ? free : y.tracks.map((t, i) => ({ t, i }));
  const fitting = room.filter(({ t }) => !t.length || rank.get(t.at(-1)!)! <= rank.get(vehicle)!);
  const best = (fitting.length ? fitting : room).sort((a, b) => a.t.length - b.t.length || a.i - b.i)[0];
  best.t.push(vehicle); sim.depotStock[depot] = yardCount(y);
  const record = sim.vehicles.get(vehicle); if (record) record.depot = depot;
}

/** Night shunting puts the successive assignments at accessible track heads. */
export function arrangeYard(sim: FleetState, depot: number) {
  const y = sim.yards[depot], order = departureOrder(sim, depot, y.tracks.flat());
  y.tracks.forEach(t => t.splice(0));
  order.forEach((no, i) => y.tracks[i % y.tracks.length].push(no));
}

export interface FleetDayResult { monthly: number; overhaul: number; deferred: number; need: number[] }
/** Turn over real workshop cars and reserve today's spare vehicles, without
 * treating workshops as parking or changing the diagram or capacity. */
export function maintainFleet(sim: FleetState, overnight: boolean, reorder = overnight): FleetDayResult {
  const today = dayNumber(sim.config), need = yardNeed(sim.topo, { ...sim.plan, blocks: sim.plan.blocks.filter(b=>b.train === undefined) });
  const result: FleetDayResult = { monthly: 0, overhaul: 0, deferred: 0, need };
  const minimum = RULE.minimumWorkshopStock ?? 0;
  if (overnight) for (const [depot, yard] of sim.yards.entries()) for (const no of yard.tracks.flat()) {
    const r = sim.vehicles.get(no)!; if (sim.topo.depots[depot].work.daily) r.daily = today;
    r.depot = depot;
  }
  if (overnight) for (const r of sim.vehicles.values()) if (r.work && sim.topo.depots[r.depot].work.daily) r.daily = today;
  const completed = [...sim.vehicles].filter(([, record]) => record.work && record.until <= today);
  const release = (no: string, r: VehicleRecord) => {
    if (r.work !== 'stored') r.monthly = today;
    r.work = ''; r.daily = today; r.until = 0;
    putVehicle(sim, r.depot, no);
  };
  // An ongoing workshop programme exchanges cars before its completed cars
  // enter parking. Its next admission must leave room for those real returns.
  if (!minimum) for (const [no, record] of completed) release(no, record);
  const pending = minimum ? completed : [];
  const ready = (depot: number) => yardCount(sim.yards[depot]) + pending.filter(([, record]) => record.depot === depot).length;
  const spare = (depot: number) => ready(depot) > need[depot];
  const excess = (depot: number) => Math.max(0, ready(depot) - sim.topo.depots[depot].capacity);
  const reserve = (depot: number, no: string, work: 'monthly' | 'overhaul' | 'stored') => {
    const y = sim.yards[depot], track = y.tracks.find(t => t.includes(no))!;
    track.splice(track.indexOf(no), 1);
    const r = sim.vehicles.get(no)!;r.work = work;r.depot = depot;
    r.until = today + (work === 'overhaul' ? RULE.overhaulDays : RULE.monthlyDays);
    sim.depotStock[depot] = yardCount(y);if (work !== 'stored') result[work]++;
  };
  let overhaul = [...sim.vehicles.values()].filter(r => r.work === 'overhaul' && r.until > today).length;
  for (const d of sim.topo.depots) if (d.work.overhaul) {
    const candidates = sim.yards[d.id].tracks.flat().sort((a,b) => sim.vehicles.get(a)!.monthly - sim.vehicles.get(b)!.monthly || a.localeCompare(b));
    while (overhaul < RULE.overhaulCount && candidates.length && spare(d.id)) {
      reserve(d.id, candidates.shift()!, 'overhaul');overhaul++;
    }
  }
  if (overhaul < RULE.overhaulCount) { result.deferred++;sim.log('B','车辆','架修推迟：具备架修能力车场的可用车不足当天 yardNeed'); }
  for (const d of sim.topo.depots) if (d.work.monthly) {
    const due = sim.yards[d.id].tracks.flat().filter(no => today - sim.vehicles.get(no)!.monthly >= RULE.monthlyPeriod)
      .sort((a,b) => sim.vehicles.get(a)!.monthly - sim.vehicles.get(b)!.monthly || a.localeCompare(b));
    for (const no of due) {
      if (!spare(d.id)) {
        result.deferred++;sim.log('B','车辆',`${no} 月检推迟：${d.name} 可用 ${yardCount(sim.yards[d.id])} 列，当天 yardNeed ${need[d.id]} 列`);
      } else reserve(d.id, no, 'monthly');
    }
  }
  let occupied = [...sim.vehicles.values()].filter(record => record.work && record.work !== 'stored' && record.until > today).length;
  while (occupied < minimum || minimum > 0 && sim.topo.depots.some(depot => depot.work.monthly && excess(depot.id) > 0)) {
    const candidates = sim.topo.depots.filter(depot => depot.work.monthly && spare(depot.id) && (occupied < minimum || excess(depot.id) > 0))
      .flatMap(depot => sim.yards[depot.id].tracks.flat().map(no => ({ depot, no, record: sim.vehicles.get(no)! })))
      .filter(candidate => !candidate.record.work)
      .sort((a, b) => excess(b.depot.id) - excess(a.depot.id)
        || a.record.monthly - b.record.monthly || a.no.localeCompare(b.no));
    const next = candidates[0];
    if (!next) {
      result.deferred++;
      sim.log('B', '车辆', `检修计划推迟：在修 ${occupied} 列，需至少 ${minimum} 列；具备月检能力车场的可用车不足当天 yardNeed`);
      break;
    }
    // D178【假设】：最低在修数之外、超出停车库位的车停进检修库（库内停放），
    // 不算检修，也不刷新月检日期。
    if (occupied < minimum) { reserve(next.depot.id, next.no, 'monthly'); occupied++; }
    else reserve(next.depot.id, next.no, 'stored');
  }
  for (const [no, record] of pending) release(no, record);
  // Reordering is explicit: restoration never silently moves a real vehicle.
  if (reorder) for (const d of sim.topo.depots) arrangeYard(sim, d.id);
  sim.log('I','车辆运用',`车辆运用：可用 ${sim.depotStock.reduce((a,b)=>a+b,0)} 列在段，月检 ${[...sim.vehicles.values()].filter(r=>r.work==='monthly').length} 列，架修 ${overhaul} 列，库内停放 ${[...sim.vehicles.values()].filter(r=>r.work==='stored').length} 列，推迟 ${result.deferred} 列；各段最低备车 ${need.join('/')}`);
  return result;
}
