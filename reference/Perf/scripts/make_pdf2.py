# -*- coding: utf-8 -*-
"""PDF 2: every usable final brake phase, aligned by time-to-stop and fitted to
one line.

Only IMU-speed intervals enter the fit.  The two non-IMU sessions (01A05 GPS only,
03A01 GPS+IMU) are drawn in grey for reference but excluded from the line.

Run from the repository root:
    py -3.14 reference/Perf/scripts/make_pdf2.py
"""
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from matplotlib.backends.backend_pdf import PdfPages  # noqa: E402
from matplotlib.lines import Line2D  # noqa: E402

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import metrolog_analysis as M  # noqa: E402
import pdf_common as PC  # noqa: E402
import perf_core as P  # noqa: E402
import registry as G  # noqa: E402

OUT = HERE.parent / "out"
KMH = M.KMH


def collect():
    rows = PC.all_rows()
    fits, refs = [], []
    for cls in G.CLASSES:
        for (c, sess, k), row in rows.items():
            if c != cls["key"] or not bool(row["valid"]):
                continue
            rec = PC.load_rec(cls, sess, k, row)
            f = rec["f"]
            on = f["onset"]
            i1 = rec["m"]["i1"]
            if on is None or f["brake"][0] is None or i1 <= on:
                continue
            j = np.arange(on, i1 + 1)
            tau = (j - on) / M.FS
            s = (i1 - j) / M.FS
            v = rec["v"][j] * KMH
            ok = v >= 3
            if ok.sum() < 20:
                continue
            a = float((s[ok] * v[ok]).sum() / (s[ok] ** 2).sum())  # km/h per s
            item = dict(cls=cls, sess=sess, k=k, s=s[ok], v=v[ok], a=a,
                        n=int(ok.sum()), rule=str(row["rule"]),
                        v0=float(v[ok][0]), T=float(tau[ok].max()),
                        brake=float(row["brake"]) if np.isfinite(row["brake"]) else np.nan)
            if item["rule"] == "IMU":
                fits.append(item)
            else:
                refs.append(item)
    return fits, refs


def pooled(fits):
    num = den = 0.0
    pts = 0
    all_s, all_v = [], []
    for it in fits:
        num += float((it["s"] * it["v"]).sum())
        den += float((it["s"] ** 2).sum())
        pts += it["n"]
        all_s.append(it["s"])
        all_v.append(it["v"])
    a = num / den
    s = np.concatenate(all_s)
    v = np.concatenate(all_v)
    r2 = 1 - (((v - a * s) ** 2).sum() / ((v - v.mean()) ** 2).sum())
    return a, r2, pts


def class_stats(fits):
    out = []
    for cls in G.CLASSES:
        xs = [it for it in fits if it["cls"]["key"] == cls["key"]]
        if not xs:
            continue
        a = np.array([it["a"] for it in xs]) / KMH
        bp = np.array([it["brake"] for it in xs if np.isfinite(it["brake"])])
        v0 = np.array([it["v0"] for it in xs])
        T = np.array([it["T"] for it in xs])
        out.append(dict(cls=cls, n=len(xs),
                        a=float(np.median(a)), q1=float(np.percentile(a, 25)),
                        q3=float(np.percentile(a, 75)),
                        brake=float(np.median(bp)) if len(bp) else np.nan,
                        v0=float(np.median(v0)), T=float(np.median(T))))
    return out


