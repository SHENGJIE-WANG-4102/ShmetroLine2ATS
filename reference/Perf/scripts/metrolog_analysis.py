"""MetroLog 乘车记录 → 站间运行参数（加速度平台、制动平台、冲击率、速度、保速平台）。

用法：
    python metrolog_analysis.py <session_dir> <segments.json|-> <out.csv>

`segments.json` 为 `-` 或 `auto` 时从 markers.csv 自动分区间；没有 markers（例如 14 号线那次）
时传 reference 里已有的 segments.json。传 `accel` 或 `accel:站1,站2,…` 时不看 markers，
全程按加速度+气压找停站（2026-12-04 两趟只打了第一站的标记）；给了站名就要求停站数对上。JSON 元素：
    {"ta": 积分起点, "tb": 积分终点,
     "pre": [静止窗起, 静止窗止],   # 可选，默认取 ta 前最后 12 s
     "post": [静止窗起, 静止窗止]}  # 可选，默认取 tb 后 2–18 s

方法要点（2026-12-01/02 数据上验证）：
1. 不用 game rotation vector 把加速度转到世界坐标：它把持续加速度当倾斜吃掉，起步/制动平台
   会消失。这里在手机坐标系里算，重力取前后两个静止窗的中位数，中间线性插值。
2. 不用陀螺仪积分跟踪重力方向：几分钟漂 2–9°，等于 0.3–1.5 m/s² 的误差。
3. 去掉重力后取水平分量，主成分方向为列车纵向；投影后 1 Hz 低通。平台值用**没有**去漂移的
   低通信号读，速度积分才做首尾零速去漂移。
4. 高架段速度用 GPS（只取速度精度合格的点），进隧道/停站前后用 IMU 补齐；保速平台在
   |a| < 0.07 m/s² 且持续 ≥ 6 s 时输出。
5. 点标记时手指敲屏会在加速度上留下 0.3–1 m/s²、约 1 s 的尖峰；平台统计避开标记 ±1.5 s。
6. 停稳后又移动不到 100 m 的区间标记为「补位」，不算新的站间。

误差：加/减速度平台约 ±0.05 m/s²；速度、距离是积分值，约 ±15–20%；冲击率只是量级参考。
"""
import json
import os
import sys

import numpy as np
import pandas as pd
from scipy.signal import butter, sosfiltfilt

FS = 100.0  # 统一重采样到 100 Hz
KMH = 3.6


def lp(x, fc, fs=FS, order=4):
    sos = butter(order, fc, "low", fs=fs, output="sos")
    return sosfiltfilt(sos, x, axis=0)


def moving(x, seconds, fs=FS):
    n = max(1, int(seconds * fs))
    return pd.Series(x).rolling(n, center=True, min_periods=1).mean().to_numpy()


def trapz(x, dx=1 / FS):
    """numpy 2 removed trapz; keep working on both."""
    fn = getattr(np, "trapezoid", None) or getattr(np, "trapz")
    return fn(x, dx=dx)


def load(session_dir):
    a = pd.read_csv(f"{session_dir}/accel.csv")
    if a.empty:
        raise SystemExit(f"{session_dir}/accel.csv is empty")
    t0 = int(a.t_ns.iloc[0])
    ta = (a.t_ns.values - t0) / 1e9
    T = np.arange(0, ta[-1], 1 / FS)
    A = np.stack([np.interp(T, ta, a[c].values) for c in "xyz"], 1)
    return T, A, t0


def load_optional_csv(path):
    if not os.path.exists(path):
        return pd.DataFrame()
    try:
        df = pd.read_csv(path)
    except pd.errors.EmptyDataError:
        return pd.DataFrame()
    return df if not df.empty else pd.DataFrame()


