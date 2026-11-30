import { describe, expect, it } from 'vitest';
import { SEC, SW } from '../src/sim/model';
import { buildTopology } from '../src/sim/topology';
import { C, legOnWay, sectionColour, switchLegNeed } from '../src/ui/theme';

const quiet = { main: true, drawnExtent: false, blink: true, blinkSlow: true };
const dark = { ...quiet, blink: false, blinkSlow: false };

describe('ATS track styles (D246)', () => {
  it('CBTC: steady whole-section colours after the national display table, routes green', () => {
    expect(sectionColour('cbtc', 0, quiet)).toBe(C.cbtcFree);
    expect(sectionColour('cbtc', 0, { ...quiet, main: false })).toBe(C.cbtcFree);
    expect(sectionColour('cbtc', SEC.OCC | SEC.COMM, quiet)).toBe(C.occupied);
    expect(sectionColour('cbtc', SEC.OCC | SEC.COMM, { ...quiet, drawnExtent: true })).toBe(C.occupied);
    expect(sectionColour('cbtc', SEC.OCC, quiet)).toBe(C.cbtcAxleOcc);
    expect(sectionColour('cbtc', SEC.LOCK | SEC.CLAIM, quiet)).toBe(C.routeSet);
    expect(sectionColour('cbtc', SEC.LOCK | SEC.CLAIM | SEC.GUIDE, quiet)).toBe(C.routeGuide);
    // an automatic route no train is bound to stays free-coloured
    expect(sectionColour('cbtc', SEC.LOCK | SEC.ROUTEFLEET, quiet)).toBe(C.cbtcFree);
    expect(sectionColour('cbtc', SEC.PRESET | SEC.LOCK, quiet)).toBe(C.cbtcPreset);
    // occupation wins over the route it runs on and over a preset it is sweeping
    expect(sectionColour('cbtc', SEC.LOCK | SEC.CLAIM | SEC.OCC | SEC.COMM, quiet)).toBe(C.occupied);
    expect(sectionColour('cbtc', SEC.PRESET | SEC.OCC, quiet)).toBe(C.cbtcAxleOcc);
  });

  it('CBTC: an axle fault (OCC without COMM) is pink and does not blink', () => {
    expect(sectionColour('cbtc', SEC.DIST | SEC.OCC | SEC.LOCK, quiet)).toBe(C.cbtcAxleOcc);
    expect(sectionColour('cbtc', SEC.DIST | SEC.OCC | SEC.LOCK, dark)).toBe(C.cbtcAxleOcc);
  });

  it('TACS: a locked route keeps the track colour, a communicating train is red only where its extent is not drawn', () => {
    expect(sectionColour('tacs', SEC.LOCK, quiet)).toBe(C.trackFree);
    expect(sectionColour('tacs', SEC.LOCK, { ...quiet, main: false })).toBe(C.trackFreeSide);
    expect(sectionColour('tacs', SEC.OCC | SEC.COMM, { ...quiet, drawnExtent: true })).toBe(C.trackFree);
    expect(sectionColour('tacs', SEC.OCC | SEC.COMM, quiet)).toBe(C.occupied);
    expect(sectionColour('tacs', SEC.OCC, { ...quiet, drawnExtent: true })).toBe(C.occupied);
  });

  it('TACS: faults and axle preset blink over everything else', () => {
    expect(sectionColour('tacs', SEC.DIST | SEC.OCC | SEC.LOCK, quiet)).toBe(C.disturbed);
    expect(sectionColour('tacs', SEC.DIST | SEC.OCC | SEC.LOCK, dark)).not.toBe(C.disturbed);
    expect(sectionColour('tacs', SEC.PRESET | SEC.OCC | SEC.LOCK, quiet)).toBe(C.preset);
    expect(sectionColour('tacs', 0, quiet)).toBe(C.trackFree);
  });

  it('CBTC switch legs: a toe is always on the way, each leg only with its switch lying its way', () => {
    const topo = buildTopology();
    const nodes = topo.nodes.filter(n => n.kind === 'switch');
    expect(nodes.length).toBeGreaterThan(0);
    for (const n of nodes) {
      const legElsewhere = topo.nodes.some(m => m.sw === n.sw && (m.normal === n.toe || m.reverse === n.toe));
      if (!legElsewhere) expect(switchLegNeed(topo, n.toe!).some(r => r.sw === n.sw)).toBe(false);
      expect(switchLegNeed(topo, n.normal!)).toContainEqual({ sw: n.sw!, pos: 'N' });
      expect(switchLegNeed(topo, n.reverse!)).toContainEqual({ sw: n.sw!, pos: 'R' });
    }
    expect(legOnWay(0, 'N')).toBe(true);
    expect(legOnWay(0, 'R')).toBe(false);
    expect(legOnWay(SW.R, 'R')).toBe(true);
    expect(legOnWay(SW.R, 'N')).toBe(false);
    expect(legOnWay(SW.MOVING, 'R')).toBe(true);
  });
});
