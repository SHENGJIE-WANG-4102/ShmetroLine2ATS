import type { ClockBand } from '../../simulation';

type SectionRun = readonly [fromId: string, toId: string, level: 1 | 2 | 3 | 4, allowanceS: number];
type SectionRunBand = { from: string; to: string; bands: (ClockBand & { allowanceS: number })[] };

/** D171：11-02录音中正式纳入的23个中/高置信站对（DN19、UP4）。
 * 等级比较现有四档物理时分；余量按0.5s粒度，非负。
 * 旧统一22.5s是无区间实测时的prior，未见明确偏慢的段继续保留。
 * YDD→HTS即使零余量仍有约15.9s残差，保留报告，不改物理下界。
 * D173：软起步/软停车使每段最短走行增加2.6～4.1 s。实测拟合段的余量逐段减去该段增量
 * （最低0），保持与录音的拟合；旧22.5 s prior 改为统一默认18.7 s。
 * D249：按 12-01 加速度计实测改加速度、冲击率和软起停后最短走行每段少 2.6～3.2 s；各段余量逐段加回该段差值，
 * 默认 18.7→21.6 s（平均差 2.91 s），图上区间时分不变（仍拟合录音）。
 */
const MEASURED: SectionRun[] = [
  ['PXL', 'GJH', 1, 7.4],
  ['GJH', 'HQZ', 1, 6.5],
  ['HQ2', 'SHR', 3, 21.9],
  ['SHR', 'BXJ', 1, 21.6],
  ['WNL', 'LSG', 1, 21.6],
  ['LSG', 'ZSG', 2, 21.7],
  ['ZSG', 'JSL', 2, 21.6],
  ['JSL', 'JAS', 1, 15.0],
  ['RMG', 'NJD', 1, 21.6],
  ['LJZ', 'PDN', 1, 8.5],
  ['PDN', 'SJD', 1, 14.0],
  ['SJD', 'KJG', 2, 21.6],
  ['ZJG', 'JKL', 1, 13.6],
  ['TZ', 'CXZ', 3, 21.8],
  ['HXD', 'CS', 3, 21.5],
  ['CS', 'LKL', 3, 21.4],
  ['LKL', 'YDD', 1, 18.7],
  ['YDD', 'HTS', 1, 3.0],
  ['HTS', 'PDA', 1, 2.9],
  ['NJD', 'RMG', 1, 21.6],
  ['JAS', 'JSL', 1, 21.6],
  ['HQZ', 'GJH', 3, 21.2],
  ['GJH', 'PXL', 2, 21.4],
];

/** 【假设】其余37段只有弱证据或缺测：在工作日整程约100min约束下
 * 采用现有一级，余量用统一默认（D249起21.6s），不把缺测写成零余量或实测。
 * CXZ→HXD的明确拒绝候选仍属缺测，不重新纳入正式区间指标。
 */
const ASSUMED: SectionRun[] = [
  ['HQZ', 'HQ2', 1, 21.5],
  ['BXJ', 'WNL', 1, 21.7],
  ['JAS', 'NJX', 1, 21.6],
  ['NJX', 'RMG', 1, 21.8],
  ['NJD', 'LJZ', 1, 21.5],
  ['KJG', 'SJG', 1, 21.6],
  ['SJG', 'LYL', 1, 21.6],
  ['LYL', 'ZJG', 1, 21.6],
  ['JKL', 'GLL', 1, 21.8],
  ['GLL', 'TZ', 1, 21.7],
  ['CXZ', 'HXD', 1, 21.6],
  ['PDA', 'HTS', 1, 21.6],
  ['HTS', 'YDD', 1, 21.3],
  ['YDD', 'LKL', 1, 21.4],
  ['LKL', 'CS', 1, 21.6],
  ['CS', 'HXD', 1, 21.8],
  ['HXD', 'CXZ', 1, 21.6],
  ['CXZ', 'TZ', 1, 21.6],
  ['TZ', 'GLL', 1, 21.7],
  ['GLL', 'JKL', 1, 21.8],
  ['JKL', 'ZJG', 1, 21.6],
  ['ZJG', 'LYL', 1, 21.6],
  ['LYL', 'SJG', 1, 21.6],
  ['SJG', 'KJG', 1, 21.6],
  ['KJG', 'SJD', 1, 21.6],
  ['SJD', 'PDN', 1, 21.6],
  ['PDN', 'LJZ', 1, 21.7],
  ['LJZ', 'NJD', 1, 21.5],
  ['RMG', 'NJX', 1, 21.8],
  ['NJX', 'JAS', 1, 21.6],
  ['JSL', 'ZSG', 1, 21.5],
  ['ZSG', 'LSG', 1, 21.6],
  ['LSG', 'WNL', 1, 21.6],
  ['WNL', 'BXJ', 1, 21.7],
  ['BXJ', 'SHR', 1, 21.6],
  ['SHR', 'HQ2', 1, 21.7],
  ['HQ2', 'HQZ', 1, 21.4],
];

/** 两日型引用同一数组；仅平峰11–16覆盖，首末班和高峰沿既有档位/余量。 */
export const OFFPEAK_SECTION_RUN_BANDS: SectionRunBand[] = [...MEASURED, ...ASSUMED]
  .map(([from, to, value, allowanceS]) => ({ from, to,
    bands: [{ from: 11 * 3600, to: 16 * 3600, value, allowanceS }] }));
