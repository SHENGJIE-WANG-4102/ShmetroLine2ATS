import { describe, expect, it } from 'vitest';
import { Sim } from '../src/sim/engine';
import { SEC } from '../src/sim/model';
import * as ci from '../src/sim/interlocking';
import { fixtureTrain } from './helpers/fixture-train';

// D246: the CBTC screen paints a locked route green only while it is on a train's way.
describe('route sections on a train\'s way (SEC.CLAIM)', () => {
  const sim = new Sim({ dayType: 'weekday', date: '2026-10-19', dateLabel: 'route-claim', startTime: 14400, seed: 105, noPossessions: true });
  const tr = fixtureTrain(sim)!;
  for (const other of [...sim.trainList]) if (other !== tr) sim.removeTrain(other);
  for (const rid of [...sim.routes.keys()]) ci.releaseRoute(sim, rid);
  const route = sim.topo.routes.find(r => r.name === 'X1201→X1205')!;
  const approach = sim.topo.nodes[sim.topo.links[route.steps[0].link].a].links.find(l => l !== route.steps[0].link)!;
  Object.assign(tr, { link: approach, off: 100, dir: 1, v: 0 });
  ci.computeOccupancy(sim);
  expect(ci.trySetRoute(sim, route.id, { fleeting: true }).ok).toBe(true);
  ci.updateInterlocking(sim);
  const ar = sim.routes.get(route.id)!;
  const claimed = () => route.sections.map(s => ci.routeSectionClaimed(sim, ar, s));

  it('an automatic route counts only ahead of the train bound to it', () => {
    ar.directionTrain = tr.id;
    expect(claimed().every(Boolean)).toBe(true);
    tr.dir = -1; // the same train now runs away from it: every section is behind
    expect(claimed().some(Boolean)).toBe(false);
    // reversed beyond the route: it lies ahead in chainage, but on the other heading
    const beyond = sim.topo.links[route.steps.at(-1)!.link];
    Object.assign(tr, { link: route.steps.at(-1)!.link, off: beyond.len - 1 });
    expect(claimed().some(Boolean)).toBe(false);
    Object.assign(tr, { link: approach, off: 100 });
    tr.dir = 1;
    ar.directionTrain = -1;
    expect(claimed().some(Boolean)).toBe(false);
  });

  it('a one-shot route belongs to its train throughout, and the snapshot carries the flag', () => {
    ar.fleeting = false;
    expect(claimed().every(Boolean)).toBe(true);
    const snap = sim.snapshot();
    expect(route.sections.every(s => (snap.sections[s] & (SEC.LOCK | SEC.CLAIM)) === (SEC.LOCK | SEC.CLAIM))).toBe(true);
  });
});
