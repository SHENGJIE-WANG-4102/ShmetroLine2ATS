import type { DoorbankData } from '../../types';

/** 10 号线开关门声：12-04、12-09 两趟实测录音筛出（work/line10/audio/door.json）。
 * 关门提示音 6.17 s（992.2 Hz 基频 + 2976.6 Hz 三次谐波方波脉冲，两段录音 18 次全检出）；
 * 提示音起点到门动 3.45 s（中低置信，4 次）、门动到锁闭 2.05 s（合计 5.5 s，与气压阶跃一致）；
 * 开门机械行程 1.7 s（3 次）。每个片段取自一处车站，站名未逐一对齐，不填。
 * 录音和成片都不入库（public/sounds/line10/）。 */
export const DOOR_REFERENCE_TIMING = { openingS: 1.7, warningToMotionS: 3.45, motionToLockedS: 2.05 } as const;
export const DOOR_SELECTION = 'random' as const;
const RIDE = 'ride-20261209-l10';
export const DOOR_TAKES = [
  // 同一站的完整关门：提示音起点 279.6 s，门动 282.75 s，锁闭冲击约 285.4 s
  { id: 'a', station: '', primary: true, warn: [279.6, 286.0], close: [282.75, 286.45], lockedAt: 285.4, confidence: 'high' },
  { id: 'b', station: '', primary: false, warn: [573.7, 580.1], close: [576.85, 580.55], lockedAt: 579.3, confidence: 'high' },
  // 开门没有提示音：密封破坏冲击到开门到位
  { id: 'o1', station: '', primary: false, open: [103.3, 106.3], confidence: 'high' },
  { id: 'o2', station: '', primary: false, open: [265.6, 268.6], confidence: 'high' },
] as const;
export const DOOR_BANK: DoorbankData['DOOR_BANK'] = [
  { id: 'door-warn-close-a', file: 'door-close-warn.mp3', kind: 'door-warn-close', station: '', direction: 'shared', side: 'shared', source: RIDE, range: [279.6, 286.0], both: false, confidence: 'high', fadeInS: .015, fadeOutS: .05 },
  { id: 'door-motion-close-a', file: 'door-close.mp3', kind: 'door-motion-close', station: '', direction: 'shared', side: 'shared', source: RIDE, range: [282.75, 286.45], both: false, confidence: 'high', fadeInS: .01, fadeOutS: .05 },
  { id: 'door-warn-close-b', file: 'door-close-warn-alt.mp3', kind: 'door-warn-close', station: '', direction: 'shared', side: 'shared', source: RIDE, range: [573.7, 580.1], both: false, confidence: 'high', fadeInS: .015, fadeOutS: .05 },
  { id: 'door-motion-close-b', file: 'door-close-alt.mp3', kind: 'door-motion-close', station: '', direction: 'shared', side: 'shared', source: RIDE, range: [576.85, 580.55], both: false, confidence: 'high', fadeInS: .01, fadeOutS: .05 },
  { id: 'door-motion-open-o1', file: 'door-open.mp3', kind: 'door-motion-open', station: '', direction: 'shared', side: 'shared', source: RIDE, range: [103.3, 106.3], both: false, confidence: 'high', fadeInS: .01, fadeOutS: .05 },
  { id: 'door-motion-open-o2', file: 'door-open-alt.mp3', kind: 'door-motion-open', station: '', direction: 'shared', side: 'shared', source: RIDE, range: [265.6, 268.6], both: false, confidence: 'high', fadeInS: .01, fadeOutS: .05 },
];
