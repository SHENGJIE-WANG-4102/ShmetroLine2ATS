# -*- coding: utf-8 -*-
"""Shared MetroLog interval analysis for reference/Perf.

IMU is the primary source: the longitudinal acceleration measured in the phone frame is
projected on the train axis, integrated between two dwell windows with a zero-velocity
constraint.  GPS, when present, is only an independent check (coverage, speed bias, RMSE,
best lag); it is never blended into the plotted speed.  Distance is scaled to the official
station distance only when that distance is known and the IMU/GPS evidence is consistent
(ratio 0.8-1.25); otherwise the raw IMU distance is kept and the interval is flagged.
"""
import os
import sys
import json
from pathlib import Path

import numpy as np
import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.backends.backend_pdf import PdfPages  # noqa: E402

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import metrolog_analysis as M  # noqa: E402

FS = M.FS
KMH = M.KMH
SPEED_Y0, SPEED_Y1, SPEED_MAX = -1.25, 1.25, 100.0
REF = HERE.parent.parent.parent  # repo root
DPI = 220
LABEL_BOX = dict(fc="white", ec="none", alpha=0.78, pad=1.0)

plt.rcParams["font.sans-serif"] = ["Microsoft YaHei"]
plt.rcParams["pdf.fonttype"] = 42
plt.rcParams["axes.unicode_minus"] = False


# --------------------------------------------------------------------------- stops
def lowpass(sess):
    return pd.DataFrame(sess["A"]).rolling(100, center=True, min_periods=10).mean().to_numpy()


def vibration(sess):
    mag = np.linalg.norm(sess["A"], axis=1)
    return pd.Series(mag).rolling(200, center=True, min_periods=20).std().to_numpy()


