# -*- coding: utf-8 -*-
"""Line / rolling-stock / measured-session registry for reference/Perf.

Order follows the user's request: lines 1..22, then 0xA0x inside a line.
Only sessions that exist in this repository are listed.  Raw sessions stay in their
per-line reference folders; sessions whose folder is ignored are not published.
"""
import os
import re
import pandas as pd

R = "reference"

L2_DIST = {
    ("江苏路", "静安寺"): 1425, ("静安寺", "南京西路"): 1490, ("南京西路", "人民广场"): 1330,
    ("人民广场", "南京东路"): 1125, ("南京东路", "陆家嘴"): 1834, ("陆家嘴", "浦东南路"): 1367,
    ("浦东南路", "世纪大道"): 1245, ("世纪大道", "上海科技馆"): 1810, ("上海科技馆", "世纪公园"): 1454,
    ("世纪公园", "龙阳路"): 1100, ("龙阳路", "张江高科"): 2940, ("张江高科", "金科路"): 1393,
    ("金科路", "广兰路"): 2055, ("广兰路", "唐镇"): 3393, ("唐镇", "创新中路"): 1788,
    ("创新中路", "华夏东路"): 2100, ("华夏东路", "川沙"): 2756, ("川沙", "凌空路"): 2595,
}

L11_ORDER = ["嘉定北", "嘉定西", "白银路", "嘉定新城", "马陆", "陈翔公路", "南翔", "桃浦新村",
             "武威路", "祁连山路", "李子园", "上海西站", "真如", "枫桥路", "曹杨路"]
L11_OFF = [1944, 3919, 1887, 2896, 3660, 2186, 3237, 1637, 1278, 1380, 1310, 1578, 1119, 722]
L11_DIST = {(L11_ORDER[i], L11_ORDER[i + 1]): L11_OFF[i] for i in range(len(L11_OFF))}
L11_DIST[("南翔", "武威路")] = 3237 + 1637   # the 12-08 run passed 桃浦新村 without stopping

L1_NAMES = ["富锦路", "友谊西路", "宝安公路", "共富新村", "呼兰路", "通河新村", "共康路",
            "彭浦新村", "汶水路", "上海马戏城", "延长路", "中山北路", "上海火车站", "汉中路", "新闸路"]
L1_CUM = [36889, 35615, 34301, 32658, 30881, 29851, 28426, 27029, 25466, 24033,
          23037, 21555, 20184, 19385, 18410]
L1_DIST = {(L1_NAMES[i], L1_NAMES[i + 1]): L1_CUM[i] - L1_CUM[i + 1] for i in range(14)}

L18_NAMES = ["通南路", "长江西路", "爱辉路", "呼兰路"]
L18_DIST = {("通南路", "长江西路"): 964, ("长江西路", "爱辉路"): 3020, ("爱辉路", "呼兰路"): 1366}

L2_STOPS_E = ["江苏路", "静安寺", "南京西路", "人民广场", "南京东路", "陆家嘴", "浦东南路",
              "世纪大道", "上海科技馆", "世纪公园", "龙阳路", "张江高科", "金科路", "广兰路",
              "唐镇", "创新中路", "华夏东路", "川沙"]
L2_STOPS_W = ["凌空路", "川沙", "华夏东路", "创新中路", "唐镇", "广兰路", "金科路", "张江高科",
              "龙阳路", "世纪公园", "上海科技馆", "世纪大道", "浦东南路", "陆家嘴"]

L1S_NAMES = list(reversed(L1_NAMES))  # 富锦路 -> 新闸路 for the 12-07 towards-Xinzhuang run; names are absolute, see below
L1S_NAMES = L1_NAMES                     # session runs 富锦路 -> 新闸路

