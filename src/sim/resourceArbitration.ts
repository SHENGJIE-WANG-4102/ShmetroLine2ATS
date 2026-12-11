/** Whole-movement admission. Logical phases share one grant; interlocking
 * still sets and releases each physical route separately. No driving mode or
 * automation grade participates in resource ownership. */
import type { Sim } from './engine';
import { STANDBY_CALL, type Task, type Train, type StopTask, type ReverseTask } from './model';
import type { TrackPoint, RouteStep, WaitingStage } from './topology';
import { berthFits, chainAhead, lineEnd, pointAhead, reversedBerthPoint, downstreamTerminal, safeWaitingPoint, turnbackLeadBerth, topologyResourceLinks, sharedTransferLink, turnbackBerthsForConsist, occupiedTurnbackBerth, stablingBerth } from './topology';
import { approachLocked, committedTo, committedTrain } from './interlocking';
import { canStopBeforeSignal } from './protection';
import { SIGNAL_MARGIN } from './protection';
import type { HaltCode, WaitAlternative } from './halt';
import { blockTasks, departureBerthAfterReverse, effectiveStops } from './timetable';
import { MIN_DWELL, originStandAt } from './calibration';
import { OPERATIONS } from '../data/current';
import { LINE_INFO } from '../data/current';
import { peekVehicle } from './yard';
import { distanceToBerthFrom, signalAheadFrom, depotBerth, berthHolder, cowTask, applyDepotChoice, routeUser, routeOccupant, trainLabel, depotSourceBusy, arsReadyAt } from './ats';
import { walkRouteToBerth } from './routePath';

export interface ResourcePhase {
  goal: number;
  start: TrackPoint;
  routes: number[];
  path: { link: number; from: number; to: number }[];
  distance: number;
}
export interface ResourceOption {
  phases: ResourcePhase[];
  sections: Set<number>;
  choices: { index: number; berth: number }[];
  readyAt?: number;
  /** Entry signal at the last safe waiting point; -1 if already inside. */
  entry?: number;
  entryDistance?: number;
  /** Physical queue before entry. Inspected for predecessors, never claimed. */
  approach?: ResourcePhase['path'];
  resourceLinks?: Set<number>;
  /** Rule 2: reachable entry geometry whose later stage has no route.
   * It can reject admission, never grant or reserve an incomplete movement. */
  unreachable?: { start: TrackPoint; goal: number };
}
export interface ResourceRequest {
  /** Existing train id, or -(block.id+1) for a vehicle still inside the yard. */
  id: number;
  train?: Train;
  tasks: Task[];
  options: ResourceOption[];
  time: number;
  origin?: StopTask;
  inside: boolean;
  committed: boolean;
  readyAt: number;
  /** A complete consist can wait here without occupying a shared throat. */
  safeHere?: boolean;
}
export interface ResourceDecision {
  request: ResourceRequest;
  option: ResourceOption;
  admitted: boolean;
  blocker: number;
  detail: string;
  code?: HaltCode;
  /** Actual first limiting cause for each attempted option, from this allocation. */
  alternatives?: WaitAlternative[];
  /** A view handed to an ordinary through train: this unentered origin
   * entrant departs its platform first (Rule 3), not a resource claim. */
  precedence?: boolean;
}
export interface ResourceAllocation {
  decisions: Map<number, ResourceDecision>;
  claims: Map<number, ResourceDecision>;
  switches: Map<number, { decision: ResourceDecision; positions: Set<'N' | 'R'> }[]>;
  /** Denied origin entrants waiting for a train to clear their platform, by platform. */
  origins?: Map<number, { dep: number; decision: ResourceDecision }[]>;
  physical?: PhysicalOrder;
}

/** Carry only topology IDs and geometry, never timetable IDs or clocks. */
export interface ResourceTransit {
  option: ResourceOption;
  entered: boolean;
  visited: boolean;
}

// Allocation is derived each tick. The physical movement's geometry is carried
// separately in Sim.resourceTransit until its entire body clears the throat.
const allocations = new WeakMap<Sim, ResourceAllocation>();
/** Geometry for approaching trains, without admission or ownership. */
const approaches = new WeakMap<Sim, Map<number, ResourceRequest>>();
const chains = new WeakMap<Sim['routeTable'], Map<string, number[]>>();
const firstRouteChoices = new WeakMap<Sim['routeTable'], Map<string, number[]>>();
/** These pure geometry queries are shared within one allocation only. */
const queryCaches = new WeakMap<Sim, ReturnType<typeof newQueryCache>>();
function newQueryCache() {
  return {
    protection: new WeakMap<ResourceOption, Map<number, boolean>>(),
    switches: new WeakMap<ResourcePhase, Sim['topo']['routes'][number]['switches']>(),
    /** earlierOrigin's current-movement stop per train and platform. Only an
     * admitted applicant's own tasks change during an allocation; it drops its entry. */
    movementStops: new WeakMap<Train, Map<number, StopTask | null>>(),
    /** last task index of each trip's stops, per train (same lifetime as movementStops) */
    tripEnds: new WeakMap<Train, Map<number, number>>(),
    /** While the allocation is being built (`building`): a train's
     * movementStopAt for every platform at once, from one walk over its
     * tasks. The walk reads only tr.tasks, tr.phase, the topology and the
     * train's tripEnds entry. During building none of these changes except
     * for an admitted applicant, whose cowTask/applyDepotChoice is followed
     * by forgetMovement, which drops this table with the other two; nothing
     * else in arbitrateResources writes tasks or phases. Outside building
     * (per-step and ARS queries) every first lookup walks afresh, exactly as
     * before, so movementStops keeps its first-lookup values and timing. */
    movementTables: new WeakMap<Train, Map<number, StopTask>>(),
    building: false,
    /** The same movementStops entries, stored by platform and by the train's
     * place in trainList when the first lookup came while building (trainList
     * does not change then): `slots` maps each train of that list to its
     * place, `rows` holds one sparse array per platform (undefined = no
     * entry, as a missing Map key). A train not in `slots` keeps its entries in
     * movementStops. Only the storage differs, never the stored values. */
    slots: undefined as Map<Train, number> | undefined,
    rows: new Map<number, (StopTask | null | undefined)[]>(),
    /** pendingExits, built on first use (the plan and sim.t do not change during one allocation) */
    pendingExits: undefined as Map<string, { id: number; dep: number }[]> | undefined,
  };
}
type QueryCache = ReturnType<typeof newQueryCache>;
function queryCache(sim: Sim) {
  let cache = queryCaches.get(sim);
  if (!cache) queryCaches.set(sim, cache = newQueryCache());
  return cache;
}

