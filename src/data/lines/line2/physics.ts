import type { SimulationExtras } from '../../simulationExtras';

const PERF: SimulationExtras['physics']['performance'] = {
  /** max traction acceleration at low speed (m/s²) */
  aMax: 1.0,
  /** D249 实测（2026-12-01 02A05 加速度计 7 段）：起步平台 0.90–0.97，均值 0.93。
   * 取代 D135 由 02113 录音低速拟合的 0.85。 */
  atoAccelMax: 0.93,
  /** 【假设】Comfort thresholds, pending comparison with the measured coast. */
  atoSpeedHysteresis: 3 / 3.6,
  atoNeutralS: .5,
  /** D171【假设】渐松末段；沿用同一对称jerk曲线，平均bPlan和制动距离不变。
   * 不再在0.35m/s直接抹去末段：以更小的数值收敛阈值完成真实低速走行。 */
  atoBrakeRampFraction: .25,
  atoStopSnap: { speed: .03, distance: .03, margin: .01 },
  /** D249 实测：起步约 0.5 s 内到 0.6，约 3 s（约 8 km/h）升到平台。0～8 km/h 内由 0.6 线性升到 atoAccelMax。 */
  atoSoftStart: { speed: 8 / 3.6, accel: .6 },
  /** D249 实测（录音证实）：制动一直保持约 0.8 到约 3 km/h，电制动退出，最后约 1 s 内松下来停稳。
   * 取代 D173 的 5.5 s（11-02 录音末段制动声推的，中低置信）；用户 2026-12-01：尽可能拟合实测曲线。
   * 取 bPlan/jerk = 1.25 s：再短，松闸冲击率就超过 jerk（实测松闸其实约 0.9 m/s³，是电制动退出，不受控）。 */
  atoSoftStop: { releaseS: 1.25 },
  /** longitudinal jerk limit in traction and service braking; not under EB (m/s³, GB/T 7928 6.13).
   * D249 实测：起步 0.25–0.6，制动建立 0.5–0.67。 */
  jerk: 0.6,
  /** max service brake (m/s²) */
  bService: 1.0,
  /** braking rate used by ATO planning (comfort) */
  bPlan: 0.75,
  /** guaranteed emergency brake used by ATP curves */
  bEbGuaranteed: 0.95,
  /** the permitted-speed curve shown to the driver (overspeed warning): below
   *  the EB intervention curve so that a driver following it with the service
   *  brake has room before the EB 【假设】 */
  bPermit: 0.8,
  /** actual emergency brake */
  bEb: 1.25,
  /** line / train ceiling: 02A05 design speed and the Line 2 line speed (80 km/h) */
  vMax: 80 / 3.6,
  /** RM speed ceiling (25 km/h) */
  vRM: 25 / 3.6,
  /** coupling approach speed */
  vCouple: 3 / 3.6,
  /** ATO margin below permitted speed (m/s) */
  atoMargin: 3 / 3.6,
  /** Highest ATO performance margin, also used for minimum planning runs. */
  atoFastMargin: .25,
  /** ATP overspeed tolerance before EB (m/s) */
  atpTolerance: 5 / 3.6,
  /** running resistance when coasting: resist + resistV2·v² (m/s², v in m/s).
   * 【假设】fitted to the 02A05 coasting windows of 2026-12-01 (D256): about
   * 0.045 at 40 km/h, 0.06 at 52 km/h, 0.08 at 73 km/h; ±0.02. */
  resist: 0.03,
  resistV2: 0.00012,
};

/**
 * Traction force against speed, as a fraction of the starting force: the AW2
 * curve of the Line 2 study (560 kN flat to 40 km/h, 420 at 50, 180 at 80;
 * reference/…Rolling_Stock_Research.md 图3(b), read off the figure), normalised.
 * Beyond 80 km/h it falls as constant power. Points are (m/s, fraction).
 */
const TRACTION: [number, number][] = [[0, 1], [40 / 3.6, 1], [50 / 3.6, 420 / 560], [80 / 3.6, 180 / 560]];

/** Per run level: `lower` takes the cruise speed below the ceiling, `band` is
 * coasted with the motors off below it before traction resumes (D257).
 * 【假设】level 1's 5 km/h: 02A05 2026-12-01 coasts in mid-section lose
 * 0–8 km/h before traction (user's field measurement: running speed −5). */
export const PHYSICS = { performance: PERF, traction: TRACTION, levelBands: {
  1: { band: 5 / 3.6, lower: 0 }, 2: { band: 5 / 3.6, lower: 0 },
  3: { band: 10 / 3.6, lower: 6.5 / 3.6 },
  // D257: level 4 (diagram night level, D163) lower 9.5→11.9 keeps its run time
  // change equal to level 1's, so the one default allowance restores both.
  4: { band: 10 / 3.6, lower: 11.9 / 3.6 },
} };
export const ENERGY = { mass: 290e3, passengerMass: 60, tractionEfficiency: .85, regenEfficiency: .8, sectionLength: 2500, levelLate: 20 };
