import { describe, expect, it } from 'vitest';
import { bestPhaseShift, inTransitionWindow, transitionWindow } from '../src/sim/duty/phaseOpt';
import { reconnectTurnbacks, type ReconnectRules } from '../src/sim/duty/turnbackResolve';

describe('departure phase search', () => {
  it('searches the given half range and takes the smallest shift on a tie', () => {
    const flat = bestPhaseShift({ half: 100 }, () => 0);
    expect(flat).toBe(0);
    const offset = bestPhaseShift({ half: 100 }, shift => Math.abs(shift - 40));
    expect(Math.abs(offset - 40)).toBeLessThanOrEqual(5);
  });

  it('finds a periodic score minimum inside the range', () => {
    const headway = 300;
    const phase = 110;
    const score = (shift: number) => {
      const miss = ((shift - phase) % headway + headway) % headway;
      const distance = Math.min(miss, headway - miss);
      return distance * distance;
    };
    expect(Math.abs(bestPhaseShift({ half: headway / 2 }, score) - phase)).toBeLessThanOrEqual(5);
  });

  it('stays within half a headway even when the score pulls outside', () => {
    const shift = bestPhaseShift({ half: 75 }, s => -s);
    expect(Math.abs(shift)).toBeLessThanOrEqual(75);
  });
});

describe('transition window TW', () => {
  it('gives the base direction (0.5·I, 1.0·I) and the phased direction (0.5·I, 1.5·I)', () => {
    expect(transitionWindow(300, true)).toEqual({ min: 150, max: 300 });
    expect(transitionWindow(300, false)).toEqual({ min: 150, max: 450 });
  });

  it('takes the coarser of the two periods as the interval', () => {
    expect(transitionWindow(300, true, 600)).toEqual({ min: 300, max: 600 });
    expect(inTransitionWindow(500, 300, false, 600)).toBe(true);
  });

  it('bounds are exclusive: a gap of exactly half or one-and-a-half intervals is out', () => {
    expect(inTransitionWindow(150, 300, false)).toBe(false);
    expect(inTransitionWindow(450, 300, false)).toBe(false);
    expect(inTransitionWindow(300, 300, false)).toBe(true);
    expect(inTransitionWindow(300, 300, true)).toBe(false);
  });

  it('a gap inside the window needs no phase change', () => {
    const headway = 240;
    expect(inTransitionWindow(headway, headway, false)).toBe(true);
    expect(inTransitionWindow(headway * 1.4, headway, false)).toBe(true);
    expect(inTransitionWindow(headway * 1.6, headway, false)).toBe(false);
  });
});

interface Car { id: number; ready: number }
interface Want { id: number; at: number }
const bounds = (turn: number, max: number): ReconnectRules<Car, Want> => ({
  minWait: () => turn, maxWait: () => max, admit: () => true,
});
const ids = (xs: { id: number }[]) => xs.map(x => x.id).sort((a, b) => a - b);

describe('turnback reconnection', () => {
  it('connects both pairs where the latest-first order strands one', () => {
    // the early car would expire at 1480; the late car can still serve the late departure
    const cars: Car[] = [{ id: 1, ready: 1000 }, { id: 2, ready: 1200 }];
    const wants: Want[] = [{ id: 10, at: 1400 }, { id: 11, at: 1460 }];
    const result = reconnectTurnbacks(cars, wants, bounds(120, 480));
    expect(result.pairs.map(p => [p.car.id, p.want.id]).sort()).toEqual([[1, 10], [2, 11]]);
    expect(result.spare).toEqual([]);
    expect(result.unmet).toEqual([]);
  });

  it('never pairs a car below its minimum turn or beyond its stand limit', () => {
    const cars: Car[] = [{ id: 1, ready: 1000 }];
    const wants: Want[] = [{ id: 10, at: 1050 }, { id: 11, at: 1600 }];
    const result = reconnectTurnbacks(cars, wants, bounds(120, 400));
    expect(result.pairs).toEqual([]);
    expect(ids(result.unmet)).toEqual([10, 11]);
    expect(ids(result.spare)).toEqual([1]);
  });

  it('honours admission and leaves rejected cars spare', () => {
    const cars: Car[] = [{ id: 1, ready: 1000 }, { id: 2, ready: 1100 }];
    const wants: Want[] = [{ id: 10, at: 1200 }];
    const result = reconnectTurnbacks(cars, wants, { ...bounds(60, 600), admit: car => car.id === 2 });
    expect(result.pairs.map(p => [p.car.id, p.want.id])).toEqual([[2, 10]]);
    expect(ids(result.spare)).toEqual([1]);
  });

  it('uses each car once and keeps the leftover departures', () => {
    const cars: Car[] = [{ id: 1, ready: 0 }, { id: 2, ready: 0 }];
    const wants: Want[] = [{ id: 10, at: 300 }, { id: 11, at: 300 }, { id: 12, at: 300 }];
    const result = reconnectTurnbacks(cars, wants, bounds(60, 400));
    expect(result.pairs).toHaveLength(2);
    expect(new Set(result.pairs.map(p => p.car.id)).size).toBe(2);
    expect(result.unmet).toHaveLength(1);
    expect(result.spare).toHaveLength(0);
  });

  it('gives every car and departure to at most one pair (rule-level)', () => {
    const cars: Car[] = Array.from({ length: 6 }, (_, k) => ({ id: k, ready: k * 170 }));
    const wants: Want[] = Array.from({ length: 6 }, (_, k) => ({ id: 100 + k, at: 400 + k * 230 }));
    const result = reconnectTurnbacks(cars, wants, bounds(90, 900));
    const carIds = result.pairs.map(p => p.car.id);
    const wantIds = result.pairs.map(p => p.want.id);
    expect(new Set(carIds).size).toBe(carIds.length);
    expect(new Set(wantIds).size).toBe(wantIds.length);
    for (const { car, want } of result.pairs) {
      const wait = want.at - car.ready;
      expect(wait).toBeGreaterThanOrEqual(90);
      expect(wait).toBeLessThanOrEqual(900);
    }
  });
});
