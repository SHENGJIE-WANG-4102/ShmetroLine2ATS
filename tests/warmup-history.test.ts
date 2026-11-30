import { describe, expect, it } from 'vitest';
import { Sim } from '../src/sim/engine';
import type { SimConfig } from '../src/sim/model';
import { capture } from '../src/sim/state';
import { captureWarmup, restoreWarmup, warmupSlots, type WarmupCheckpoint } from '../src/sim/warmupCache';
import { historySeedOf } from '../src/sim/dayRandom';
import { runUntil } from './helpers';
import { nextOperatingConfig } from '../src/sim/operatingDay';

const H = (h: number, m = 0) => h * 3600 + m * 60;
const day = (over: Partial<SimConfig>): SimConfig => ({
  dayType: 'weekday', dateLabel: 'history', date: '2026-12-01', startTime: H(5, 30), seed: 1,
  historySeed: historySeedOf('2026-12-01', 'weekday'), ...over,
});
const state = (sim: Sim) => JSON.stringify(capture(sim));

/** D248: the history before startTime belongs to the day, so a warm-up
 * checkpoint of one launch continues exactly like a fresh warm-up of another. */
describe('warm-up history seed', () => {
  it('a slot checkpoint from another session of the day continues bit for bit', () => {
    // launch A: other session seed, start time and faults; keep its stored slots
    const a = new Sim(day({ seed: 101, startTime: H(5, 30), randomFaults: 2 }));
    const slots = warmupSlots(a.config, a.t, a.config.startTime);
    expect(slots.at(-1)).toBe(H(5, 30));
    const stored: WarmupCheckpoint[] = [];
    while (a.t < a.config.startTime) {
      a.step();
      if (a.t >= slots[0] - 1e-6) { slots.shift(); stored.push(captureWarmup(a)); }
    }
    const slot = stored.filter(cp => cp.t <= H(5, 45)).at(-1)!;
    expect(slot.t).toBeGreaterThan(H(4, 59));

    // launch B fresh, and launch B from A's slot
    const config = day({ seed: 202, startTime: H(5, 45) });
    const fresh = new Sim(config), warm = new Sim(config);
    restoreWarmup(warm, slot);
    runUntil(fresh, config.startTime); runUntil(warm, config.startTime);
    expect(state(warm)).toBe(state(fresh));
    runUntil(fresh, H(6)); runUntil(warm, H(6));
    expect(state(warm)).toBe(state(fresh));
    expect(fresh.historyActive).toBe(false);
  });

  it('the session seed takes over at the start time', () => {
    const one = new Sim(day({ seed: 5, startTime: H(4, 40) })), two = new Sim(day({ seed: 6, startTime: H(4, 40) }));
    runUntil(one, H(4, 40)); runUntil(two, H(4, 40));
    expect(state(one)).toBe(state(two));
    one.step(); two.step();
    expect(one.rngState).not.toBe(two.rngState);
  });

  it('a start at the opening switches on the first step; the next day has no history seed', () => {
    const sim = new Sim(day({ seed: 9, startTime: H(4) }));
    expect(sim.historyActive).toBe(true);
    sim.step();
    expect(sim.historyActive).toBe(false);
    expect(nextOperatingConfig(sim).historySeed).toBeUndefined();
  });
});
