import type { SimulationExtras } from '../../simulationExtras';

/** 性能数据依任务明确授权逐项同2号线8A：同为8A且运行80km/h，均为【假设】，不是14A01实测；
 * 加减速、冲击率、软起停自 D249 起改用 14A01 实测（见 performance 内注释）。
 * 只承用性能数值；不承用该线录音校准、区间时分或运行等级结果。 */
export const LINE14_PHYSICS: SimulationExtras['physics'] = {
  performance: {
    // D249 实测（2026-12-01 桂桥路一带 5 段加速度计，reference/line14/Measured_Data/Train_Performance）：
    // 起步约 0.8 s 到 0.45，保持到约 3 km/h 再升到平台 0.82–0.89（均值 0.83）；常用制动平台 0.57–0.63，
    // 建立 0.1–0.3 m/s³，全程平均（速度/时间）0.51–0.55；停车前约 5 km/h 降到约 0.25 走最后约 3.4 s。
    // jerk 同时管牵引和制动，取起步实测 0.4（取制动的 0.25 会让 RM 冲过 25 km/h 限速）。
    aMax: 1.0, atoAccelMax: .83, atoSpeedHysteresis: 3 / 3.6, atoNeutralS: .5,
    atoBrakeRampFraction: .1, jerk: .4, bService: 1.0, bPlan: .52,
    atoSoftStart: { speed: 3 / 3.6, accel: .45 }, atoSoftStop: { releaseS: 4 },
    bEbGuaranteed: .95, bPermit: .8, bEb: 1.25,
    vMax: 80 / 3.6, // TCMS实拍线路限速80；其余速度/性能同2号线【假设】
    vRM: 25 / 3.6, vCouple: 3 / 3.6, atoMargin: 3 / 3.6,
    atoFastMargin: .25, atpTolerance: 5 / 3.6, resist: .03,
  },
  // 同2号线：缺14A01牵引曲线，8A归一化牵引包络占位【假设】。
  traction: [[0, 1], [40 / 3.6, 1], [50 / 3.6, 420 / 560], [80 / 3.6, 180 / 560]],
  levelBands: {
    1: { band: 0, lower: 0 }, 2: { band: 5 / 3.6, lower: 0 },
    3: { band: 10 / 3.6, lower: 6.5 / 3.6 }, 4: { band: 10 / 3.6, lower: 9.5 / 3.6 },
  },
};
/** 【假设】整备质量/能耗缺实测，按8A通用能量模型显式给值；用于能耗展示，不校正时刻。 */
export const LINE14_ENERGY: SimulationExtras['energy'] = {
  mass: 290e3, passengerMass: 60, tractionEfficiency: .85, regenEfficiency: .8, sectionLength: 2500, levelLate: 20,
};
