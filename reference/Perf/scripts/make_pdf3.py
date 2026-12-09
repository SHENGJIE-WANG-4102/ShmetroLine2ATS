# -*- coding: utf-8 -*-
"""PDF 3: one re-picked best interval per vehicle class.

Selection is on IMU quality (tilt, zero-velocity residual), a complete
acceleration/coast/brake cycle, 0.9-2.0 km, and no GPS conflict.  The chart layout
follows the old compare_8lines.pdf, with the summary table on its own page.

Run from the repository root:
    py -3.14 reference/Perf/scripts/make_pdf3.py
"""
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from matplotlib.backends.backend_pdf import PdfPages  # noqa: E402

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import pdf_common as PC  # noqa: E402
import perf_core as P  # noqa: E402
import registry as G  # noqa: E402

OUT = HERE.parent / "out"

# Re-picked 2026-12-09.  Key -> (session, interval number).  Reasons are in the
# accompanying table; every pick is valid and fit_ok except the two non-IMU classes.
PICKS = {
    "01A05": ("20261207_203904_1号线_往富锦路_180551", 1),
    "01A06": ("20261207_210109_1号线_往莘庄_010651", 2),
    "02A01": ("20261204_212932_2号线_往蟠祥路·国家会计学院_020096", 12),
    "02A02/03/04": ("20261204_200443_2号线_往浦东1号2号航站楼_020487", 15),
    "02A05": ("20261208_225356_终点站上海科技馆改为龙阳路", 3),
    "03A01": ("20261207_193240_3号线_往江杨北路_030211", 1),
    "04A01": ("20261202_221833_4号线内圈宜山路", 2),
    "10A01": ("20261204_222724_10号线_往基隆路_010206", 1),
    "11A01": ("20261119_193411_11往迪士尼", 9),
    "14A01": ("20261201_204210_14桂桥路测试1", 2),
    "15A01": ("20261208_212547_15号线_往紫竹高新区_150451", 2),
    "18A02": ("20261207_201123_18号线_往康文路_180551", 3),
}

WHY = {
    "01A05": "12-07 手机在手上，仅 GPS；整段 1643 m 最完整",
    "01A06": "12-07 第 2 段，1.3 km，姿态 0.03°",
    "02A01": "世纪大道—浦东南路，1.2 km，姿态 0.02°",
    "02A02/03/04": "唐镇—创新中路，1.8 km，姿态 0.08°",
    "02A05": "12-08 新记录，有站名；12-01 各段无站名",
    "03A01": "唯一可用段；起步/停车 IMU，中段 GPS",
    "04A01": "上海火车站—宝山路，2.0 km；另两段 GPS 差/姿态大",
    "10A01": "天潼路—四川北路，0.9 km；末段重力窗借用",
    "11A01": "11-19 干燥，武威路—祁连山路，1.28 km",
    "14A01": "第 2 段，1.0 km；本趟无站名",
    "15A01": "梅岭北路—大渡河路，1.14 km，vmax 74",
    "18A02": "爱辉路—呼兰路，1.37 km，姿态 0.14°",
}


def pick_rows():
    rows = PC.all_rows()
    out = []
    for cls in G.CLASSES:
        sess, k = PICKS[cls["key"]]
        row = rows[(cls["key"], sess, k)]
        out.append((cls, sess, k, row))
    return out


def table_page(pdf, picks):
    fig = plt.figure(figsize=(19, 9.2))
    fig.text(0.5, 0.955, "各车型重新挑选的最佳站间", fontsize=21,
             fontweight="bold", ha="center")
    fig.text(0.5, 0.918,
             "挑选标准：IMU 可用且拟合质量达标、起步—惰行—制动完整、0.9–2.0 km、姿态与零速残差小、无 GPS 冲突。",
             fontsize=10, ha="center", color="0.3")
    data = []
    for cls, sess, k, row in picks:
        rec = PC.load_rec(cls, sess, k, row)
        frm, to = rec["names"]
        name = f"{frm}→{to}" if frm or to else "第 %d 段" % k
        dist = rec["official"] if rec["official"] else row["imu_dist_m"]
        data.append([
            cls["line"], cls["name"], str(row["date"]), name,
            "%.0f" % dist, "%.0f" % row["run_s"], "%.0f" % row["vmax_kmh"],
            "%.2f" % row["accel"] if np.isfinite(row["accel"]) else "–",
            "%.2f" % row["brake"] if np.isfinite(row["brake"]) else "–",
            "%.2f" % row["tilt"], "%+.3f" % row["drift"], WHY[cls["key"]],
        ])
    ax = fig.add_axes([0.035, 0.27, 0.93, 0.58])
    ax.axis("off")
    tab = ax.table(cellText=data,
                   colLabels=["线路", "车型", "日期", "区间", "距离 m", "时分 s", "vmax",
                              "起步", "制动", "姿态°", "零速残差", "选段说明"],
                   loc="upper center", cellLoc="center")
    tab.auto_set_font_size(False)
    tab.set_fontsize(7.8)
    tab.scale(1, 1.45)
    widths = [0.55, 0.8, 0.5, 1.9, 0.65, 0.55, 0.5, 0.5, 0.5, 0.5, 0.65, 2.3]
    for (r, c), cell in tab.get_celld().items():
        cell.set_width(widths[c] / sum(widths))
    for j in range(12):
        tab[0, j].set_text_props(fontweight="bold")
        tab[0, j].set_facecolor("#e8edf5")

    fig.text(0.035, 0.205,
             "距离：有官方站距时写官方值，否则写 IMU 积分距离。起步/制动是加速度平台，不是本段平均值。",
             fontsize=8.5, color="0.35", wrap=True)
    fig.text(0.035, 0.162,
             "01A05 的 12-07 记录手机在手上，IMU 不可用，速度只来自 GPS；03A01 是 3 号线唯一可用段，"
             "起步/停车用 IMU 补、中段用 GPS 速度。这两段保留作对照，不进入 IMU 制动拟合。",
             fontsize=8.5, color="0.35", wrap=True)
    fig.text(0.035, 0.119,
             "12-08 的 11A01（湿轨）和 02A05 龙阳路段都保留在 PDF 1 里；11A01 最佳段仍取干燥的 11-19 第 9 段。",
             fontsize=8.5, color="0.35", wrap=True)
    pdf.savefig(fig)
    plt.close(fig)


def chart_page(pdf, picks):
    n = len(picks)
    row_h = 4.15
    fig = plt.figure(figsize=(19, 0.8 + row_h * n))
    fig.text(0.045, 0.995 - 0.25 / (0.8 + row_h * n),
             "各车型最佳站间 · 同一布局", fontsize=15, fontweight="bold", va="top")
    top = 1 - 1.7 / (0.8 + row_h * n)
    gs = fig.add_gridspec(n, 2, width_ratios=[2.15, 1],
                          left=0.045, right=0.985, top=top, bottom=0.014,
                          hspace=0.55, wspace=0.16)
    for i, (cls, sess, k, row) in enumerate(picks):
        rec = PC.load_rec(cls, sess, k, row)
        P.draw_interval(fig, (gs[i, 0], gs[i, 1]), rec, cls, compact=False)
    pdf.savefig(fig)
    plt.close(fig)


def main():
    picks = pick_rows()
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / "Perf-3-最佳站间.pdf"
    with PdfPages(path, metadata={"Title": "各车型最佳站间"}) as pdf:
        table_page(pdf, picks)
        chart_page(pdf, picks)
    print("wrote", path)


if __name__ == "__main__":
    main()