def load_gps(session_dir, t0):
    df = load_optional_csv(f"{session_dir}/gps.csv")
    if df.empty or "speed" not in df:
        return None
    t = (df.t_ns.values - t0) / 1e9
    speed = pd.to_numeric(df["speed"], errors="coerce").to_numpy()
    sa = pd.to_numeric(df.get("speedAccuracy", pd.Series(index=df.index, dtype=float)),
                       errors="coerce").fillna(0).to_numpy()
    acc = pd.to_numeric(df.get("accuracy", pd.Series(index=df.index, dtype=float)),
                        errors="coerce").fillna(0).to_numpy()
    ok = np.isfinite(speed) & (speed >= 0) & (speed < 60)
    ok &= ((sa > 0) & (sa <= 1.0)) | ((sa <= 0) & (acc > 0) & (acc <= 15))
    if not ok.any():
        return None
    lat = pd.to_numeric(df.get("lat", pd.Series(index=df.index, dtype=float)), errors="coerce").to_numpy()
    lon = pd.to_numeric(df.get("lon", pd.Series(index=df.index, dtype=float)), errors="coerce").to_numpy()
    return {"t": t[ok], "speed": speed[ok], "lat": lat[ok], "lon": lon[ok]}


def load_markers(session_dir):
    return load_optional_csv(f"{session_dir}/markers.csv")


def cell(row, name):
    value = row.get(name)
    if value is None or (isinstance(value, float) and np.isnan(value)):
        return ""
    return str(value).strip()


def markers_by_seq(markers):
    """Applies undo/note rows and returns markers that are still active, oldest first."""
    active = {}
    for _, r in markers.iterrows():
        typ = str(r.get("type", "")).strip()
        seq = int(r.get("seq", 0))
        ns = int(r.get("t_ns", 0))
        if typ == "undo":
            active.pop(seq, None)
        elif typ == "note":
            if seq in active:
                active[seq]["note"] = cell(r, "note")
        elif typ in ("stop", "start", "door_open", "door_close"):
            active[seq] = {
                "seq": seq,
                "type": typ,
                "t_ns": ns,
                "note": cell(r, "note"),
                "station": cell(r, "station") or (cell(r, "note") if typ == "stop" else ""),
            }
    return sorted(active.values(), key=lambda m: m["t_ns"])


def segments_from_markers(markers, t0):
    """Start→stop pairs. A missing stop closes at the preceding door_close."""
    ev = markers_by_seq(markers)
    segs = []
    start = None
    last_door_close = None
    last_station = ""
    for m in ev:
        typ = m["type"]
        if typ == "stop" and start is None:
            # a stop while no segment is open (recording starts at a station) names the
            # departure station for the next segment
            last_station = m["station"] or last_station
        if typ == "start":
            if start is not None:
                end_ns = last_door_close if last_door_close and last_door_close > start["t_ns"] else m["t_ns"] - 20e9
                if end_ns > start["t_ns"]:
                    segs.append({
                        "start": start,
                        "stop": {"t_ns": end_ns, "station": "", "note": ""},
                        "stop_source": "door_close",
                        "from_station": last_station,
                    })
            start = m
            last_door_close = None
        elif typ == "stop" and start is not None:
            segs.append({
                "start": start,
                "stop": m,
                "stop_source": "stop",
                "from_station": last_station,
            })
            last_station = m["station"] or last_station
            start = None
        elif typ == "door_close" and start is not None:
            last_door_close = m["t_ns"]
    return [{
        "ta": (s["start"]["t_ns"] - t0) / 1e9,
        "tb": (s["stop"]["t_ns"] - t0) / 1e9,
        "from_station": s["from_station"],
        "to_station": s["stop"]["station"],
        "stop_source": s["stop_source"],
        "note": "",
    } for s in segs if s["stop"]["t_ns"] > s["start"]["t_ns"]]


def runs(mask, max_gap):
    """[start, end) index pairs of True runs, merging gaps shorter than max_gap samples."""
    out = []
    start = None
    for i, c in enumerate(mask):
        if c and start is None:
            start = i
        elif not c and start is not None:
            if out and start - out[-1][1] < max_gap:
                out[-1][1] = i
            else:
                out.append([start, i])
            start = None
    if start is not None:
        if out and start - out[-1][1] < max_gap:
            out[-1][1] = len(mask)
        else:
            out.append([start, len(mask)])
    return [tuple(r) for r in out]


