import type { SimulationExtras } from '../../simulationExtras';

/** 15A01 6A 动力学：依据 2026-12-08 150451 列车 200 Hz IMU 实测
 * （reference/line15/Measured_Data/Train_Performance/README.md、accel.csv、intervals.csv、stops.csv）。
 * 起步 0.97–1.12 m/s²、平台牵引约 1.0；常用制动平台 0.61–0.74、计划用 0.60 留余量；
 * 停车前约 3 km/h 松闸、ATO 软停 4 秒；停站 25–52 秒，图定停站见 STATIONS。
 * 其余速度/阻力/等级带宽缺 15A01 逐项资料，按 6A 全自动线通用值【假设】。 */
export const LINE15_PHYSICS: SimulationExtras['physics'] = {
  performance: {
    aMax: 1.1, atoAccelMax: 1.0, atoSpeedHysteresis: 3 / 3.6, atoNeutralS: .5,
    atoBrakeRampFraction: .1, jerk: .4, bService: .9, bPlan: .60,
    atoSoftStart: { speed: 3 / 3.6, accel: .45 }, atoSoftStop: { releaseS: 4 },
    bEbGuaranteed: .95, bPermit: .8, bEb: 1.25,
    vMax: 80 / 3.6, // 官方线路最高 80 km/h
    vRM: 25 / 3.6, vCouple: 3 / 3.6, atoMargin: 3 / 3.6,
    atoFastMargin: .25, atpTolerance: 5 / 3.6, resist: .03,
  },
  // 【假设】缺 15A01 牵引特性曲线；6A 归一化包络按 40 km/h 恒牵引、50 km/h 后降功率、80 km/h 留 30% 占位。
  traction: [[0, 1], [40 / 3.6, 1], [50 / 3.6, .7], [80 / 3.6, .3]],
  levelBands: {
    1: { band: 0, lower: 0 }, 2: { band: 5 / 3.6, lower: 0 },
    3: { band: 10 / 3.6, lower: 6.5 / 3.6 }, 4: { band: 10 / 3.6, lower: 9.5 / 3.6 },
  },
};
/** 【假设】整备质量/能耗缺 15A01 实测，按 6A 通用能量模型显式给值；用于能耗展示，不校正时刻。 */
export const LINE15_ENERGY: SimulationExtras['energy'] = {
  mass: 220e3, passengerMass: 60, tractionEfficiency: .85, regenEfficiency: .8, sectionLength: 2500, levelLate: 20,
};
