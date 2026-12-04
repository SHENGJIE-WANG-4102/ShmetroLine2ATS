"""各车型挑一个最干净的站间，画加减速 / 速度曲线和停车前制动放大（MetroLog 实测）。

用法（在仓库根目录）：
    py -3.14 reference/line2/Measured_Data/Train_Performance/analysis/compare_classes.py --scan
        列出每个车型所有有效站间和干净度评分
    py -3.14 reference/line2/Measured_Data/Train_Performance/analysis/compare_classes.py <out.png> [<out.pdf> …]
        PNG 按 DPI 出位图；PDF / SVG 是矢量，放多大都清楚
        每个车型取 PICK 里指定的站间（没指定就取评分最好的）出图
"""
import os
import sys

import matplotlib
import numpy as np
import pandas as pd

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import metrolog_analysis as M  # noqa: E402

REF = "reference"
L2 = f"{REF}/line2/Measured_Data/Train_Performance"

# 2 号线官方站距（src/data/lines/line2/line2.ts interM），两个方向通用
L2_DIST = {
    ("江苏路", "静安寺"): 1425, ("静安寺", "南京西路"): 1490, ("南京西路", "人民广场"): 1330,
    ("人民广场", "南京东路"): 1125, ("南京东路", "陆家嘴"): 1834, ("陆家嘴", "浦东南路"): 1367,
    ("浦东南路", "世纪大道"): 1245, ("世纪大道", "上海科技馆"): 1810, ("上海科技馆", "世纪公园"): 1454,
    ("世纪公园", "龙阳路"): 1100, ("龙阳路", "张江高科"): 2940, ("张江高科", "金科路"): 1393,
    ("金科路", "广兰路"): 2055, ("广兰路", "唐镇"): 3393, ("唐镇", "创新中路"): 1788,
    ("创新中路", "华夏东路"): 2100, ("华夏东路", "川沙"): 2756, ("川沙", "凌空路"): 2595,
}
L11_DIST = {("武威路", "祁连山路"): 1278, ("祁连山路", "李子园"): 1380, ("李子园", "上海西站"): 1310,
            ("上海西站", "真如"): 1578, ("真如", "枫桥路"): 1119, ("枫桥路", "曹杨路"): 722,
            ("桃浦新村", "武威路"): 1637}
L11_ORDER = ["嘉定北", "嘉定西", "白银路", "嘉定新城", "马陆", "陈翔公路", "南翔", "桃浦新村", "武威路",
             "祁连山路", "李子园", "上海西站", "真如", "枫桥路", "曹杨路"]

CLASSES = [
    dict(key="02A01", line="2号线", name="02A01", color="#3d8f3d",
         mode="DTO GoA3", traction="西门子 SIBAC", signal="卡斯柯 CBTC",
         dir=f"{L2}/20261204_212932_2号线_往蟠祥路·国家会计学院_020096",
         seg="accel:凌空路,川沙,华夏东路,创新中路,唐镇,广兰路,金科路,张江高科,龙阳路,世纪公园,上海科技馆,世纪大道,浦东南路,陆家嘴",
         date="12-04", dist=L2_DIST),
    dict(key="02A02/03/04", line="2号线", name="02A02/03/04", color="#2c7bb6",
         mode="DTO GoA3", traction="阿尔斯通 ONIX 1500（02A03）", signal="卡斯柯 CBTC",
         dir=f"{L2}/20261204_200443_2号线_往浦东1号2号航站楼_020487",
         seg="accel:江苏路,静安寺,南京西路,人民广场,南京东路,陆家嘴,浦东南路,世纪大道,上海科技馆,世纪公园,龙阳路,张江高科,金科路,广兰路,唐镇,创新中路,华夏东路,川沙",
         date="12-04", dist=L2_DIST),
    dict(key="02A05", line="2号线", name="02A05", color="#7a52c7",
         mode="DTO GoA3", traction="纵横 TKQ506B", signal="卡斯柯 CBTC",
         dir=f"{L2}/20261201_210345_2号线往SNAI_02A05_21.03", seg=f"{L2}/segments.json", date="12-01"),
    dict(key="04A01", line="4号线", name="04A01", color="#e07b00",
         mode="STO GoA2", traction="西门子 SIBAC", signal="卡斯柯启骥 TACS",
         dir=f"{REF}/line4/Measured_Data/Train_Performance/20261202_221833_4号线内圈宜山路", seg="-",
         date="12-02", stations=["中潭路", "上海火车站", "宝山路", "海伦路", "临平路"]),
    dict(key="10A01", line="10号线", name="10A01", color="#b38a00",
         mode="UTO GoA4", traction="阿尔斯通 ONIX 152HP", signal="卡斯柯 Urbalis 888",
         dir=f"{REF}/line10/Measured_Data/Train_Performance/20261204_222724_10号线_往基隆路_010206",
         seg=f"{REF}/line10/Measured_Data/Train_Performance/segments.json", date="12-04"),
    dict(key="11A01", line="11号线", name="11A01", color="#a5262f",
         mode="STO GoA2", traction="西门子 SIBAC", signal="上海电气泰雷兹 TSTCBTC 1.0",
         dir=f"{REF}/line11/实测/第1次/原始数据", seg="-", date="11-19", stations=L11_ORDER, dist=L11_DIST),
    dict(key="14A01", line="14号线", name="14A01", color="#2a9d63",
         mode="UTO GoA4", traction="庞巴迪 MITRAC TC1110", signal="上海电气泰雷兹 TSTCBTC 2.0",
         dir=f"{REF}/line14/Measured_Data/Train_Performance/20261201_204210_14桂桥路测试1",
         seg=f"{REF}/line14/Measured_Data/Train_Performance/segments.json", date="12-01"),
]