def auto_segments_from_accel(T, A, pressure, t0, stations=None):
    """Stops from the IMU, for recordings without (or with too few) markers.

    Pass 1: coarse stop blocks = low vibration and flat pressure for >= 15 s (gaps < 6 s merged).
    Pass 2: inside each block the train is standing only where the 1 s low-passed accel vector
    is within 0.15 m/s^2 of the rest gravity (braking sits ~0.55 off, traction ~1.0). Smooth ATO traction and braking are as quiet as a dwell, so pass 1
    alone overstates each dwell and cuts every run short (2026-12-04 data). The rest gravity is
    the densest vector pooled over the blocks within +-10 min, not per block: a 15-20 s braking
    tail at a steady 0.55 m/s^2 can outnumber a noisy dwell inside one block (Line 10, 12-04),
    while across several stops the standing vector always wins. A per-block rest would then
    read the braking as standing and the 3-6 degree gap as "the phone moved".
    Blocks much shakier than the ride's typical stop are constant-speed running on viaduct
    (no piston wind, so pressure is flat too), not stops. `stations` names the stops in order.
    """
    mag = np.linalg.norm(A, axis=1)
    vib = pd.Series(mag).rolling(int(2 * FS), center=True, min_periods=20).std().to_numpy()
    calm = np.nan_to_num(vib, nan=9) < 0.10
    if pressure is not None:
        pr = pd.Series(np.interp(T, pressure["t"], pressure["hpa"])).rolling(
            int(2 * FS), center=True, min_periods=10).std().to_numpy()
        calm &= np.nan_to_num(pr, nan=9) < 0.03
    blocks = [(a, b) for a, b in runs(calm, int(6 * FS)) if (b - a) / FS >= 15.0]
    low = pd.DataFrame(A).rolling(int(FS), center=True, min_periods=10).mean().to_numpy()
    found = []
    for i0, i1 in blocks:
        mid = (i0 + i1) / 2
        pool = np.concatenate([low[a:b:30] for a, b in blocks if abs((a + b) / 2 - mid) <= 600 * FS])
        dense = (np.linalg.norm(pool[:, None, :] - pool[None, :, :], axis=2) < 0.05).sum(1)
        rest = pool[np.argmax(dense)]
        # Boarding shakes the car, so the quiet block can end before the doors close; follow the
        # gravity vector up to 60 s past the block on both sides instead.
        w0, w1 = max(0, i0 - int(60 * FS)), min(len(low), i1 + int(60 * FS))
        standing = np.linalg.norm(low[w0:w1] - rest, axis=1) < 0.15
        spans = [(w0 + a, w0 + b) for a, b in runs(standing, int(6 * FS))  # door bumps
                 if w0 + a < i1 and w0 + b > i0]
        if not spans:
            continue
        j0, j1 = max(spans, key=lambda r: min(r[1], i1) - max(r[0], i0))
        if (j1 - j0) / FS >= 5.0:
            found.append((j0, j1, float(np.nanmedian(vib[j0:j1]))))
    # How quiet a standing train is depends on where the phone lies (seat, hand, lap), so the
    # viaduct-running cut is relative: 1.6x the ride's typical stop vibration (~0.08 on 12-04
    # Line 2 with stops at 0.04-0.07; Line 10 stops sit at 0.08-0.10).
    typical = np.median([v for _, _, v in found]) if found else 0.0
    stops = [(a / FS, b / FS) for a, b, v in found if v < 1.6 * typical]
    if stations and len(stations) != len(stops):
        raise SystemExit(f"found {len(stops)} stops {[(round(a), round(b)) for a, b in stops]} "
                         f"but {len(stations)} station names were given")
    names = stations or [""] * len(stops)
    segs = []
    for k, ((a0, a1), (b0, b1)) in enumerate(zip(stops, stops[1:])):
        segs.append({"ta": a1, "tb": b0,
                     "pre": [max(a0, a1 - 14.0), a1 - 0.5], "post": [b0 + 0.5, min(b0 + 16.0, b1)],
                     "dwell_before_s": round(a1 - a0, 1), "dwell_after_s": round(b1 - b0, 1),
                     "from_station": names[k], "to_station": names[k + 1],
                     "stop_source": "auto", "note": ""})
    return segs


def windows_for(ta, tb, prev_tb, next_ta):
    # The start marker is pressed about 1 s after the real departure; end the gravity
    # window 2 s before it, otherwise the first seconds of traction leak into gravity.
    pre_end = ta - 2.0
    pre_start = max(ta - 14.0, prev_tb + 1.0 if prev_tb is not None else ta - 14.0)
    if pre_end - pre_start < 3.0:
        pre_start = ta - 8.0
    post_start = tb + 2.0
    post_end = tb + 18.0
    if next_ta is not None:
        post_end = min(post_end, next_ta - 1.0)
    if post_end - post_start < 3.0:
        post_end = tb + 8.0
    return [pre_start, pre_end], [post_start, post_end]


