import type { LineData } from '../../types';
import { emptyAudio } from '../../emptyAudio';
import { LINE15_CORE } from './line15';
import { LINE15_FIRST_LAST } from './firstlast';
import { OTHER_LAST_TRAINS } from './lasttrains';
import { LINE15_SIMULATION } from './simulation';
import { LINE15_UI } from './ui';
import * as soundbank from './soundbank';
import * as doorbank from './doorbank';

// 门动作时间：2026-12-08 实录三次停站，停稳到开门约 2.6 s；关门提示到门动约 5.8 s，门动到锁闭约 1.5 s。
const silentAudio = emptyAudio(LINE15_CORE.STATIONS, doorbank.DOOR_REFERENCE_TIMING);

export const LINE_15: LineData = {
  id: '15',
  branding: { title: '上海轨道交通15号线', shortName: '15号线', color: LINE15_CORE.LINE_INFO.colorCss, badgeUrl: '', logoText: '15' },
  unattended: { doorClose: true, turnback: true, wakeSleep: true, depotMoves: true },
  dto: true,
  lineAtoFallback: true,
  signalling: { primary: 'CBTC', fallback: [], onLoss: 'restrictedManual', wayside: 'lit' }, automation: 'UTO',
  core: LINE15_CORE, firstLast: LINE15_FIRST_LAST, lastTrains: { OTHER_LAST_TRAINS },
  audio: { ...silentAudio, soundbank, doorbank: { ...silentAudio.doorbank, ...doorbank } },
  simulation: LINE15_SIMULATION, ui: LINE15_UI,
};
