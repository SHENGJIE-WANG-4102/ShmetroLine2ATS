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
 * D257：保速改为带宽内断电滑行，各档最短走行逐段变化；余量逐段扣回该段变化（最低0），
 * 图上区间时分不变。远东大道→海天三路、海天三路→浦东机场扣到0仍比录音慢（见D257）。
 */
const MEASURED: SectionRun[] = [
  ['PXL', 'GJH', 1, 6.2],
  ['GJH', 'HQZ', 1, 5.2],
  ['HQ2', 'SHR', 3, 22.4],
  ['SHR', 'BXJ', 1, 20.7],
  ['WNL', 'LSG', 1, 20.4],
  ['LSG', 'ZSG', 2, 22.3],
  ['ZSG', 'JSL', 2, 21.8],
  ['JSL', 'JAS', 1, 14.1],
  ['RMG', 'NJD', 1, 21.0],
  ['LJZ', 'PDN', 1, 7.0],
  ['PDN', 'SJD', 1, 13.6],
  ['SJD', 'KJG', 2, 22.1],
  ['ZJG', 'JKL', 1, 12.7],
  ['TZ', 'CXZ', 3, 23.6],
  ['HXD', 'CS', 3, 22.9],
  ['CS', 'LKL', 3, 23.3],
  ['LKL', 'YDD', 1, 13.2],
  ['YDD', 'HTS', 1, 0.0],
  ['HTS', 'PDA', 1, 0.0],
  ['NJD', 'RMG', 1, 21.2],
  ['JAS', 'JSL', 1, 20.5],
  ['HQZ', 'GJH', 3, 23.4],
  ['GJH', 'PXL', 2, 21.8],
];

/** 【假设】其余37段只有弱证据或缺测：在工作日整程约100min约束下
 * 采用现有一级，余量用统一默认（D257起19.2s），不把缺测写成零余量或实测。
 * CXZ→HXD的明确拒绝候选仍属缺测，不重新纳入正式区间指标。
 */
const ASSUMED: SectionRun[] = [
  ['HQZ', 'HQ2', 1, 21.0],
  ['BXJ', 'WNL', 1, 20.9],
  ['JAS', 'NJX', 1, 20.5],
  ['NJX', 'RMG', 1, 21.1],
  ['NJD', 'LJZ', 1, 19.3],
  ['KJG', 'SJG', 1, 20.6],
  ['SJG', 'LYL', 1, 20.5],
  ['LYL', 'ZJG', 1, 18.2],
  ['JKL', 'GLL', 1, 19.9],
  ['GLL', 'TZ', 1, 17.6],
  ['CXZ', 'HXD', 1, 19.7],
  ['PDA', 'HTS', 1, 12.9],
  ['HTS', 'YDD', 1, 5.8],
  ['YDD', 'LKL', 1, 17.4],
  ['LKL', 'CS', 1, 18.8],
  ['CS', 'HXD', 1, 18.8],
  ['HXD', 'CXZ', 1, 19.7],
  ['CXZ', 'TZ', 1, 20.4],
  ['TZ', 'GLL', 1, 17.6],
  ['GLL', 'JKL', 1, 19.9],
  ['JKL', 'ZJG', 1, 20.7],
  ['ZJG', 'LYL', 1, 18.3],
  ['LYL', 'SJG', 1, 21.0],
  ['SJG', 'KJG', 1, 20.6],
  ['KJG', 'SJD', 1, 20.6],
  ['SJD', 'PDN', 1, 21.1],
  ['PDN', 'LJZ', 1, 20.4],
  ['LJZ', 'NJD', 1, 19.6],
  ['RMG', 'NJX', 1, 20.9],
  ['NJX', 'JAS', 1, 20.5],
  ['JSL', 'ZSG', 1, 20.5],
  ['ZSG', 'LSG', 1, 20.0],
  ['LSG', 'WNL', 1, 20.4],
  ['WNL', 'BXJ', 1, 20.9],
  ['BXJ', 'SHR', 1, 20.7],
  ['SHR', 'HQ2', 1, 13.5],
  ['HQ2', 'HQZ', 1, 21.4],
];

/** 两日型引用同一数组；仅平峰11–16覆盖，首末班和高峰沿既有档位/余量。 */
export const OFFPEAK_SECTION_RUN_BANDS: SectionRunBand[] = [...MEASURED, ...ASSUMED]
  .map(([from, to, value, allowanceS]) => ({ from, to,
    bands: [{ from: 11 * 3600, to: 16 * 3600, value, allowanceS }] }));