# 人工挑定的站间（segment 序号 k，见 --scan）。没写的车型取评分最好的。
# 选法：评分靠前里挑 1–2 km、起步—惰行—制动完整的一段；02A05、14 号线沿用 12-01 图里的那段。
PICK = {"04A01": 2, "11A01": 9, "02A01": 7, "02A02/03/04": 3, "02A05": 7, "10A01": 2, "14A01": 3}


def marker_times(sess):
    if sess["markers"].empty:
        return np.array([])
    return np.array([(m["t_ns"] - sess["t0"]) / 1e9 for m in M.markers_by_seq(sess["markers"])])


def runs_of(mask, max_gap_s=1.0, min_len_s=0.0):
    out = []
    for a, b in M.runs(mask, int(max_gap_s * M.FS)):
        if (b - a) / M.FS >= min_len_s:
            out.append((a, b))
    return out


def station_names(cls, r, valid_order):
    s = r["seg"]
    if s.get("from_station") or s.get("to_station"):
        return s.get("from_station", ""), s.get("to_station", "")
    names = cls.get("stations")
    if names and valid_order is not None and valid_order + 1 < len(names):
        return names[valid_order], names[valid_order + 1]
    return "", ""


def features(cls, sess, r, mk, names):
    """Everything the plot and the score need for one station interval."""
    t, a1, m = r["t"], r["a1"], r["m"]
    i0, i1 = m["i0"], m["i1"]
    official = (cls.get("dist") or {}).get(names) or (cls.get("dist") or {}).get(names[::-1])
    dist_raw = m["distance_m"]
    k_scale = official / dist_raw if official and r["used_gps"].mean() < 0.2 else 1.0
    speed = r["speed"] * k_scale
    dist = np.concatenate([[0.0], np.cumsum(speed[:-1]) / M.FS])
    apk = m["accel_plateau_mps2"]
    trac = [(a, b) for a, b in runs_of(a1[i0:i0 + int(40 * M.FS)] > 0.85 * apk) if b - a > M.FS]
    ta0, ta1 = (trac[0][0] + i0, trac[0][1] + i0) if trac else (None, None)
    b0, b1 = M.brake_block(a1, i0, i1)
    bpk = m["brake_plateau_mps2"]
    # brake onset: last time before the plateau that a1 was still above -0.15
    onset = None
    if b0 is not None:
        above = np.where(a1[i0:b0] > -0.15)[0]
        onset = i0 + above[-1] if len(above) else b0
    # low-force stretches between traction and braking (coast, or a light speed hold)
    coast = []
    lo, hi = (ta1 or i0) + int(2 * M.FS), (onset or i1) - int(1 * M.FS)
    if hi > lo:
        band = (a1[lo:hi] > -0.15) & (a1[lo:hi] < 0.08)
        coast = [(a + lo, b + lo) for a, b in runs_of(band, 1.0, 5.0)]
    # last seconds before the stop: release (last sample at >= 70 % of the plateau), the
    # deepest braking around the stop, and the rebound after it
    stop = None
    if b0 is not None:
        strong = np.where(a1[b0:i1 + 1] < -0.7 * bpk)[0]
        j = b0 + strong[-1] if len(strong) else i1
        w0, w1 = i1 - int(3 * M.FS), min(len(a1), i1 + int(1.5 * M.FS))
        jp = w0 + int(np.argmin(a1[w0:w1]))
        stop = dict(release_idx=j, lead_s=(i1 - j) / M.FS,
                    level=float(np.median(-a1[j:i1 + 1])) if i1 - j > 10 else float(-a1[i1]),
                    peak_idx=jp, peak=float(-a1[jp]),
                    rebound=float(np.max(a1[jp:min(len(a1), jp + int(2 * M.FS))])))
    # mid-run traction / braking changes after the first traction and before the final brake
    mid = (0, 0)
    if hi > lo:
        mid = (len(runs_of(a1[lo:hi] > 0.25, 0.5, 2.0)), len(runs_of(a1[lo:hi] < -0.25, 0.5, 2.0)))
    inside = mk[(mk > t[i0] + 1.0) & (mk < t[i1] - 1.0)] if len(mk) else mk
    two_step = bool(onset is not None and np.any(a1[i0 + int(20 * M.FS):onset] < -0.45))
    return dict(official=official, k_scale=k_scale, speed=speed, dist=dist, trac=(ta0, ta1),
                brake=(b0, b1), onset=onset, coast=coast, stop=stop, mid=mid,
                markers_inside=len(inside), two_step=two_step)


