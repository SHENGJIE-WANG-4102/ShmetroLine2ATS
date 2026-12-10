import type { DoorbankData } from '../../types';

/** 10 号线开关门声：切片由实测录音筛出（work/line10/audio/door.json）；未筛出前门动作按
 * index.ts 的物理预算走，不伪造录音窗口。 */
export const DOOR_TAKES: DoorbankData['DOOR_TAKES'] = [];
export const DOOR_BANK: DoorbankData['DOOR_BANK'] = [];