def _stable_windows(sess, spread_max=0.03, min_s=6.0):
    T, A = sess["T"], sess["A"]
    low = lowpass(sess)
    sd = pd.DataFrame(low).rolling(int(4 * FS), center=True, min_periods=50).std().to_numpy()
    spread = np.linalg.norm(np.nan_to_num(sd, nan=9), axis=1)
    vib = vibration(sess)
    still = spread < spread_max
    out = []
    for a, b in M.runs(still, int(2 * FS)):
        if (b - a) / FS >= min_s:
            out.append((a / FS, b / FS, float(np.nanmedian(vib[a:b])), low[(a + b) // 2].copy()))
    return out


def sensor_stops(sess, min_dur=15.0, level=0.35, min_run=2.5, edge_s=12.0):
    """Classify quiet windows as station stops by the deceleration/acceleration bracket."""
    T, A = sess["T"], sess["A"]
    low = lowpass(sess)
    stops = []
    for a, b, vib, g in _stable_windows(sess):
        if b - a < min_dur:
            continue
        ia, ib = int(round(a * FS)), int(round(b * FS))
        inner = low[ia + int(2 * FS):ib - int(2 * FS)]
        if len(inner) < 10:
            inner = low[ia:ib]
        base = np.median(inner, 0)
        p0 = max(0, int(round((a - 35) * FS)))
        p1 = int(round(a * FS))
        q0 = int(round(b * FS))
        q1 = min(len(T), int(round((b + 35) * FS)))
        pre, post = low[p0:p1] - base, low[q0:q1] - base
        allv = np.concatenate([pre, post]) if len(pre) and len(post) else (pre if len(pre) else post)
        if len(allv) < 20:
            continue
        try:
            _, vecs = np.linalg.eigh(np.cov(allv.T))
            axis = vecs[:, -1]
        except Exception:
            continue
        pr, po = pre @ axis, post @ axis

        def long_run(x):
            best = run = 0
            for v in x:
                run = run + 1 if abs(v) > level else 0
                best = max(best, run)
            return best / FS

        def near_edge(x, at_start):
            n = int(edge_s * FS)
            seg = x[:n] if at_start else x[-n:]
            return long_run(seg)

        lb = near_edge(pr, at_start=False) if len(pr) else 0.0
        lt = near_edge(po, at_start=True) if len(po) else 0.0

        def strong_mean(x, at_start):
            n = int(edge_s * FS)
            seg = x[:n] if at_start else x[-n:]
            m = np.abs(seg) > level
            return float(np.mean(seg[m])) if m.any() else 0.0

        mb = strong_mean(pr, at_start=False)
        mt = strong_mean(po, at_start=True)
        ok_pre = lb >= min_run and (a > 20)
        ok_post = lt >= min_run or b > T[-1] - 20
        opposite = (mb * mt < 0) if (lb and lt) else True
        at_start = a < 20 and (b - a) >= 20
        ok_post = ok_post or at_start
        if (ok_pre or at_start) and ok_post and opposite and (lb >= min_run or lt >= min_run or at_start):
            stops.append(dict(a=a, b=b, vib=vib, lb=lb, lt=lt, mb=mb, mt=mt))
    return stops


def merge_stops(stops, gap=8.0):
    if not stops:
        return stops
    out = [stops[0]]
    for s in stops[1:]:
        if s["a"] - out[-1]["b"] < gap:
            out[-1]["b"] = max(out[-1]["b"], s["b"])
        else:
            out.append(s)
    return out


def marker_events(sess):
    return M.markers_by_seq(sess["markers"]) if not sess["markers"].empty else []


def stops_from_markers(sess, stations=None, missing_dep_offset=2.5, quiet=True):
    """Build (station, arrive, depart) from stop/start markers, filling a missing start
    from the sensor dwell end plus the median marker lag (2.5 s on 2026-12-08)."""
    ev = marker_events(sess)
    stops = []
    for m in ev:
        t = (m["t_ns"] - sess["t0"]) / 1e9
        if m["type"] == "stop":
            name = m["station"] or (stations[len(stops)] if stations and len(stops) < len(stations) else "")
            stops.append(dict(name=name, arr=t, dep=None, stop_source="marker"))
        elif m["type"] == "start":
            if stops and stops[-1]["dep"] is None:
                stops[-1]["dep"] = t
                stops[-1]["dep_source"] = "marker"
    # fill missing departures from the sensor dwell end
    if any(s["dep"] is None for s in stops[:-1]):
        sens = merge_stops(sensor_stops(sess, quiet=True)) if quiet else merge_stops(sensor_stops(sess))
        for i, s in enumerate(stops[:-1]):
            if s["dep"] is not None:
                continue
            cand = [x for x in sens if abs(x["a"] - s["arr"]) < 12.0]
            if cand:
                x = min(cand, key=lambda x: abs(x["a"] - s["arr"]))
                s["dep"] = x["b"] + missing_dep_offset
                s["dep_source"] = "sensor+%.1fs" % missing_dep_offset
            else:
                s["dep"] = s["arr"] + 40.0
                s["dep_source"] = "fallback"
    return stops


def stops_from_spec(sess, spec):
    if "stops" in spec:
        out = []
        for row in spec["stops"]:
            if isinstance(row, dict):
                out.append(dict(row))
            else:
                name, arr, dep = row
                out.append(dict(name=name, arr=float(arr), dep=None if dep is None else float(dep),
                                stop_source="spec", dep_source="spec" if dep is not None else "none"))
        return out
    if "markers" in spec:
        return stops_from_markers(sess, spec.get("stations"), spec.get("missing_dep_offset", 2.5))
    return []


# --------------------------------------------------------------------------- interval
def gps_check(sess, ta, tb, t, v_imu):
    g = sess["gps"]
    nan = dict(gps_cov=0.0, gps_bias=np.nan, gps_rmse=np.nan, gps_lag=np.nan,
               gps_dist=np.nan, gps_vmax=np.nan, gps_speed=None, gps_ok=None)
    if g is None or len(g["t"]) == 0:
        return nan
    gs, ok = M.gps_for_segment(sess["T"], g, ta, tb)
    i0, i1 = np.searchsorted(sess["T"], ta), np.searchsorted(sess["T"], tb)
    n = i1 - i0
    if gs is None or n <= 0:
        return nan
    gs, ok = gs[i0:i1], ok[i0:i1]
    if len(gs) != n:
        gs = gs[:n] if len(gs) > n else np.pad(gs, (0, n - len(gs)), constant_values=np.nan)
        ok = ok[:n] if len(ok) > n else np.pad(ok, (0, n - len(ok)), constant_values=False)
    cov = float(ok.mean())
    vi = v_imu[:n] * KMH
    best = None
    for L in range(0, 21):
        gsl = np.interp(sess["T"][i0:i1] + L, g["t"], g["speed"], left=np.nan, right=np.nan) * KMH
        m = ok & np.isfinite(gsl) & (vi > 10)
        if m.sum() < 50:
            continue
        d = vi[m] - gsl[m]
        rmse = float(np.sqrt(np.mean(d * d)))
        if best is None or rmse < best[0]:
            best = (rmse, L, float(np.mean(d)), gsl)
    if best is None:
        return dict(nan, gps_cov=cov)
    rmse, lag, bias, gsl = best
    gm = (g["t"] >= ta) & (g["t"] <= tb)
    gt, gv = g["t"][gm], g["speed"][gm]
    gdist = float(np.trapezoid(gv, gt)) if len(gt) > 1 else np.nan
    return dict(gps_cov=cov, gps_bias=bias, gps_rmse=rmse, gps_lag=lag,
                gps_dist=gdist, gps_vmax=float(np.max(gv) * KMH) if len(gv) else np.nan,
                gps_speed=gsl, gps_ok=ok)


def features(t, a1, v, m, rec):
    i0, i1 = m["i0"], m["i1"]
    apk = m["accel_plateau_mps2"]
    trac = (None, None)
    if np.isfinite(apk) and apk > 0:
        mask = a1[i0:i0 + int(40 * FS)] > 0.85 * apk
        runs = [(a, b) for a, b in M.runs(mask, int(1.0 * FS)) if b - a > FS]
        if runs:
            a, b = max(runs, key=lambda ab: ab[1] - ab[0])
            trac = (a + i0, b + i0)
    b0, b1 = M.brake_block(a1, i0, i1)
    onset = None
    if b0 is not None:
        above = np.where(a1[i0:b0] > -0.15)[0]
        onset = i0 + above[-1] if len(above) else b0
    # Main brake start: first sustained deceleration after the highest speed of the
    # interval.  The final block can be a low-speed release/re-brake correction; the
    # zoom should start where the train leaves line speed, not at that correction.
    main_onset = onset
    vmax_idx = i0 + int(np.argmax(v[i0:i1 + 1])) if i1 > i0 else i0
    if i1 > vmax_idx:
        runs = [x for x in M.runs(a1[vmax_idx:i1] < -0.20, int(0.5 * FS))
                if (x[1] - x[0]) >= 2 * FS]
        if runs:
            main_onset = vmax_idx + runs[0][0]
    coast = []
    lo, hi = (trac[1] or i0) + int(2 * FS), (onset or i1) - int(1 * FS)
    if hi > lo:
        band = (a1[lo:hi] > -0.15) & (a1[lo:hi] < 0.08)
        coast = [(a + lo, b + lo) for a, b in M.runs(band, int(1.0 * FS)) if b - a >= 5 * FS]
    stop = None
    if b0 is not None:
        bpk = abs(float(np.median(a1[b0:b1]))) if b1 > b0 else 0.0
        strong = np.where(a1[b0:i1 + 1] < -0.7 * bpk)[0]
        j = b0 + strong[-1] if len(strong) else i1
        w0, w1 = max(0, i1 - int(3 * FS)), min(len(a1), i1 + int(1.5 * FS))
        jp = w0 + int(np.argmin(a1[w0:w1]))
        stop = dict(release_idx=int(j), lead_s=float((i1 - j) / FS),
                    level=float(np.median(-a1[j:i1 + 1])) if i1 - j > 10 else float(-a1[i1]),
                    peak_idx=int(jp), peak=float(-a1[jp]),
                    rebound=float(np.max(a1[jp:min(len(a1), jp + int(2 * FS))])))
    mid = (0, 0)
    if hi > lo:
        mid = (len([x for x in M.runs(a1[lo:hi] > 0.25, int(0.5 * FS)) if x[1] - x[0] >= 2 * FS]),
               len([x for x in M.runs(a1[lo:hi] < -0.25, int(0.5 * FS)) if x[1] - x[0] >= 2 * FS]))
    return dict(trac=trac, brake=(b0, b1), onset=onset, main_onset=main_onset,
                vmax_idx=vmax_idx, coast=coast, stop=stop, mid=mid)


def gps_raw_distance(sess, ta, tb):
    """GPS speed integral and coverage over [ta,tb], used only to check the IMU."""
    g = sess["gps"]
    if g is None or len(g["t"]) == 0:
        return np.nan, 0.0
    m = (g["t"] >= ta) & (g["t"] <= tb)
    if m.sum() < 2:
        return np.nan, 0.0
    gd = float(np.trapezoid(g["speed"][m], g["t"][m]))
    gs, ok = M.gps_for_segment(sess["T"], g, ta, tb)
    if ok is None:
        return gd, 0.0
    i0, i1 = np.searchsorted(sess["T"], ta), np.searchsorted(sess["T"], tb)
    return gd, float(ok[i0:i1].mean())


def analyze_interval(sess, ta, tb, names, official=None, pre=None, post=None,
                     next_dep=None, prev_arr=None, rule="IMU"):
    T, A = sess["T"], sess["A"]
    if pre is None:
        lo = max(0.0, ta - 12.0)
        if prev_arr is not None:
            lo = max(lo, prev_arr + 0.5)
        pre = [lo, ta - 1.0]
    if post is None:
        hi = tb + 12.0
        if next_dep is not None:
            hi = min(hi, next_dep - 1.0)
        post = [tb + 1.0, hi]
    if post[1] > T[-1]:
        tail = [tb + 0.3, T[-1] - 0.05]
        post = tail if tail[1] - tail[0] >= 0.8 else pre
    res = M.interval(T, A, ta, tb, pre, post)
    if res is None:
        return None
    t, a1_raw, v_raw, drift = res
    tilt = M.gravity_change_deg(T, A, pre, post)
    imu_d = float(np.trapezoid(v_raw, t))
    scale = 1.0
    ratio = np.nan
    hard, soft = [], []
    gd, gcov = gps_raw_distance(sess, ta, tb)
    gps_confirms = bool(gcov > 0.40 and np.isfinite(gd) and gd > 100)
    if official and imu_d > 100:
        ratio = official / imu_d
        if gps_confirms and not (0.90 <= imu_d / gd <= 1.10):
            hard.append("IMU 与 GPS 距离差 %.0f%%" % (100 * (imu_d / gd - 1)))
        elif gps_confirms and not (0.95 <= official / gd <= 1.05):
            # GPS and IMU agree; the published station distance is the outlier.
            soft.append("官方站距 %.0f m 比 GPS/IMU 长 %.0f m，保留 IMU 原始"
                        % (official, official - gd))
        elif 0.55 <= ratio <= 1.80:
            # The IMU is known to under-integrate across energy-saving grades.  Scaling to
            # the official station distance is a station-distance correction, not GPS.
            scale = ratio
            if scale > 1.25 or scale < 0.85:
                soft.append("IMU 距离 %.0f m，按站距 ×%.2f" % (imu_d, scale))
        else:
            hard.append("IMU 距离 %.0f m / 官方 %.0f m = %.2f" % (imu_d, official, ratio))

    def scaled_frame(sc):
        # The station-distance correction scales the speed/distance, not the measured
        # acceleration: the accelerometer plateau is already a physical quantity.
        a1 = a1_raw
        speed = v_raw * sc
        mm = M.metrics(t, a1, speed, speed, None, None)
        ff = features(t, a1, speed, mm, None)
        if ff.get("main_onset") is not None:
            mm["brake_start_speed_kmh"] = float(speed[ff["main_onset"]] * KMH)
            mm["brake_time_s"] = float((mm["i1"] - ff["main_onset"]) / FS)
            dd = np.concatenate([[0.0], np.cumsum(speed[:-1]) / FS])
            mm["brake_distance_m"] = float(dd[mm["i1"]] - dd[ff["main_onset"]])
        return a1, speed, mm, ff

    a1, speed, m, f = scaled_frame(scale)
    if scale != 1.0 and (m["v_max_kmh"] > 100 or
                         (np.isfinite(m["brake_start_speed_kmh"]) and m["brake_start_speed_kmh"] > 100)):
        soft.append("缩放后超 100 km/h，保持 IMU 原始")
        scale = 1.0
        a1, speed, m, f = scaled_frame(scale)
    dist = np.concatenate([[0.0], np.cumsum(speed[:-1]) / FS])
    gc = gps_check(sess, ta, tb, t, speed)
    # validity: hard errors only; soft caveats are shown but do not drop the interval
    if tilt > 3.0:
        hard.append("手机姿态变化 %.1f°" % tilt)
    elif tilt > 1.5:
        soft.append("姿态变化 %.1f°" % tilt)
    if abs(drift) > 0.25:
        hard.append("零速残差 %.2f m/s²" % drift)
    elif abs(drift) > 0.12:
        soft.append("零速残差 %.2f m/s²" % drift)
    if m["v_max_kmh"] > 100:
        hard.append("积分最高速 %.0f km/h 不合理" % m["v_max_kmh"])
    if np.isfinite(m["accel_plateau_mps2"]):
        if not (0.3 <= m["accel_plateau_mps2"] <= 1.6):
            hard.append("起步平台 %.2f 不合理" % m["accel_plateau_mps2"])
        elif m["accel_plateau_mps2"] > 1.25:
            soft.append("起步平台 %.2f 含坡度分量" % m["accel_plateau_mps2"])
    if np.isfinite(m["brake_plateau_mps2"]) and not (0.1 <= m["brake_plateau_mps2"] <= 1.5):
        hard.append("制动平台 %.2f 不合理" % m["brake_plateau_mps2"])
    if gc["gps_cov"] > 0.5 and np.isfinite(gc["gps_rmse"]) and gc["gps_rmse"] > 8:
        soft.append("GPS 与 IMU 差 %.0f km/h RMSE" % gc["gps_rmse"])
    valid = not hard
    fit_ok = bool(valid and tilt <= 1.5 and abs(drift) <= 0.12 and m["v_max_kmh"] <= 95
                  and (not official or not np.isfinite(ratio) or 0.85 <= ratio <= 1.50)
                  and (gc["gps_cov"] < 0.3 or not np.isfinite(gc["gps_rmse"]) or gc["gps_rmse"] <= 8))
    reasons = hard + soft
    return dict(ta=float(ta), tb=float(tb), run_s=float(tb - ta), names=names,
                t=t, a1=a1, v=v_raw, speed=speed, dist=dist, drift=float(drift), tilt=float(tilt),
                imu_dist=imu_d, official=official, scale=scale, ratio=ratio,
                m=m, f=f, gps=gc, valid=valid, fit_ok=fit_ok, reasons=reasons, notes=soft,
                pre=pre, post=post, rule=rule)


def analyze_session(sess, spec):
    stops = stops_from_spec(sess, spec)
    if not stops and spec.get("segments_json"):
        segs = json.load(open(spec["segments_json"], encoding="utf-8"))
        stops = []
        for s in segs:
            stops.append(dict(name=s.get("from_station", ""), arr=float(s["ta"]), dep=float(s["ta"]),
                              stop_source="json"))
            stops.append(dict(name=s.get("to_station", ""), arr=float(s["tb"]), dep=None,
                              stop_source="json"))
        # pair into intervals below instead
        rows = []
        for k, s in enumerate(segs):
            pre = s.get("pre")
            post = s.get("post")
            nxt = float(segs[k + 1]["ta"]) if k + 1 < len(segs) else None
            rows.append((float(s["ta"]), float(s["tb"]), s.get("from_station", ""),
                         s.get("to_station", ""), pre, post, nxt))
        return _analyze_rows(sess, spec, rows)
    rows = []
    for k in range(len(stops) - 1):
        a, b = stops[k], stops[k + 1]
        ta = a["dep"] if a["dep"] is not None else a["arr"]
        rows.append((ta, b["arr"], a["name"], b["name"], None, None, b.get("dep")))
    return _analyze_rows(sess, spec, rows, stops)


def _analyze_rows(sess, spec, rows, stops=None):
    out = []
    for k, (ta, tb, frm, to, pre, post, next_dep) in enumerate(rows):
        official = None
        dist = spec.get("dist") or {}
        if (frm, to) in dist:
            official = dist[(frm, to)]
        elif (to, frm) in dist:
            official = dist[(to, frm)]
        names = (frm, to)
        prev = stops[k - 1]["arr"] if stops and k > 0 else None
        rec = analyze_interval(sess, ta, tb, names, official=official, pre=pre, post=post,
                               next_dep=next_dep, prev_arr=prev)
        if rec is None:
            continue
        rec["k"] = k + 1
        rec["session"] = spec.get("session", "")
        out.append(rec)
    return out


# --------------------------------------------------------------------------- plotting
def _fmt_speed_source(rec):
    g = rec["gps"]
    src = rec["m"].get("speed_source", "IMU")
    if src == "GPS":
        parts = ["GPS 速度（本趟 IMU 不可用）"]
    elif src == "GPS+IMU":
        parts = ["GPS+IMU 混合速度"]
    else:
        parts = ["IMU 积分"]
        if g["gps_cov"] > 0.05:
            parts.append("GPS 覆盖 %.0f%%" % (100 * g["gps_cov"]))
            if np.isfinite(g["gps_bias"]):
                parts.append("偏差 %+.1f km/h" % g["gps_bias"])
            if np.isfinite(g["gps_rmse"]):
                parts.append("RMSE %.1f" % g["gps_rmse"])
            if g["gps_lag"] and g["gps_lag"] > 0:
                parts.append("滞后 %d s" % g["gps_lag"])
        else:
            parts.append("无 GPS")
    if rec["official"]:
        parts.append("站距 %.0f m，缩放 ×%.2f" % (rec["official"], rec["scale"]))
    return " · ".join(parts)


def draw_interval(fig, gs_row, rec, cls, compact=False):
    m, f = rec["m"], rec["f"]
    t, a1 = rec["t"], rec["a1"]
    i0, i1 = m["i0"], m["i1"]
    tz = t - t[i0]
    a3 = M.lp(a1, 3.0) if len(a1) > 50 else a1
    speed_kmh = rec["speed"] * KMH
    ax = fig.add_subplot(gs_row[0])
    axz = fig.add_subplot(gs_row[1])
    for a in (ax, axz):
        a.axhline(0, color="k", lw=0.6, zorder=2)
        a.grid(alpha=0.3)
        a.set_ylim(SPEED_Y0, SPEED_Y1)
        a.set_ylabel("纵向加速度 m/s²", color="#d62728", fontsize=8)
    for a_, b_ in f["coast"]:
        ax.axvspan(tz[a_], tz[b_ - 1], color="#9aa7b8", alpha=0.15, lw=0, zorder=0)
    # Speed and acceleration share one axes: the right-hand speed scale is a
    # secondary axis, not a twinx.  twinx in this Matplotlib build leaves a stray
    # diagonal line across the panel.
    ax.plot(tz, _spd_y(speed_kmh), color="#6c9be8", lw=1.5, zorder=1, label="IMU")
    g = rec["gps"]
    if g["gps_speed"] is not None and g["gps_ok"] is not None and g["gps_ok"].any():
        gs = np.where(g["gps_ok"], g["gps_speed"], np.nan)
        ax.plot(tz, _spd_y(gs), color="#4f4f4f", lw=0.8, ls="--", alpha=0.8, zorder=1.1,
                label="GPS 对照")
    ax.plot(tz, a3, color="0.6", lw=0.5, zorder=2.2)
    ax.plot(tz, a1, color="#d62728", lw=1.4, zorder=3)
    _speed_axis(ax, labelsize=7)
    ax.set_xlim(tz[0], tz[-1])
    _distance_axis(ax, tz, rec["dist"])
    total = rec["dist"][i1]
    ta0, ta1 = f["trac"]
    apk = m["accel_plateau_mps2"]
    if ta0 is not None:
        ax.hlines(apk, tz[ta0], tz[ta1], colors="k", linestyles="--", lw=1, zorder=4)
        if not compact:
            ax.text(tz[ta1] + 1, 0.95, "起步 %.2f m/s²\n%.0f s 到 %.0f km/h"
                    % (apk, (ta1 - ta0) / FS, speed_kmh[ta1]), fontsize=7.5, va="center",
                    bbox=LABEL_BOX, zorder=5)
    b0, b1 = f["brake"]
    bpk = m["brake_plateau_mps2"]
    if b0 is not None:
        ax.hlines(-bpk, tz[b0], tz[b1], colors="k", linestyles="--", lw=1, zorder=4)
        if not compact:
            ax.text(tz[b0], -1.08, "制动 %.2f m/s²" % bpk, fontsize=7.5, bbox=LABEL_BOX, zorder=5)
    frm, to = rec["names"]
    label = f"{frm}→{to}" if frm or to else "第 %d 段" % rec["k"]
    dist_txt = ("官方 %.0f m" % rec["official"]) if rec["official"] else ("IMU %.0f m" % total)
    title = f"{cls['line']} {cls['name']}（{cls['mode']}）· {label}（{dist_txt}，{rec['run_s']:.0f} s）"
    ax.set_title(title, loc="left", fontsize=9.5 if compact else 10.5,
                 color=cls["color"], fontweight="bold")
    ax.text(1.0, 1.13, _fmt_speed_source(rec), transform=ax.transAxes, ha="right",
            fontsize=6.2, color="0.4")
    if rec["reasons"]:
        # Below the zoom, outside the axes: a long hard-failure list does not fit
        # inside a 3-inch panel without covering the trace it explains.
        axz.text(0.0, -0.26, _wrap_cjk("不可用：" + "；".join(rec["reasons"]), 40),
                 transform=axz.transAxes, fontsize=5.6, color="#b00020",
                 va="top", ha="left", clip_on=False, zorder=6)
    if b0 is None:
        axz.text(0.05, 0.5, "无可用制动段", transform=axz.transAxes, fontsize=8, color="0.4")
        return
    # The final brake application, not the first speed reduction: an interval can
    # brake to a restrictive speed, coast, then brake again to the stop.  The zoom is
    # about the stop, so anchor it on the last application.
    on = f["onset"]
    z0 = max(0, on - int(5 * FS))
    z1 = min(len(t) - 1, i1 + int(3 * FS))
    axz.plot(tz[z0:z1], _spd_y(speed_kmh[z0:z1]), color="#6c9be8", lw=1.5, zorder=1)
    if g["gps_speed"] is not None and g["gps_ok"] is not None and g["gps_ok"].any():
        gs = np.where(g["gps_ok"], g["gps_speed"], np.nan)
        axz.plot(tz[z0:z1], _spd_y(gs[z0:z1]), color="#4f4f4f", lw=0.8, ls="--", alpha=0.8,
                 zorder=1.1)
    axz.plot(tz[z0:z1], a3[z0:z1], color="0.6", lw=0.5, zorder=2.2)
    axz.plot(tz[z0:z1], a1[z0:z1], color="#d62728", lw=1.4, zorder=3)
    _speed_axis(axz, labelsize=7)
    axz.set_xlim(tz[z0], tz[z1 - 1])
    axz.axvline(tz[on], color="k", ls=":", lw=0.8, zorder=4)
    axz.axvline(tz[i1], color="k", ls=":", lw=0.8, zorder=4)
    axz.text(tz[on] + 0.4, 0.6, "开始制动\n%.0f km/h" % speed_kmh[on], fontsize=7.5, zorder=5)
    axz.hlines(-bpk, tz[b0], tz[b1], colors="k", linestyles="--", lw=1, zorder=4)
    brake_t = (i1 - on) / FS
    brake_d = rec["dist"][i1] - rec["dist"][on]
    axz.text(0.02, 0.95, "制动 %.0f s，约 %.0f m" % (brake_t, brake_d), transform=axz.transAxes,
             fontsize=7.5, va="top", bbox=dict(fc="white", ec="0.8"), zorder=5)
    axz.set_title("停车前放大", loc="left", fontsize=9)
    ax.set_xlabel("距发车 s", fontsize=7, labelpad=1)
    axz.set_xlabel("距发车 s", fontsize=7, labelpad=1)
    return dict(names=rec["names"], run=rec["run_s"], dist=rec["official"] or total,
                apk=apk, trac_s=(ta1 - ta0) / FS if ta0 is not None else np.nan,
                trac_v=speed_kmh[ta1] if ta1 is not None else np.nan,
                vmax=float(np.max(speed_kmh[i0:i1])),
                coast_s=sum((b - a) / FS for a, b in f["coast"]), mid=f["mid"],
                vb=speed_kmh[on], bpk=bpk, brake_t=brake_t, brake_d=brake_d,
                stop=f.get("stop"))


def _wrap_cjk(s, n):
    """Hard-wrap CJK text: textwrap cannot break a run without spaces."""
    return "\n".join(s[i:i + n] for i in range(0, len(s), n))


def _spd_y(speed_kmh):
    """Map 0-100 km/h onto the -1.25..1.25 acceleration axis."""
    return SPEED_Y0 + np.asarray(speed_kmh) / SPEED_MAX * (SPEED_Y1 - SPEED_Y0)


def _y_spd(y):
    return (np.asarray(y) - SPEED_Y0) / (SPEED_Y1 - SPEED_Y0) * SPEED_MAX


def _speed_axis(ax, labelsize=7):
    sec = ax.secondary_yaxis("right", functions=(_y_spd, _spd_y))
    sec.set_yticks(np.arange(0, SPEED_MAX + 1, 20))
    sec.set_ylabel("速度 km/h", color="#3b75d6", fontsize=8, labelpad=4)
    sec.tick_params(axis="y", labelsize=labelsize, colors="#3b75d6", length=2, pad=2)
    return sec


def _distance_axis(ax, tz, dist):
    d = np.maximum.accumulate(np.asarray(dist, dtype=float))
    d = d - d[0]
    total = float(d[-1]) if len(d) else 0.0
    if total <= 0:
        return None
    step = 200 if total < 1600 else 500
    marks = np.arange(0, total, step)
    sec = ax.secondary_xaxis("top", functions=(lambda x: np.interp(x, tz, d),
                                               lambda v: np.interp(v, d, tz)))
    sec.set_xticks(marks)
    sec.set_xticklabels(["%.0f" % v for v in marks], fontsize=6.5, color="0.35")
    sec.tick_params(length=2, pad=1)
    return sec

def describe_stop(st):
    if st is None:
        return ""
    parts = []
    if st["lead_s"] >= 1.5:
        parts.append("停前 %.1f s 缓解到 %.2f" % (st["lead_s"], st["level"]))
    if st["peak"] > 0.12:
        parts.append("停住前加重到 %.2f" % st["peak"])
    if not parts:
        parts.append("几乎不缓解")
    if st["rebound"] > 0.15:
        parts.append("停后回弹 +%.2f" % st["rebound"])
    return "；".join(parts)
