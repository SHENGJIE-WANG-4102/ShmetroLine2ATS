import type { SoundClip } from '../../types';

/** 15A01 自动门物理时间预算（秒），依据 2026-12-08 录音的大渡河路、梅岭北路、长风公园三次停站：
 * 停稳到开门约 2.6 秒；关门提示为约 3 kHz 脉冲群，提示开始到门动约 5.8 秒；门动到锁闭约 1.5 秒。
 * 实录片段只作音色，不改变上述物理预算【假设】。 */
export const DOOR_REFERENCE_TIMING = { openingS: 2.6, warningToMotionS: 5.8, motionToLockedS: 1.5 } as const;

/** 三段开门、三段关门，按站随机取（确定性）；所在站已对齐停站表，未逐条人工试听，置信度中。 */
export const DOOR_SELECTION = 'random' as const;
export const DOOR_TAKES = [
  { id: 'o1', station: '大渡河路', primary: false, open: [330.3, 334.0], confidence: 'medium' },
  { id: 'o2', station: '梅岭北路', primary: false, open: [215.9, 219.6], confidence: 'medium' },
  { id: 'o3', station: '长风公园', primary: false, open: [467.5, 471.0], confidence: 'medium' },
  { id: 'c1', station: '大渡河路', primary: false, warn: [366.0, 373.0], confidence: 'medium' },
  { id: 'c2', station: '梅岭北路', primary: false, warn: [225.0, 233.0], confidence: 'medium' },
  { id: 'c3', station: '长风公园', primary: false, warn: [483.5, 491.0], confidence: 'medium' },
] as const;

export const DOOR_BANK: readonly SoundClip[] = DOOR_TAKES.map(take => {
  const kind = 'open' in take ? 'door-motion-open' : 'door-warn-close';
  const id = `${kind}-${take.id}`;
  return {
    id, file: `${id}.mp3`, kind, station: take.station, direction: 'shared', side: 'shared',
    source: 'ride-20261208-150451', range: [...('open' in take ? take.open : take.warn)] as [number, number],
    confidence: take.confidence, both: false, fadeInS: .015, fadeOutS: .015,
  };
});
