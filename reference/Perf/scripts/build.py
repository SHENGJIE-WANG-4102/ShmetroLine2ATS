# -*- coding: utf-8 -*-
"""Build reference/Perf data: per-session interval tables and plotting arrays."""
import os
import sys
import json
import shutil
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent.parent
sys.path.insert(0, str(HERE))
import perf_core as P
import registry as G
import metrolog_analysis as M

OUT = ROOT / "reference/Perf/data"
KMH = M.KMH


# ------------------------------------------------------------------ special adapters
def l1f_intervals(sess, spec):
    """Line 1 towards Fujin Road 2026-12-07: the phone was in the hand, IMU unusable.
    Speed is GPS only; this is the documented exception to the IMU-primary rule."""
    runs = [(123.24, 229.26), (272.45, 364.74), (406.06, 516.75)]
    names = [("共富新村", "宝安公路"), ("宝安公路", "友谊西路"), ("友谊西路", "富锦路")]
    official = [1643, 1314, 1274]
    out = []
    for k, (ta, tb) in enumerate(runs):
        g = pd.read_csv(f"{spec['path']}/gps.csv")
        tg = (g.t_ns.values - sess["t0"]) / 1e9
        sp = pd.to_numeric(g.speed, errors="coerce").to_numpy()
        ok = (tg >= ta) & (tg <= tb) & np.isfinite(sp)
        tt, vv = tg[ok], sp[ok]
        mv = np.where(vv > 1.0)[0]
        if len(mv):
            j = mv[0]
            tt = np.concatenate([[ta], tt[j:], [tb]])
            vv = np.concatenate([[0.0], vv[j:], [0.0]])
        else:
            tt = np.concatenate([[ta], tt, [tb]])
            vv = np.concatenate([[0.0], vv, [0.0]])
        vs = np.convolve(vv, np.ones(5) / 5, mode="same")
        vs[:2], vs[-2:] = vv[:2], vv[-2:]
        t = np.arange(ta, tb, 1 / M.FS)
        speed = np.interp(t, tt, vs)
        a = M.moving(np.gradient(speed, 1 / M.FS), 5.0)
        edge = int(2.0 * M.FS)
        a[:edge] = a[edge]
        a[-edge:] = a[-edge - 1]
        scale = official[k] / max(float(np.trapezoid(speed, t)), 1.0)
        speed = speed * scale
        dist = np.concatenate([[0.0], np.cumsum(speed[:-1]) / M.FS])
        apk = float(np.median(a[(t - ta > 8) & (t - ta < 40) & (a > 0.2)]))
        bpk = float(np.median(-a[(t - ta > tb - ta - 30) & (a < -0.1)]))
        mm = dict(i0=0, i1=len(t) - 1, distance_m=float(np.trapezoid(speed, t)),
                  run_time_s=float(tb - ta), v_max_kmh=float(speed.max() * KMH),
                  v_avg_kmh=float(np.mean(speed) * KMH),
                  accel_plateau_mps2=apk, accel_jerk_mps3=0.0,
                  brake_start_speed_kmh=float(speed.max() * KMH),
                  brake_plateau_mps2=bpk, brake_plateau_s=0.0, brake_jerk_mps3=0.0,
                  brake_time_s=0.0, brake_distance_m=0.0, gps_coverage=1.0,
                  speed_source="GPS", traction_source="GPS", brake_source="GPS")
        f = P.features(t, a, speed / scale, mm, None)
        # take the plateau from the detected brake block
        if f["brake"][0] is not None:
            b0, b1 = f["brake"]
            mm["brake_plateau_mps2"] = float(np.median(-a[b0:b1]))
            f = P.features(t, a, speed / scale, mm, None)
        rec = dict(ta=float(ta), tb=float(tb), run_s=float(tb - ta), names=names[k],
                   t=t, a1=a, v=speed, speed=speed, dist=dist, drift=0.0, tilt=0.0,
                   imu_dist=float(np.trapezoid(speed, t)), official=official[k],
                   scale=scale, ratio=1.0, m=mm, f=f,
                   gps=dict(gps_cov=1.0, gps_bias=0.0, gps_rmse=0.0, gps_lag=0,
                            gps_dist=float(np.trapezoid(speed, t)), gps_vmax=float(speed.max() * KMH),
                            gps_speed=speed * KMH, gps_ok=np.ones(len(t), bool)),
                   valid=True, reasons=["手机在手上，IMU 不可用；速度仅来自 GPS（本趟例外）"],
                   pre=[ta, ta], post=[tb, tb], rule="GPS")
        rec["k"] = k + 1
        rec["session"] = spec["session"]
        out.append(rec)
    return out