def main():
    fits, refs = collect()
    a_kmh, r2, npts = pooled(fits)
    a_ms = a_kmh / KMH
    stats = class_stats(fits)
    per_interval = np.array([it["a"] for it in fits]) / KMH
    med = float(np.median(per_interval))
    q1, q3 = np.percentile(per_interval, [25, 75])

    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / "Perf-2-制动拟合.pdf"
    fig = plt.figure(figsize=(19, 13))
    fig.text(0.5, 0.975, "全部线路 · 全部车型 · 到站制动拟合成一条线",
             fontsize=21, fontweight="bold", ha="center")
    fig.text(0.5, 0.940,
             "每个站间取最后一段制动，按“距停住时间”对齐；v = a·τ 过原点拟合。"
             " 只用 IMU 速度，GPS 只作核对。",
             fontsize=10.5, ha="center", color="0.3")

    ax = fig.add_axes([0.055, 0.36, 0.545, 0.55])
    for it in fits:
        step = max(1, len(it["s"]) // 350)
        ax.plot(it["s"][::step], it["v"][::step], color=it["cls"]["color"],
                lw=0.75, alpha=0.16)
    for it in refs:
        step = max(1, len(it["s"]) // 350)
        ax.plot(it["s"][::step], it["v"][::step], color="0.55", lw=0.8, ls=":", alpha=0.6)
    smax = max(it["s"].max() for it in fits + refs)
    xx = np.linspace(0, smax * 1.02, 200)
    ax.plot(xx, a_kmh * xx, color="k", lw=2.6, zorder=5)
    ax.set_xlim(0, smax * 1.02)
    ax.set_ylim(0, 100)
    ax.grid(alpha=0.3)
    ax.set_xlabel("距停住时间 τ / s", fontsize=10)
    ax.set_ylabel("速度 km/h", fontsize=10)
    ax.set_title("105 段 IMU 站间；一条过原点直线", loc="left", fontsize=12, fontweight="bold")
    ax.text(0.975, 0.955,
            "拟合  v = %.3f · τ\n（a = %.3f m/s² = %.2f km/h/s）\nR² = %.3f\n"
            "105 段 / 10 种车型 / %d 个采样点" % (a_kmh, a_ms, a_kmh, r2, npts),
            transform=ax.transAxes, ha="right", va="top", fontsize=10,
            bbox=dict(fc="white", ec="0.3", lw=0.8, boxstyle="round,pad=0.5"), zorder=6)
    ax.text(0.015, 0.03,
            "灰点线：01A05（GPS 速度）、03A01（GPS+IMU 混合），不参与拟合。",
            transform=ax.transAxes, fontsize=7.5, color="0.35")

    # Per-class median deceleration, so the spread behind the single line is visible.
    axb = fig.add_axes([0.665, 0.36, 0.30, 0.55])
    ys = np.arange(len(stats))
    axb.barh(ys, [s["a"] for s in stats], color=[s["cls"]["color"] for s in stats],
             alpha=0.85, height=0.62)
    axb.axvline(a_ms, color="k", ls="--", lw=1.4)
    axb.set_yticks(ys)
    axb.set_yticklabels(["%s %s" % (s["cls"]["line"], s["cls"]["name"]) for s in stats],
                        fontsize=8.5)
    axb.invert_yaxis()
    axb.set_xlim(0, 0.85)
    axb.set_xlabel("每段自己的 a / m/s²（中位数）", fontsize=9)
    axb.grid(axis="x", alpha=0.3)
    axb.set_title("车型之间：0.55–0.72 m/s²（黑虚线 = 全部 %.3f）" % a_ms,
                  loc="left", fontsize=9.5, fontweight="bold")
    for y, s in zip(ys, stats):
        axb.text(s["a"] + 0.008, y, "%d 段" % s["n"], va="center", fontsize=7.5, color="0.3")

    # Table
    axt = fig.add_axes([0.055, 0.045, 0.60, 0.26])
    axt.axis("off")
    data = []
    for s in stats:
        data.append([s["cls"]["line"], s["cls"]["name"], str(s["n"]),
                     "%.2f" % s["a"], "%.2f–%.2f" % (s["q1"], s["q3"]),
                     "%.0f" % s["v0"], "%.0f" % s["T"],
                     "%.2f" % s["brake"] if np.isfinite(s["brake"]) else "–"])
    tab = axt.table(cellText=data,
                    colLabels=["线路", "车型", "段数", "a 中位", "a 四分位", "制动初速",
                               "制动时长 s", "平台 m/s²"],
                    loc="upper left", cellLoc="center")
    tab.auto_set_font_size(False)
    tab.set_fontsize(8.2)
    tab.scale(1, 1.28)
    for j in range(8):
        tab[0, j].set_text_props(fontweight="bold")
        tab[0, j].set_facecolor("#e8edf5")

    fig.text(0.675, 0.295,
             "读法", fontsize=10, fontweight="bold", color="0.2")
    fig.text(0.675, 0.265,
             "· 一条线只描述“从制动开始到停住”的平均减速度；实际减速度前段小、后段大，"
             "所以单段拟合的 a 会比制动平台略低。",
             fontsize=8.2, color="0.3", wrap=True)
    fig.text(0.675, 0.215,
             "· 每段自己的 a 中位数 %.3f m/s²（四分位 %.3f–%.3f），"
             "车型中位数 0.55–0.72。" % (med, q1, q3),
             fontsize=8.2, color="0.3", wrap=True)
    fig.text(0.675, 0.170,
             "· 未纳入：24 段不可用（姿态变化、零速残差、GPS 冲突等），以及 01A05/03A01。",
             fontsize=8.2, color="0.3", wrap=True)
    fig.text(0.675, 0.125,
             "· v 用原始 IMU 速度，没有按官方站距缩放；τ 从最后一次制动开始算，"
             "含调速后二次制动的情况取最后一次。",
             fontsize=8.2, color="0.3", wrap=True)

    # legend
    handles = [Line2D([0], [0], color=c["color"], lw=1.6) for c in G.CLASSES
               if any(s["cls"]["key"] == c["key"] for s in stats)]
    labels = ["%s %s" % (c["line"], c["name"]) for c in G.CLASSES
              if any(s["cls"]["key"] == c["key"] for s in stats)]
    fig.legend(handles, labels, loc="lower center", ncol=5, fontsize=7.5,
               frameon=False, bbox_to_anchor=(0.5, 0.006))

    with PdfPages(path, metadata={"Title": "全部车型到站制动拟合"}) as pdf:
        pdf.savefig(fig)
    plt.close(fig)
    print("wrote", path)
    print("a=%.4f km/h/s (%.4f m/s2), R2=%.4f, intervals=%d, points=%d" %
          (a_kmh, a_ms, r2, len(fits), npts))
    print("per-interval median %.4f m/s2, IQR %.4f-%.4f" % (med, q1, q3))


if __name__ == "__main__":
    main()
