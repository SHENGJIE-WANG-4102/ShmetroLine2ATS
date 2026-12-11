import { LINE } from '../data/current';
const MODE_LABELS: Record<NonNullable<typeof LINE.ui.dmiStyle>, Record<string, string>> = {
  // 2 号线 Casco DMI（用户 2026-12-05）：司机值守的 ATO 显示 ATO，CM 显示 ATPM
  navyDial: { AM: 'ATO', CM: 'ATPM' }, statusGrid: { DTO: 'FAM', AM: 'ATO', CM: 'ATPM', RM: 'RM' },
  // 11 号线实拍（2026-10-14）正常运营显示「模式 ATO」；手动模式字样未见【假设】
  tealPanel: { DTO: 'ATO', AM: 'ATO' },
  // 10 号线实拍 Alstom DMI（用户 2026-12-11）：FAM 态显示 FAM，ATO 显示 ATO，ATPM 显示 CM
  alstomBlue: { DTO: 'FAM', AM: 'ATO', CM: 'CM', RM: 'RM' },
  // 15 号线卡斯柯 DMI 实拍（2026-12-10）：降级链记为 FAM → ATO → ATPM → RM
  cascoGrey: { DTO: 'FAM', AM: 'ATO', CM: 'ATPM', RM: 'RM' },
};
export function formatDrivingMode(mode: string): string {
  return MODE_LABELS[LINE.ui.dmiStyle ?? 'navyDial'][mode] ?? mode;
}
