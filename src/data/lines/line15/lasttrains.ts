import type { OtherLastTrain } from '../../types';
export type { OtherLastTrain } from '../../types';

/**
 * Other lines' last trains at the Line 15 interchanges (换乘末班车).
 *
 * Source: the official per-station timetables of 2026-12-11 (m.shmetro.com fltime API),
 * normal weekdays. Line 15 has no Friday/Saturday extension, so the later weekend times of
 * other lines are not listed here; they cannot connect to a 22:30 last Line 15 train.
 *
 * Walking times between platforms are our own approximations【假设】: 3–4 min for a short
 * same-station transfer, 5 min for the railway-station interchanges 上海南站 / 上海西站.
 */
const T = (h: number, m: number) => (h < 4 ? h + 24 : h) * 3600 + m * 60;
const W = (min: number) => min * 60;

export const OTHER_LAST_TRAINS: OtherLastTrain[] = [
  // 上海南站：1 号线、3 号线
  { station: 'SHN', line: '1', toward: '富锦路', dep: T(22, 42), walk: W(4) },
  { station: 'SHN', line: '1', toward: '上海火车站', dep: T(22, 42), walk: W(4) },
  { station: 'SHN', line: '1', toward: '莘庄', dep: T(23, 24), walk: W(4) },
  { station: 'SHN', line: '3', toward: '江杨北路', dep: T(22, 35), walk: W(4) },
  // 娄山关路：2 号线
  { station: 'LSG', line: '2', toward: '蟠祥路·国家会计学院', dep: T(23, 44), walk: W(3) },
  { station: 'LSG', line: '2', toward: '浦东1号2号航站楼', dep: T(22, 19), walk: W(3) },
  { station: 'LSG', line: '2', toward: '广兰路', dep: T(23, 4), walk: W(3) },
  // 桂林公园：12 号线
  { station: 'GLP', line: '12', toward: '金海路', dep: T(22, 44), walk: W(4) },
  { station: 'GLP', line: '12', toward: '七莘路', dep: T(23, 33), walk: W(4) },
  // 桂林路：9 号线
  { station: 'GLL', line: '9', toward: '曹路', dep: T(23, 19), walk: W(4) },
  { station: 'GLL', line: '9', toward: '杨高中路', dep: T(23, 19), walk: W(4) },
  { station: 'GLL', line: '9', toward: '上海松江站', dep: T(23, 25), walk: W(4) },
  { station: 'GLL', line: '9', toward: '佘山', dep: T(23, 25), walk: W(4) },
  // 大渡河路：13 号线
  { station: 'DDH', line: '13', toward: '金运路', dep: T(23, 29), walk: W(4) },
  { station: 'DDH', line: '13', toward: '张江路', dep: T(22, 44), walk: W(4) },
  { station: 'DDH', line: '13', toward: '华鹏路', dep: T(22, 44), walk: W(4) },
  // 铜川路：14 号线
  { station: 'TCL', line: '14', toward: '封浜', dep: T(23, 21), walk: W(3) },
  { station: 'TCL', line: '14', toward: '桂桥路', dep: T(22, 45), walk: W(3) },
  // 上海西站：11 号线
  { station: 'SHX', line: '11', toward: '花桥', dep: T(22, 57), walk: W(5) },
  { station: 'SHX', line: '11', toward: '嘉定北', dep: T(23, 27), walk: W(5) },
  { station: 'SHX', line: '11', toward: '迪士尼', dep: T(22, 47), walk: W(5) },
  { station: 'SHX', line: '11', toward: '安亭', dep: T(23, 22), walk: W(5) },
  // 顾村公园：7 号线
  { station: 'GCP', line: '7', toward: '花木路', dep: T(22, 26), walk: W(3) },
  { station: 'GCP', line: '7', toward: '美兰湖', dep: T(23, 37), walk: W(3) },
];