def score(r, f):
    """Lower is cleaner. Integration bias, phone tilt, distance error, taps while moving, odd braking."""
    s = abs(r["drift"]) * 20 + r["tilt"]
    if f["official"]:
        s += abs(1 - f["official"] / r["m"]["distance_m"]) * 5
    s += f["markers_inside"] * 0.5 + (1.0 if f["two_step"] else 0.0)
    if not np.isfinite(r["m"]["accel_plateau_mps2"]) or f["trac"][0] is None:
        s += 3
    if r["seg"].get("dwell_before_s", 30) == r["seg"].get("dwell_before_s", 30) and \
            r["seg"].get("note", "").startswith("录制开始时车已起步"):
        s += 5
    return s


def collect(cls):
    sess = M.load_session(cls["dir"])
    res = M.analyse_segments(sess, M.segments_for(sess, cls["seg"]))
    mk = marker_times(sess)
    out = []
    order = 0
    for r in res:
        if r["m"]["distance_m"] < 100 and r["m"]["run_time_s"] < 30:  # 补位
            continue
        names = station_names(cls, r, order)
        order += 1
        if not r["valid"] or "已起步" in r["seg"].get("note", ""):
            continue
        f = features(cls, sess, r, mk, names)
        out.append(dict(r=r, f=f, names=names, score=score(r, f), mk=mk))
    return out


def scan():
    for cls in CLASSES:
        print(f"\n== {cls['line']} {cls['name']}")
        for c in sorted(collect(cls), key=lambda c: c["score"]):
            r, f, m = c["r"], c["f"], c["r"]["m"]
            print(f"  k={r['k']:2d} {c['names'][0]}→{c['names'][1]:<6} score={c['score']:.2f} "
                  f"drift={r['drift']:+.3f} tilt={r['tilt']:.2f} dist={m['distance_m']:.0f}/{f['official']} "
                  f"acc={m['accel_plateau_mps2']:.2f} brk={m['brake_plateau_mps2']:.2f} "
                  f"vb={m['brake_start_speed_kmh']:.0f} taps={f['markers_inside']} two_step={f['two_step']} "
                  f"gps={r['used_gps'].mean():.2f}")