def gravity_change_deg(T, A, pre, post):
    """Angle between the rest gravity before departure and after arrival. Above ~1.5° the phone
    was moved in between and the linear gravity interpolation (so speed/distance) is unusable."""
    g0 = np.median(A[(T >= pre[0]) & (T < pre[1])], 0)
    g1 = np.median(A[(T >= post[0]) & (T < post[1])], 0)
    c = g0 @ g1 / (np.linalg.norm(g0) * np.linalg.norm(g1))
    return float(np.degrees(np.arccos(np.clip(c, -1.0, 1.0))))


def interval(T, A, ta, tb, pre, post):
    """返回 t, 平台用纵向加速度(1 Hz 低通), 速度(m/s), 零速约束的漂移量。"""
    ip = (T >= pre[0]) & (T < pre[1])
    iq = (T >= post[0]) & (T < post[1])
    if ip.sum() < 50 or iq.sum() < 50:
        return None
    g0, g1 = np.median(A[ip], 0), np.median(A[iq], 0)
    i0, i1 = np.searchsorted(T, ta), np.searchsorted(T, tb)
    n = i1 - i0
    if n < 100:
        return None
    gb = g0[None] + np.linspace(0, 1, n)[:, None] * (g1 - g0)[None]
    lin = A[i0:i1] - gb
    gh = gb / np.linalg.norm(gb, axis=1, keepdims=True)
    hor = lin - (lin * gh).sum(1, keepdims=True) * gh
    try:
        _, vecs = np.linalg.eigh(np.cov(lp(hor, 0.2).T))
        axis = vecs[:, -1]
    except Exception:
        axis = np.array([1.0, 0.0, 0.0])
    a1_raw = lp((hor * axis).sum(1), 1.0)
    tt = np.arange(n) / FS
    v0 = np.cumsum(a1_raw) / FS
    drift = v0[-1] / tt[-1] if tt[-1] > 0 else 0.0
    v = v0 - drift * tt
    # The old reference script subtracts the zero-velocity drift from the acceleration too.
    # That is right when the drift is small (integration bias), but a >0.1 m/s² drift means
    # the gravity model itself is inconsistent (the phone moved slowly); subtracting it then
    # shifts the whole plateau. Keep the raw acceleration in that case (line 4, 2026-12-02).
    a1_plateau = a1_raw - drift if abs(drift) <= 0.1 else a1_raw
    if v.mean() < 0:
        v, a1_plateau = -v, -a1_plateau
    return T[i0:i1], a1_plateau, v, float(drift)


def gps_for_segment(T, gps, ta, tb):
    if gps is None or len(gps["t"]) == 0:
        return None, None
    gs = np.interp(T, gps["t"], gps["speed"], left=np.nan, right=np.nan)
    # nearest accepted fix within 3 s
    idx = np.searchsorted(gps["t"], T)
    d = np.full_like(T, np.inf)
    left = np.clip(idx - 1, 0, len(gps["t"]) - 1)
    right = np.clip(idx, 0, len(gps["t"]) - 1)
    d = np.minimum(np.abs(gps["t"][left] - T), np.abs(gps["t"][right] - T))
    ok = (d <= 3.0) & (T > ta + 3.0) & (T < tb - 3.0) & np.isfinite(gs)
    return gs, ok


def blend_speed(v, gps_speed, gps_ok):
    if gps_speed is None:
        return v.copy(), np.zeros(len(v), dtype=bool)
    speed = v.copy()
    speed[gps_ok] = gps_speed[gps_ok]
    # one-second smoothing across the seams; keep the ends from the IMU (zero-ish)
    return moving(speed, 1.0), gps_ok


