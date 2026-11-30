import { describe, expect, it } from 'vitest';
import { SEC } from '../src/sim/model';
import { C, sectionColour, type AtsStyle } from '../src/ui/theme';

const quiet = { main: true, drawnExtent: false, blink: true, blinkSlow: true };

describe('ATS track styles (D246)', () => {
  it('CBTC: the whole section shows communicating occupancy, axle occupancy or its locked route', () => {
    expect(sectionColour('cbtc', SEC.OCC | SEC.COMM, quiet)).toBe(C.occCbtc);
    expect(sectionColour('cbtc', SEC.OCC | SEC.COMM, { ...quiet, drawnExtent: true })).toBe(C.occCbtc);
    expect(sectionColour('cbtc', SEC.OCC, quiet)).toBe(C.occupied);
    expect(sectionColour('cbtc', SEC.LOCK, quiet)).toBe(C.routeSet);
    expect(sectionColour('cbtc', SEC.LOCK | SEC.GUIDE, quiet)).toBe(C.routeGuide);
    // occupation wins over the route it runs on
    expect(sectionColour('cbtc', SEC.LOCK | SEC.OCC | SEC.COMM, quiet)).toBe(C.occCbtc);
  });

  it('TACS: a locked route keeps the track colour, a communicating train is red only where its extent is not drawn', () => {
    expect(sectionColour('tacs', SEC.LOCK, quiet)).toBe(C.trackFree);
    expect(sectionColour('tacs', SEC.LOCK, { ...quiet, main: false })).toBe(C.trackFreeSide);
    expect(sectionColour('tacs', SEC.OCC | SEC.COMM, { ...quiet, drawnExtent: true })).toBe(C.trackFree);
    expect(sectionColour('tacs', SEC.OCC | SEC.COMM, quiet)).toBe(C.occupied);
    expect(sectionColour('tacs', SEC.OCC, { ...quiet, drawnExtent: true })).toBe(C.occupied);
  });

  it.each(['tacs', 'cbtc'] as AtsStyle[])('%s: faults and axle preset blink over everything else', style => {
    expect(sectionColour(style, SEC.DIST | SEC.OCC | SEC.LOCK, quiet)).toBe(C.disturbed);
    expect(sectionColour(style, SEC.PRESET | SEC.OCC | SEC.LOCK, quiet)).toBe(C.preset);
    expect(sectionColour(style, 0, quiet)).toBe(C.trackFree);
  });
});
