import { describe, expect, it } from 'vitest';
import { Sim } from '../src/sim/engine';
import { preparePlan, possessionIssues } from '../src/sim/planning';

// D260: a planned night possession is requested only once its sections are clear, so an
// added late service through it postpones the work (施工顺延) instead of being infeasible.
describe('added service through a planned possession', () => {
  const make = () => new Sim({ dayType: 'weekday', dateLabel: 'possession-postpone', startTime: 23 * 3600, seed: 3 });
  const overlay = { c: 'overlay', id: 'hongqiao', from: 24 * 3600, to: 25.5 * 3600, headway: 900 } as const;

  it('postpones a planned possession and keeps the plan feasible', () => {
    const sim = make();
    expect(sim.possessions.some(p => p.state === 'planned' && p.from < 25.5 * 3600)).toBe(true);
    const preview = preparePlan(sim, overlay);
    expect(preview.ok, preview.msg).toBe(true);
    const own = possessionIssues(sim, preview.plan);
    expect(own.filter(i => i.severity === 'error')).toEqual([]);
    expect(own.some(i => i.severity === 'warn' && i.text.startsWith('施工顺延'))).toBe(true);
    // the warning names a start no earlier than the work's own
    for (const issue of own) expect(issue.t).toBeGreaterThanOrEqual(Math.min(...sim.possessions.map(p => p.from)));
  });

  it('still rejects a run through a possession already granted', () => {
    const sim = make();
    const preview = preparePlan(sim, overlay);
    const crossed = sim.possessions.filter(p => possessionIssues(sim, preview.plan).some(i => i.text.includes(p.name)));
    expect(crossed.length).toBeGreaterThan(0);
    for (const p of crossed) p.state = 'active';
    expect(possessionIssues(sim, preview.plan).some(i => i.severity === 'error')).toBe(true);
  });
});
