// Compare the weekday plan with the published first / last trains (src/data/current.ts):
// per station, and section by section along the last trains (each one train end to end).
//   usage: npx tsx scripts/firstlast.ts [--baseline <plan.json>]
// A line with several westbound destinations (Y 形) declares them in firstLast.WEST_COLUMNS;
// without it the only westbound column is the last station-array entry's opposite, station 0.
import { Sim } from '../src/sim/engine';
import { FIRST_LAST, FIRST_LAST_DATA, OPERATIONS, SIMULATION } from '../src/data/current';
import { readFileSync } from 'node:fs';
import type { Plan } from '../src/sim/model';
import type { FirstLastRow } from '../src/data/types';

const sim = new Sim({ dayType: 'weekday', dateLabel: 'firstlast', startTime: 4 * 3600, seed: 1 });
const baselineAt = process.argv.indexOf('--baseline');
const p: Plan = baselineAt > 0 ? JSON.parse(readFileSync(process.argv[baselineAt + 1], 'utf8')) : sim.plan, topo = sim.topo;
const tm = (s: string) => { const [h, m] = s.split(':').map(Number); return h * 3600 + m * 60; };
const hm = (t: number) => { const minute = Math.floor((t + .001) / 60); return `${String(Math.floor(minute / 60) % 24).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`; };
const idx = (n: string) => { const i = topo.stations.findIndex((s) => s.name === n); if (i < 0) throw new Error(n); return i; };
const byId = (id: string) => { const i = topo.stations.findIndex((s) => s.id === id); if (i < 0) throw new Error(id); return i; };
const E = topo.stations.length - 1;
const shortDestination = SIMULATION.pis.destinations.find(d => d.last === 'lastG');
const GLL = shortDestination ? topo.stations.findIndex(s => s.id === shortDestination.station) : -1;
const labels = SIMULATION.timetable.diagnostics?.firstLastLabels ?? [`last→${topo.stations[E].name}`, `last→${topo.stations[0].name}`, 'last→小交路'];
const westCols = FIRST_LAST_DATA.WEST_COLUMNS ?? [{ key: 'W' as const, destination: topo.stations[0].id, label: labels[1] }];
const wDest = westCols.map(c => byId(c.destination));
const rev = p.trips.filter((t) => !t.cancelled && t.revenue);
const boardAt = (t: (typeof rev)[number], st: number) => t.stops.find((x) => x.st === st && x.stop && !x.noBoard);

/** first / last boardable departure at `st` in `dir` on a trip satisfying `ok` */
function pick(st: number, dir: 'DN' | 'UP', ok: (t: (typeof rev)[number]) => boolean, last: boolean, arrival = false): number | null {
  let best: number | null = null;
  for (const t of rev) {
    if (t.dir !== dir || !ok(t) || (t.to === st && !arrival)) continue;
    const s = arrival && t.to === st ? t.stops.at(-1) : boardAt(t, st);
    const time = s && (arrival && t.to === st ? s.arr : s.dep);
    if (time !== undefined && (best === null || (last ? time > best : time < best))) best = time;
  }
  return best;
}
// The published east-minute at a station is the minute a train leaves it toward the terminal,
// so a run the duty cut short for its yard (depotReturns station) still counts: the last 航中路
// departure 22:25 is such a run (cut at 高桥西/龙柏新村), its passengers up to the cut are served.
const cutAt = new Set(OPERATIONS.depotReturns.map(r => byId(r.station)));
const toE = (t: (typeof rev)[number]) => t.dir === 'DN' && (t.to === E || t.revenue && cutAt.has(t.to));
const viaG = (t: (typeof rev)[number]) => t.stops.some((x) => x.st === GLL);
const cell = (v: string | undefined, ours: number | null) => {
  if (!v) return '--';
  if (ours === null) return `${v}/--`;
  const d = Math.round((ours - tm(v)) / 60);
  return `${v}/${hm(ours)} ${d >= 0 ? '+' : ''}${d}`;
};
const val = (r: FirstLastRow, key: keyof FirstLastRow) => r[key] as string | undefined;
const firstWest = (st: number, i: number, last: boolean) => pick(st, 'UP', (t) => t.to === wDest[i], last, st === wDest[i]);
console.log([`station`, labels[0].replace('last', 'first'), ...westCols.map(c => c.label.replace('last', 'first')),
  labels[0], ...westCols.map(c => c.label), labels[2]].join(' | ') + '   (official/ours Δmin)');
for (const r of FIRST_LAST) {
  const st = idx(r.station);
  console.log([r.station, cell(r.firstE, pick(st, 'DN', toE, false, st === E)),
    ...westCols.map((c, i) => cell(val(r, `first${c.key}` as keyof FirstLastRow), firstWest(st, i, false))),
    cell(r.lastE, pick(st, 'DN', toE, true, st === E)),
    ...westCols.map((c, i) => cell(val(r, `last${c.key}` as keyof FirstLastRow), firstWest(st, i, true))),
    cell(r.lastG, pick(st, 'DN', viaG, true, st === GLL))].join(' | '));
}

// section times along the last trains: official (minute-truncated, ±1) vs planned
const lastTrip = (dir: 'DN' | 'UP', to: number, through = false) => rev.filter((t) => t.dir === dir
  && (through ? t.stops.some(stop => stop.st === to) : t.to === to)).sort((a, b) => a.stops[0].dep - b.stops[0].dep).at(-1);
const cols = [
  { name: labels[0], key: 'lastE' as const, trip: lastTrip('DN', E) },
  ...westCols.map((c, i) => ({ name: c.label, key: `last${c.key}` as keyof FirstLastRow, trip: lastTrip('UP', wDest[i]) })),
  ...(GLL >= 0 ? [{ name: labels[2], key: 'lastG' as keyof FirstLastRow, trip: lastTrip('DN', GLL, true) }] : []),
];
for (const { name, key, trip } of cols) {
  if (!trip) { console.log(`\n=== ${name}: no matching train`); continue; }
  const rows = FIRST_LAST.filter((r) => val(r, key) && trip.stops.some((x) => x.st === idx(r.station)));
  const ord = trip.dir === 'DN' ? rows : [...rows].reverse();
  console.log(`\n=== ${name}: ours ${trip.no} dep ${hm(trip.stops[0].dep)}, official ${val(ord[0], key)}`);
  let prev: { n: string; real: number; ours: number } | null = null, sr = 0, so = 0;
  for (const r of ord) {
    const s = trip.stops.find((x) => x.st === idx(r.station))!;
    const cur = { n: r.station, real: tm(val(r, key)!), ours: s.dep };
    if (prev) {
      const dr = (cur.real - prev.real) / 60, dO = (cur.ours - prev.ours) / 60;
      sr += dr; so += dO;
      console.log(`${prev.n} → ${cur.n}: official ${dr.toFixed(0)}  ours ${dO.toFixed(1)}  Δ ${(dr - dO).toFixed(1)}`);
    }
    prev = cur;
  }
  console.log(`total official ${sr.toFixed(0)} min, ours ${so.toFixed(1)} min, ×${(sr / so).toFixed(3)}`);
}
