import { clipDuration } from '../../audioUtils';
import type { SoundbankData, SoundClip } from '../../types';
import { DOOR_BANK } from './doorbank';

/** 用户提供的 2026-12-08 车内录音（15 号线 150451，铜川路→上海南站）剪出的走行/停站环境声。
 * 原件和成片都不随仓库分发（public/sounds/line15/ 未入库）；缺文件时播放器静默。
 * 片段避开报站人声与门铃，range 为原件秒数；录音未逐站对齐，所在站不填。
 * 切片：1380–1394 秒为桂林公园—上海南站高速段，350–362 秒为大渡河路停站稳环境。 */
export const SOUNDBANK_DIRECTORY = 'sounds/line15';
export const SOURCE_GAIN_REFERENCES: SoundbankData['SOURCE_GAIN_REFERENCES'] = [];
const RIDE = 'ride-20261208-150451';
export const SOUND_BANK: SoundClip[] = [
  { id: 'onboard-rolling', file: 'onboard-rolling.mp3', kind: 'interior-rolling', station: '', direction: 'shared', side: 'shared',
    source: RIDE, range: [1380, 1394], loopCrossfadeS: 1, both: false, confidence: 'medium' },
  { id: 'onboard-idle', file: 'onboard-idle.mp3', kind: 'interior-idle', station: '', direction: 'shared', side: 'shared',
    source: RIDE, range: [350, 362], loopCrossfadeS: 1, both: false, confidence: 'medium' },
  ...DOOR_BANK,
];
export { clipDuration };
