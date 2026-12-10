import type { LineUiData } from '../../ui';

/** 10号线界面文案。DMI 按实拍 Alstom 风格（浅天蓝渐变底，alstomBlue），PIS 用 2 号线常规横屏
 * （用户决定 2026-12-11）。故障处置按本线 UTO/FAM + 随车人员接管写，只写仿真里真会发生的处置。 */
export const LINE10_UI: LineUiData = {
  dmiStyle: 'alstomBlue', pisStyle: 'landscape', dmiSpeedWarning: 'target',
  dmiAlarms: { speedWarning: '速度警告', emergencyBrake: '列车施加紧急制动' },
  documentTitle: '上海轨道交通10号线 ATS 中央监视',
  bootTitle: '上海轨道交通10号线 · ATS 中央监视',
  desktopTitle: '上海轨道交通10号线 ATS 模拟器',
  headerTitle: '上海轨道交通10号线列车自动监控系统',
  headerSubtitle: 'ATS · OCC 行车调度 · CBTC / UTO 全自动',
  lineNameEn: 'Line 10',
  pisColorCss: '#c6afd4',
  preferencePrefix: 'ats10',
  tripNumber: { prefix: '10', source: 'duty', digits: 3 },
  environmentTitle: '环境（10号线）',
  helpIntro: '虹桥火车站—基隆路主线、航中路—龙柏新村支线在龙溪路汇入（Y 形），37 座车站；CBTC GoA4 全自动（FAM）运营，随车人员可接管 ATO/ATPM/RM。',
  helpDmi: '跟踪列车可查看 DMI。表盘 0–120 km/h，显示实际、目标和最大速度；左侧为目标距离条，下部为车门/站台门状态与消息日志。FAM 态左下角显示 FAM，ATO 态显示 ATO，ATPM 态显示 CM，RM 态显示 RM。',
  helpScenarios: '暂无预设教员场景。可设置随机故障难度、手动注入故障和天气。',
  helpEnvironment: '国帆路—双江路出洞后，双江路、高桥西、高桥、港城路、基隆路为高架段，遇大风、暴雨按通用风雨限速；夜间高架段有施工封锁。',
  holidayNotice: { eve: '', day: '', returning: '', suffix: '。法定节假日按双休日图运行【假设】。' },
  stationNameLines: {
    '虹桥火车站': ['虹桥', '火车站'], '虹桥2号航站楼': ['虹桥2号', '航站楼'], '虹桥1号航站楼': ['虹桥1号', '航站楼'],
    '上海动物园': ['上海', '动物园'], '一大会址·新天地': ['一大会址·', '新天地'], '上海图书馆': ['上海', '图书馆'],
    '江湾体育场': ['江湾', '体育场'], '新江湾城': ['新江湾城', ''],
  },
  transferColors: {
    '1': 0xe3002b, '2': 0x8cc220, '3': 0xfcd600, '4': 0x461d84, '6': 0xd40068, '8': 0x0094d8,
    '11': 0x871c2b, '12': 0x007a61, '13': 0xe999c0, '14': 0x626020, '17': 0xbc796f, '18': 0xc4984f,
    '机场联络线': 0x00618b,
  },
  pisRouteBadges: {},
  faultProcedures: {
    trainUto: '后果：车载全自动功能故障，列车停稳后不能继续 FAM。处置：OCC 通知随车人员按顺序接管（报告、主控钥匙、FAM 开关、制动手柄、模式确认）；随车人员优先转 ATO，ATO 也不可用时转 ATPM。到下一终点站仍未恢复全自动的，终点退出服务。',
    trainAto: '后果：ATO 故障，FAM 列车停稳后降为 ATPM。处置：随车人员接管 ATPM 人工驾驶，按调度命令运行至终点；全自动功能恢复且列车停稳时，重新办理恢复 FAM。',
    trainComm: '后果：车地通信中断，CBTC 移动授权丢失，列车紧急制动停车。本线没有点式后备。处置：OCC 确认故障列车位置，随车人员停稳后按调度命令转 RM 限速运行至下一站或指定地点；通信恢复后停稳转回 CBTC。',
    zcFail: '后果：故障区域内 CBTC 列车失去移动授权，紧急制动停车，后续列车在区域外停车。处置：OCC 通知随车人员，按调度命令在故障区域转 RM 限速运行；ZC 修复重启后区域自动恢复 CBTC，列车停稳后转回。',
    psd: '后果：站台门故障，列车不能正常开关门。处置：OCC 通知车站隔离故障门单元并确认站台安全，列车按调度命令以人工开关门（MM）运行，必要时在本站清客。',
    door: '后果：车门故障，无法正常关闭锁紧。处置：OCC 通知随车人员隔离故障车门、确认车门锁闭；不能隔离时列车在最近车站清客后退出服务。',
    signal: '后果：信号机故障，相关进路不能自动开放。处置：OCC 确认进路空闲，命令列车凭调度命令越红灯或转 RM 运行。',
    switch: '后果：道岔故障，相关进路锁闭。处置：OCC 确认道岔位置并现场加锁；不能确认时封锁相关区段，调整交路。',
    axle: '后果：计轴区段故障，区段显示占用。处置：OCC 确认区段空闲后按引导办法放行，后续列车降级运行；恢复后解除。',
  },
  overviewWidth: 8200,
  overviewRows: [3, 4],
};