def pick(cls):
    cands = collect(cls)
    want = PICK.get(cls["key"])
    if want is not None:
        return next(c for c in cands if c["r"]["k"] == want)
    return min(cands, key=lambda c: c["score"])


def describe_stop(f, bpk):
    st = f["stop"]
    if st is None:
        return ""
    parts = []
    if st["lead_s"] >= 1.5:
        parts.append(f"停前 {st['lead_s']:.1f} s 缓解到约 {st['level']:.2f}")
    if st["peak"] > bpk + 0.12:
        parts.append(f"停住前加重到 {st['peak']:.2f}")
    if not parts:
        parts.append("几乎不缓解，带着制动停住")
    if st["rebound"] > 0.15:
        parts.append(f"停后回弹 +{st['rebound']:.2f}")
    return "\n".join(parts)


def lift_above(ax, twin):
    """Draw the acceleration axis (curve and labels) over its speed twin."""
    ax.set_zorder(twin.get_zorder() + 1)
    ax.patch.set_visible(False)


def draw_row(fig, gs_row, cls, c):
    r, f, m = c["r"], c["f"], c["r"]["m"]
    t, a1 = r["t"], r["a1"]
    i0, i1 = m["i0"], m["i1"]
    tz = t - t[i0]
    a3 = M.lp(a1, 3.0) if len(a1) > 50 else a1
    speed_kmh = f["speed"] * M.KMH
    ax = fig.add_subplot(gs_row[0])
    axz = fig.add_subplot(gs_row[1])
    for a in (ax, axz):
        a.axhline(0, color="k", lw=0.6)
        a.grid(alpha=0.3)
        a.set_ylim(-1.25, 1.25)
        for x in c["mk"]:
            if t[0] <= x <= t[-1]:
                a.axvspan(x - t[i0] - 0.3, x - t[i0] + 1.0, color="#ffc04d", alpha=0.35, lw=0)
    # coast / hold stretches
    for a_, b_ in f["coast"]:
        ax.axvspan(tz[a_], tz[b_ - 1], color="#9aa7b8", alpha=0.15, lw=0)
        dur = (b_ - a_) / M.FS
        if dur >= 8:
            ax.text((tz[a_] + tz[b_ - 1]) / 2, 0.38, f"惰行/保速\n{dur:.0f} s，{np.mean(a1[a_:b_]):+.2f}",
                    ha="center", va="bottom", fontsize=7.5, color="#55606e", bbox=LABEL_BOX)
    ax.plot(tz, a3, color="0.6", lw=0.6)
    ax.plot(tz, a1, color="#d62728", lw=1.6)
    axv = ax.twinx()
    axv.plot(tz, speed_kmh, color="#6c9be8", lw=1.4)
    axv.set_ylim(0, 92)
    axv.set_ylabel("速度 km/h", color="#3b75d6", fontsize=9)
    lift_above(ax, axv)
    ax.set_xlim(tz[0], tz[-1])
    # distance ticks along the top
    axd = ax.twiny()
    axd.set_xlim(ax.get_xlim())
    total = f["dist"][i1]
    step = 200 if total < 1600 else 500
    marks = np.arange(0, total, step)
    axd.set_xticks([np.interp(d, f["dist"], tz) for d in marks])
    axd.set_xticklabels([f"{d:.0f}" for d in marks], fontsize=7, color="0.35")
    axd.tick_params(length=2, pad=1)
    ta0, ta1 = f["trac"]
    apk = m["accel_plateau_mps2"]
    if ta0 is not None:
        ax.hlines(apk, tz[ta0], tz[ta1], colors="k", linestyles="--", lw=1)
        ax.text(tz[ta1] + 1, 1.0, f"起步 {apk:.2f} m/s²\n持续 {(ta1 - ta0) / M.FS:.0f} s，到 {speed_kmh[ta1]:.0f} km/h",
                fontsize=8.5, va="center", bbox=LABEL_BOX)
    b0, b1 = f["brake"]
    bpk = m["brake_plateau_mps2"]
    if b0 is not None:
        ax.hlines(-bpk, tz[b0], tz[b1], colors="k", linestyles="--", lw=1)
        ax.text(tz[b0], -1.05, f"制动 {bpk:.2f} m/s²", fontsize=8.5, ha="left", bbox=LABEL_BOX)
    src = "GPS" if r["used_gps"].mean() > 0.5 else ("IMU×站距校正" if f["k_scale"] != 1.0 else "IMU")
    names = f"{c['names'][0]}→{c['names'][1]}" if c["names"][0] else f"第 {r['k']} 个区间"
    ax.set_title(f"{cls['line']} {cls['name']}（{cls['mode']}）· {names}（{'官方' if f['official'] else '约'} "
                 f"{(f['official'] or total) / 1000:.2f} km，{m['run_time_s']:.0f} s）",
                 loc="left", fontsize=11, color=cls["color"], fontweight="bold")
    ax.text(1.0, 1.115, f"牵引 {cls['traction']} · 信号 {cls['signal']} · {cls['date']} · 速度 {src}", transform=ax.transAxes,
            ha="right", fontsize=7, color="0.4")
    ax.set_ylabel("纵向加速度 m/s²", color="#d62728", fontsize=9)
    # ---- braking zoom ----
    if b0 is None:
        return
    on = f["onset"]
    z0, z1 = on - int(8 * M.FS), min(len(t) - 1, i1 + int(3 * M.FS))
    z0 = max(z0, 0)
    axz.plot(tz[z0:z1], a3[z0:z1], color="0.6", lw=0.6)
    axz.plot(tz[z0:z1], a1[z0:z1], color="#d62728", lw=1.6)
    azv = axz.twinx()
    azv.plot(tz[z0:z1], speed_kmh[z0:z1], color="#6c9be8", lw=1.4)
    azv.set_ylim(0, 92)
    azv.set_ylabel("速度 km/h", color="#3b75d6", fontsize=9)
    lift_above(axz, azv)
    axz.set_xlim(tz[z0], tz[z1 - 1])
    axz.axvline(tz[on], color="k", ls=":", lw=0.8)
    axz.axvline(tz[i1], color="k", ls=":", lw=0.8)
    axz.text(tz[on] + 0.4, 0.55, f"开始制动\n{speed_kmh[on]:.0f} km/h", fontsize=8.5)
    axz.hlines(-bpk, tz[b0], tz[b1], colors="k", linestyles="--", lw=1)
    axz.text((tz[b0] + tz[b1]) / 2, -1.12, f"平台 {bpk:.2f} m/s²，持续 {(b1 - b0) / M.FS:.0f} s",
             ha="center", fontsize=8.5)
    brake_t = (i1 - on) / M.FS
    brake_d = f["dist"][i1] - f["dist"][on]
    axz.text(0.02, 0.95, f"制动全程 {brake_t:.0f} s，制动距离约 {brake_d:.0f} m", transform=axz.transAxes,
             fontsize=8.5, va="top", bbox=dict(fc="white", ec="0.8"))
    st = f["stop"]
    if st is not None:
        j = st["release_idx"] if st["lead_s"] >= 1.5 else st["peak_idx"]
        axz.annotate(describe_stop(f, bpk), xy=(tz[j], a1[j]),
                     xytext=(tz[on] + (tz[i1] - tz[on]) * 0.42, 0.45), fontsize=8.5,
                     arrowprops=dict(arrowstyle="->", lw=0.8))
    axz.set_title("停站前制动放大", loc="left", fontsize=10)
    ax.set_xlabel("距发车时刻 s", fontsize=8, labelpad=1)
    axz.set_xlabel("距发车时刻 s", fontsize=8, labelpad=1)
    return dict(cls=cls, names=names, run=m["run_time_s"], dist=f["official"] or total, apk=apk,
                trac_s=(ta1 - ta0) / M.FS if ta0 is not None else np.nan,
                trac_v=speed_kmh[ta1] if ta1 is not None else np.nan, vmax=np.max(speed_kmh[i0:i1]),
                coast_s=sum((b - a) / M.FS for a, b in f["coast"]), mid=f["mid"], vb=speed_kmh[on],
                bpk=bpk, brake_t=brake_t, brake_d=brake_d, stop=describe_stop(f, bpk).replace("\n", "；"))


