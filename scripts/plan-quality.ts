/**
 * Rolling-stock plan quality metrics (D285), one line and day type per process.
 *
 *   npx tsx scripts/plan-quality.ts                     # 2 / 10 / 11 / 14 / 15 × weekday / weekend
 *   npx tsx scripts/plan-quality.ts --line 11 --day weekend
 *   ATS_LINE=11 npx tsx scripts/plan-quality.ts --day weekend
 *   npx tsx scripts/plan-quality.ts --out work/plan-quality-baseline.txt
 *
 * Metrics:
 *   blocks, fleetPeak, ratio = blocks / fleetPeak
 *   rev1 / rev2          blocks with one / two revenue trips
 *   nonStandbyRev0       0-revenue blocks that are no hot standby and no patrol:
 *                        an all-empty (纯空转) car or a car that never boards
 *   sameDepotOverlap15m  depot exits with an entry at the same depot within ±15 min
 *   sameStationKick30m   returns before 20:30 followed within 30 min by another
 *                        block's departure from the same station out of a depot
 *                        (the arriving car was sent to the yard, a new car pulled)
 */
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { Sim } from '../src/sim/engine';
import { STATIONS, LAYOUT, LINE_INFO } from '../src/data/current';
import { buildEan } from '../src/sim/duty/ean';

const LINES = ['2', '10', '11', '14', '15'];
const DAYS = ['weekday', 'weekend'] as const;
const KICK_UNTIL = 20.5 * 3600;

/** spawn the same script once per line (the line group is fixed at import). */
if (!process.argv.includes('--one')) {
  const args = process.argv.slice(2);
  const outAt = args.indexOf('--out');
  const out = outAt >= 0 ? args[outAt + 1] : undefined;
  const lines = args.includes('--line') ? [args[args.indexOf('--line') + 1]] : LINES;
  const days = args.includes('--day') ? [args[args.indexOf('--day') + 1] as (typeof DAYS)[number]] : DAYS;
  const rows: string[] = [];
  // Re-run this script once per line group under the same runner that started it
  // (tsx passes its loader through execArgv; nothing has to be installed locally).
  for (const line of lines) for (const day of days) {
    const child = spawnSync(process.execPath, [...process.execArgv, process.argv[1], '--one', '--line', line, '--day', day], { encoding: 'utf8' });
    const text = (child.stdout ?? '') + (child.stderr ?? '');
    const row = text.split(/\r?\n/).find(l => l.startsWith('JSON '));
    if (child.status !== 0 || !row) {
      console.error(`线路 ${line} ${day} 运行失败（exit ${child.status}）：\n${text.split(/\r?\n/).slice(-8).join('\n')}`);
      process.exitCode = 1;
      continue;
    }
    const m = JSON.parse(row.slice(5)) as Record<string, unknown>;
    rows.push(formatRow(m));
  }
  const header = '线路      日型      blocks 峰  比    rev1 rev2 空转表  同库边进边出(±15m)   同站30m踢车   折返 紧折返 最小余量 瓶颈站(紧/折)                       +60s级联s';
  const body = [header, ...rows].join('\n');
  console.log(body);
  if (out) { mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, body + '\n'); console.log(`\n已写入 ${out}`); }
  process.exit(process.exitCode ?? 0);
}

interface Metrics {
  line: string; day: string; blocks: number; fleetPeak: number; ratio: number;
  rev1: number; rev2: number; nonStandbyRev0: number;
  overlap15: number; exits: number; overlap15Share: number;
  kicks: number; kickSamples: string[]; shortSamples: string[]; rev0Samples: string[];
  eanTurns: number; eanTight: number; eanMinSlackS: number | null;
  eanBottlenecks: string; eanSpread60s: number; eanMs: number;
}

const dayArg = process.argv[process.argv.indexOf('--day') + 1] as 'weekday' | 'weekend' | undefined;
const day = dayArg === 'weekend' ? 'weekend' : 'weekday';
const sim = new Sim({ dayType: day, dateLabel: 'plan-quality', startTime: 4 * 3600, seed: 3 });
const plan = sim.plan;
const tripById = new Map(plan.trips.map(t => [t.id, t]));
const hm = (s: number) => `${String(Math.floor(s / 3600) % 24).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}`;
const stName = (i: number) => STATIONS[i]?.name ?? `#${i}`;
const depotName = (i: number) => LAYOUT.depots[i]?.short ?? `D${i}`;

interface DepotEvent { at: number; depot: number; kind: 'out' | 'in'; block: number; station: number }
const events: DepotEvent[] = [];
const arrivals: { block: number; station: number; at: number }[] = [];
let rev1 = 0, rev2 = 0, nonStandbyRev0 = 0, exits = 0;
const kickSamples: string[] = [], shortSamples: string[] = [], rev0Samples: string[] = [];
const blockStart = new Map<number, { station: number; at: number; depot: boolean }>();