export function routesToBerth(sim: Sim, signal: number, goal: number): number[] {
  let cache = chains.get(sim.routeTable);
  if (!cache) chains.set(sim.routeTable, cache = new Map());
  const key = `${signal}/${goal}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const table = sim.routeTable.next.get(goal), out: number[] = [], seen = new Set<number>();
  while (table && signal >= 0 && !seen.has(signal)) {
    seen.add(signal);
    const rid = table[signal];
    if (rid < 0) break;
    out.push(rid);
    const route = sim.topo.routes[rid];
    if (route.berths.includes(goal)) break;
    signal = route.end;
  }
  cache.set(key, out);
  return out;
}

function taskBerth(sim: Sim, task: Task): number {
  return task.k === 'stop' ? task.berth : task.k === 'reverse' ? task.chosen
    : task.k === 'depot' ? depotBerth(sim.topo, task) : task.k === 'stable' ? task.berth : -1;
}

function sharedLink(sim: Sim, link: number): boolean {
  return sharedTransferLink(sim.topo, link);
}

/** 折返车停在本站兼出入段线的折返线上（折返中或折返后候发），按 D189 可就地候发。 */
function turnbackLeadAt(sim: Sim, tr: Train): boolean {
  const task = tr.tasks[0];
  const berth = task?.k === 'reverse' ? task.chosen : task?.k === 'stop' ? task.turnbackWaitBerth : undefined;
  return turnbackLeadBerth(sim.topo, berth) && tr.body.some(part => part.link === sim.topo.berths[berth!].link);
}

function unsafeBerth(sim: Sim, berth: number): boolean {
  const b = sim.topo.berths[berth];
  return sharedLink(sim, b.link) || b.reverse;
}

/** safeWaitingPoint(topo, { link, far end, dir }, link length, { protectedLinks: resources }).
 * For that point the consist covers exactly this one link, so the only read
 * of protectedLinks is `resources.has(link)` (made first once the length is
 * valid; a zero-length link is unsafe either way). Everything else reads the
 * immutable topology only, so it is kept per topology object. */
const runningSafety = new WeakMap<Sim['topo'], Int8Array>();
function safeRunningLink(sim: Sim, link: number, dir: number, resources: ReadonlySet<number>): boolean {
  if (resources.has(link)) return false;
  let table = runningSafety.get(sim.topo);
  if (!table) runningSafety.set(sim.topo, table = new Int8Array(sim.topo.links.length * 2));
  const key = link * 2 + (dir === 1 ? 0 : 1);
  let safe = table[key];
  if (safe === 0) {
    const l = sim.topo.links[link];
    safe = table[key] = safeWaitingPoint(sim.topo, { link, off: dir === 1 ? l.len : 0, dir: dir as 1 | -1 }, l.len) ? 1 : -1;
  }
  return safe > 0;
}

/** Rule 2: the grant ends when the WHOLE body reaches a safe place, rather
 * than when its head leaves the siding or when a later passenger stop ends. */
function refreshTransits(sim: Sim) {
  for (const [id, transit] of sim.resourceTransit) {
    const tr = sim.trains.get(id), option = transit.option, resources = option.resourceLinks ?? new Set<number>();
    if (!tr) { sim.resourceTransit.delete(id); continue; }
    transit.entered ||= tr.body.some(b => option.sections.has(sim.topo.links[b.link].section));
    transit.visited ||= tr.body.some(b => resources.has(b.link));
    if (!transit.entered) continue;
    const goal = sim.topo.berths[option.phases.at(-1)!.goal];
    const point = { link: tr.link, off: tr.off, dir: tr.dir, incoming: tr.hist };
    const independent = safeWaitingPoint(sim.topo, point, tr.len);
    const parked = (goal.kind === 'tail' || goal.kind === 'siding') && tr.body.some(b => b.link === goal.link)
      && (independent || safeWaitingPoint(sim.topo, point, tr.len, { turnbackLead: turnbackLeadAt(sim, tr) }));
    // A turn-platform boundary retains only its physical context until the
    // separate departure; its next allocation no longer owns the old exit.
    const platform = goal.kind === 'platform' && !resources.has(goal.link) && independent
      && tr.dir === goal.dir && tr.body.every(b => b.link === goal.link);
    const clear = (transit.visited || !tr.body.some(b => option.sections.has(sim.topo.links[b.link].section)))
      && safeWaitingPoint(sim.topo, point, tr.len, { protectedLinks: resources });
    if (parked || platform || clear || tr.phase === 'stabled' && independent) sim.resourceTransit.delete(id);
  }
}

/** Rule 1: physical resource inventory, independent of train priority. */
function resourceLinks(sim: Sim): ReadonlySet<number> {
  return topologyResourceLinks(sim.topo);
}

/** Consecutive stops at the same physical platform are one approach to a
 * cab change, even when an operational work stop sits between them. */
function platformTurnAfter(sim: Sim, tasks: Task[], index: number, berth: number,
  choices: readonly {index:number;berth:number}[] = []): { index:number; task:Extract<Task,{k:'reverse'}> } | undefined {
  const platform=sim.topo.berths[berth]?.platform;
  if (platform === undefined || platform < 0) return undefined;
  for (let i=index+1;i<tasks.length;i++) {
    const task=tasks[i], selected=choices.find(c=>c.index===i)?.berth;
    if (task.k==='stop' && sim.topo.berths[selected ?? task.berth]?.platform===platform) continue;
    if (task.k==='reverse') {
      const candidates=selected !== undefined ? [selected] : task.chosen >= 0 ? [task.chosen] : task.berths;
      if (candidates.some(b=>sim.topo.berths[b]?.platform===platform)) return {index:i,task};
    }
    return undefined;
  }
  return undefined;
}

/** The same physical platform remains a resource through its cab change
 * and origin stop, even though its two directional berths are different. */
function optionResourceLinks(sim: Sim, option: ResourceOption, tasks: Task[], tr?: Train): Set<number> {
  const links = new Set(resourceLinks(sim));
  for (const c of option.choices) {
    const task = tasks[c.index], berth = sim.topo.berths[c.berth];
    const turn = task.k === 'stop' && platformTurnAfter(sim,tasks,c.index,c.berth,option.choices);
    // A wrong-direction stop at a line-end dead-end platform (or on a relieved train about to
    // reverse out) cannot continue past the buffer stop, so it must be gated before the crossover.
    const deadEndWrongDir = berth.kind === 'platform' && berth.dir !== sim.topo.links[berth.link].normalDir
      && (lineEnd(berth.station, sim.topo.stations.length) || !!tr?.relievedBy);
    if (task.k === 'stop' && (turn || deadEndWrongDir)
      || task.k === 'reverse' && (berth.kind === 'platform' || berth.kind === 'shunt') || task.k === 'stable') links.add(berth.link);
  }
  return links;
}

/** Rule 2: room for the whole consist before a signal, clear of resources,
 * exit paths and switches. A short approach moves admission to the previous
 * signal; it never introduces a distance threshold. */
function safeApproach(sim: Sim, phase: ResourcePhase, index: number, length: number, hazards: Set<number>): boolean {
  const path = phase.path.slice(0, index), head = path.at(-1);
  return !!head && safeWaitingPoint(sim.topo, { link: head.link, off: head.to,
    dir: head.to >= head.from ? 1 : -1,
    incoming: path.map(p => ({ link: p.link, dir: p.to >= p.from ? 1 : -1 })),
  }, length + SIGNAL_MARGIN, { protectedLinks: hazards });
}

/** Rule 2: finish building at the first whole-body safe exit, before
 * considering any later stop or resource in the circulation. */
function clipSafeExit(sim: Sim, option: ResourceOption, resources: Set<number>, length: number, tr?: Train): boolean {
  const transit = tr ? sim.resourceTransit.get(tr.id) : undefined;
  let visited = !!transit?.visited, clear = 0;
  // If a consist already entered a resource throat (transit.entered) and its task was then
  // changed away from that resource before reaching it (e.g. withdraw-turnback on a switch),
  // it is exiting the abandoned throat onto ordinary main line — clip as soon as it clears the
  // throat rather than chaining across miles of main line into a distant later resource.
  const abandonedThroat = !!transit?.entered && !transit.visited && !option.phases.some(p => p.path.some(s =>
    transit.option.resourceLinks?.has(s.link) && transit.option.sections.has(sim.topo.links[s.link].section)));
  if (visited && tr) for (const b of tr.body) {
    const dir = tr.hist.find(h => h.link === b.link)?.dir ?? tr.dir;
    if (!safeRunningLink(sim, b.link, dir, resources)) break;
    clear += b.to - b.from;
  }
  for (let pi = 0; pi < option.phases.length; pi++) {
    const phase = option.phases[pi];
    for (let i = 0; i < phase.path.length; i++) {
      const step = phase.path[i], dir = step.to >= step.from ? 1 : -1;
      if (resources.has(step.link)) visited = true;
      if (abandonedThroat && !transit!.option.sections.has(sim.topo.links[step.link].section)) visited = true;
      if (!safeRunningLink(sim, step.link, dir, resources) || abandonedThroat && transit!.option.sections.has(sim.topo.links[step.link].section)) { clear = 0; continue; }
      if (!visited) continue;
      const distance = Math.abs(step.to - step.from), needed = length + SIGNAL_MARGIN - clear;
      if (distance >= needed) {
        // Candidate branches share their prefix; clipping one must never
        // truncate another candidate's geometry.
        const path = [...phase.path.slice(0, i), { ...step, to: step.from + dir * Math.max(0, needed) }];
        const clipped = { ...phase, path, routes: phase.routes.filter(rid =>
          sim.topo.routes[rid].steps.some(s => path.some(v => v.link === s.link))) };
        option.phases = [...option.phases.slice(0, pi), clipped];
        const goals = new Set(option.phases.map(v => v.goal));
        option.choices = option.choices.filter(c => goals.has(c.berth));
        return true;
      }
      clear += distance;
    }
  }
  return false;
}

/** Rules 1/2: restrict the first approach to its last safe signal. Later
 * phases are the exit promised with admission, never the upstream main line. */
function scopeOption(sim: Sim, option: ResourceOption, tasks: Task[], first: number, length: number, tr?: Train): boolean {
  const resources = optionResourceLinks(sim, option, tasks, tr);
  const transit = tr ? sim.resourceTransit.get(tr.id) : undefined;
  if (transit?.entered) for (const link of transit.option.resourceLinks ?? []) resources.add(link);
  // A platform being vacated by a cab change remains part of this same
  // movement until its tail and exit throat have cleared.
  const source = tasks[first - 1];
  const reversing = tasks[first];
  const turn = reversing?.k === 'reverse'
    ? sim.topo.berths[option.choices.find(c => c.index === first)?.berth ?? reversing.chosen] : undefined;
  if (source?.k === 'stop' && turn && sim.topo.berths[source.berth].platform >= 0
    && sim.topo.berths[source.berth].platform === turn.platform)
    resources.add(sim.topo.berths[source.berth].link);
  if (tr && turn?.kind === 'platform') {
    for (const b of tr.body) {
      const platform = sim.topo.links[b.link].platform;
      if (platform >= 0 && platform === turn.platform) resources.add(b.link);
    }
  }
  clipSafeExit(sim, option, resources, length, tr);
  if (!transit?.entered && !option.phases.some(p => p.path.some(s => resources.has(s.link)))) return false;
  const hazards = new Set(resources);
  const resourcePhase = option.phases.findIndex(p => p.path.some(s => resources.has(s.link)));
  for (const p of option.phases.slice(resourcePhase + 1)) for (const s of p.path) hazards.add(s.link);
  const path = option.phases.flatMap(p => p.path), boundaries: { rid: number; signal: number; index: number; phase: number; local: number }[] = [];
  let offset = 0;
  option.phases.forEach((p, phase) => {
    for (const rid of p.routes) {
      const r = sim.topo.routes[rid], local = p.path.findIndex(s => s.link === r.steps[0].link);
      if (local >= 0) boundaries.push({ rid, signal: r.start, index: offset + local, phase, local });
    }
    offset += p.path.length;
  });
  const hit = path.findIndex(p => hazards.has(p.link));
  let candidate = boundaries.length - 1;
  while (candidate >= 0 && boundaries[candidate].index > hit) candidate--;
  while (candidate >= 0 && !safeApproach(sim, { ...option.phases[0], path }, boundaries[candidate].index, length, hazards)) candidate--;
  const entry = hit === 0 || transit?.entered ? undefined : boundaries[Math.max(0, candidate)];
  const index = entry?.index ?? 0;
  option.entry = entry?.signal ?? -1;
  option.entryDistance = path.slice(0, index).reduce((sum, p) => sum + Math.abs(p.to - p.from), 0);
  option.approach = path.slice(0, index);
  const dropped = new Set(option.phases.slice(0, entry?.phase ?? 0).map(p => p.goal));
  option.phases = option.phases.slice(entry?.phase ?? 0);
  option.choices = option.choices.filter(c => !dropped.has(c.berth));
  const phase = option.phases[0];
  option.phases[0] = { ...phase, path: phase.path.slice(entry?.local ?? 0),
    routes: entry ? phase.routes.slice(phase.routes.indexOf(entry.rid)) : phase.routes };
  option.resourceLinks = resources;
  option.sections.clear();
  for (const p of option.phases) {
    for (const s of p.path) option.sections.add(sim.topo.links[s.link].section);
  }
  return true;
}

function phaseTo(sim: Sim, start: TrackPoint, goal: number): ResourcePhase | undefined {
  const path: ResourcePhase['path'] = [];
  const distance = distanceToBerthFrom(sim, start.link, start.off, start.dir, goal,
    (link, from, to) => path.push({ link, from, to }));
  if (!Number.isFinite(distance)) return undefined;
  const signal = signalAheadFrom(sim, start.link, start.off, start.dir, Infinity);
  // A stopping point reached on this link precedes the next signal.
  const routes = signal && signal.dist < distance ? routesToBerth(sim, signal.sig, goal) : [];
  return { goal, start, path, routes, distance };
}

/** Describe the next movement geometrically; the topology helper alone
 * decides whether the platform can wait. Same-platform stops do not move it. */
function stageBeyondPlatform(sim: Sim, tasks: Task[], first: number, start: TrackPoint, platform: number): WaitingStage {
  const arrival = sim.topo.berths.find(b => b.platform === platform && b.dir === -start.dir);
  for (let index = first; index < tasks.length; index++) {
    const task = tasks[index];
    let destination = taskBerth(sim, task);
    if (destination < 0) return { afterTurn: true };
    // Arrival commits this same projection when the ends change; describe
    // the actual source platform before considering the following movement.
    if (index === first && task.k === 'stop' && arrival)
      destination = departureBerthAfterReverse(sim.topo, arrival.id, destination);
    if (task.k === 'stop' && sim.topo.berths[destination].platform === platform) continue;
    return { afterTurn: true, destination, path: phaseTo(sim, start, destination)?.path };
  }
  return { afterTurn: true };
}

/** Rule 2: a route may extend past the next safe point; only the switches
 * physically traversed by this protected movement belong to its grant. */
function phaseSwitches(sim: Sim, phase: ResourcePhase) {
  const cache = queryCache(sim).switches, cached = cache.get(phase);
  if (cached) return cached;
  const sections = new Set(phase.path.map(p => sim.topo.links[p.link].section));
  const switches = phase.routes.flatMap(rid => sim.topo.routes[rid].switches)
    .filter(sw => sim.topo.switches[sw.sw].sections.some(sec => sections.has(sec)));
  cache.set(phase, switches);
  return switches;
}

/** Alternatives are collected without changing tasks or writing reservations. */
/** A berth physically held by a stored train with no further task. */
function deadOccupant(sim: Sim, berth: number, self: number): boolean {
  const holder = sim.trains.get(berthHolder(sim, berth, self, true));
  return !!holder && holder.id !== self && holder.phase === 'stabled' && !holder.tasks.length;
}

function optionsFor(sim: Sim, tasks: Task[], start: TrackPoint, length: number, first: number, history: RouteStep[], held: Set<number>, tr?: Train): ResourceOption[] {
  const incomplete: ResourceOption[] = [];
  const build = (index: number, point: TrackPoint, option: ResourceOption, depth: number, incoming: RouteStep[], projected?: number): ResourceOption[] => {
    const task = tasks[index];
    if (!task || depth > tasks.length) return [];
    let candidates = [projected ?? taskBerth(sim, task)];
    if (task.k === 'stop' && task.depotWork?.kind === 'in' && projected === undefined) {
      candidates = [task.berth, ...task.depotWork.berths.filter(b => b !== task.berth)];
    } else if (task.k === 'reverse') {
      const choices = turnbackBerthsForConsist(sim.topo, task.station, task.berths, (tr?.coupledLen ?? 0) > 0);
      const physical = occupiedTurnbackBerth(sim.topo, task.station, point, task.berths, (tr?.coupledLen ?? 0) > 0);
      candidates = physical !== undefined ? [physical]
        : choices.includes(task.chosen) ? [task.chosen, ...choices.filter(b => b !== task.chosen)] : [...choices];
    } else if (task.k === 'depot') {
      const dp = sim.topo.depots[task.depot];
      // Once physically on the selected branch it cannot change underneath us.
      const actual = dp.transferPaths.findIndex(p => p.stub === point.link || p.links.includes(point.link));
      candidates = actual >= 0 ? [dp.entryBerths[actual]] : [depotBerth(sim.topo, task), ...dp.entryBerths.filter(b => b !== depotBerth(sim.topo, task))];
    } else if (task.k === 'stable' && task.berth < 0) {
      const station = task.station ?? sim.topo.sections[sim.topo.links[point.link].section].station;
      candidates = (sim.topo.stations[station]?.turnbackBerths ?? []).map(id => stablingBerth(sim.topo, id));
    } else if (task.k === 'stable' && deadOccupant(sim, task.berth, tr?.id ?? -1)) {
      // 【假设】(D175) The planned overnight place is held by a stored train
      // without any further duty: it will not clear tonight. Degrade to the
      // station's other storage places, the planned one still first.
      // (deep places first, then the shallow ones in front of them)
      const station = task.station ?? sim.topo.berths[task.berth].station;
      const shallow = sim.topo.stations[station]?.turnbackBerths ?? [];
      const others = [...shallow.map(id => stablingBerth(sim.topo, id)), ...shallow];
      candidates = [...new Set([task.berth, ...others])];
    }
    const out: ResourceOption[] = [];
    for (const goal of candidates) {
      if (goal < 0 || !berthFits(sim.topo, goal, length)) continue;
      const phase = phaseTo(sim, point, goal);
      if (!phase) {
        if (option.phases.length) incomplete.push({ ...option, unreachable: { start: point, goal } });
        continue;
      }
      // scopeOption builds sections once from the final clipped geometry.
      const next: ResourceOption = { phases: [...option.phases, phase], sections: new Set(),
        choices: [...option.choices, { index, berth: goal }] };
      const resources = optionResourceLinks(sim, next, tasks, tr);
      for (const link of held) resources.add(link);
      if (clipSafeExit(sim, next, resources, length, tr)) { out.push(next); continue; }
      const berth = sim.topo.berths[goal];
      const path = incoming.slice();
      for (const p of phase.path) if (path.at(-1)?.link !== p.link)
        path.push({ link: p.link, dir: (p.to >= p.from ? 1 : -1) as 1 | -1 });
      const reversed = () => reversedBerthPoint(sim.topo, goal, length, path);
      const canWaitAfterTurn = (nextIndex: number) => {
        const rear = reversed();
        return !!rear && safeWaitingPoint(sim.topo, { ...rear,
          incoming: path.slice().reverse().map(s => ({ link: s.link, dir: -s.dir as 1 | -1 })),
        }, length, { ...stageBeyondPlatform(sim, tasks, nextIndex, rear, berth.platform), turnbackLead: turnbackLeadBerth(sim.topo, goal) });
      };
      // The common topology rule ends at an independent siding, or at a
      // whole-platform cab change whose next movement is ordinary main line.
      // A turn continuing into another resource still includes its exit.
      const nextTask = tasks[index + 1];
      const reverseNext = task.k === 'stop' && nextTask?.k === 'reverse' && nextTask.station === task.station;
      const laterPlatformTurn = task.k === 'stop' && !reverseNext && platformTurnAfter(sim,tasks,index,goal);
      if (laterPlatformTurn && nextTask?.k === 'stop') {
        out.push(...build(index+1, {link:berth.link,off:berth.offset,dir:berth.dir}, next, depth+1, path));
      } else if (reverseNext) {
        if (nextTask.chosen === goal) {
          if (canWaitAfterTurn(index + 2)) { out.push(next); continue; }
          const rear = reversed();
          const stop = tasks[index + 2];
          const berth = stop?.k === 'stop' && stop.station === task.station
            ? departureBerthAfterReverse(sim.topo, goal, stop.berth) : undefined;
          if (rear) out.push(...build(index + 2, rear, next, depth + 1, [], berth));
        } else out.push(...build(index + 1, { link: berth.link, off: berth.offset, dir: berth.dir }, next, depth + 1, path));
      } else if (task.k === 'reverse') {
        if (canWaitAfterTurn(index + 1)) { out.push(next); continue; }
        const rear = reversed();
        const berth = nextTask?.k === 'stop' && nextTask.station === task.station
          ? departureBerthAfterReverse(sim.topo, goal, nextTask.berth) : undefined;
        if (rear) out.push(...build(index + 1, rear, next, depth + 1, [], berth));
      } else if (task.k === 'stop' && held.has(berth.link) && berth.platform >= 0
        && sim.topo.links[point.link].platform === berth.platform
        && safeWaitingPoint(sim.topo, { link: berth.link, off: berth.offset, dir: berth.dir, incoming: path }, length,
          stageBeyondPlatform(sim, tasks, index + 1, { link: berth.link, off: berth.offset, dir: berth.dir }, berth.platform))) {
        out.push(next);
      } else if (task.k === 'stop' && (berth.kind === 'siding' || berth.kind === 'tail')
        && safeWaitingPoint(sim.topo, { link: berth.link, off: berth.offset, dir: berth.dir, incoming: path }, length)) {
        out.push(next);
      } else if (task.k === 'stop' && (unsafeBerth(sim, goal) || held.has(berth.link)
        || resources.has(berth.link)) && tasks[index + 1]) {
        out.push(...build(index + 1, { link: berth.link, off: berth.offset, dir: berth.dir }, next, depth + 1, path));
      } else out.push(next);
    }
    return out;
  };
  const complete = build(first, start, { phases: [], sections: new Set(), choices: [] }, 0, history);
  return complete.length ? complete : incomplete;
}

function firstTaskIndex(sim: Sim, tr: Train): number {
  // An on-platform cab change has not released the platform while dwelling.
  if (tr.phase === 'dwell' && tr.tasks[0]?.k === 'stop'
    && platformTurnAfter(sim,tr.tasks,0,tr.tasks[0].berth)) return 0;
  return tr.phase === 'dwell' || tr.phase === 'reversing' ? 1 : 0;
}

/** A positioning trip can omit its origin stop task. Its diagram origin is
 * still the departure clock, provided it is the actual overnight location.
 * Read the current plan so carried trip ids/times use the current day. */
export function sourceDepartureAt(sim: Sim, task: Task, tr?: Train): number | null {
  if (task.k !== 'stop') return null;
  if (task.turnbackWaitBerth !== undefined && !task.standby && !task.stabledOut) {
    const trip = sim.plan.trips[task.trip], origin = trip && effectiveStops(trip)[0], berth = sim.topo.berths[task.turnbackWaitBerth];
    const key = tr ? `turnback-departure-train-${tr.id}` : `turnback-departure-berth-${task.turnbackWaitBerth}`;
    if (trip && berth && !trip.cancelled && !trip.completed && trip.from === berth.station
      && origin?.st === berth.station && Number.isFinite(origin.dep)) { sim.clearAlarm(key); return origin.dep; }
    sim.log('B', '运营', `折返候班首动时刻无法对应实际车次（车次${task.trip}）`,
      { key,
        code: 'SOURCE_DEPARTURE_UNKNOWN', ...(tr ? { train: tr.id } : {}) });
    return null;
  }
  if (task.dep !== null) return task.dep;
  if (!task.stabledOut) return null;
  const trip = sim.plan.trips[task.trip], block = trip && sim.plan.blocks[trip.block];
  const origin = trip && effectiveStops(trip)[0], start = block?.start;
  if (trip && !trip.cancelled && !trip.completed && origin && Number.isFinite(origin.dep)
    && start?.kind === 'stable' && start.station === origin.st && trip.from === origin.st
    && (start.berth === undefined || sim.topo.berths[start.berth]?.station === origin.st)) return origin.dep;
  // Do not invent a departure or stop the simulation for incomplete plans.
  sim.log('B', '运营', `存车首动时刻无法对应实际过夜位置（车次${task.trip}）`,
    { key: `source-departure-${task.trip}`, code: 'SOURCE_DEPARTURE_UNKNOWN' });
  return null;
}

/** Existing source readiness, shared by admission, ordinary ARS and onboard. */
export function sourceReadyAt(sim: Sim, task: Task, tr?: Train): number {
  if (task.k === 'reverse' && tr && tr.tasks[0] === task) {
    const start = sim.plan.blocks[tr.block]?.start;
    const berth = start?.kind === 'stable' && start.berth !== undefined ? sim.topo.berths[start.berth] : undefined;
    const departure = tr.tasks.find((next): next is StopTask => next.k === 'stop' && !!next.stabledOut);
    if (berth && departure && tr.body.some(part => part.link === berth.link)) return sourceReadyAt(sim, departure, tr);
  }
  if (task.k !== 'stop') return -Infinity;
  const pass = passOriginWait(sim, task, tr);
  if (pass) return pass.dep - (pass.runIn ? ORIGIN_RUN_IN_S : 0);
  if (!(task.standby || task.stabledOut || task.turnbackWaitBerth !== undefined)) return -Infinity;
  if (task.turnbackWaitBerth !== undefined && !task.standby && !task.stabledOut) {
    // The marker describes a physical wait, not an ongoing speed rule. A
    // manual departure, rescue or changed body must never pin a train on a
    // shared route after it has left the safe waiting point.
    const link = tr && sim.topo.links[tr.link], section = link && sim.topo.sections[link.section], kind = section?.kind;
    const berth = sim.topo.berths[task.turnbackWaitBerth];
    if (!tr || !link || !berth || tr.lastStation !== berth.station || !tr.body.some(part => part.link === berth.link)
      || tr.phase !== 'reversing' && tr.phase !== 'run' || tr.phase === 'run' && (tr.v >= .05 || tr.lastDs > 1e-6)
      || kind !== 'tail' && kind !== 'siding'
      || !safeWaitingPoint(sim.topo, { link: tr.link, off: tr.off, dir: tr.dir, incoming: tr.hist }, tr.len,
        { turnbackLead: turnbackLeadBerth(sim.topo, task.turnbackWaitBerth) })) return -Infinity;
  }
  const departure = sourceDepartureAt(sim, task, tr);
  // A turnback waiter is called early enough to stand its originStandS at the departure
  // platform (ORIGIN_RUN_IN_S covers the run in from the tail 【假设】).
  const lead = task.turnbackWaitBerth !== undefined && !task.standby && !task.stabledOut && OPERATIONS.originStandS
    ? Math.max(STANDBY_CALL, OPERATIONS.originStandS + ORIGIN_RUN_IN_S) : STANDBY_CALL;
  return departure === null ? -Infinity : departure - lead;
}
/** Run in from a turnback tail to the departure platform, for calling a waiter (s) 【假设】. */
const ORIGIN_RUN_IN_S = 100;

/** A trip that runs through its origin without stopping has no stop task carrying the
 * origin's time: while the train still stands at that station (its platform, or a turnback
 * track there) it waits for the diagram time of passing it, like any departure (D254).
 * Off the platform it still has the run in when the platform lies ahead; a track beyond
 * the platform joins the line past the timing point, so it waits for the time itself. */
function passOriginWait(sim: Sim, task: StopTask, tr?: Train): { dep: number; runIn: boolean } | undefined {
  if (!tr || task.standby || task.stabledOut || tr.v >= .05) return;
  const trip = sim.plan.trips[task.trip], origin = trip && !trip.cancelled && !trip.completed ? effectiveStops(trip)[0] : undefined;
  if (!origin || origin.stop || !Number.isFinite(origin.dep) || tr.lastStation !== origin.st) return;
  const berth = sim.topo.berths.find(b => b.station === origin.st && b.depot < 0
    && (b.kind === 'platform' || b.kind === 'tail' || b.kind === 'siding') && tr.body.some(part => part.link === b.link));
  if (!berth) return;
  const runIn = berth.kind !== 'platform' && (chainAhead(trip.dir, sim.trainChain(tr), sim.topo.stations[origin.st].chain) ?? 0) > 0;
  return { dep: origin.dep, runIn };
}

/** Shared reason for the existing source-readiness gate. */
export function sourceWaitReason(task: Task): string {
  return task.k === 'stop' && task.standby ? '热备待命'
    : task.k === 'stop' && !task.stabledOut && task.turnbackWaitBerth !== undefined ? '折返线图定候班'
    : task.k === 'stop' && !task.stabledOut ? '等图定通过起点时刻' : '存车待发';
}

/** Scheduling at an origin applies only to a motion entering its physical
 * platform. An arrival followed by an independent tail ends before it. */
function entersOrigin(sim: Sim, option: ResourceOption, origin: StopTask): boolean {
  const platform = sim.topo.berths[origin.berth].platform;
  return platform >= 0 && option.phases.some(p => sim.topo.berths[p.goal].platform === platform
    && p.path.some(s => sim.topo.links[s.link].platform === platform));
}

/** Project the same departure platform that arrival will commit after a
 * cab change, without mutating a future stop during admission. */
/** The origin a yard exit reaches by changing ends on its 牵出线: the lead clips the movement at
 * the change of ends, but the departure belongs to the same run out of the yard (嘉定北 05:31, D238). */
function originPastShunt(sim: Sim, option: ResourceOption, tasks: Task[]): StopTask | undefined {
  const last = option.choices.at(-1);
  if (!last || tasks[last.index]?.k !== 'reverse'
    || !sim.topo.depots.some(d => d.transferPaths.some(p => p.shuntBerths?.includes(last.berth)))) return undefined;
  const next = tasks[last.index + 1];
  return next?.k === 'stop' && next.dep !== null && next.arr === null ? next : undefined;
}

/** Yard exits whose gate time is still to come (they apply only from then), by the station and
 * direction of their first departure (D238) */
function pendingExits(sim: Sim, cache: QueryCache): Map<string, { id: number; dep: number }[]> {
  if (cache.pendingExits) return cache.pendingExits;
  const out = cache.pendingExits = new Map<string, { id: number; dep: number }[]>();
  for (const b of sim.plan.blocks) {
    if (b.start.kind !== 'depot' || b.train !== undefined || b.start.time <= sim.t || sim.blockDone.has(b.id)) continue;
    const first = b.trips.map(id => sim.plan.trips[id]).find(t => !t.cancelled);
    const stop = first && effectiveStops(first)[0];
    if (!stop) continue;
    const key = `${stop.st}:${first.dir}`;
    (out.get(key) ?? out.set(key, []).get(key)!).push({ id: -(b.id + 1), dep: stop.dep });
  }
  return out;
}

function optionOrigin(sim: Sim, option: ResourceOption, tasks: Task[]): { task: StopTask; index: number } | undefined {
  for (const choice of option.choices) {
    const task = tasks[choice.index];
    if (task.k !== 'stop' || task.dep === null || task.arr !== null && task.arr !== task.dep) continue;
    const projected = choice.berth === task.berth ? task : { ...task, berth: choice.berth };
    if (entersOrigin(sim, option, projected)) return { task: projected, index: choice.index };
  }
  // A source trip's arrival and its same-platform cab change enter its real
  // origin even when the safe-platform boundary clips the later stop phase.
  // A different trip is a later movement and keeps the independent boundary.
  for (const choice of option.choices) {
    const arrival = tasks[choice.index];
    if (arrival.k !== 'stop' || arrival.trip < 0) continue;
    const platform = sim.topo.berths[choice.berth].platform;
    if (platform < 0) continue;
    let turned = false;
    for (let index = choice.index + 1; index < tasks.length; index++) {
      const task = tasks[index];
      if (task.k === 'reverse') {
        const berth = option.choices.find(c => c.index === index)?.berth ?? task.chosen;
        if (berth < 0 || sim.topo.berths[berth].platform !== platform) break;
        turned = true; continue;
      }
      if (task.k !== 'stop' || task.trip !== arrival.trip) break;
      const berth = turned ? departureBerthAfterReverse(sim.topo, choice.berth, task.berth) : task.berth;
      if (sim.topo.berths[berth].platform !== platform) break;
      if (turned && task.dep !== null && (task.arr === null || task.arr === task.dep)) {
        const projected = berth === task.berth ? task : { ...task, berth };
        if (entersOrigin(sim, option, projected)) return { task: projected, index };
      }
    }
  }
}

function makeRequest(sim: Sim, id: number, tasks: Task[], point: TrackPoint, length: number, first: number, tr?: Train): ResourceRequest | undefined {
  const task = tasks[first];
  if (!task || task.k === 'rescue') return undefined;
  const goal = taskBerth(sim, task);
  // An unselected reverse still has real berth alternatives. Refusing its
  // first grant must not prevent collecting those alternatives next tick.
  if (goal < 0 && task.k !== 'stable' && task.k !== 'reverse') return undefined;
  const nextTask = tasks[first + 1];
  const reverse = task.k === 'stop' && (nextTask?.k === 'reverse' && nextTask.station === task.station
    || !!platformTurnAfter(sim,tasks,first,goal));
  const physical = resourceLinks(sim);
  const transit = tr ? sim.resourceTransit.get(tr.id) : undefined;
  const departing = !!tr && (!!transit || tr.body.some(p => physical.has(p.link)));
  if (tr && task.k === 'stop' && !reverse && !departing && !unsafeBerth(sim, goal)) return undefined;
  const options = optionsFor(sim, tasks, point, length, first, tr?.hist ?? [{ link: point.link, dir: point.dir }], transit?.option.resourceLinks ?? new Set(), tr)
    .filter(option => scopeOption(sim, option, tasks, first, length, tr));
  // No distance cutoff: a remote request can never outrank real occupancy.
  // Collection distance must not become an additional operating rule.
  if (!options.length) return undefined;
  // Rule 3: use the actual motion's stops, never a fixed number of later
  // tasks or a future circulation which the motion does not enter.
  const origin = options.map(o => optionOrigin(sim, o, tasks)).find(Boolean)?.task;
  const firstPhase = options[0].phases[0];
  const inside = !!tr && (!!transit?.entered || options.some(option => occupiesMovement(tr, option))
    || tr.body.some(p => options.some(o => o.resourceLinks!.has(p.link))));
  const turnPlatform = !!tr && sim.topo.links[tr.link].platform >= 0 && !!transit?.option.resourceLinks?.has(tr.link);
  const safeHere = !!tr && safeWaitingPoint(sim.topo,
    { link: tr.link, off: tr.off, dir: tr.dir, incoming: tr.hist }, length,
    turnPlatform ? stageBeyondPlatform(sim, tasks, first, { link: tr.link, off: tr.off, dir: tr.dir }, sim.topo.links[tr.link].platform)
      : { turnbackLead: turnbackLeadAt(sim, tr) });
  const committed = !!tr && firstPhase.routes.some(rid => {
    const ar = sim.routes.get(rid);
    // (committedTrain names tr only if tr itself is committed: test that first)
    return ar && (committedTo(sim, tr, sim.topo.routes[rid].start) && committedTrain(sim, sim.topo.routes[rid].start) === tr.id
      || tr.maSigs.includes(sim.topo.routes[rid].start) && !canStopBeforeSignal(sim, tr, sim.topo.routes[rid].start, 'supervision'));
  });
  for (const option of options) {
    option.readyAt = sim.t;
    // The separate platform or siding-standby departure uses the existing ARS stage window;
    // waiting for its timetable/dwell must not reserve the main line for hours.
    const sidingDwell = tr && tr.phase === 'dwell' && sim.topo.links[tr.link].platform < 0;
    if (tr && (turnPlatform || sidingDwell) && safeHere) option.readyAt = Math.max(option.readyAt, arsReadyAt(tr));
    const planned = optionOrigin(sim, option, tasks);
    // A safe-platform arrival may retain its source-trip origin for order,
    // while the origin stop itself belongs to the separate departure stage.
    if (!planned || !option.choices.some(c => c.index === planned.index) || inside && !safeHere) continue;
    const { task: origin, index: ix } = planned;
    const prep = tasks.slice(first, ix).reduce((n, t) => n + (t.k === 'reverse' ? t.minTime : t.k === 'stop' ? MIN_DWELL : 0), 0);
    // The existing arrival window is measured to the origin stop. The
    // protected exit after that stop must not move its clock earlier.
    const originPhase = option.phases.findIndex(p => sim.topo.berths[p.goal].platform === sim.topo.berths[origin.berth].platform);
    const distance = option.phases.slice(0, originPhase + 1).reduce((n, p) => n + p.distance, 0);
    const station = sim.topo.stations[origin.station];
    const terminal = station.turnbackBerths.length > 0;
    const edge = ['DN', 'UP'].some(dir => downstreamTerminal(dir as 'DN' | 'UP') === origin.station);
    // Existing origin arrival windows, applied once before the shared motion.
    // (plus the off-peak platform stand of a revenue origin, OPERATIONS.originStandS)
    const stand = sim.plan.trips[origin.trip]?.revenue ? originStandAt(sim.plan.dayType, origin.dep!) : 0;
    if (!terminal || !edge || !tr) option.readyAt = Math.max(option.readyAt,
      origin.dep! - distance / 15 - 30 - prep - (terminal ? 90 : 40) - stand);
  }
  const readyAt = Math.min(...options.map(o => o.readyAt!));
  // Existing standby/stabling release is a source-readiness condition, not a
  // reservation lasting until a future service. The shared throat cannot wait.
  const callAt = !inside || safeHere ? Math.max(sim.t, sourceReadyAt(sim, task, tr)) : sim.t;
  for (const option of options) option.readyAt = Math.max(option.readyAt!, callAt);
  const request = { id, train: tr, tasks, options, inside, committed, readyAt: Math.max(readyAt, callAt), origin, safeHere,
    time: tr?.halt.since || sim.t };
  approaches.get(sim)?.set(id, request);
  // Keep the prospective geometry for ARS, but a distant train cannot
  // acquire ownership across intervening ordinary signals.
  if (tr && !inside && !committed && !options.some(o => o.entry === tr.nextSignal)) return undefined;
  return request;
}

export function collectResourceRequests(sim: Sim): ResourceRequest[] {
  const requests: ResourceRequest[] = [];
  for (const tr of sim.trainList) {
    if (tr.failed && !sim.resourceTransit.get(tr.id)?.entered || !['run', 'dwell', 'reversing'].includes(tr.phase)) continue;
    const first = firstTaskIndex(sim,tr);
    const reverse = tr.phase === 'reversing' && tr.tasks[0]?.k === 'reverse' ? tr.tasks[0] : undefined;
    const point = reverse ? reversedBerthPoint(sim.topo, reverse.chosen, tr.len, tr.hist) : { link: tr.link, off: tr.off, dir: tr.dir };
    const transit = sim.resourceTransit.get(tr.id);
    const r = point ? makeRequest(sim, tr.id, tr.tasks, point, tr.len, first, tr) : undefined;
    if (r) requests.push(r);
    else if (transit?.entered) requests.push({ id: tr.id, train: tr, tasks: tr.tasks,
      options: [cloneData(transit.option)], inside: true, committed: false,
      readyAt: sim.t, time: tr.halt.since || sim.t });
  }
  for (const b of sim.plan.blocks) {
    if (b.start.kind !== 'depot' || b.train !== undefined || sim.blockDone.has(b.id) || b.start.time > sim.t) continue;
    const first = b.trips.map(id => sim.plan.trips[id]).find(t => !t.cancelled);
    if (!first) continue;
    // Rule 2: a duty without an available source consist cannot execute a
    // whole movement and therefore receives no reservation on the line.
    if (!peekVehicle(sim, b.start.depot, b)) continue;
    const dp = sim.topo.depots[b.start.depot], path = dp.transferPaths[dp.portals.exit[first.dir].path];
    const outGate = sim.topo.links[path.links[2]];
    const link = sim.topo.nodes[outGate.a].links.find(l => l !== outGate.id)!;
    // Rule 2: a source still holding the previous consist cannot execute
    // another departure, so it cannot reserve that consist's forward exit.
    if (depotSourceBusy(sim, outGate.id, link)) continue;
    const r = makeRequest(sim, -(b.id + 1), blockTasks(sim.topo, sim.plan, b), { link, off: 15, dir: -1 }, LINE_INFO.trainLength, 0);
    if (r) { r.time = b.start.time; requests.push(r); }
  }
  return requests;
}

interface ResourceBlocker { train: number; detail: string; code: HaltCode }
/** Rule 2: a clipped exit may enter a platform but finish safely before its
 * stopping berth. That later berth is not part of this resource movement. */
function reachesBerth(sim: Sim, phase: ResourcePhase, berth = phase.goal): boolean {
  const b = sim.topo.berths[berth];
  return phase.path.some(p => p.link === b.link && Math.min(p.from, p.to) <= b.offset && Math.max(p.from, p.to) >= b.offset);
}

function bodyBlocker(sim: Sim, option: ResourceOption, self: number): ResourceBlocker | undefined {
  // Rule 3: an actual predecessor must clear before a rear applicant can
  // receive this entry. Its ordinary approach is inspected, never reserved.
  for (const p of option.approach ?? []) {
    const low = Math.min(p.from, p.to), high = Math.max(p.from, p.to);
    const front = sim.linkBodies.get(p.link)?.find(b => b.train !== self && b.to > low && b.from < high);
    if (front) return { train: front.train, detail: `${sim.topo.sections[sim.topo.links[p.link].section].name} 入口前车`, code: 'TRAIN_AHEAD' };
  }
  for (const phase of option.phases) {
    const holder = reachesBerth(sim, phase)
      ? berthHolder(sim, phase.goal, self, true) : -1;
    if (holder >= 0) return { train: holder, detail: `${sim.topo.berths[phase.goal].name} 实占`, code: 'BERTH_WAIT' };
    for (const p of phase.path) {
      const oriented = { link: p.link, off: p.from, dir: (p.to >= p.from ? 1 : -1) as 1 | -1 };
      const body = sim.linkBodies.get(p.link)?.find(b => b.train !== self
        && (pointAhead(oriented, p.from, b.to) || pointAhead(oriented, p.from, b.from))
        && Math.max(b.from, Math.min(p.from, p.to)) <= Math.min(b.to, Math.max(p.from, p.to)));
      if (body) return { train: body.train, detail: `${sim.topo.sections[sim.topo.links[p.link].section].name} 实占`, code: 'TRAIN_AHEAD' };
    }
  }
}

function authorityBlocker(sim: Sim, option: ResourceOption, self: number): ResourceBlocker | undefined {
  const ownRoutes = new Set(option.phases.flatMap(p => p.routes));
  const own = new Set(sim.trains.get(self)?.body.map(b => sim.topo.links[b.link].section));
  const locked = new Set<number>();
  for (const sec of option.sections) {
    if (own.has(sec)) continue;
    const rid = sim.sec[sec].lockRoute;
    if (rid >= 0) locked.add(rid);
  }
  for (const phase of option.phases) for (const sw of phaseSwitches(sim, phase)) {
    // a locked switch still being thrown to this option's position was locked for it (our own route)
    if (!sim.sw[sw.sw].lockCount || sim.sw[sw.sw].pos === sw.pos || sim.sw[sw.sw].target === sw.pos) continue;
    for (const [other] of sim.routes)
      if (sim.topo.routes[other].switches.some(s => s.sw === sw.sw && s.pos !== sw.pos)) locked.add(other);
  }
  for (const rid of new Set([...locked, ...ownRoutes])) {
    const ar = sim.routes.get(rid);
    if (!ar) continue;
    if (ownRoutes.has(rid) && ar.fleeting && !routeNeedsResourceProtection(sim, rid, option)) continue;
    const signal = sim.topo.routes[rid].start;
    const promised = sim.trainList.find(t => t.id !== self && t.maSigs.includes(signal)
      && !canStopBeforeSignal(sim, t, signal, 'supervision'));
    if (promised) return { train: promised.id, detail: `${sim.topo.routes[rid].name} 已发授权/锁闭`, code: 'ROUTE_CONFLICT' };
    if (ownRoutes.has(rid)) continue;
    // A conflicting route cannot be withdrawn while any of its remaining
    // sections holds a real body, including a section off this option's path.
    const occupied = routeOccupant(sim, rid, self);
    if (occupied) return { train: occupied.train,
      detail: `${sim.topo.routes[rid].name} 的${sim.topo.sections[occupied.section].name} 实占`, code: 'ROUTE_CONFLICT' };
    if (sim.topo.routes[rid].sections.every(sec => own.has(sec))) continue;
    const owner = routeUser(sim, rid);
    if (owner === self) continue;
    if (ar.manual || ar.entered || approachLocked(sim, signal))
      return { train: owner ?? -1, detail: `${sim.topo.routes[rid].name} 已发授权/锁闭`, code: 'ROUTE_CONFLICT' };
  }
}

function physicalBlocker(sim: Sim, option: ResourceOption, self: number): ResourceBlocker | undefined {
  return bodyBlocker(sim, option, self) ?? authorityBlocker(sim, option, self);
}

type PhysicalOrder = Map<number, Set<number>>;

/** An actual occupant denied its next stage still holds its whole exit
 * (arbitrateResources keeps its claims); ARS withholds every ordinary route
 * into that exit (routeResourceBlocker). */
type RetainedExit = { id: number; option: ResourceOption };

function retainedExitOwner(sim: Sim, tr: Train, rid: number, retained: RetainedExit[]): number | undefined {
  const route = sim.topo.routes[rid];
  return retained.find(r => r.id !== tr.id && !occupiesMovement(tr, r.option)
    && (route.sections.some(sec => r.option.sections.has(sec)) && routeNeedsResourceProtection(sim, rid, r.option)
      || route.switches.some(sw => r.option.phases.some(phase => phaseSwitches(sim, phase).some(x => x.sw === sw.sw && x.pos !== sw.pos)))))?.id;
}

/** A physical predecessor is binding only if every reachable first route is
 * occupied, by a body or by an occupant's retained exit. */
export function routePhysicalPredecessors(sim: Sim, tr: Train, goal: number, retained: RetainedExit[] = []): number[] {
  const signal=sim.topo.signals[tr.nextSignal];
  if (tr.phase !== 'run' || !sim.topo.berths[goal] || signal?.dir !== tr.dir) return [];
  let cache=firstRouteChoices.get(sim.routeTable);
  if (!cache) firstRouteChoices.set(sim.routeTable,cache=new Map());
  const key=`${signal.id}/${goal}`;
  let routes=cache.get(key);
  if (!routes) {
    routes=signal.routes.filter(id=>Number.isFinite(walkRouteToBerth(sim.topo,sim.routeTable,{route:id,index:0},goal)));
    cache.set(key,routes);
  }
  const blockers=routes.map(id=>routeOccupant(sim,id,tr.id)?.train ?? retainedExitOwner(sim,tr,id,retained));
  return blockers.length && blockers.every(b=>b!==undefined) ? [...new Set(blockers as number[])] : [];
}

/** Rule 3: only actual occupancy/following creates these dependencies,
 * including an actual occupant's retained exit (which no timetable order can
 * revoke). No other reservation, scheduling wait, driving grade or
 * wait-message text is read. */
function physicalOrder(sim: Sim, requests: ResourceRequest[]): PhysicalOrder {
  const order: PhysicalOrder = new Map();
  const applicants = new Set(requests.map(r => r.id));
  // (the same occupants arbitrateResources lets keep their exit when denied:
  // a denial keeps its first option)
  const retained: RetainedExit[] = requests.flatMap(r => (r.inside && !r.safeHere || r.committed) && r.options[0] && !r.options[0].unreachable
    ? [{ id: r.id, option: r.options[0] }] : []);
  for (const request of requests) {
    const blockers = request.options.map(o => physicalBlocker(sim, o, request.id));
    order.set(request.id, new Set(blockers.every(Boolean) ? blockers.flatMap(b => b!.train >= 0 ? [b!.train] : []) : []));
  }
  for (const tr of sim.trainList) {
    // Applying for a resource does not remove a real following/interval
    // dependency. Keep the same physical queue for all trains.
    const predecessors = order.get(tr.id) ?? new Set<number>();
    if (tr.maCode === 'TRAIN_AHEAD' && tr.maTrain >= 0) predecessors.add(tr.maTrain);
    if (tr.intervalWait && tr.intervalWait.train >= 0) predecessors.add(tr.intervalWait.train);
    if (!applicants.has(tr.id)) {
      // Applicants already checked all reachable berth alternatives above.
      const task = tr.tasks[firstTaskIndex(sim,tr)], goal = task ? taskBerth(sim, task) : -1;
      const occupant = goal >= 0 ? berthHolder(sim, goal, tr.id, true) : -1;
      if (occupant >= 0) predecessors.add(occupant);
      // An ordinary train may have no resource request and no TRAIN_AHEAD MA
      // even though all its reachable first routes are physically occupied.
      // Include those actual occupants before applying timetable order.
      for (const blocker of routePhysicalPredecessors(sim,tr,goal,retained)) predecessors.add(blocker);
    }
    order.set(tr.id, predecessors);
  }
  return order;
}

function physicallyNeeds(order: PhysicalOrder, train: number, owner: number | ((id: number) => boolean), seen = new Set<number>()): boolean {
  if (seen.has(train)) return false;
  seen.add(train);
  const hit = typeof owner === 'number' ? (id: number) => id === owner : owner;
  for (const id of order.get(train) ?? []) if (hit(id) || physicallyNeeds(order, id, hit, seen)) return true;
  return false;
}

/** The departure of `tr`'s current movement from `platform`, if any. Only
 * the current service or the contiguous turn at its current stop counts: a
 * future return trip from several stations away does not reserve this
 * platform ahead of an actual siding occupant. DWELL still belongs to its
 * actual current stop, not the next station; an ordinary running service has
 * not begun its destination's cab change. */
function movementStopAt(sim: Sim, tr: Train, platform: number): StopTask | null {
  const cache = queryCache(sim);
  return movementStopIn(sim, cache, tr, trainSlot(sim, cache, tr), platform);
}

/** movementStopAt with the cache and the train's slot (-1: none) in hand. */
function movementStopIn(sim: Sim, cache: QueryCache, tr: Train, slot: number, platform: number): StopTask | null {
  let row: (StopTask | null | undefined)[] | undefined, byPlatform: Map<number, StopTask | null> | undefined, task: StopTask | null | undefined;
  if (slot >= 0) {
    row = cache.rows.get(platform);
    if (!row) cache.rows.set(platform, row = []);
    task = row[slot];
  } else {
    byPlatform = cache.movementStops.get(tr);
    if (!byPlatform) cache.movementStops.set(tr, byPlatform = new Map());
    task = byPlatform.get(platform);
  }
  if (task === undefined) {
    if (cache.building) task = (cache.movementTables.get(tr) ?? movementTable(sim, tr, cache)).get(platform) ?? null;
    else task = walkMovement(sim, tr, cache, platform);
    if (row) row[slot] = task; else byPlatform!.set(platform, task);
  }
  return task;
}

/** The train's place in the building-time trainList, -1 if it has none. */
function trainSlot(sim: Sim, cache: QueryCache, tr: Train): number {
  if (!cache.slots) {
    if (!cache.building) return -1;
    cache.slots = new Map(sim.trainList.map((t, i) => [t, i]));
  }
  return cache.slots.get(tr) ?? -1;
}

/** movementStopAt's value if this allocation's cache already holds it. */
function knownMovementStop(sim: Sim, tr: Train, platform: number): StopTask | null | undefined {
  const cache = queryCache(sim), slot = trainSlot(sim, cache, tr);
  return slot >= 0 ? cache.rows.get(platform)?.[slot] : cache.movementStops.get(tr)?.get(platform);
}

/** Each train's last full walk (movementTable), reused across allocations.
 * The walk reads only: tr.tasks (task objects' k/station/trip/dep/arr/berth),
 * whether tr.phase is 'run', the topology, and the train's tripEnds map, which
 * it computes itself from the same tasks when absent. So the result is the
 * same while the tasks array holds the same task objects in the same order
 * (task objects are never edited in place while in tr.tasks: cowTask
 * replaces the slot; shift/splice/push or a new array change the elements
 * compared here), the run test and the topology object are unchanged. Only a
 * walk that computed its own tripEnds is kept, so a reused map always equals
 * lastStopOfTrips of the compared tasks. */
const lastWalks = new WeakMap<Train, { topo: Sim['topo']; tasks: Task[]; running: boolean; ends: Map<number, number>; table: Map<number, StopTask> }>();
function movementTable(sim: Sim, tr: Train, cache: QueryCache): Map<number, StopTask> {
  const tasks = tr.tasks, running = tr.phase === 'run', ends = cache.tripEnds.get(tr), last = lastWalks.get(tr);
  if (last && last.topo === sim.topo && last.running === running && (ends === undefined || ends === last.ends)
    && sameTasks(last.tasks, tasks)) {
    if (ends === undefined) cache.tripEnds.set(tr, last.ends);
    cache.movementTables.set(tr, last.table);
    return last.table;
  }
  const table = new Map<number, StopTask>();
  cache.movementTables.set(tr, table);
  walkMovement(sim, tr, cache, -1, table);
  if (ends === undefined) lastWalks.set(tr, { topo: sim.topo, tasks: tasks.slice(), running, ends: cache.tripEnds.get(tr)!, table });
  return table;
}

function sameTasks(a: readonly Task[], b: readonly Task[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** The stops of `tr`'s current movement, in task order: the first at
 * `platform`, or (with `table`) the first at every platform. */
function walkMovement(sim: Sim, tr: Train, cache: QueryCache, platform: number, table?: Map<number, StopTask>): StopTask | null {
  const tasks = tr.tasks, first = tasks[0];
  let trip = first?.k === 'stop' ? first.trip : -1;
  const station = first && 'station' in first ? first.station : undefined;
  let sameStation = station !== undefined && (tr.phase !== 'run' || first?.k === 'reverse');
  let ends = cache.tripEnds.get(tr);
  if (!ends) cache.tripEnds.set(tr, ends = lastStopOfTrips(tasks));
  for (let i = 0; i < tasks.length; i++) {
    const t = tasks[i];
    if ('station' in t && t.station !== station) sameStation = false;
    // Finishing a local cab change starts this same movement's service;
    // it does not expose a later turn at another station to the queue.
    if (sameStation && t.k === 'stop' && t.dep !== null && (t.arr === null || t.arr === t.dep)) trip = t.trip;
    if (t.k === 'stop' && (t === first || sameStation || trip >= 0 && t.trip === trip) && t.dep !== null) {
      const at = sim.topo.berths[t.berth].platform;
      if (table) { if (!table.has(at)) table.set(at, t); }
      else if (at === platform) return t;
    }
    // Off the current station the trip no longer changes: past its last
    // stop (or with none) nothing later can match.
    if (!sameStation && i > 0 && (trip < 0 || i >= (ends.get(trip) ?? -1))) break;
  }
  return null;
}

/** Last task index of each trip's stops. (One map write per run of a trip's
 * stops rather than per stop: a later run of the same trip overwrites it, so
 * every trip still maps to its last stop.) */
function lastStopOfTrips(tasks: readonly Task[]): Map<number, number> {
  const ends = new Map<number, number>();
  let runTrip: number | undefined, runEnd = -1;
  for (let i = 0; i < tasks.length; i++) {
    const t = tasks[i];
    if (t.k !== 'stop') continue;
    if (t.trip !== runTrip) {
      if (runTrip !== undefined) ends.set(runTrip, runEnd);
      runTrip = t.trip;
    }
    runEnd = i;
  }
  if (runTrip !== undefined) ends.set(runTrip, runEnd);
  return ends;
}

function earlierOrigin(sim: Sim, requests: ResourceRequest[], physical: PhysicalOrder, request: ResourceRequest, option: ResourceOption): { id: number } | undefined {
  if (request.inside && !request.safeHere || request.committed) return undefined;
  const origin = optionOrigin(sim, option, request.tasks)?.task;
  if (!origin || !entersOrigin(sim, option, origin)) return undefined;
  const platform = sim.topo.berths[origin.berth].platform;
  // Rule 3 is per resource. Timetable order cannot make its occupant wait
  // for an entrant whose every reachable movement needs that occupied place.
  const needsThisOccupant = (id: number) => physicallyNeeds(physical, id, request.id);
  const departsHere = (other: ResourceRequest, before: boolean) => other.options.some(o => {
    const candidate = optionOrigin(sim, o, other.tasks)?.task ?? originPastShunt(sim, o, other.tasks);
    return candidate && (before ? candidate.dep! < origin.dep! : candidate.dep! >= origin.dep!) && sim.topo.berths[candidate.berth].platform === platform;
  });
  // Precedence is real only if it can be taken: an earlier service queued
  // physically behind a no-earlier entrant of this platform (which this rule
  // orders behind the applicant) cannot reach it first. Waiting for it closes
  // a loop: me -> it -> the train ahead of it -> me (D173).
  let byId: Map<number, ResourceRequest> | undefined;
  const later = new Map<ResourceRequest, boolean>();
  const queuedBehindLater = (id: number) => physicallyNeeds(physical, id, z => {
    const r = z === request.id ? undefined : (byId ??= new Map(requests.map(q => [q.id, q]))).get(z);
    // (a committed entrant goes regardless, and the queue behind it follows)
    if (!r || r.committed || r.inside && !r.safeHere) return false;
    let hit = later.get(r);
    if (hit === undefined) later.set(r, hit = departsHere(r, false));
    return hit;
  });
  // (pure conditions: the costly transitive queue walk is tested last)
  const first = requests.find(other => other.id !== request.id && other.options.some(o => !o.unreachable) && departsHere(other, true)
    // A vehicle already occupying this movement must clear before scheduling
    // priority can apply, rather than waiting for someone queued behind it.
    && !other.train?.body.some(b => option.sections.has(sim.topo.links[b.link].section)) && !needsThisOccupant(other.id)
    && !queuedBehindLater(other.id)
    // Only an executable unentered demand can order an actual resource
    // occupant. A source blocked by another occupant must let them clear,
    // rather than ordering an occupant before it can ever leave its source.
    && !(request.inside && !other.inside && !other.committed
      && other.options.every(o => !!physicalBlocker(sim, o, other.id))));
  if (first) return first;
  // Rule 3 concerns this applicant entering its origin platform. A through
  // service with an earlier departure from that same platform also precedes
  // it. Inspect only the service's current movement, never later circulations;
  // ordinary through trains receive no resource claim of their own.
  const cache = queryCache(sim), listed = sim.trainList.length && trainSlot(sim, cache, sim.trainList[0]) === 0;
  // A yard exit due out of this station earlier precedes it too, before its gate time: an early
  // train would otherwise hold the platform it needs (嘉定北 05:31, D238).
  const trip = sim.plan.trips[origin.trip];
  const exit = trip && pendingExits(sim, cache).get(`${origin.station}:${trip.dir}`)?.find(x => x.dep < origin.dep!);
  if (exit) return exit;
  return sim.trainList.find((tr, i) => {
    if (tr.id === request.id || tr.failed) return false;
    // (while building, a train's place in trainList is its slot)
    const task = movementStopIn(sim, cache, tr, listed ? i : trainSlot(sim, cache, tr), platform);
    // (pure conditions, cheapest first)
    return !!task && task.dep! < origin.dep!
      && !tr.body.some(b => option.sections.has(sim.topo.links[b.link].section))
      && !needsThisOccupant(tr.id) && !queuedBehindLater(tr.id);
  });
}

/** Rule 3 at a turnback throat: a train running into the turnback tracks takes the
 * throat only after a service due out earlier through it, when their movements share
 * a section, unless that service's movement runs over this train itself (迪士尼 19:06, D229).
 * A train that has still to run into the turnback tracks is not due out yet: it queues behind
 * this one (fuzz 102 day 2, 22:33).
 * (Not the transitive physical queue: through a departing train's interval it flickers on
 * for a second and the turnback entry slips in, 迪士尼 20:45.) */
function earlierExit(sim: Sim, requests: ResourceRequest[], request: ResourceRequest, option: ResourceOption): { id: number } | undefined {
  if (request.inside || request.committed) return undefined;
  const at = request.tasks.findIndex(t => t.k === 'reverse');
  if (at < 0) return undefined;
  const reverse = request.tasks[at] as ReverseTask;
  if (!option.phases.some(p => reverse.berths.includes(p.goal))) return undefined;
  const next = request.tasks.slice(at + 1).find((t): t is StopTask => t.k === 'stop' && t.dep !== null);
  if (!next) return undefined;
  const own = new Set(request.train?.body.map(b => sim.topo.links[b.link].section));
  return requests.find(other => other.id !== request.id
    && !approachingTurn(sim, other, reverse.station) && other.options.some(o => {
    if (o.unreachable) return false;
    const origin = optionOrigin(sim, o, other.tasks)?.task;
    if (!origin || origin.station !== reverse.station || origin.dep! >= next.dep!) return false;
    let shared = false;
    for (const sec of o.sections) { if (own.has(sec)) return false; shared ||= option.sections.has(sec); }
    return shared;
  }));
}

/** The applicant has still to turn at the station and is not yet standing on one of its turnback berths. */
function approachingTurn(sim: Sim, request: ResourceRequest, station: number): boolean {
  const reverse = request.tasks.find((t): t is ReverseTask => t.k === 'reverse' && t.station === station);
  if (!reverse) return false;
  const links = new Set(reverse.berths.map(b => sim.topo.berths[b].link));
  return !request.train?.body.some(b => links.has(b.link));
}

/** An admitted applicant's tasks changed: drop its movement lookups. */
function forgetMovement(sim: Sim, tr: Train) {
  const cache = queryCache(sim), slot = cache.slots?.get(tr);
  cache.movementStops.delete(tr); cache.tripEnds.delete(tr); cache.movementTables.delete(tr);
  if (slot !== undefined) for (const row of cache.rows.values()) row[slot] = undefined;
}

/** Rules 2/3: an allocation is a whole movement. A denied occupant cannot
 * leave fragments which conflict with an already allocated owner's exit. */
function allocationBlocker(sim: Sim, result: ResourceAllocation, option: ResourceOption, self: number): ResourceBlocker | undefined {
  for (const sec of option.sections) {
    const prior = result.claims.get(sec);
    if (prior && prior.request.id !== self)
      return { train: prior.request.id, detail: `${sim.topo.sections[sec].name} 完整动作准入：${resourceApplicantLabel(sim, prior.request.id)}`, code: 'ROUTE_WAIT' };
  }
  for (const phase of option.phases) for (const sw of phaseSwitches(sim, phase)) {
    const prior = result.switches.get(sw.sw)?.find(p => p.decision.request.id !== self && otherPosition(p.positions, sw.pos));
    if (prior) return { train: prior.decision.request.id, detail: `${sim.topo.switches[sw.sw].name} 完整动作准入：${resourceApplicantLabel(sim, prior.decision.request.id)}`, code: 'ROUTE_WAIT' };
  }
}

/** Rule 3 is per physical resource: its occupant precedes an applicant
 * needing it, even if that applicant is occupying a different resource. */
function occupantsFirst(requests: ResourceRequest[], physical: PhysicalOrder): ResourceRequest[] {
  const byId = new Map(requests.map(r => [r.id, r])), ordered: ResourceRequest[] = [], seen = new Set<number>();
  const visiting = new Set<number>();
  const visit = (request: ResourceRequest) => {
    if (seen.has(request.id) || visiting.has(request.id)) return;
    visiting.add(request.id);
    for (const id of physical.get(request.id) ?? []) {
      const owner = byId.get(id);
      if (owner?.inside) visit(owner);
    }
    visiting.delete(request.id); seen.add(request.id); ordered.push(request);
  };
  requests.forEach(visit);
  return ordered;
}

/** One decision for entry, every intermediate cab change and the safe exit. */
/** `[...positions].some(pos => pos !== wanted)` without the copy. */
function otherPosition(positions: ReadonlySet<'N' | 'R'>, wanted: 'N' | 'R'): boolean {
  for (const pos of positions) if (pos !== wanted) return true;
  return false;
}

export function arbitrateResources(sim: Sim, requests?: ResourceRequest[]): ResourceAllocation {
  const cache = newQueryCache();
  queryCaches.set(sim, cache);
  cache.building = true;
  refreshTransits(sim);
  const result: ResourceAllocation = { decisions: new Map(), claims: new Map(), switches: new Map() };
  // Route releases can refresh a train's authority while this allocation is
  // being built. Publish its current view rather than recursively allocating.
  allocations.set(sim, result);
  approaches.set(sim, new Map());
  requests ??= collectResourceRequests(sim);
  for (const request of requests) approaches.get(sim)!.set(request.id, request);
  const physical = physicalOrder(sim, requests);
  const previous = new Map(sim.berthRes);
  // These are views of this allocation, never inputs to the next one.
  sim.berthRes.clear();
  const booked = (r: ResourceRequest) => r.options.some(o => o.choices.some(c => previous.get(c.berth) === r.id));
  const distance = (r: ResourceRequest) => Math.min(...r.options.map(o => o.entryDistance ?? Infinity));
  requests.sort((a, b) => {
    const physical = Number(b.inside) - Number(a.inside) || Number(b.committed) - Number(a.committed);
    if (physical) return physical;
    if (a.origin && b.origin && sim.topo.berths[a.origin.berth].platform === sim.topo.berths[b.origin.berth].platform)
      return a.origin.dep! - b.origin.dep! || a.id - b.id;
    return Number(booked(b)) - Number(booked(a)) || a.time - b.time || distance(a) - distance(b) || a.id - b.id;
  });
  for (const request of occupantsFirst(requests, physical)) {
    const train = request.train;
    // A safe departure consumes the existing physical interval queue before
    // claiming its exit. An unsafe occupant still keeps its clearing path.
    const interval = request.safeHere && train?.phase === 'dwell' && train.tasks[0]?.k === 'stop'
      && train.intervalWait && train.intervalWait.train >= 0
      && physical.get(request.id)?.has(train.intervalWait.train) ? train.intervalWait : undefined;
    let decision: ResourceDecision | undefined;
    const alternatives: WaitAlternative[] = [];
    for (const option of request.options) {
      const missing = option.unreachable;
      let blocker: ResourceBlocker | undefined = missing ? { train: -1, code: 'ROUTE_MISMATCH',
        detail: `${sim.topo.sections[sim.topo.links[missing.start.link].section].name} 至 ${sim.topo.berths[missing.goal].name} 无可达后续阶段，整段动作未获准入` }
        : interval ? { train: interval.train, code: 'INTERVAL_LIMIT', detail: interval.detail }
        : physicalBlocker(sim, option, request.id);
      blocker ??= allocationBlocker(sim, result, option, request.id);
      const first = earlierOrigin(sim, requests, physical, request, option);
      if (!blocker && first) blocker = { train: first.id,
        detail: `按图先发列车先进入始发站台：${resourceApplicantLabel(sim, first.id)}`, code: 'REGULATION' };
      const exit = blocker ? undefined : earlierExit(sim, requests, request, option);
      if (exit) blocker = { train: exit.id, detail: `按图先发列车先出折返线：${resourceApplicantLabel(sim, exit.id)}`, code: 'REGULATION' };
      // (a diagram window is automatic regulation: a manually driven train is not held to it,
      // as movement does not hold it to its source readiness; physical blockers above still apply, D254)
      if (!blocker && (option.readyAt ?? request.readyAt) > sim.t && !request.committed && !train?.manual) blocker = { train: -1, detail: '在安全等候点等待始发窗口', code: 'REGULATION' };
      const alternative: WaitAlternative = { entrySignal: option.entry,
        choices: option.choices.map(c => ({ ...c })),
        blockers: blocker ? [{ ...blocker, train: Math.max(-1, blocker.train) }] : [] };
      alternatives.push(alternative);
      const current: ResourceDecision = { request, option, admitted: !blocker, blocker: blocker?.train ?? -1, detail: blocker?.detail ?? '', code: blocker?.code };
      decision ??= current;
      if (!current.admitted) continue;
      if (request.train) {
        const tr = request.train;
        let changed = true;
        for (const c of option.choices) {
          const task = tr.tasks[c.index];
          if (task.k === 'depot' && depotBerth(sim.topo, task) !== c.berth && !applyDepotChoice(sim, tr, task, c.berth)) { changed = false; break; }
        }
        forgetMovement(sim, tr);
        if (!changed) {
          current.admitted = false; current.code = 'ROUTE_CONFLICT';
          const task = tr.tasks.find((t): t is Extract<Task, { k: 'depot' }> => t.k === 'depot');
          current.detail = `${task ? sim.topo.berths[depotBerth(sim.topo, task)].name : '原入段支路'} 尚未解锁`;
          alternative.blockers = [{ train: -1, code: current.code, detail: current.detail }];
          decision = current; continue;
        }
        for (const c of option.choices) {
          const task = tr.tasks[c.index];
          if (task.k === 'stop' && task.depotWork && task.berth !== c.berth) cowTask(tr, task).berth = c.berth;
          if (task.k === 'reverse' && task.chosen !== c.berth) cowTask(tr, task).chosen = c.berth;
          if (task.k === 'stable' && task.berth !== c.berth) {
            if (task.berth >= 0) sim.log('B', '运营', `${trainLabel(tr)} 计划存车位 ${sim.topo.berths[task.berth].name} 被无任务存车占用，改停 ${sim.topo.berths[c.berth].name}`);
            cowTask(tr, task).berth = c.berth;
          }
          if (option.phases.some(p => reachesBerth(sim, p, c.berth))) sim.berthRes.set(c.berth, tr.id);
        }
        forgetMovement(sim, tr);
      }
      decision = current;
      break;
    }
    if (!decision) continue;
    decision.alternatives = alternatives;
    result.decisions.set(request.id, decision);
    if (decision.admitted && request.train) rememberTransit(sim, request.train, decision.option);
    else if (!sim.resourceTransit.get(request.id)?.entered) sim.resourceTransit.delete(request.id);
    // An actual occupant must retain its exit even while its next stage is
    // blocked. A distant, denied request owns no resources at all.
    if (!decision.option.unreachable && (decision.admitted || (request.inside && !request.safeHere || request.committed)
      && !allocationBlocker(sim, result, decision.option, request.id))) {
      for (const sec of decision.option.sections) if (!result.claims.has(sec)) result.claims.set(sec, decision);
      const positions = new Map<number, Set<'N' | 'R'>>();
      for (const phase of decision.option.phases) for (const sw of phaseSwitches(sim, phase)) {
        let set = positions.get(sw.sw);
        if (!set) positions.set(sw.sw, set = new Set());
        set.add(sw.pos);
      }
      for (const [sw, set] of positions) {
        const list = result.switches.get(sw) ?? [];
        list.push({ decision, positions: set }); result.switches.set(sw, list);
      }
    }
    // Rule 3, the converse of earlierOrigin's through-service clause: a
    // denied origin entrant still waiting for an actual train to clear its
    // way keeps its timetable place at the platform against through trains.
    if (!decision.admitted && !request.committed && !(request.inside && !request.safeHere)
      && !decision.option.unreachable && decision.blocker >= 0) {
      const origin = optionOrigin(sim, decision.option, request.tasks)?.task;
      if (origin && entersOrigin(sim, decision.option, origin)) {
        const platform = sim.topo.berths[origin.berth].platform;
        result.origins ??= new Map();
        const list = result.origins.get(platform) ?? [];
        list.push({ dep: origin.dep!, decision }); result.origins.set(platform, list);
      }
    }
  }
  result.physical = physical;
  allocations.set(sim, result);
  cache.building = false;
  finished.add(result);
  return result;
}

/** Allocations whose claims, switches and origins are complete. Only these
 * are indexed per route; a view read while one is being built uses the scan. */
const finished = new WeakSet<ResourceAllocation>();
/** Per finished allocation and route: the train-independent part of
 * routeResourceBlocker's scan, in its order. Section claims kept are those
 * needing this route's protection (routeNeedsResourceProtection: route
 * geometry and the claim's option only); switch grants kept are those
 * holding another position. A finished allocation's claims/switches maps
 * and its options are never changed afterwards (adoptSpawnResources renames
 * a decision's request, which is read live at query time). */
const routeClaimIndex = new WeakMap<ResourceAllocation, Map<number, { sections: ResourceDecision[]; switches: ResourceDecision[]; origin: boolean }>>();
function routeClaims(sim: Sim, result: ResourceAllocation, rid: number) {
  let byRoute = routeClaimIndex.get(result);
  if (!byRoute) routeClaimIndex.set(result, byRoute = new Map());
  let entry = byRoute.get(rid);
  if (!entry) {
    const route = sim.topo.routes[rid], sections: ResourceDecision[] = [], switches: ResourceDecision[] = [];
    for (const sec of route.sections) {
      const claim = result.claims.get(sec);
      if (claim && routeNeedsResourceProtection(sim, rid, claim.option)) sections.push(claim);
    }
    for (const sw of route.switches) for (const prior of result.switches.get(sw.sw) ?? [])
      if (otherPosition(prior.positions, sw.pos)) switches.push(prior.decision);
    // whether originPrecedence can find any entrant on this route at all
    const origin = !!result.origins && route.steps.some(step => result.origins!.has(sim.topo.links[step.link].platform));
    byRoute.set(rid, entry = { sections, switches, origin });
  }
  return entry;
}

/** Internal lookups, exposed only so tests can check them against direct computation. */
export const arbitrationInternals = { movementStopAt, occupiesMovement, cloneData, safeRunningLink };

export function invalidateResourceAllocation(sim: Sim) { allocations.delete(sim); approaches.delete(sim); queryCaches.delete(sim); }

function rememberTransit(sim: Sim, tr: Train, option: ResourceOption) {
  if (!option.resourceLinks) return;
  const previous = sim.resourceTransit.get(tr.id), saved = cloneData(option);
  delete saved.readyAt;
  saved.choices = []; // task-array indices are not carried into another day
  const entered = previous?.entered || tr.body.some(b => option.sections.has(sim.topo.links[b.link].section));
  const visited = previous?.visited || tr.body.some(b => option.resourceLinks!.has(b.link));
  sim.resourceTransit.set(tr.id, { option: saved, entered, visited });
}

/** structuredClone(value) for plain data (objects, arrays, Sets, Maps and
 * primitives): same values, key and element order, and shared references
 * preserved within the copy, as structuredClone does. Anything else (another
 * prototype, an array hole) falls back to structuredClone of the whole value. */
function cloneData<T>(value: T): T {
  const seen = new Map<object, unknown>();
  const copy = (v: unknown): unknown => {
    if (typeof v !== 'object' || v === null) {
      if (typeof v === 'function' || typeof v === 'symbol') throw notPlain;
      return v;
    }
    const known = seen.get(v);
    if (known !== undefined) return known;
    if (Array.isArray(v)) {
      if (Object.getPrototypeOf(v) !== Array.prototype || Object.keys(v).length !== v.length) throw notPlain;
      const out: unknown[] = new Array(v.length);
      seen.set(v, out);
      for (let i = 0; i < v.length; i++) out[i] = copy(v[i]);
      return out;
    }
    const proto = Object.getPrototypeOf(v);
    if (proto === Set.prototype) {
      const out = new Set<unknown>();
      seen.set(v, out);
      for (const x of v as Set<unknown>) out.add(copy(x));
      return out;
    }
    if (proto === Map.prototype) {
      const out = new Map<unknown, unknown>();
      seen.set(v, out);
      for (const [k, x] of v as Map<unknown, unknown>) { const key = copy(k); out.set(key, copy(x)); }
      return out;
    }
    if (proto !== Object.prototype || Object.getOwnPropertySymbols(v).length) throw notPlain;
    const out: Record<string, unknown> = {};
    seen.set(v, out);
    for (const k of Object.keys(v)) out[k] = copy((v as Record<string, unknown>)[k]);
    return out;
  };
  try { return copy(value) as T; } catch (e) { if (e === notPlain) return structuredClone(value); throw e; }
}
const notPlain = new Error('not plain data');

/** Read an already derived view only; diagnostics/checkers must never allocate. */
export function peekResourceAllocation(sim: Sim): ResourceAllocation | undefined { return allocations.get(sim); }

export function resourceAllocation(sim: Sim): ResourceAllocation {
  return peekResourceAllocation(sim) ?? arbitrateResources(sim);
}

/** Rules 2/5: a route that enters this train's protected movement needs
 * its own current whole-movement grant, even if nobody else has a claim. */
export function resourceAdmissionBlocked(sim: Sim, train: Train, rid: number): boolean {
  return admissionBlocked(sim, resourceAllocation(sim), train, rid);
}

function admissionBlocked(sim: Sim, result: ResourceAllocation, train: Train, rid: number): boolean {
  const decision = result.decisions.get(train.id);
  const request = approaches.get(sim)?.get(train.id) ?? decision?.request;
  if (!request) return false;
  if (!decision?.admitted) return request.options.some(o => routeNeedsResourceProtection(sim, rid, o));
  // Once an option is admitted, ordinary running before its own protected movement (e.g. straight
  // main-line approach passing an earlier signal where an unchosen alternative option would enter
  // a siding or a different depot throat) must not be blocked by the unchosen option.
  if (!routeNeedsResourceProtection(sim, rid, decision.option)) return false;
  return !decision.option.phases[0]?.routes.includes(rid);
}

/** Rules 2/3/4: an open shared automatic route does not grant every following
 * applicant entry. Restrict this train's new authority, keeping the physical
 * route available for a predecessor which is already clearing it. */
export function resourceAuthorityBlocker(sim: Sim, train: Train, rid: number): ResourceBlocker | undefined {
  const result = resourceAllocation(sim), decision = result.decisions.get(train.id);
  if (admissionBlocked(sim, result, train, rid)) return {
    train: decision?.blocker ?? -1, code: decision?.code ?? 'ROUTE_WAIT',
    detail: decision?.detail || `${sim.topo.signals[sim.topo.routes[rid].start].name} 等待本车当前整段动作准入`,
  };
  const claim = claimBlocker(sim, result, train, rid);
  if (claim) return { train: claim.request.id, code: claim.precedence ? 'REGULATION' : 'ROUTE_WAIT', detail: resourceWaitDetail(sim, rid, claim) };
}

export function adoptSpawnResources(sim: Sim, block: number, tr: Train) {
  const result = resourceAllocation(sim), decision = result.decisions.get(-(block + 1));
  if (!decision) return;
  result.decisions.delete(-(block + 1));
  decision.request.id = tr.id; decision.request.train = tr; decision.request.tasks = tr.tasks;
  result.decisions.set(tr.id, decision);
  rememberTransit(sim, tr, decision.option);
  for (const c of decision.option.choices) {
    const task = tr.tasks[c.index];
    if (task.k === 'stop' && task.depotWork && task.berth !== c.berth) cowTask(tr, task).berth = c.berth;
    if (task.k === 'reverse' && task.chosen !== c.berth) cowTask(tr, task).chosen = c.berth;
    if (task.k === 'depot' && task.berth !== c.berth) cowTask(tr, task).berth = c.berth;
    if (task.k === 'stable' && task.berth !== c.berth) cowTask(tr, task).berth = c.berth;
    if (decision.option.phases.some(p => reachesBerth(sim, p, c.berth))) sim.berthRes.set(c.berth, tr.id);
  }
}

/** Rules 1/2: ordinary, same-direction running beyond the resource is still
 * moving-block following, even when a long track circuit shares its section
 * number with the clipped exit. Only the admission gate, resource/throat or
 * opposing movement needs exclusive route use. */
export function routeNeedsResourceProtection(sim: Sim, rid: number, option: ResourceOption): boolean {
  const cache = queryCache(sim).protection;
  let results = cache.get(option);
  if (!results) cache.set(option, results = new Map());
  const cached = results.get(rid);
  if (cached !== undefined) return cached;
  const protectedRoute = needsResourceProtection(sim, rid, option);
  results.set(rid, protectedRoute);
  return protectedRoute;
}

function needsResourceProtection(sim: Sim, rid: number, option: ResourceOption): boolean {
  const route = sim.topo.routes[rid];
  if (option.entry !== undefined && option.entry >= 0 && route.start === option.entry) return true;
  for (const phase of option.phases) for (const p of phase.path) {
    if (p.from === p.to) continue;
    const step = route.steps.find(s => s.link === p.link);
    if (!step) continue;
    if (option.resourceLinks?.has(p.link) || sim.topo.sections[sim.topo.links[p.link].section].kind === 'switch'
      || step.dir !== (p.to > p.from ? 1 : -1)) return true;
  }
  return false;
}

/** Rule 3: a consist already occupying the scoped movement also owns its
 * exit. The exit may return through ordinary track before a cab change;
 * membership in the physical resource inventory alone is insufficient. */
function occupiesMovement(train: Train, option: ResourceOption): boolean {
  let spans = movementSpans.get(option);
  if (!spans) movementSpans.set(option, spans = spansOf(option));
  for (const b of train.body) {
    const list = spans.get(b.link);
    if (list) for (let i = 0; i < list.length; i += 2) if (b.to > list[i] && b.from < list[i + 1]) return true;
  }
  return false;
}

/** Per option, each path link's [min, max) spans over all phases. Built at
 * the first query; an option's phases are final once makeRequest returns
 * (clipSafeExit/scopeOption are their only writers, both before it), and a
 * carried transit option is a fresh structuredClone each time. */
const movementSpans = new WeakMap<ResourceOption, Map<number, number[]>>();
function spansOf(option: ResourceOption): Map<number, number[]> {
  const spans = new Map<number, number[]>();
  for (const p of option.phases) for (const s of p.path) {
    let list = spans.get(s.link);
    if (!list) spans.set(s.link, list = []);
    list.push(Math.min(s.from, s.to), Math.max(s.from, s.to));
  }
  return spans;
}

/** All ARS routes, including ordinary through traffic, obey the same grants. */
export function routeResourceBlocker(sim: Sim, train: Train, rid: number, indexed = true): ResourceDecision | undefined {
  return claimBlocker(sim, resourceAllocation(sim), train, rid, indexed);
}

/** (`indexed` false: always the plain scan, for checking the index) */
function claimBlocker(sim: Sim, result: ResourceAllocation, train: Train, rid: number, indexed = true): ResourceDecision | undefined {
  // Rule 3 protects actual occupancy of the movement's geometry. Merely
  // sharing a long section behind its entry does not authorize a fresh entry.
  if (indexed && finished.has(result)) {
    const index = routeClaims(sim, result, rid);
    for (const claim of index.sections) if (claim.request.id !== train.id && !occupiesMovement(train, claim.option)) return claim;
    for (const decision of index.switches) if (decision.request.id !== train.id && !occupiesMovement(train, decision.option)) return decision;
    return index.origin ? originPrecedence(sim, result, train, rid) : undefined;
  }
  const occupies = (claim: ResourceDecision) => occupiesMovement(train, claim.option);
  for (const sec of sim.topo.routes[rid].sections) {
    const claim = result.claims.get(sec);
    if (!claim || claim.request.id === train.id) continue;
    if (!routeNeedsResourceProtection(sim, rid, claim.option)) continue;
    // A body/issued authority which predates allocation must be allowed to
    // clear. This exemption cannot create a fresh entry from outside.
    if (occupies(claim)) continue;
    return claim;
  }
  for (const sw of sim.topo.routes[rid].switches) for (const prior of result.switches.get(sw.sw) ?? []) {
    if (prior.decision.request.id === train.id || ![...prior.positions].some(pos => pos !== sw.pos)) continue;
    if (!occupies(prior.decision)) return prior.decision;
  }
  return originPrecedence(sim, result, train, rid);
}

/** Rule 3: an ordinary through train whose own departure from a platform is
 * no earlier than a waiting origin entrant's lets that entrant in first. The
 * complement of earlierOrigin's through-service clause (`dep <` there), so
 * the two never wait for each other; never for an entrant that physically
 * needs this train to move first. */
function originPrecedence(sim: Sim, result: ResourceAllocation, train: Train, rid: number): ResourceDecision | undefined {
  if (!result.origins || train.failed) return undefined;
  // Timetable order withholds a route; it never revokes one already set
  // under approach locking (the entrant then waits for this train).
  // (checked only once an entrant is in question: approach locking needs
  // every approaching train's braking distance)
  const start = sim.topo.routes[rid].start;
  for (const step of sim.topo.routes[rid].steps) {
    const platform = sim.topo.links[step.link].platform, entrants = result.origins.get(platform);
    if (!entrants) continue;
    // Neither the entrant nor the train it waits for may need this train to
    // move first: an earlier service queued behind it would close the loop
    // entrant -> that service -> this train -> entrant.
    const needs = (id: number) => id === train.id || id !== -1 && physicallyNeeds(result.physical!, id, train.id);
    const precedes = (stop: StopTask) => entrants.find(e => e.decision.request.id !== train.id && e.dep <= stop.dep!
      && !needs(e.decision.request.id) && !needs(e.decision.blocker));
    // With this train's stop already looked up (all pure reads, nothing
    // stored), approach locking only decides a found precedence: test it last.
    const known = knownMovementStop(sim, train, platform);
    if (known !== undefined) {
      const first = known ? precedes(known) : undefined;
      if (!first || sim.sig[start].route === rid && approachLocked(sim, start)) return undefined;
      return { ...first.decision, precedence: true };
    }
    // (first lookup: it is stored only when not approach locked, as before)
    if (sim.sig[start].route === rid && approachLocked(sim, start)) return undefined;
    const stop = movementStopAt(sim, train, platform);
    if (!stop) return undefined;
    const first = precedes(stop);
    return first && { ...first.decision, precedence: true };
  }
}

export function resourceRouteReserved(sim: Sim, rid: number): boolean {
  const result = resourceAllocation(sim), route = sim.topo.routes[rid];
  return route.sections.some(s => {
    const claim = result.claims.get(s);
    return claim && routeNeedsResourceProtection(sim, rid, claim.option);
  }) || route.switches.some(sw =>
    result.switches.get(sw.sw)?.some(p => [...p.positions].some(pos => pos !== sw.pos)));
}

/** Rule 4: virtual yard requests also name the precise affected route. */
export function resourceWaitDetail(sim: Sim, rid: number, decision: ResourceDecision): string {
  const owner = resourceApplicantLabel(sim, decision.request.id);
  if (decision.precedence) return `${sim.topo.signals[sim.topo.routes[rid].start].name} 按图先让${owner}进入始发站台`;
  return `${sim.topo.routes[rid].name} 等待完整动作退出：${owner}`;
}

function resourceApplicantLabel(sim: Sim, id: number): string {
  const train = sim.trains.get(id);
  if (train) return trainLabel(train);
  const block = id < 0 ? sim.plan.blocks[-id - 1] : undefined;
  return block ? `待出段表号${block.svc}` : `来源${id}`;
}

