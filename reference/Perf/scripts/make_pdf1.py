# -*- coding: utf-8 -*-
"""PDF 1: every measured interval, sorted by line then vehicle class.

Main panel: longitudinal acceleration and IMU speed (GPS dashed as the independent
check).  Right panel: zoom on the final brake application.  Intervals that fail the
validity checks are kept and labelled with the reason.

Run from the repository root:
    py -3.14 reference/Perf/scripts/make_pdf1.py
"""
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.backends.backend_pdf import PdfPages  # noqa: E402

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import pdf_common as PC  # noqa: E402
import perf_core as P  # noqa: E402
import registry as G  # noqa: E402

OUT = HERE.parent / "out"
ROWS_PER_PAGE = 4


def ordered_jobs():
    rows = PC.all_rows()
    jobs = []
    for cls in G.CLASSES:
        sessions = sorted({s for (c, s, k) in rows if c == cls["key"]})
        for sess in sessions:
            ks = sorted(k for (c, s, k) in rows if c == cls["key"] and s == sess)
            for k in ks:
                jobs.append((cls, sess, k, rows[(cls["key"], sess, k)]))
    return jobs


def page_footer(fig, page, total):
    fig.text(0.045, 0.012,
             "IMU 积分为主；灰虚线是 GPS 速度（仅核对）；红框为该段不可用的原因。"
             " 标题括号内为官方站距，没有官方站距时写 IMU 距离。",
             fontsize=7.2, color="0.4")
    fig.text(0.985, 0.012, f"{page} / {total}", fontsize=8, color="0.3", ha="right")


def draw_page(pdf, page, total, jobs, page_no):
    fig = plt.figure(figsize=(19, 17.4))
    fig.text(0.045, 0.988, "全部线路 · 全部车型 · 全部站间", fontsize=15,
             fontweight="bold", va="top")
    fig.text(0.985, 0.988, f"第 {page_no} / {total} 页", fontsize=10, color="0.35",
             ha="right", va="top")
    gs = fig.add_gridspec(ROWS_PER_PAGE, 2, width_ratios=[2.15, 1],
                          left=0.045, right=0.985, top=0.915, bottom=0.045,
                          hspace=0.72, wspace=0.16)
    for i, (cls, sess, k, row) in enumerate(jobs):
        rec = PC.load_rec(cls, sess, k, row)
        c = dict(cls)
        date = str(row["date"]) if "date" in row and str(row["date"]) != "nan" else ""
        if date:
            c["name"] = f"{cls['name']} · {date}"
        P.draw_interval(fig, (gs[i, 0], gs[i, 1]), rec, c, compact=False)
    page_footer(fig, page, total)
    pdf.savefig(fig, bbox_inches=None)
    plt.close(fig)


def cover(pdf, jobs):
    rows = PC.all_rows()
    fig = plt.figure(figsize=(19, 12))
    fig.text(0.5, 0.955, "上海地铁 · 全部线路 / 全部车型 / 全部站间",
             fontsize=22, fontweight="bold", ha="center")
    fig.text(0.5, 0.918,
             "MetroLog 手机实测，IMU 积分为主，GPS 只作独立核对。"
             " 每个站间左边是全程，右边是停车前放大。",
             fontsize=11, ha="center", color="0.3")
    data = []
    for cls in G.CLASSES:
        rs = [r for (c, s, k), r in rows.items() if c == cls["key"]]
        if not rs:
            continue
        sess = sorted({s for (c, s, k) in rows if c == cls["key"]})
        dates = sorted({str(r["date"]) for r in rs if str(r["date"]) != "nan"})
        vs = [r["vmax_kmh"] for r in rs if bool(r["valid"])] or [r["vmax_kmh"] for r in rs]
        data.append([cls["line"], cls["name"], " / ".join(dates), str(len(sess)),
                     str(len(rs)), str(sum(bool(r["valid"]) for r in rs)),
                     str(sum(bool(r["fit_ok"]) for r in rs)),
                     "%.0f–%.0f" % (min(vs), max(vs))])
    ax = fig.add_axes([0.16, 0.30, 0.68, 0.48])
    ax.axis("off")
    tab = ax.table(cellText=data,
                   colLabels=["线路", "车型", "日期", "趟数", "站间", "可用", "拟合用", "vmax（可用）"],
                   loc="center", cellLoc="center")
    tab.auto_set_font_size(False)
    tab.set_fontsize(9.5)
    tab.scale(1, 1.55)
    for j in range(8):
        tab[0, j].set_text_props(fontweight="bold")
        tab[0, j].set_facecolor("#e8edf5")
    fig.text(0.16, 0.245,
             "可用：姿态变化 ≤3°、零速残差 ≤0.25 m/s²、积分最高速 ≤100 km/h、加减速平台在合理范围、"
             "官方站距比在 0.55–1.80。拟合用：更严（姿态 ≤1.5°、残差 ≤0.12、vmax ≤95、站距比 0.85–1.50、"
             "GPS RMSE ≤8 m/s）。",
             fontsize=8.2, color="0.35", wrap=True)
    fig.text(0.16, 0.195,
             "01A05 是 12-07 那趟手机拿在手上的记录，速度只能来自 GPS；03A01 是 3 号线唯一一段，"
             "起步/停车用 IMU 补、中段用 GPS。两者都保留，但在拟合图上另行标注。",
             fontsize=8.2, color="0.35", wrap=True)
    fig.text(0.16, 0.145,
             "每页 4 个站间，按线路 1→22、线路内按车型 01A05→18A02 排列；同一车型按日期、再按区间顺序。",
             fontsize=8.2, color="0.35", wrap=True)
    fig.text(0.5, 0.075, f"共 {len(jobs)} 个站间，{len({c['key'] for c in G.CLASSES})} 种车型",
             fontsize=10, ha="center", color="0.25")
    pdf.savefig(fig)
    plt.close(fig)


def main():
    jobs = ordered_jobs()
    total = (len(jobs) + ROWS_PER_PAGE - 1) // ROWS_PER_PAGE
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / "Perf-1-全部站间.pdf"
    with PdfPages(path, metadata={"Title": "全部线路全部车型全部站间"}) as pdf:
        cover(pdf, jobs)
        for p in range(total):
            draw_page(pdf, p + 1, total, jobs[p * ROWS_PER_PAGE:(p + 1) * ROWS_PER_PAGE], p + 1)
    print("wrote", path, "pages", total + 1)


if __name__ == "__main__":
    main()