def find_holds(T, speed, a, i0, i1, gps):
    """|a| < 0.07 m/s² for at least 6 s, speed above 10.8 km/h, away from the endpoints."""
    hold = (np.abs(a) < 0.07) & (speed > 3.0)
    hold[:i0 + int(5 * FS)] = False
    hold[i1 - int(5 * FS):] = False
    idx = np.where(hold)[0]
    if len(idx) == 0:
        return []
    blocks = []
    s0 = p = idx[0]
    for k in idx[1:]:
        if k - p > FS:  # allow 1 s gaps
            blocks.append((s0, p))
            s0 = k
        p = k
    blocks.append((s0, p))
    out = []
    for s, e in blocks:
        if (e - s) / FS < 6.0:
            continue
        mid = (s + e) // 2
        dist = trapz(speed[i0:s + 1]) if s > i0 else 0.0
        lat = lon = float("nan")
        if gps is not None and len(gps["t"]):
            lat = float(np.interp(T[mid], gps["t"], gps["lat"]))
            lon = float(np.interp(T[mid], gps["t"], gps["lon"]))
        out.append({
            "start_s": s / FS,
            "t_in_interval_s": s / FS,
            "duration_s": (e - s) / FS,
            "speed_kmh": float(np.median(speed[s:e + 1]) * KMH),
            "speed_std_kmh": float(np.std(speed[s:e + 1]) * KMH),
            "dist_from_depart_m": float(dist),
            "lat": lat,
            "lon": lon,
        })
    return out


def dep_plateau(a, i0, i1):
    seg = a[i0:min(i1, i0 + int(30 * FS))]
    if len(seg) == 0 or not np.isfinite(seg).any() or seg.max() <= 0:
        return float("nan")
    return float(np.median(seg[seg > 0.85 * seg.max()]))


def brake_block(a, i0, i1):
    if i1 - i0 <= 10:
        return None, None
    amin = np.percentile(a[i0:i1], 1)
    if not np.isfinite(amin):
        return None, None
    # 0.5*amin follows the sustained service-brake plateau; the old 0.7*amin only kept
    # the deepest samples and often split the plateau into <5 s fragments.
    idx = np.where(a[i0:i1] < 0.5 * amin)[0] + i0
    if len(idx) == 0:
        return None, None
    blocks = []
    s0 = p = idx[0]
    for k in idx[1:]:
        if k - p > FS:
            blocks.append((s0, p))
            s0 = k
        p = k
    blocks.append((s0, p))
    long = [b for b in blocks if b[1] - b[0] >= int(5 * FS)]
    return long[-1] if long else (None, None)


def metrics(t, a1, v, speed, gps_ok, a_gps):
    mv = np.where(v > 0.3)[0]
    if len(mv) < 10:
        return None
    i0, i1 = mv[0], mv[-1]
    rt = (i1 - i0) / FS
    dist = trapz(speed[i0:i1]) if i1 > i0 else 0.0
    apk = dep_plateau(a1, i0, i1)
    traction_source = "IMU"
    # A plateau outside 0.4–1.25 m/s² is not a train: the phone moved or gravity is bad.
    # Above ground the GPS speed derivative is the better witness (reference line 11).
    if a_gps is not None and gps_ok is not None and \
            (not np.isfinite(apk) or apk > 1.25 or apk < 0.4) and \
            gps_ok[i0:min(i1, i0 + int(30 * FS))].mean() > 0.5:
        g = dep_plateau(a_gps, i0, i1)
        if np.isfinite(g):
            apk, traction_source = g, "GPS"

    b_start, b_end = brake_block(a1, i0, i1)
    brake_source = "IMU"
    if a_gps is not None and gps_ok is not None and \
            (b_start is None or abs(float(np.median(a1[b_start:b_end]))) > 1.5) and \
            gps_ok[max(i0, i1 - int(30 * FS)):i1].mean() > 0.5:
        gs, ge = brake_block(a_gps, i0, i1)
        if gs is not None:
            b_start, b_end, brake_source = gs, ge, "GPS"
    bpk = abs(float(np.median(a1[b_start:b_end]))) if b_start is not None else float("nan")
    if b_start is not None and brake_source == "GPS":
        bpk = abs(float(np.median(a_gps[b_start:b_end])))
    da = np.gradient(lp(a1, 0.7)) * FS
    brake_start_speed = float(v[b_start] * KMH) if b_start is not None else float("nan")
    brake_dist = float(trapz(speed[b_start:i1])) if b_start is not None else float("nan")
    coverage = float(gps_ok.mean()) if gps_ok is not None else 0.0
    source = "GPS" if coverage > 0.6 else ("IMU" if coverage < 0.2 else "GPS+IMU")
    return dict(
        depart_s=float(t[i0]), arrive_s=float(t[i1]), run_time_s=float(rt),
        distance_m=float(dist), v_max_kmh=float(np.max(speed[i0:i1]) * KMH),
        v_avg_kmh=float(dist / rt * KMH) if rt > 0 else float("nan"),
        accel_plateau_mps2=apk,
        traction_source=traction_source,
        accel_jerk_mps3=float(da[i0:i0 + int(30 * FS)].max()) if np.isfinite(apk) else float("nan"),
        brake_start_speed_kmh=brake_start_speed,
        brake_plateau_mps2=bpk,
        brake_source=brake_source,
        brake_plateau_s=float((b_end - b_start) / FS) if b_start is not None else float("nan"),
        brake_jerk_mps3=float(abs(np.min(da[b_start:b_end + 100]))) if b_start is not None else float("nan"),
        brake_time_s=float((i1 - b_start) / FS) if b_start is not None else float("nan"),
        brake_distance_m=brake_dist,
        gps_coverage=coverage,
        speed_source=source,
        i0=i0, i1=i1,
    )


