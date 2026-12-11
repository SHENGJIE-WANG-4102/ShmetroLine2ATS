import type { SoundbankData, SoundClip } from '../../types';
import { clipDuration } from '../../audioUtils';
import { DOOR_BANK } from './doorbank';

/** 10 号线车内走行/停站环境声：12-04、12-09 两趟实测录音筛出（work/line10/audio/manifest.json）。
 * 12-09 夜间交通大学起往基隆路，车厢安静，作主用；12-04 作备用。range 为原件秒数；
 * 录音没有逐站对齐，所在站不填。录音和成片都不入库（public/sounds/line10/，已忽略），
 * 缺文件时播放器静默。开关门片段在 DOOR_BANK。 */
export const SOUNDBANK_DIRECTORY = 'sounds/line10';
export const SOURCE_GAIN_REFERENCES: SoundbankData['SOURCE_GAIN_REFERENCES'] = [];
const RIDE = 'ride-20261209-l10';
export const SOUND_BANK: SoundClip[] = [
  { id: 'rolling-loop', file: 'rolling-loop.mp3', kind: 'interior-rolling', station: '', direction: 'shared', side: 'shared',
    source: RIDE, range: [347.8, 357.8], loopCrossfadeS: 1, both: false, confidence: 'high' },
  { id: 'rolling-loop-alt', file: 'rolling-loop-alt.mp3', kind: 'interior-rolling', station: '', direction: 'shared', side: 'shared',
    source: RIDE, range: [1037.8, 1047.8], loopCrossfadeS: 1, both: false, confidence: 'medium' },
  { id: 'rolling-1204', file: 'rolling-1204.mp3', kind: 'interior-rolling', station: '', direction: 'shared', side: 'shared',
    source: 'ride-20261204-l10', range: [364.4, 374.4], loopCrossfadeS: 1, both: false, confidence: 'medium' },
  { id: 'idle', file: 'idle.mp3', kind: 'interior-idle', station: '', direction: 'shared', side: 'shared',
    source: RIDE, range: [863.3, 866.3], loopCrossfadeS: 1, both: false, confidence: 'high' },
  { id: 'idle-alt', file: 'idle-alt.mp3', kind: 'interior-idle', station: '', direction: 'shared', side: 'shared',
    source: RIDE, range: [563.3, 566.3], loopCrossfadeS: 1, both: false, confidence: 'high' },
  ...DOOR_BANK,
];
export { clipDuration };
