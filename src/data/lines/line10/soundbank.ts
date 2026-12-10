import type { SoundbankData } from '../../types';
import { clipDuration } from '../../audioUtils';

/** 10 号线走行/站内环境声：切片由 12-04、12-09 实测录音筛出（work/line10/audio/manifest.json）。
 * 没有实测来源的条目留空，不伪造。 */
export const SOUNDBANK_DIRECTORY = 'sounds/line10';
export const SOURCE_GAIN_REFERENCES: SoundbankData['SOURCE_GAIN_REFERENCES'] = [];
export const SOUND_BANK: SoundbankData['SOUND_BANK'] = [];
export { clipDuration };