def load_session(session_dir):
    T, A, t0 = load(session_dir)
    pressure = load_optional_csv(f"{session_dir}/pressure.csv")
    pressure_data = None
    if not pressure.empty:
        pressure_data = {"t": (pressure.t_ns.values - t0) / 1e9, "hpa": pressure.hPa.values}
    gps = load_gps(session_dir, t0)
    if gps is not None:
        gps["t_abs"] = gps["t"] + t0
    return {"dir": session_dir, "T": T, "A": A, "t0": t0, "gps": gps,
            "markers": load_markers(session_dir), "pressure": pressure_data}


def segments_for(sess, seg_spec):
    """seg_spec: segments.json path, "accel[:站1,站2,…]", or "-"/"auto" (markers, else IMU)."""
    T, A, t0 = sess["T"], sess["A"], sess["t0"]
    if seg_spec and seg_spec.lower().startswith("accel"):
        # markers too sparse (only the first stations tapped): segment every stop from the IMU
        names = seg_spec.split(":", 1)[1].split(",") if ":" in seg_spec else None
        return auto_segments_from_accel(T, A, sess["pressure"], t0, names)
    if seg_spec and seg_spec.lower() not in ("-", "auto", "none"):
        segs = json.load(open(seg_spec, encoding="utf-8"))
        for s in segs:
            s.setdefault("from_station", "")
            s.setdefault("to_station", "")
            s.setdefault("stop_source", "json")
        return segs
    if not sess["markers"].empty:
        return segments_from_markers(sess["markers"], t0)
    return auto_segments_from_accel(T, A, sess["pressure"], t0)


def analyse_segments(sess, segs):
    """One dict per usable segment: the time series (t, a1, v, speed, used_gps) and metrics."""
    T, A, gps = sess["T"], sess["A"], sess["gps"]
    out = []
    prev_tb = None
    for k, s in enumerate(segs, 1):
        ta, tb = float(s["ta"]), float(s["tb"])
        next_ta = float(segs[k]["ta"]) if k < len(segs) else None
        pre, post = s.get("pre"), s.get("post")
        if not pre or not post:
            pre, post = windows_for(ta, tb, prev_tb, next_ta)
        prev_tb = tb
        res = interval(T, A, ta, tb, pre, post)
        if res is None:
            continue
        t, a1, v, drift = res
        gs, ok = gps_for_segment(T, gps, ta, tb)
        # slice the segment arrays (interval returns exactly [ta,tb))
        if gs is not None:
            idx0, idx1 = np.searchsorted(T, ta), np.searchsorted(T, tb)
            gs, ok = gs[idx0:idx1], ok[idx0:idx1]
            if len(gs) != len(t):
                gs = gs[:len(t)] if len(gs) > len(t) else np.pad(gs, (0, len(t) - len(gs)), constant_values=np.nan)
                ok = ok[:len(t)] if len(ok) > len(t) else np.pad(ok, (0, len(t) - len(ok)), constant_values=False)
        speed, used_gps = blend_speed(v, gs, ok) if gs is not None else (v.copy(), np.zeros(len(v), dtype=bool))
        a_speed = moving(np.gradient(moving(speed, 3.0), 1 / FS), 1.0)
        a_gps = a_speed if gs is not None else None
        m = metrics(t, a1, v, speed, ok, a_gps)
        if m is None:
            continue
        tilt = gravity_change_deg(T, A, pre, post)
        valid = bool(
            tilt <= 1.5
            and np.isfinite(m["v_max_kmh"]) and m["v_max_kmh"] <= 120
            and (not np.isfinite(m["accel_plateau_mps2"]) or 0.3 <= m["accel_plateau_mps2"] <= 1.3)
            and (not np.isfinite(m["brake_plateau_mps2"]) or 0.1 <= m["brake_plateau_mps2"] <= 1.5)
        )
        # speed holds: GPS-derived derivative where GPS is used, IMU 1 Hz elsewhere
        a_hold = np.where(used_gps, a_speed, a1) if gs is not None and used_gps.any() else a1
        out.append({"k": k, "seg": s, "t": t, "a1": a1, "v": v, "speed": speed, "used_gps": used_gps,
                    "drift": drift, "m": m, "tilt": tilt, "valid": valid,
                    "holds": find_holds(t, speed, a_hold, m["i0"], m["i1"], gps)})
    return out


