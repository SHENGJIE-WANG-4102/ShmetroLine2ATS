import type { LineData } from '../../types';
import { emptyAudio } from '../../emptyAudio';
import { LINE10_CORE } from './line10';
import { LINE10_FIRST_LAST } from './firstlast';
import { LINE10_SIMULATION } from './simulation';
import { LINE10_UI } from './ui';
import * as soundbank from './soundbank';
import * as doorbank from './doorbank';

// 门动作物理时间：12-04/12-09 录音实测（work/line10/audio/door.json）；未见门动作时按同型 6A 自动门预算。
const silentAudio = emptyAudio(LINE10_CORE.STATIONS, { openingS: 3, warningToMotionS: 3, motionToLockedS: 2.5 });

export const LINE_10: LineData = {
  id: '10',
  branding: { title: '上海轨道交通10号线', shortName: '10号线', color: LINE10_CORE.LINE_INFO.colorCss, badgeUrl: '', logoText: '10' },
  // 用户决定（2026-12-11）：GoA4 UTO，常态 FAM；UTO = FAM，不拆两档。
  unattended: { doorClose: true, turnback: true, wakeSleep: true, depotMoves: true },
  dto: true,
  lineAtoFallback: true, // 用户决定：全线/单车 ATO 后备
  // 上海 10 号线现役点式/联锁后备细则未查到，本轮不新做点式后备、不借用 2 号线 TBTC；
  // 失联/ZC 故障按 onLoss restrictedManual 降级 RM（用户决定）。
  signalling: { primary: 'CBTC', fallback: [], onLoss: 'restrictedManual', wayside: 'lit' },
  automation: 'UTO',
  core: LINE10_CORE,
  firstLast: LINE10_FIRST_LAST,
  lastTrains: { OTHER_LAST_TRAINS: [] },
  audio: { ...silentAudio, soundbank, doorbank: { ...silentAudio.doorbank, ...doorbank } },
  simulation: LINE10_SIMULATION,
  ui: LINE10_UI,
};