DPI = 220
LABEL_BOX = dict(fc="white", ec="none", alpha=0.75, pad=1.0)


def plot(outs):
    plt.rcParams["font.sans-serif"] = ["Microsoft YaHei"]
    plt.rcParams["pdf.fonttype"] = 42  # embed TrueType so Chinese text stays text
    plt.rcParams["axes.unicode_minus"] = False
    n = len(CLASSES)
    fig = plt.figure(figsize=(19, 3.5 * n + 4.6))
    outer = fig.add_gridspec(n + 1, 1, height_ratios=[1] * n + [1.35], hspace=0.55,
                             left=0.05, right=0.96, top=0.95, bottom=0.045)
    fig.suptitle("上海地铁 5 条线 7 种车型 · 各挑一个最干净的站间（MetroLog 实测）", fontsize=16, y=0.985)
    rows = []
    for k, cls in enumerate(CLASSES):
        c = pick(cls)
        gs_row = outer[k].subgridspec(1, 2, width_ratios=[2.1, 1], wspace=0.17)
        rows.append(draw_row(fig, gs_row, cls, c))
        print(f"{cls['key']}: k={c['r']['k']} {c['names'][0]}→{c['names'][1]} score={c['score']:.2f}")
    ax_t = fig.add_subplot(outer[n])
    ax_t.axis("off")
    head = ["车型", "区间", "距离", "运行时分", "起步平台", "满牵引 / 到速度", "最高速", "惰行/保速",
            "中途再牵引 / 制动", "开始制动", "制动平台", "制动全程 / 距离", "停车前后"]
    cells = [[f"{x['cls']['line']} {x['cls']['name']}（{x['cls']['mode']}）", x["names"], f"{x['dist']:.0f} m", f"{x['run']:.0f} s",
              f"{x['apk']:.2f}", f"{x['trac_s']:.0f} s / {x['trac_v']:.0f} km/h", f"{x['vmax']:.0f} km/h",
              f"{x['coast_s']:.0f} s", f"{x['mid'][0]} / {x['mid'][1]} 次", f"{x['vb']:.0f} km/h",
              f"{x['bpk']:.2f}", f"{x['brake_t']:.0f} s / {x['brake_d']:.0f} m", x["stop"]] for x in rows]
    tab = ax_t.table(cellText=cells, colLabels=head, loc="upper center", cellLoc="center",
                     colWidths=[0.14, 0.09, 0.05, 0.05, 0.05, 0.08, 0.05, 0.05, 0.07, 0.05, 0.05, 0.08, 0.19])
    tab.auto_set_font_size(False)
    tab.set_fontsize(9)
    tab.scale(1, 2.3)
    for (i, j), cell in tab.get_celld().items():
        cell.set_edgecolor("0.8")
        if i == 0:
            cell.set_facecolor("#f0f0f0")
            cell.set_text_props(fontweight="bold")
        elif j == 0:
            cell.set_text_props(color=rows[i - 1]["cls"]["color"], fontweight="bold")
    fig.text(0.05, 0.008,
             "红线：1 Hz 低通纵向加速度；灰线：3 Hz；蓝线：速度（站间零速约束；GPS=高架用 GPS、停站前后 IMU 补，IMU×站距校正=积分后按官方站距缩放）；上沿刻度：距发车距离 m；灰底：加速度在 −0.15～+0.08 之间、持续 ≥5 s 的段"
             "（惰行和轻微保速用加速度计分不开，差约 0.03 m/s²）；橙色竖条：手机点标记造成的干扰，不是车的动作。\n"
             "开始制动 = 最后一次制动前加速度最后高于 −0.15 的时刻；中途再牵引/制动 = 首次牵引后、最后制动前 |a| > 0.25 持续 ≥2 s 的次数"
             "（地下坡道会带进约 ±0.2 的偏移，次数只作参考）。加/减速度误差约 ±0.05 m/s²；IMU 积分的速度和距离误差约 ±15–20%（有官方站距的已按站距缩放）。",
             fontsize=8, color="0.35", wrap=True)
    for out in outs:
        fig.savefig(out, dpi=DPI)


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--scan":
        scan()
    else:
        plot(sys.argv[1:] or ["compare_classes.png"])