for (const block of plan.blocks) {
  const ts = block.trips.map(id => tripById.get(id)!);
  const revenue = ts.filter(t => t.revenue);
  const patrolOnly = ts.length > 0 && ts.every(t => t.patrol);
  const standby = ts.some(t => t.standby);
  if (!patrolOnly) {
    if (revenue.length === 1) rev1++;
    else if (revenue.length === 2) rev2++;
    else if (revenue.length === 0 && !standby) nonStandbyRev0++;
  }
  if (block.start.kind === 'depot') {
    exits++;
    events.push({ at: block.start.time, depot: block.start.depot, kind: 'out', block: block.id, station: ts[0]?.from ?? -1 });
  }
  if (block.end.kind === 'depot' && ts.length) {
    const last = ts[ts.length - 1];
    const at = last.stops[last.stops.length - 1].arr;
    events.push({ at, depot: block.end.depot, kind: 'in', block: block.id, station: last.to });
    arrivals.push({ block: block.id, station: last.to, at });
  }
  if (ts.length) blockStart.set(block.id, { station: ts[0].from, at: ts[0].stops[0].dep, depot: block.start.kind === 'depot' });
  if (!patrolOnly && revenue.length === 0 && !standby && rev0Samples.length < 5) {
    const kinds = ts.map(t => `${t.no}(${t.kind})`).slice(0, 4).join(' ');
    rev0Samples.push(`表${block.svc} ${block.start.kind === 'depot' ? hm(block.start.time) + '出' + depotName(block.start.depot) : '存'} ${kinds}`);
  }
  if (!patrolOnly && revenue.length <= 2 && revenue.length > 0 && shortSamples.length < 5) {
    shortSamples.push(`表${block.svc} ${revenue.length}载客/${ts.length}总 ${revenue.map(t => `${stName(t.from)}→${stName(t.to)}`).join(',')}`);
  }
}

const overlap15 = events.filter(e => e.kind === 'out'
  && events.some(i => i.kind === 'in' && i.depot === e.depot && Math.abs(i.at - e.at) <= 900)).length;

const kicks: number[] = [];
for (const a of arrivals) {
  if (a.at >= KICK_UNTIL) continue;
  const dep = plan.blocks.some(b => b.id !== a.block && b.start.kind === 'depot'
    && blockStart.get(b.id)?.station === a.station && blockStart.get(b.id)!.at > a.at && blockStart.get(b.id)!.at - a.at <= 1800);
  if (dep) {
    kicks.push(a.at);
    if (kickSamples.length < 8) kickSamples.push(`${hm(a.at)} ${stName(a.station)}`);
  }
}

const ean = buildEan(plan, sim.topo);
const m: Metrics = {
  line: LINE_INFO.shortName, day: day === 'weekend' ? '双休日' : '工作日',
  blocks: plan.blocks.length, fleetPeak: plan.fleetPeak, ratio: plan.blocks.length / Math.max(1, plan.fleetPeak),
  rev1, rev2, nonStandbyRev0, overlap15, exits, overlap15Share: exits ? overlap15 / exits : 0,
  kicks: kicks.length, kickSamples, shortSamples, rev0Samples,
  eanTurns: ean.turns, eanTight: ean.tightTurns, eanMinSlackS: ean.minTurnSlackS,
  eanBottlenecks: ean.bottleneckStations.map((b) => `${b.name} ${b.tight}/${b.turns}`).join(', '),
  eanSpread60s: ean.delaySpread60s, eanMs: Math.round(ean.ms),
};
console.log(`JSON ${JSON.stringify(m)}`);
console.log(`${m.line} ${m.day}: blocks=${m.blocks} fleetPeak=${m.fleetPeak} ratio=${m.ratio.toFixed(2)} rev1=${rev1} rev2=${rev2} nonStandbyRev0=${nonStandbyRev0} overlap15=${overlap15}/${exits} kicks=${kicks.length} eanTurns=${ean.turns} tight=${ean.tightTurns} minSlack=${ean.minTurnSlackS} spread60=${ean.delaySpread60s} eanMs=${m.eanMs}`);
if (kickSamples.length) console.log(`  踢车样本: ${kickSamples.join(', ')}`);
for (const s of shortSamples) console.log(`  短命: ${s}`);
for (const s of rev0Samples) console.log(`  空转: ${s}`);

function formatRow(m: Record<string, unknown>): string {
  const pct = (Number(m.overlap15Share) * 100).toFixed(0);
  return `${String(m.line).padEnd(7)} ${String(m.day).padEnd(6)} ${String(m.blocks).padStart(6)} ${String(m.fleetPeak).padStart(3)} ${Number(m.ratio).toFixed(2)}  ${String(m.rev1).padStart(4)} ${String(m.rev2).padStart(4)} ${String(m.nonStandbyRev0).padStart(6)}   ${String(m.overlap15).padStart(4)}/${String(m.exits).padEnd(4)}(${pct}%)      ${String(m.kicks).padStart(4)} ${String(m.eanTurns).padStart(5)} ${String(m.eanTight).padStart(5)} ${String(m.eanMinSlackS ?? '-').padStart(6)}  ${String(m.eanBottlenecks).padEnd(38)} ${String(m.eanSpread60s).padStart(6)}`;
}
