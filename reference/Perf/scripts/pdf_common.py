# -*- coding: utf-8 -*-
"""Load built Perf intervals and rebuild the plotting record."""
import json
from pathlib import Path

import numpy as np
import pandas as pd

import perf_core as P
import metrolog_analysis as M

HERE = Path(__file__).resolve().parent
OUT = HERE.parent
KMH = M.KMH


def all_rows():
    df = pd.read_csv(OUT / "data/all_intervals.csv", encoding="utf-8-sig")
    return {(r["cls"], r["session"], int(r["k"])): r for _, r in df.iterrows()}


def npz_path(line_num, cls, session, k):
    d = OUT / "data" / f"line{line_num:02d}" / cls.replace("/", "_") / session
    return d / f"int{k:02d}.npz"


def load_rec(cls, session, k, row):
    p = npz_path(cls["num"], cls["key"], session, k)
    d = np.load(p)
    t, a1, v, speed, dist = d["t"], d["a1"], d["v"], d["speed"], d["dist"]
    gs = d["gps_speed"] if "gps_speed" in d else np.array([])
    gok = d["gps_ok"] if "gps_ok" in d else np.array([])
    if len(gs) != len(t):
        gs, gok = np.array([]), np.array([])
    mv = np.where(speed > 0.3)[0]
    i0, i1 = (int(mv[0]), int(mv[-1])) if len(mv) > 2 else (0, len(t) - 1)
    src = {"GPS": "GPS", "GPS+IMU": "GPS+IMU"}.get(str(row.get("rule", "IMU")), "IMU")
    m = dict(i0=i0, i1=i1,
             accel_plateau_mps2=float(row["accel"]) if pd.notna(row["accel"]) else np.nan,
             brake_plateau_mps2=float(row["brake"]) if pd.notna(row["brake"]) else np.nan,
             brake_start_speed_kmh=float(row["brake_start_kmh"]) if pd.notna(row["brake_start_kmh"]) else np.nan,
             v_max_kmh=float(row["vmax_kmh"]), run_time_s=float(row["run_s"]),
             distance_m=float(row["imu_dist_m"]), speed_source=src)
    f = P.features(t, a1, speed, m, None)
    g = dict(gps_cov=float(row["gps_cov"]) if pd.notna(row["gps_cov"]) else 0.0,
             gps_bias=float(row["gps_bias"]) if pd.notna(row["gps_bias"]) else np.nan,
             gps_rmse=float(row["gps_rmse"]) if pd.notna(row["gps_rmse"]) else np.nan,
             gps_lag=int(row["gps_lag"]) if pd.notna(row["gps_lag"]) else 0,
             gps_speed=gs if len(gs) else None, gps_ok=gok if len(gok) else None)
    frm = "" if pd.isna(row["frm"]) else str(row["frm"])
    to = "" if pd.isna(row["to"]) else str(row["to"])
    valid = bool(row["valid"])
    notes = "" if pd.isna(row["notes"]) else str(row["notes"])
    allr = "" if pd.isna(row["reasons"]) else str(row["reasons"])
    if valid:
        # A soft caveat is not a rejection: keep it out of the red "不可用" label.
        hard = ""
        notes = allr or notes
    else:
        soft = set(x for x in notes.split("；") if x)
        hard = "；".join(x for x in allr.split("；") if x and x not in soft)
        if not hard:
            hard = allr
    return dict(t=t, a1=a1, v=v, speed=speed, dist=dist, m=m, f=f, gps=g,
                names=(frm, to), run_s=float(row["run_s"]),
                official=float(row["official_m"]) if pd.notna(row["official_m"]) else None,
                scale=float(row["scale"]), ratio=float(row["ratio"]) if pd.notna(row["ratio"]) else np.nan,
                valid=valid, reasons=hard, notes=notes,
                k=k, session=session)