def main(session_dir, seg_json, out_csv):
    sess = load_session(session_dir)
    rows = []
    holds_all = []
    for r in analyse_segments(sess, segments_for(sess, seg_json)):
        k, s, m, tilt, valid = r["k"], r["seg"], r["m"], r["tilt"], r["valid"]
        for h in r["holds"]:
            holds_all.append({
                "session": os.path.basename(os.path.normpath(session_dir)),
                "interval": k,
                "from_station": s.get("from_station", ""),
                "to_station": s.get("to_station", ""),
                **h,
            })
        row = {
            "interval": k,
            "from_station": s.get("from_station", ""),
            "to_station": s.get("to_station", ""),
            **{key: m[key] for key in (
                "depart_s", "arrive_s", "run_time_s", "distance_m", "v_max_kmh", "v_avg_kmh",
                "accel_plateau_mps2", "accel_jerk_mps3", "brake_start_speed_kmh",
                "brake_plateau_mps2", "brake_plateau_s", "brake_jerk_mps3",
                "brake_time_s", "brake_distance_m", "gps_coverage", "speed_source",
                "traction_source", "brake_source")},
            "dwell_before_s": s.get("dwell_before_s", np.nan),
            "phone_tilt_deg": tilt,
            "repositioning": bool(m["distance_m"] < 100.0 and m["run_time_s"] < 30.0),
            "valid": valid,
            "note": s.get("note", ""),
        }
        if row["repositioning"] and not row["note"]:
            row["note"] = "补位"
        if not valid and not row["note"]:
            row["note"] = ("手机姿态变了，速度/距离不可用" if tilt > 1.5
                           else "数据不可用（手机移动/下车走动）")
        rows.append(row)

    # station intervals skip 补位 and invalid rows
    station_no = 0
    for row in rows:
        if row["valid"] and not row["repositioning"]:
            station_no += 1
            row["station_interval"] = station_no
        else:
            row["station_interval"] = None

    df = pd.DataFrame(rows)
    if not df.empty:
        df.round(3).to_csv(out_csv, index=False, encoding="utf-8-sig")
    out_dir = os.path.dirname(os.path.abspath(out_csv)) or "."
    holds_csv = os.path.join(out_dir, "speed_holds.csv")
    pd.DataFrame(holds_all).round(3).to_csv(holds_csv, index=False, encoding="utf-8-sig")
    if not df.empty:
        cols = ["interval", "station_interval", "from_station", "to_station", "run_time_s",
                "distance_m", "v_max_kmh", "accel_plateau_mps2", "traction_source",
                "brake_start_speed_kmh", "brake_plateau_mps2", "brake_source",
                "speed_source", "repositioning", "valid", "note"]
        print(df[cols].round(2).to_string(index=False))
    if holds_all:
        print("\nspeed holds:")
        print(pd.DataFrame(holds_all)[["interval", "start_s", "duration_s", "speed_kmh", "dist_from_depart_m"]]
              .round(1).to_string(index=False))


if __name__ == "__main__":
    if len(sys.argv) < 3:
        raise SystemExit("usage: metrolog_analysis.py <session_dir> <segments.json|-> <out.csv>")
    out = sys.argv[3] if len(sys.argv) > 3 else "intervals.csv"
    main(sys.argv[1], sys.argv[2], out)
