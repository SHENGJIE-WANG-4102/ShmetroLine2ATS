/** Independent streams: drawing a daily setting never consumes Sim.rng(). */
export function dayRandom(seed: number, stream: number) {
  let state = (seed ^ stream) >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
}
/** Draws that belong to the day rather than to the session (ridership, the
 * vehicle order, possessions, connections, UTO takeover sample): D248. */
export const daySeed = (config: { seed: number; historySeed?: number }): number => config.historySeed ?? config.seed;

/** Fixed per date and day type, so every launch of that day shares its warm-up (D248). */
export function historySeedOf(date: string, dayType: string): number {
  let h = 2166136261;
  for (const ch of `${date}|${dayType}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}
export const OPERATING_DAY = { from: 4 * 3600, to: 27.75 * 3600 };