CLASSES = [
    dict(key="01A05", line="1号线", name="01A05", num=1, color="#e377c2",
         mode="STO GoA2", traction="未查到", signal="既有 GRS 固定闭塞（卡斯柯改造中）",
         sessions=[dict(session="20261207_203904_1号线_往富锦路_180551",
                        path=f"{R}/line1/Measured_Data/Train_Performance/20261207_203904_1号线_往富锦路_180551",
                        special="l1f", date="12-07")]),
    dict(key="01A06", line="1号线", name="01A06", num=1, color="#c51b7d",
         mode="STO GoA2", traction="未查到", signal="既有 GRS 固定闭塞（卡斯柯改造中）",
         sessions=[
             dict(session="20261207_210109_1号线_往莘庄_010651",
                  path=f"{R}/line1/Measured_Data/Train_Performance/20261207_210109_1号线_往莘庄_010651",
                  special="l1s", date="12-07"),
             dict(session="20261208_221532_1号线_往富锦路_010708",
                  path=f"{R}/line1/Measured_Data/Train_Performance/20261208_221532_1号线_往富锦路_010708",
                  stops=[("莘庄", 4.129, 22.046), ("外环路", 135.0, 177.887), ("莲花路", 296.098, 334.47),
                         ("锦江乐园", 457.963, 503.398), ("上海南站", 653.578, 704.270),
                         ("漕宝路", 856.728, 902.072), ("上海体育馆", 1003.070, 1044.260),
                         ("徐家汇", 1134.772, 1185.681), ("衡山路", 1297.010, 1332.159),
                         ("常熟路", 1422.136, 1463.520), ("陕西南路", 1543.047, 1586.247),
                         ("一大会址·黄陂南路", 1680.597, 1725.256), ("人民广场", 1836.020, None)],
                  date="12-08"),
         ]),
    dict(key="02A01", line="2号线", name="02A01", num=2, color="#3d8f3d",
         mode="DTO GoA3", traction="西门子 SIBAC", signal="卡斯柯 CBTC",
         sessions=[
             dict(session="20261204_212932_2号线_往蟠祥路·国家会计学院_020096",
                  path=f"{R}/line2/Measured_Data/Train_Performance/20261204_212932_2号线_往蟠祥路·国家会计学院_020096",
                  auto_accel=L2_STOPS_W, dist=L2_DIST, date="12-04"),
             dict(session="20261207_214854_2号线_往浦东1号2号航站楼_020031",
                  path=f"{R}/line2/Measured_Data/Train_Performance/20261207_214854_2号线_往浦东1号2号航站楼_020031",
                  skip="手机全程转动 20–35°，无 GPS，切不出可用站间", date="12-07"),
         ]),
    dict(key="02A02/03/04", line="2号线", name="02A02/03/04", num=2, color="#2c7bb6",
         mode="DTO GoA3", traction="阿尔斯通 ONIX 1500（02A03）", signal="卡斯柯 CBTC",
         sessions=[
             dict(session="20261204_200443_2号线_往浦东1号2号航站楼_020487",
                  path=f"{R}/line2/Measured_Data/Train_Performance/20261204_200443_2号线_往浦东1号2号航站楼_020487",
                  auto_accel=L2_STOPS_E, dist=L2_DIST, date="12-04"),
         ]),
    dict(key="02A05", line="2号线", name="02A05", num=2, color="#7a52c7",
         mode="DTO GoA3", traction="纵横 TKQ506B", signal="卡斯柯 CBTC",
         sessions=[
             dict(session="20261201_210345_2号线往SNAI_02A05_21.03",
                  path=f"{R}/line2/Measured_Data/Train_Performance/20261201_210345_2号线往SNAI_02A05_21.03",
                  segments_json=f"{R}/line2/Measured_Data/Train_Performance/segments.json", date="12-01"),
             dict(session="20261208_225356_终点站上海科技馆改为龙阳路",
                  path=f"{R}/line2/Measured_Data/Train_Performance/20261208_225356_终点站上海科技馆改为龙阳路",
                  stops=[("南京东路", 52.170, 86.654), ("陆家嘴", 224.041, 270.348),
                         ("浦东南路", 372.132, 406.660), ("世纪大道", 498.614, None)],
                  dist=L2_DIST, date="12-08", inferred_class="02A05（车号 078 按列号顺序推定）"),
         ]),
    dict(key="03A01", line="3号线", name="03A01", num=3, color="#00868b",
         mode="STO GoA2", traction="未查到", signal="卡斯柯启骥 TACS（2025-12 起）",
         sessions=[dict(session="20261207_193240_3号线_往江杨北路_030211",
                        path=f"{R}/line3/Measured_Data/Train_Performance/20261207_193240_3号线_往江杨北路_030211",
                        special="l3", dist={("中潭路", "上海火车站"): 1727}, date="12-07")]),
    dict(key="04A01", line="4号线", name="04A01", num=4, color="#e07b00",
         mode="STO GoA2", traction="西门子 SIBAC", signal="卡斯柯启骥 TACS",
         sessions=[
             dict(session="20261202_221833_4号线内圈宜山路",
                  path=f"{R}/line4/Measured_Data/Train_Performance/20261202_221833_4号线内圈宜山路",
                  marker_stations=["中潭路", "上海火车站", "宝山路", "海伦路", "临平路"], date="12-02"),
             dict(session="20261201_222433_4号线内圈终点站宜山路",
                  path=f"{R}/line4/Measured_Data/Train_Performance/20261201_222433_4号线内圈终点站宜山路",
                  stops=[("第1站", 1.20, 27.04), ("第2站", 134.58, 181.82), ("第3站", 291.72, 347.35),
                         ("第4站", 469.08, 511.99), ("第5站", 665.95, 708.80),
                         ("第6站", 852.43, 887.79), ("第7站", 972.59, None)], date="12-01"),
         ]),
    dict(key="10A01", line="10号线", name="10A01", num=10, color="#b38a00",
         mode="UTO GoA4", traction="阿尔斯通 ONIX 152HP", signal="卡斯柯 Urbalis 888",
         sessions=[dict(session="20261204_222724_10号线_往基隆路_010206",
                        path=f"{R}/line10/Measured_Data/Train_Performance/20261204_222724_10号线_往基隆路_010206",
                        segments_json=f"{R}/line10/Measured_Data/Train_Performance/segments.json", date="12-04")]),
    dict(key="11A01", line="11号线", name="11A01", num=11, color="#a5262f",
         mode="STO GoA2", traction="西门子 SIBAC", signal="上海电气泰雷兹 TSTCBTC 1.0",
         sessions=[
             dict(session="20261119_193411_11往迪士尼", path=f"{R}/line11/实测/第1次/原始数据",
                  stops_csv=f"{R}/line11/实测/第1次/stops.csv", dist=L11_DIST, date="11-19", wall=True),
             dict(session="20261120_180610_11往迪士尼", path=f"{R}/line11/实测/第2次",
                  stops_csv=f"{R}/line11/实测/第2次/DS/stops.csv", dist=L11_DIST, date="11-20"),
             dict(session="20261208_205132_11号线_往迪士尼_110581",
                  path=f"{R}/line11/实测/第3次/原始数据/20261208_205132_11号线_往迪士尼_110581",
                  stops=[("嘉定新城", 3.162, 20.261), ("马陆", 193.122, 233.618),
                         ("陈翔公路", 464.095, 509.077), ("南翔", 656.769, 696.196),
                         ("武威路", 919.433, None)], dist=L11_DIST, date="12-08"),
             dict(session="20261208_135919_11号线_往嘉定北_020031",
                  path=f"{R}/line11/实测/第3次/原始数据/20261208_135919_11号线_往嘉定北_020031",
                  skip="录制在 4 分钟内主动结束，只有马陆一个停站；无可用站间", date="12-08"),
         ]),
    dict(key="14A01", line="14号线", name="14A01", num=14, color="#2a9d63",
         mode="UTO GoA4", traction="庞巴迪 MITRAC TC1110", signal="上海电气泰雷兹 TSTCBTC 2.0",
         sessions=[dict(session="20261201_204210_14桂桥路测试1",
                        path=f"{R}/line14/Measured_Data/Train_Performance/20261201_204210_14桂桥路测试1",
                        segments_json=f"{R}/line14/Measured_Data/Train_Performance/segments.json", date="12-01")]),
    dict(key="15A01", line="15号线", name="15A01", num=15, color="#8c6d31",
         mode="UTO GoA4", traction="未查到", signal="卡斯柯／阿尔斯通 Urbalis 888",
         sessions=[dict(session="20261208_212547_15号线_往紫竹高新区_150451",
                        path=f"{R}/line15/Measured_Data/Train_Performance/20261208_212547_15号线_往紫竹高新区_150451",
                        stops=[("铜川路", 0.0, 130.651), ("梅岭北路", 216.195, 241.676),
                               ("大渡河路", 330.602, 382.56), ("长风公园", 467.762, 499.69),
                               ("娄山关路", 623.891, 656.637), ("红宝石路", 780.400, 809.599),
                               ("姚虹路", 926.836, 955.678), ("吴中路", 1051.861, 1098.176),
                               ("桂林路", 1198.649, 1230.71), ("桂林公园", 1317.915, 1349.876),
                               ("上海南站", 1503.239, None)], date="12-08")]),
    dict(key="18A02", line="18号线", name="18A02", num=18, color="#e6ab02",
         mode="UTO GoA4", traction="未查到", signal="卡斯柯／阿尔斯通 Urbalis 888",
         sessions=[dict(session="20261207_201123_18号线_往康文路_180551",
                        path=f"{R}/line18/Measured_Data/Train_Performance/20261207_201123_18号线_往康文路_180551",
                        marker_stations=L18_NAMES, dist=L18_DIST, date="12-07")]),
]


def sorted_classes():
    return sorted(CLASSES, key=lambda c: (c["num"], c["key"]))


def load_stops_csv(path, wall=False, t0_iso=None):
    df = pd.read_csv(path, encoding="utf-8-sig")
    out = []
    if wall:
        base = pd.Timestamp(t0_iso)
        date = base.strftime("%Y-%m-%d")

        def secs(txt):
            m = re.search(r"(\d{1,2}):(\d{2}):(\d{2}(?:\.\d+)?)", str(txt))
            if not m:
                return None
            return float((pd.Timestamp(f"{date} {m.group(0)}", tz=base.tz) - base).total_seconds())

        for _, r in df.iterrows():
            arr = secs(r["arrive"])
            dep = secs(r["depart"])
            arr = 0.0 if arr is None else arr
            out.append((str(r["station"]), max(0.0, arr), dep))
    else:
        for _, r in df.iterrows():
            arr = float(r["arrive"]) if pd.notna(r["arrive"]) else 0.0
            dep = float(r["depart"]) if pd.notna(r["depart"]) else None
            out.append((str(r["station"]), arr, dep))
    return out
