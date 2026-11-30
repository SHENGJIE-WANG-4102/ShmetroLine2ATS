import type { SimConfig, Plan } from './model';
import { capture, restore, type Checkpoint } from './state';
import type { Sim } from './engine';
import { assertScope, currentScope } from '../data/scope';
import { digestJson, readLatestInGroup, writeInGroup } from './idbStore';

const DB = 'atssim-warmup';
const STORE = 'checkpoints';
/** s of sim time between stored warm-up checkpoints (D248) */
export const WARMUP_SLOT = 1800;

export interface WarmupCheckpoint extends Checkpoint {
  /** Graph history pending delivery with the first UI snapshot. Ordinary
   * rewind checkpoints intentionally omit these transient trace buffers. */
  warmupTraces?: { train: number; pts: number[] }[];
}

export function captureWarmup(sim: Sim): WarmupCheckpoint {
  return { ...capture(sim), warmupTraces: [
    ...sim.removedTraces.map(t=>({train:t.train,pts:t.pts.slice()})),
    ...sim.trainList.filter(t=>t.trace.length).map(t=>({train:t.id,pts:t.trace.slice()})),
  ] };
}

export function restoreWarmup(sim: Sim, saved: WarmupCheckpoint) {
  const traces = saved.warmupTraces;
  if (!Array.isArray(traces) || traces.some(t=>!Number.isInteger(t.train) || t.train<0
    || !Array.isArray(t.pts) || t.pts.length%4!==0 || !t.pts.every(Number.isFinite)))
    throw new Error('Invalid warm-up graph history');
  restore(sim,saved);
  sim.newEvents = sim.events.slice();
  sim.removedTraces = traces;
}

/** With a history seed (D248) the warm-up before startTime does not depend on
 * the session seed, the start time or the faults chosen for the session: one
 * group of checkpoints serves every launch of the day. Without one the whole
 * configuration (seed, start time) names it, as before. */
function warmupIdentity(config: SimConfig): Partial<SimConfig> {
  if (config.historySeed === undefined) return config;
  const { seed: _seed, startTime: _start, randomFaults: _faults, instructorEvents: _events, ...day } = config;
  return day;
}

export async function warmupKey(config: SimConfig, plan: Plan, sources: Record<string, unknown>): Promise<string> {
  if (config.scope) assertScope(config.scope);
  return digestJson([currentScope(), sources, plan, warmupIdentity(config)]);
}

/** Times worth storing on the way to `to`: every slot boundary, then `to`.
 * Without a history seed only `to` itself is reusable. */
export function warmupSlots(config: SimConfig, from: number, to: number): number[] {
  const slots: number[] = [];
  if (config.historySeed !== undefined)
    for (let t = (Math.floor(from / WARMUP_SLOT) + 1) * WARMUP_SLOT; t < to - 1e-6; t += WARMUP_SLOT) slots.push(t);
  return [...slots, to];
}

const slotNumber = (t: number) => Math.round(t * 10);

/** The group's latest checkpoint not after config.startTime; a group without a
 * history seed only ever holds the one at its start time. */
export async function readWarmup(key: string, config: SimConfig): Promise<WarmupCheckpoint | null> {
  const found = await readLatestInGroup<WarmupCheckpoint>(DB, STORE, key, slotNumber(config.startTime));
  if (!found) return null;
  if (config.historySeed === undefined && found.n !== slotNumber(config.startTime)) return null;
  return found.value;
}

/** Keep the checkpoints of at most two configurations (idbStore.ts). */
export const writeWarmup = (key: string, checkpoint: WarmupCheckpoint) => writeInGroup(DB, STORE, key, slotNumber(checkpoint.t), checkpoint);
