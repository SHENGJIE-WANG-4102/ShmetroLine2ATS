import { describe, expect, it } from 'vitest';
import { buildTopology } from '../src/sim/topology';
import { computeRunTimes } from '../src/sim/dynamics';
import { layoutService, overnightPlaces, type PlanIssue } from '../src/sim/timetable';
import { LINE_INFO, OPERATIONS, STATIONS } from '../src/data/current';

describe('overnight stabling degrades to plan issues instead of throwing (D277)', () => {
  it('records an UNASSIGNED error and skips when an overnight berth is missing', () => {
    const topo = buildTopology();
    const rules = OPERATIONS.overnightStabling as unknown as {
      station: string; count: number; departure: 'DN' | 'UP'; kind: 'feeder' | 'origin' | 'platform' | 'terminal';
    }[];
    // Pick a station that has no storage berths so a feeder rule cannot resolve a berth.
    const plainIdx = topo.stations.findIndex(s => s.storageBerths.length === 0);
    expect(plainIdx).toBeGreaterThanOrEqual(0);
    const saved = rules.slice();
    try {
      rules.splice(0, rules.length, {
        station: STATIONS[plainIdx].id, count: 1, departure: 'DN', kind: 'feeder',
      });
      const issues: PlanIssue[] = [];
      const places = overnightPlaces(topo, 'weekday', issues);
      expect(places).toEqual([]);
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ severity: 'error', code: 'UNASSIGNED' });
      expect(issues[0].text).toContain('缺少过夜泊位');
    } finally {
      rules.splice(0, rules.length, ...saved);
    }
  });

  it('records an UNASSIGNED error and continues layoutService when no overnight departure trip matches', () => {
    const topo = buildTopology();
    const rt = computeRunTimes(topo, LINE_INFO.trainLength);
    const rules = OPERATIONS.overnightStabling as unknown as {
      station: string; count: number; departure: 'DN' | 'UP'; kind: 'feeder' | 'origin' | 'platform' | 'terminal';
    }[];
    // Use the DN-most station with a turnback berth: `origin` requires `trip.from > place.station`,
    // which cannot match any trip at the last station.
    let targetIdx = -1;
    for (let i = topo.stations.length - 1; i >= 0; i--) {
      if (topo.stations[i].turnbackBerths.length > 0) { targetIdx = i; break; }
    }
    expect(targetIdx).toBeGreaterThanOrEqual(0);
    const saved = rules.slice();
    try {
      rules.splice(0, rules.length, {
        station: STATIONS[targetIdx].id,
        count: 1,
        departure: 'DN',
        kind: targetIdx === topo.stations.length - 1 ? 'origin' : 'platform',
      });
      const res = layoutService({ topo, rt, dayType: 'weekday' });
      expect(res.issues.some(i => i.severity === 'error' && i.code === 'UNASSIGNED' && i.text.includes('无可用的过夜出车任务'))).toBe(true);
    } finally {
      rules.splice(0, rules.length, ...saved);
    }
  });
});
