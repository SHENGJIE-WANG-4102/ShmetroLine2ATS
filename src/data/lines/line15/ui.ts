import type { LineUiData } from '../../ui';

/** 文案依据 15 号线 DMI/PIS 实拍及官方站名；线路色取全网配线 PDF 15 号线色块 RGB 188/168/134。 */
export const LINE15_UI: LineUiData = {
  documentTitle: '上海轨道交通15号线 ATS 中央监视',
  bootTitle: '上海轨道交通15号线 · ATS 中央监视',
  desktopTitle: '上海轨道交通15号线 ATS 模拟器',
  headerTitle: '上海轨道交通15号线列车自动监控系统',
  headerSubtitle: 'ATS · OCC 行车调度 · CBTC / FAM 全自动运行',
  lineNameEn: 'Line 15', pisColorCss: '#bca886', preferencePrefix: 'ats15',
  // Phase 2 接线切 'cascoGrey'：dmiCascoGrey.ts 已独立实现，待线路注册时扩展 src/data/ui.ts 的联合类型。
  dmiStyle: 'navyDial', pisStyle: 'landscape', dmiSpeedWarning: 'permitted',
  // 日志字样依据 2026-12-10 DMI 实拍。
  dmiAlarms: { speedWarning: '速度警告', emergencyBrake: '紧急制动' },
  tripNumber: { prefix: '15', source: 'duty', digits: 3 },
  environmentTitle: '环境（全地下正线）',
  faultProcedures: {
    trainComm: '后果：车地通信中断，CBTC 移动授权丢失，列车紧急制动。处置：随车人员停稳报告 OCC，获准后先关门，再按接管步骤转 RM 限速驾驶；通信与 CBTC 恢复后按恢复步骤申请 FAM。本线没有 TBTC 后备。',
    zcFail: '后果：故障区域 CBTC 授权不可用，列车受 ATP 防护停车。处置：随车人员报告 OCC，停稳后按接管步骤转 RM；修复并恢复 CBTC 后再申请 FAM。本线没有 TBTC 后备，不能切换 TBTC 代替处置。',
    trainUto: '后果：车载全自动功能不可用，CBTC 正常时由随车人员接管 ATO（ATO 也不可用时接管 ATPM）。处置：先关门锁紧，完成报 OCC、钥匙、FAM 开关归 0、手柄制动和模式确认；OCC 可远程复位，成功后按恢复步骤升回 FAM；从故障起经一次终点站折返、到下一终点站仍未恢复 FAM 的，退出运营。',
    psdLink: '后果：车门与站台门联动失效。处置：车站人员在 PSL 操作站台门并确认，列车保持 FAM；每次开关门等待车站完成确认，修复后恢复联动。',
    trainFail: '后果：列车故障停车。处置：随车人员报告 OCC 并进行车上处置；可恢复时等待恢复，不能恢复时按来电申请组织救援，避免后车进入故障列车占用区段。',
    traction: '后果：切除牵引单元后加速能力下降。处置：随车人员报告 OCC，按故障状态选择继续至终点退出服务、前方站清客回段或留待夜间检修；可自行恢复时等待车载复位。',
    door: '后果：车门无法关闭锁紧，列车不能发车。处置：随车人员处理并隔离故障车门；不能隔离时本站清客、锁闭车门回段或等候检修。放行仍须满足车门和站台门安全条件。',
    brake: '后果：制动不缓解，列车暂不能发车。处置：随车人员尝试恢复；恢复失败时按故障程度切除并限速、终点退出服务、前方站清客回段，或申请救援。',
    pecu: '后果：车内紧急对讲触发，随车人员向 OCC 报告。处置：按来电判断是否区间停车或进前方站处理，未应答时按既有紧急处置流程停车。',
  },
  helpIntro: '紫竹高新区—顾村公园，30 座车站，全地下，常态 FAM 全自动运行。监视列车、处置设备与客流故障，随车人员按 OCC 授权接管。',
  helpDmi: '跟踪列车可查看 DMI。表盘 0–120 km/h，显示实际速度、许可速度与车门/站台门状态；左上为当前级别与模式（CBTC FAM/ATO/ATP/RM），中右为可用最高级别与模式。FAM 正常运行时门控模式为自动，ATO 为半自动，CM/RM 为人工。随车人员接管须先关门，再完成报 OCC、插钥匙、模式开关归 0、手柄制动和模式确认；失联降级 RM。',
  helpScenarios: '暂无预设教员场景。可设置随机故障难度、手动注入故障和天气；UTO 车载故障由随车人员接管，可由 OCC 远程复位。',
  helpEnvironment: '正线全地下，外界风雨不直接改变隧道限速；隧道湿滑可全年随机触发进站冲标，由随车人员转 RM 按 5 km/h 退回对标。',
  holidayNotice: { eve: '', day: '', returning: '', suffix: '法定节假日按双休日图运行【假设】。' },
  stationNameLines: { '华东理工大学': ['华东理工', '大学'], '紫竹高新区': ['紫竹', '高新区'] },
  transferColors: { '1': 0xe3002b, '2': 0x8cc220, '3': 0xfcd600, '4': 0x461d84, '7': 0xed6f00, '9': 0x87caed, '11': 0x871c2b, '12': 0x007a60, '13': 0xe999c0, '14': 0x626020, '15': 0xbca886 },
  overviewWidth: 7600, // 【假设】ATS 概览画布尺寸，仅布局用途
  overviewRows: 3,
};