def l1s_intervals(sess, spec):
    """Line 1 towards Xinzhuang 2026-12-07: 15 sensor stops, names from the line order."""
    st = P.merge_stops(P.sensor_stops(sess))
    names = G.L1_NAMES
    stops = []
    for i, x in enumerate(st):
        stops.append(dict(name=names[i] if i < len(names) else "", arr=x["a"], dep=x["b"]))
    rows = []
    for k in range(len(stops) - 1):
        a, b = stops[k], stops[k + 1]
        rows.append((a["dep"], b["arr"], a["name"], b["name"], None, None, b["dep"]))
    out = P._analyze_rows(sess, spec, rows, stops)
    for rec in out:
        rec["rule"] = "IMU"
    return out


def l3_interval(sess, spec):
    """Line 3 2026-12-07: one usable interval; gyro-tracked gravity at the two ends,
    GPS in the middle.  This is a reconstruction, not a pure IMU interval."""
    d = spec["path"]
    T, low = sess["T"], P.lowpass(sess)
    gy = pd.read_csv(f"{d}/gyro.csv")
    tg = (gy.t_ns.values - sess["t0"]) / 1e9
    Gyy = np.stack([np.interp(T, tg, gy[c].values) for c in "xyz"], 1)
    Gyy = pd.DataFrame(Gyy).rolling(10, center=True, min_periods=1).mean().to_numpy()

    def track(t_ref, g_ref, t_from, t_to):
        i_ref, i0, i1 = int(t_ref * M.FS), int(t_from * M.FS), int(t_to * M.FS)
        bias = np.median(Gyy[i_ref - int(4 * M.FS):i_ref + int(4 * M.FS)], 0)
        om = Gyy - bias
        g = np.zeros((len(T), 3))
        g[i_ref] = g_ref
        for i in range(i_ref + 1, i1):
            g[i] = g[i - 1] - np.cross(om[i - 1], g[i - 1]) / M.FS
            g[i] *= np.linalg.norm(g_ref) / np.linalg.norm(g[i])
        for i in range(i_ref - 1, max(i0, -1), -1):
            g[i] = g[i + 1] - np.cross(om[i + 1], g[i + 1]) / M.FS
            g[i] *= np.linalg.norm(g_ref) / np.linalg.norm(g[i])
        return g

    g_dep = np.median(low[(T >= 33) & (T <= 42)], 0)
    g_arr = np.median(low[(T >= 183.5) & (T <= 193.5)], 0)
    res_h = low - track(37.0, g_dep, 30, 70)
    u_h = res_h[(T >= 47) & (T <= 58)].mean(0)
    u_h /= np.linalg.norm(u_h)
    a_h = res_h @ u_h
    res_t = low - track(188.0, g_arr, 120, 190)
    u_t = res_t[(T >= 155) & (T <= 174)].mean(0)
    u_t /= np.linalg.norm(u_t)
    a_t = res_t @ u_t
    a_h = M.moving(a_h, 1.0)
    a_t = M.moving(a_t, 1.0)

    t_dep, t_arr = 44.2, 176.4
    t_mid0, t_mid1 = 62.44, 163.46
    t = np.arange(t_dep, t_arr, 1 / M.FS)
    tr = t - t_dep
    gg = pd.read_csv(f"{d}/gps.csv")
    tgps = (gg.t_ns.values - sess["t0"]) / 1e9
    sp = pd.to_numeric(gg.speed, errors="coerce").values
    ok = (tgps >= 53.0) & (tgps <= t_mid1) & np.isfinite(sp)
    tgps, vg = tgps[ok], sp[ok]
    vg_raw = vg.copy()
    vg = np.convolve(vg, np.ones(5) / 5, mode="same")
    vg[:2], vg[-2:] = vg_raw[:2], vg_raw[-2:]
    v_mid0 = float(np.interp(t_mid0, tgps, vg))
    t_mid1 = float(tgps[-1])
    v_mid1 = float(vg[-1])

    speed = np.zeros(len(t))
    head = tr <= (t_mid0 - t_dep)
    ah = np.interp(t, T, a_h)
    vh = np.concatenate([[0.0], np.cumsum((ah[1:] + ah[:-1]) / 2 / M.FS)])
    k_head = v_mid0 / vh[head][-1]
    speed[head] = vh[head] * k_head
    tail_idx = np.where(t >= t_mid1)[0]
    at = np.interp(t, T, a_t)
    vt = np.zeros(len(tail_idx))
    for j in range(len(tail_idx) - 2, -1, -1):
        i = tail_idx[j]
        vt[j] = vt[j + 1] - (at[i + 1] + at[i]) / 2 / M.FS
    k_tail = v_mid1 / vt[0]
    speed[tail_idx] = vt * k_tail
    mid = (t > t_mid0) & (t < t_mid1)
    speed[mid] = np.interp(t[mid], tgps, vg)
    a1 = M.moving(np.gradient(speed, 1 / M.FS), 1.0)
    edge = int(1.0 * M.FS)
    a1[:edge] = a1[edge]
    a1[-edge:] = a1[-edge - 1]
    apk = float(np.median(a1[(tr > 3) & (tr < 16) & (a1 > 0.2)]))
    bpk = float(np.median(-a1[(tr > tr[-1] - 25) & (a1 < -0.1)]))
    official = 1727
    scale = official / max(float(np.trapezoid(speed, t)), 1.0)
    speed = speed * scale
    a1 = a1 * scale
    dist = np.concatenate([[0.0], np.cumsum(speed[:-1]) / M.FS])
    mm = dict(i0=0, i1=len(t) - 1, distance_m=float(np.trapezoid(speed, t)),
              run_time_s=float(t_arr - t_dep), v_max_kmh=float(speed.max() * KMH),
              v_avg_kmh=float(np.mean(speed) * KMH),
              accel_plateau_mps2=apk * scale, accel_jerk_mps3=0.0,
              brake_start_speed_kmh=float(speed.max() * KMH),
              brake_plateau_mps2=bpk * scale, brake_plateau_s=0.0, brake_jerk_mps3=0.0,
              brake_time_s=0.0, brake_distance_m=0.0, gps_coverage=0.65,
              speed_source="GPS+IMU", traction_source="IMU", brake_source="IMU")
    f = P.features(t, a1, speed, mm, None)
    if f["brake"][0] is not None:
        b0, b1 = f["brake"]
        mm["brake_plateau_mps2"] = float(np.median(-a1[b0:b1]))
        f = P.features(t, a1, speed, mm, None)
    gs = np.interp(t, tgps, vg) * scale
    gok = (t >= tgps[0]) & (t <= tgps[-1])
    rec = dict(ta=float(t_dep), tb=float(t_arr), run_s=float(t_arr - t_dep),
               names=("中潭路", "上海火车站"), t=t, a1=a1, v=speed,
               speed=speed, dist=dist, drift=0.0, tilt=0.0,
               imu_dist=float(np.trapezoid(speed, t)), official=official, scale=scale, ratio=1.0,
               m=mm, f=f,
               gps=dict(gps_cov=float(gok.mean()), gps_bias=0.0, gps_rmse=0.0, gps_lag=0,
                        gps_dist=float(np.trapezoid(gs, t)), gps_vmax=float(gs.max() * KMH),
                        gps_speed=gs * KMH, gps_ok=gok),
               valid=True, reasons=["IMU 补起步/停车，中段用 GPS 速度（已有记录的唯一可用站间）"],
               pre=[t_dep, t_dep], post=[t_arr, t_arr], rule="GPS+IMU")
    rec["k"] = 1
    rec["session"] = spec["session"]
    return [rec]


