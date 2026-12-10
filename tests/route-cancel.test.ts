import { describe, it, expect } from 'vitest';
import { Sim } from '../src/sim/engine';
import { newTrain } from '../src/sim/ats';
import { computeOccupancy, signalPassed, trySetRoute } from '../src/sim/interlocking';

/** A quiet world: no ARS, no radio, so only the train this test places is on the line. */
const quiet = () => new Sim({
  dayType: 'weekday', dateLabel: 'route-cancel', startTime: 14400, seed: 7,
  noPossessions: true, autoDispatch: false, autoRadio: false,
});

/** A settable route whose last section is a plain (non-switch) section that can hold a stopped train. */
function settableRouteToSiding(sim: Sim) {
  const topo = sim.topo;
  return topo.routes.find(r => {
    if (sim.sig[r.start].route >= 0) return false;
    if (r.sections.some(s => sim.sec[s].lockRoute >= 0 || sim.sec[s].blocked)) return false;
    if (!r.switches.every(({ sw, pos }) => sim.sw[sw].pos === pos && !sim.sw[sw].failed)) return false;
    if (sim.trainList.some(t => t.nextSignal === r.start)) return false;
    const endSec = r.sections[r.sections.length - 1];
    if (r.switches.some(({ sw }) => topo.switches[sw].sections.includes(endSec))) return false;
    return topo.sections[endSec].links
      .some(link => topo.links[link].len >= 160 && topo.links[link].track !== 'DEP');
  })!;
}

/** Put a stopped train in a given section of `r`. */
function occupySection(sim: Sim, secId: number) {
  const topo = sim.topo;
  const sec = topo.sections[secId];
  const link = sec.links.find(id => topo.links[id].track !== 'DEP')!;
  const dir = topo.links[link].normalDir || 1;
  const off = Math.min(10, topo.links[link].len / 2);
  const tr = newTrain(sim, null, link, off, dir, [{ link, dir }], 'TEST');
  computeOccupancy(sim);
  expect(sim.sec[sec.id].trainOcc).toBe(true);
  return tr;
}

/** Put a stopped train in the last section of `r`, as a car already waiting in that siding. */
function occupyEnd(sim: Sim, r: ReturnType<typeof settableRouteToSiding>) {
  return occupySection(sim, r.sections[r.sections.length - 1]);
}

describe('taking back an unused manual route', () => {
  it('cancels a manual route that no train has entered over a car already standing in the siding', () => {
    const sim = quiet();
    const r = settableRouteToSiding(sim);
    occupyEnd(sim, r);

    expect(sim.command({ c: 'setRoute', route: r.id }).ok).toBe(true);
    const ar = sim.routes.get(r.id)!;
    expect(ar.manual).toBe(true);
    expect(ar.fleeting).toBe(false);
    expect(ar.entered).toBe(false);

    const cancel = sim.command({ c: 'cancelRoute', signal: r.start });
    expect(cancel.ok).toBe(true);
    expect(sim.routes.has(r.id)).toBe(false);
    expect(sim.sec[r.sections[r.sections.length - 1]].lockRoute).toBe(-1);
  });

  it('keeps the occupancy protection once a train has entered the route', () => {
    const sim = quiet();
    const r = settableRouteToSiding(sim);
    const tr = occupyEnd(sim, r);

    expect(sim.command({ c: 'setRoute', route: r.id }).ok).toBe(true);
    signalPassed(sim, tr.id, r.start);
    expect(sim.routes.get(r.id)!.entered).toBe(true);

    const cancel = sim.command({ c: 'cancelRoute', signal: r.start });
    expect(cancel.ok).toBe(false);
    expect(cancel.msg).toContain('内有车占用');
    expect(sim.routes.has(r.id)).toBe(true);
  });

  it('keeps the protection while a body on the route is still moving', () => {
    const sim = quiet();
    const r = settableRouteToSiding(sim);
    const tr = occupyEnd(sim, r);
    tr.v = 1;

    expect(sim.command({ c: 'setRoute', route: r.id }).ok).toBe(true);
    const cancel = sim.command({ c: 'cancelRoute', signal: r.start });
    expect(cancel.ok).toBe(false);
    expect(sim.routes.has(r.id)).toBe(true);
  });

  it('keeps the protection on a fleeting route with a stopped train inside (and preserves fleeting on refusal)', () => {
    const sim = quiet();
    const r = settableRouteToSiding(sim);
    const tr = occupyEnd(sim, r);

    expect(trySetRoute(sim, r.id, { fleeting: true }).ok).toBe(true);
    signalPassed(sim, tr.id, r.start);
    expect(sim.routes.get(r.id)!.fleeting).toBe(true);
    expect(sim.routes.get(r.id)!.entered).toBe(false);

    const cancel = sim.command({ c: 'cancelRoute', signal: r.start });
    expect(cancel.ok).toBe(false);
    expect(sim.routes.has(r.id)).toBe(true);
    expect(sim.routes.get(r.id)!.fleeting).toBe(true);
  });

  it('keeps the protection on a defleeted automatic route with a stopped train inside', () => {
    const sim = quiet();
    const r = settableRouteToSiding(sim);
    occupyEnd(sim, r);

    expect(trySetRoute(sim, r.id, { fleeting: true }).ok).toBe(true);
    const ar = sim.routes.get(r.id)!;
    ar.fleeting = false;
    ar.defleeted = true;

    const cancel = sim.command({ c: 'cancelRoute', signal: r.start });
    expect(cancel.ok).toBe(false);
    expect(sim.routes.has(r.id)).toBe(true);
  });

  it('keeps the protection on an ARS-set route even when cancelled by dispatcher', () => {
    const sim = quiet();
    const r = settableRouteToSiding(sim);
    occupyEnd(sim, r);

    expect(trySetRoute(sim, r.id, { fleeting: false }).ok).toBe(true);
    expect(sim.routes.get(r.id)!.manual).toBe(false);

    const cancel = sim.command({ c: 'cancelRoute', signal: r.start });
    expect(cancel.ok).toBe(false);
    expect(sim.routes.has(r.id)).toBe(true);
  });

  it('keeps the protection when a stopped train stands on a switch section of the manual route', () => {
    const sim = quiet();
    const r = sim.topo.routes.find(cand => {
      if (sim.sig[cand.start].route >= 0 || cand.switches.length === 0) return false;
      if (cand.sections.some(s => sim.sec[s].lockRoute >= 0 || sim.sec[s].blocked)) return false;
      if (!cand.switches.every(({ sw, pos }) => sim.sw[sw].pos === pos && !sim.sw[sw].failed)) return false;
      return cand.switches.some(({ sw }) => sim.topo.switches[sw].sections.some(s => cand.sections.includes(s)));
    })!;
    const swSec = r.switches.flatMap(({ sw }) => sim.topo.switches[sw].sections).find(s => r.sections.includes(s))!;
    occupySection(sim, swSec);

    expect(sim.command({ c: 'setRoute', route: r.id }).ok).toBe(true);
    const cancel = sim.command({ c: 'cancelRoute', signal: r.start });
    expect(cancel.ok).toBe(false);
    expect(sim.routes.has(r.id)).toBe(true);
  });
});
