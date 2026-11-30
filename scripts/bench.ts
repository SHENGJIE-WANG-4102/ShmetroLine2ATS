/**
 * Speed baseline and result fingerprint of a fixed run (D248).
 *
 *   npx tsx scripts/bench.ts [until-hour=10] [weekday|weekend]
 *
 * Prints the process CPU time per half hour of simulated time (CPU, not wall
 * clock: the machine is shared) and a hash of the full simulation state at
 * each half hour. A pure optimisation must leave every hash unchanged; compare
 * the CPU column against the same runner (tsx and a bundled build differ by
 * about 20 %). Run by hand, not part of npm test.
 */
import { createHash } from 'node:crypto';
import { Sim } from '../src/sim/engine';
import { capture } from '../src/sim/state';

const until = Number(process.argv[2] ?? 10) * 3600;
const dayType = (process.argv[3] ?? 'weekday') as 'weekday' | 'weekend';
const cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1e6; };
const hhmm = (s: number) => `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}`;

const c0 = cpu();
const sim = new Sim({ dayType, dateLabel: 'bench', startTime: until, seed: 1 });
const built = cpu();
console.log(`plan+init ${(built - c0).toFixed(1)} s cpu`);
let mark = built, steps = 0, total = 0;
for (let next = (Math.floor(sim.t / 1800) + 1) * 1800; next <= until; next += 1800) {
  while (sim.t < next - 1e-6) { sim.step(); steps++; }
  const now = cpu();
  const hash = createHash('sha256').update(JSON.stringify(capture(sim))).digest('hex').slice(0, 16);
  console.log(`${hhmm(next)} trains ${String(sim.trainList.length).padStart(3)} cpu ${(now - mark).toFixed(2).padStart(6)} s  state ${hash}`);
  total += now - mark;
  mark = cpu();
}
console.log(`run ${total.toFixed(1)} s cpu, ${steps} steps, ${(steps / total).toFixed(0)} steps/s`);