# ------------------------------------------------------------------ generic build
def rows_for_spec(sess, spec):
    if spec.get("skip"):
        return []
    if spec.get("special") == "l1f":
        return l1f_intervals(sess, spec)
    if spec.get("special") == "l1s":
        return l1s_intervals(sess, spec)
    if spec.get("special") == "l3":
        return l3_interval(sess, spec)
    if spec.get("stops_csv"):
        meta = json.load(open(f"{spec['path']}/meta.json", encoding="utf-8"))
        stops = G.load_stops_csv(str(ROOT / spec["stops_csv"]),
                                 wall=spec.get("wall", False),
                                 t0_iso=meta["clock"]["startedIso8601"])
        spec2 = dict(spec)
        spec2["stops"] = stops
        return P.analyze_session(sess, spec2)
    if spec.get("marker_stations"):
        stops = P.stops_from_markers(sess, spec["marker_stations"])
        spec2 = dict(spec)
        spec2["stops"] = [(s["name"], s["arr"], s["dep"]) for s in stops]
        return P.analyze_session(sess, spec2)
    if spec.get("auto_accel"):
        segs = M.auto_segments_from_accel(sess["T"], sess["A"], sess["pressure"], sess["t0"],
                                          spec["auto_accel"])
        rows = []
        for k, s in enumerate(segs):
            nxt = float(segs[k + 1]["ta"]) if k + 1 < len(segs) else None
            rows.append((float(s["ta"]), float(s["tb"]), s.get("from_station", ""),
                         s.get("to_station", ""), s.get("pre"), s.get("post"), nxt))
        return P._analyze_rows(sess, spec, rows)
    return P.analyze_session(sess, spec)


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)
    manifest = []
    all_rows = []
    for cls in G.sorted_classes():
        line_dir = OUT / f"line{cls['num']:02d}"
        cls_dir = line_dir / cls["key"].replace("/", "_")
        cls_dir.mkdir(parents=True, exist_ok=True)
        for ss in cls["sessions"]:
            sess = M.load_session(str(ROOT / ss["path"]))
            if ss.get("skip"):
                manifest.append(dict(line=cls["line"], cls=cls["key"], session=ss["session"],
                                     intervals=0, valid=0, skip=ss["skip"]))
                print(f"SKIP {cls['key']} {ss['session']}: {ss['skip']}")
                continue
            recs = rows_for_spec(sess, ss)
            sdir = cls_dir / ss["session"].replace("/", "_")
            sdir.mkdir(parents=True, exist_ok=True)
            rows = []
            for rec in recs:
                k = rec["k"]
                np.savez_compressed(
                    sdir / f"int{k:02d}.npz",
                    t=rec["t"], a1=rec["a1"], v=rec["v"], speed=rec["speed"], dist=rec["dist"],
                    gps_speed=rec["gps"]["gps_speed"] if rec["gps"]["gps_speed"] is not None else np.array([]),
                    gps_ok=rec["gps"]["gps_ok"] if rec["gps"]["gps_ok"] is not None else np.array([]),
                )
                m = rec["m"]
                row = dict(line=cls["line"], cls=cls["key"], session=ss["session"], k=k,
                           frm=rec["names"][0], to=rec["names"][1], run_s=round(rec["run_s"], 1),
                           imu_dist_m=round(rec["imu_dist"], 1),
                           official_m=rec["official"] if rec["official"] else np.nan,
                           scale=round(rec["scale"], 3),
                           ratio=None if not np.isfinite(rec["ratio"]) else round(rec["ratio"], 3),
                           vmax_kmh=round(float(m["v_max_kmh"]), 1),
                           vavg_kmh=round(float(rec["imu_dist"] / max(rec["run_s"], 1e-6) * KMH), 1),
                           accel=round(float(m["accel_plateau_mps2"]), 3) if np.isfinite(m["accel_plateau_mps2"]) else None,
                           brake=round(float(m["brake_plateau_mps2"]), 3) if np.isfinite(m["brake_plateau_mps2"]) else None,
                           brake_start_kmh=round(float(m["brake_start_speed_kmh"]), 1) if np.isfinite(m["brake_start_speed_kmh"]) else None,
                           tilt=round(rec["tilt"], 2), drift=round(rec["drift"], 3),
                           gps_cov=round(rec["gps"]["gps_cov"], 2),
                           gps_bias=None if not np.isfinite(rec["gps"]["gps_bias"]) else round(rec["gps"]["gps_bias"], 1),
                           gps_rmse=None if not np.isfinite(rec["gps"]["gps_rmse"]) else round(rec["gps"]["gps_rmse"], 1),
                           gps_lag=rec["gps"]["gps_lag"] if np.isfinite(rec["gps"]["gps_lag"]) else None,
                           valid=rec["valid"], fit_ok=rec.get("fit_ok", rec["valid"]),
                           reasons="；".join(rec["reasons"]), notes="；".join(rec.get("notes", [])),
                           rule=rec["rule"],
                           date=ss.get("date", ""))
                rows.append(row)
                all_rows.append(row)
            df = pd.DataFrame(rows)
            if not df.empty:
                df.to_csv(sdir / "intervals.csv", index=False, encoding="utf-8-sig")
            manifest.append(dict(line=cls["line"], cls=cls["key"], session=ss["session"],
                                 intervals=len(rows), valid=int(df["valid"].sum()) if not df.empty else 0,
                                 skip=None))
            print(f"BUILD {cls['key']:12s} {ss['session'][:44]:44s} {len(rows):3d} intervals, "
                  f"{int(df['valid'].sum()) if not df.empty else 0:3d} valid")
    df = pd.DataFrame(all_rows)
    df.to_csv(OUT / "all_intervals.csv", index=False, encoding="utf-8-sig")
    json.dump(manifest, open(OUT / "manifest.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"\n{len(df)} intervals, {int(df['valid'].sum())} valid")


if __name__ == "__main__":
    main()
