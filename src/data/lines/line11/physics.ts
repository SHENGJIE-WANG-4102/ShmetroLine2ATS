import type { SimulationExtras } from '../../simulationExtras';

/** 11号线 6A、最高运营速度 100 km/h（L11-01/03）。
 * 牵引/制动用 2026-11-19 实测（D220）：起步 0–7 s 平均牵引 1.02–1.08 m/s²，满牵引维持到约 40–47 km/h
 * （通用牵引包络 40 km/h 以内满牵引，不改）；常用制动 -0.64～-0.73 m/s²，进站上坡会使实测偏小 0.1–0.2，
 * 取 bPlan 0.65（用户，2026-11-21）。其余通用性能参数独立写明，不跨线继承（L11-31）【假设】。 */
export const LINE11_PHYSICS: SimulationExtras['physics'] = {
  performance: {
    aMax: 1.0, atoAccelMax: 1.0, atoSpeedHysteresis: 3 / 3.6, atoNeutralS: .5,
    atoBrakeRampFraction: .1, jerk: .75, bService: 1.0, bPlan: .65,
    /** 用户（2026-11-15）：DMI 末端速度从 3 直接跳 0，和 2 号线 D173 同一毛病。照 2 号线：数值停稳阈值收小，
     * 进站制动最后约 5.5 s 线性松闸到 0。【假设】松闸时长沿用 2 号线（02A05 录音），没有 11 号线实测。 */
    atoStopSnap: { speed: .03, distance: .03, margin: .01 },
    atoSoftStop: { releaseS: 5.5 },
    bEbGuaranteed: .95, bPermit: .8, bEb: 1.25,
    vMax: 100 / 3.6,
    vRM: 25 / 3.6, vCouple: 3 / 3.6, atoMargin: 3 / 3.6,
    atoFastMargin: .25, atpTolerance: 5 / 3.6, resist: .03,
  },
  // 【假设】归一化牵引包络占位，40 km/h 以内满牵引
  traction: [[0, 1], [40 / 3.6, 1], [50 / 3.6, 420 / 560], [80 / 3.6, 180 / 560]],
  levelBands: {
    1: { band: 0, lower: 0 }, 2: { band: 5 / 3.6, lower: 0 },
    3: { band: 10 / 3.6, lower: 6.5 / 3.6 }, 4: { band: 10 / 3.6, lower: 9.5 / 3.6 },
  },
};
/** 【假设】6A 整备质量/能耗缺实测，按 6A 通用值给，用于能耗展示，不校正时刻。 */
export const LINE11_ENERGY: SimulationExtras['energy'] = {
  mass: 220e3, passengerMass: 60, tractionEfficiency: .85, regenEfficiency: .8, sectionLength: 2500, levelLate: 20,
};
