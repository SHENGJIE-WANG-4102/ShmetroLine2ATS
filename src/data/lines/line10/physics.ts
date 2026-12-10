import type { SimulationExtras } from '../../simulationExtras';

/** 10号线 10A01/10A02 共用 6A 性能模型（【假设】两型车同一牵引制动包络，缺逐型实测区分）。
 * 数据来自 12-04（天潼路—四平路 4 区间）与 12-09（交通大学—江湾体育场 14 区间）两趟 IMU：
 * 起步平台 1.0–1.1 m/s²、常用制动平台 0.57–0.61、开始制动约 40 km/h、停车前约 1 s 松到停稳；
 * 详见 work/line10/perf.md 与 reference/line10/Measured_Data/Train_Performance/README.md。
 * 线路最高 80 km/h（signalling-ops），车辆设计 90/100 km/h 不作为运营限速。 */
export const LINE10_PHYSICS: SimulationExtras['physics'] = {
  performance: {
    aMax: 1.2,
    atoAccelMax: 1.05, // 18 段起步平台 1.057（sd 0.037，0.971–1.129）
    atoSpeedHysteresis: 3 / 3.6,
    atoNeutralS: .5,
    atoBrakeRampFraction: .1,
    atoStopSnap: { speed: .03, distance: .03, margin: .01 },
    atoSoftStart: { speed: 4 / 3.6, accel: .6 },
    atoSoftStop: { releaseS: 1.7 }, // 最后 1 m/s 用时 1.79 s（IQR 1.65–1.92）
    jerk: .6, // 牵引建立实测 0.86、制动建立 0.38，单字段折中
    bService: 1.0,
    bPlan: .57, // 整段平均 0.571，平台 0.611
    bEbGuaranteed: .95,
    bPermit: .8,
    bEb: 1.25,
    vMax: 80 / 3.6,
    vRM: 25 / 3.6,
    vCouple: 3 / 3.6,
    atoMargin: 3 / 3.6,
    atoFastMargin: .25,
    atpTolerance: 5 / 3.6,
    resist: .03,
    resistV2: .00012,
  },
  // 【假设】缺 10A01 牵引曲线，沿用 6A 归一化包络占位（40 km/h 以内满牵引）。
  traction: [[0, 1], [40 / 3.6, 1], [50 / 3.6, 420 / 560], [80 / 3.6, 180 / 560]],
  levelBands: {
    1: { band: 0, lower: 0 }, 2: { band: 5 / 3.6, lower: 0 },
    3: { band: 10 / 3.6, lower: 6.5 / 3.6 }, 4: { band: 10 / 3.6, lower: 9.5 / 3.6 },
  },
};

/** 【假设】6A 整备质量/能耗缺实测，按 6A 通用值给；用于能耗展示，不校正时刻。 */
export const LINE10_ENERGY: SimulationExtras['energy'] = {
  mass: 220e3, passengerMass: 60, tractionEfficiency: .85, regenEfficiency: .8, sectionLength: 2500, levelLate: 20,
};
