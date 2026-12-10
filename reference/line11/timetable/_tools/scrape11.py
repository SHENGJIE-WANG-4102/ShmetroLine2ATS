#!/usr/bin/env python3
"""高德 11 号线到站时刻表采集（11 号线专用，不写其他目录）。

工作目录固定为 reference/line11/timetable；原始 XML/诊断放 work/，正式文本放本目录。
页面无日期选择：周五只能保存 weekday，周末须在周六日采集。
UP=迪士尼→花桥（往西），DN=花桥→迪士尼（往东）。
方向卡原文在页面上固定为“花桥→迪士尼 / 迪士尼→花桥”，行内“开往X”用线路站序判方向。
"""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import time
import xml.etree.ElementTree as ET

HERE = Path(__file__).resolve().parents[1]          # reference/line11/timetable
WORK = HERE / "work"
OUT = HERE
SUMMARY = HERE / "timetable-gaode.md"
OFFICIAL = HERE.parent / "official-timetable.md"
PACKAGE = "com.autonavi.minimap"
ADB_DEFAULT = Path(r"D:\Codex\PlatformTools\adb.exe")

HOUR = re.compile(r"^(\d{2}):00[-–](\d{2}):00$")
ARRIVAL = re.compile(r"^(\d{2}:\d{2})\s*到站$")
LABEL = re.compile(r"^开往(.+)$")

STATIONS = ["花桥", "上海赛车场", "嘉定北", "嘉定新城", "陈翔公路", "上海西站", "曹杨路",
            "东方体育中心", "三林东", "御桥", "秀沿路", "迪士尼"]

LINE_ORDER = [
    "花桥", "光明路", "兆丰路", "安亭", "上海汽车城", "昌吉东路", "上海赛车场",
    "嘉定北", "嘉定西", "白银路", "嘉定新城", "马陆", "陈翔公路", "南翔", "桃浦新村",
    "武威路", "祁连山路", "李子园", "上海西站", "真如", "枫桥路", "曹杨路", "隆德路",
    "江苏路", "交通大学", "徐家汇", "上海游泳馆", "龙华", "云锦路", "龙耀路",
    "东方体育中心", "三林", "三林东", "浦三路", "康恒路", "御桥", "罗山路", "秀沿路",
    "康新公路", "迪士尼",
]
EAST_TERMINUS = "迪士尼"
DIRECTIONS = ("DN", "UP")   # DN=往东(迪士尼), UP=往西(花桥/嘉定北/安亭)


def local_now():
    return datetime.now(timezone(timedelta(hours=8)))


def minutes(value):
    h, m = map(int, value.split(":"))
    if not 0 <= h <= 29 or not 0 <= m < 60:
        raise ValueError(f"非法时刻：{value}")
    return h * 60 + m


def service_time(value):
    # 【假设】凌晨 00–03 点属于前一运营日，按官方表的 24:xx 表示。
    h, m = map(int, value.split(":"))
    minutes(value)
    return f"{h + 24 if h < 4 else h:02}:{m:02}"


def clock(value):
    return f"{value // 60:02}:{value % 60:02}"


# ---------- 官方首末班 ----------

def load_official():
    """解析 reference/line11/official-timetable.md 的首末班表（只读）。"""
    rows = {}
    order = []
    for line in OFFICIAL.read_text(encoding="utf-8").splitlines():
        if not line.startswith("|") or "---" in line or "车站" in line:
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) < 8:
            continue
        station, w_hq, e_dis, w_jb, l_hq, l_dis, l_jb, l_at = cells[:8]
        if station not in LINE_ORDER:
            continue
        order.append(station)
        rows[station] = {"firstE": e_dis, "lastE": l_dis,
                         "firstW": [w_hq, w_jb], "lastW": [l_hq, l_jb, l_at]}
    for station in order:
        row = rows[station]
        ws = [clean_time(v) for v in row["firstW"] if clean_time(v)]
        wl = [clean_time(v) for v in row["lastW"] if clean_time(v)]
        row["firstW"] = min(ws, key=minutes)
        row["lastW"] = max(wl, key=minutes)
        row["firstE"] = clean_time(row["firstE"])
        row["lastE"] = clean_time(row["lastE"])
    return order, rows


def clean_time(value):
    value = value.replace("次日", "").replace("次", "").replace("到达", "").strip()
    if value in ("", "--"):
        return ""
    if re.fullmatch(r"\d{1,2}:\d{2}", value):
        h, m = value.split(":")
        return f"{int(h):02}:{m}"
    return ""


OFFICIAL_ORDER, OFFICIAL_ROWS = load_official()


def official_ends(station, direction):
    row = OFFICIAL_ROWS[station]
    return (row["firstW"], row["lastW"]) if direction == "UP" else (row["firstE"], row["lastE"])


def validate(station, direction, values):
    errors, warnings = [], []
    if not values:
        return ["没有到站记录"], warnings
    nums = [minutes(v) for v in values]
    if any(b <= a for a, b in zip(nums, nums[1:])):
        errors.append("时刻没有严格递增或有重复")
    first, last = official_ends(station, direction)
    for name, actual, expected in (("首班", values[0], first), ("末班", values[-1], last)):
        if not expected:
            continue
        delta = minutes(actual) - minutes(expected)
        if delta:
            # 官方表与高德表可能整班不同（例如花桥首班 05:27/05:37），
            # 这是要保留的观测差异，不是结构错误：照发并写入校验列。
            warnings.append(f"{name} {actual} / 官方 {expected}，相差 {delta:+} min")
    # 小时完整性：首末之间不许整小时空缺。
    expected_hours = set(range(minutes(values[0]) // 60, minutes(values[-1]) // 60 + 1))
    absent = expected_hours - {minutes(v) // 60 for v in values}
    if absent:
        errors.append(f"整小时没有记录：{sorted(absent)}")
    return errors, warnings


def read_table(path):
    values = [s.strip() for s in path.read_text(encoding="utf-8").splitlines()
              if s.strip() and not s.startswith("#")]
    station, direction, day = path.stem.rsplit("-", 2)
    return station, direction, day, values


# ---------- 设备 ----------

class Device:
    def __init__(self, adb=None, serial=None):
        self.adb = adb or (str(ADB_DEFAULT) if ADB_DEFAULT.exists() else (shutil.which("adb") or "adb"))
        self.base = [self.adb] + (["-s", serial] if serial else [])
        WORK.mkdir(parents=True, exist_ok=True)

    def run(self, *args, timeout=30):
        p = subprocess.run(self.base + list(args), capture_output=True, timeout=timeout)
        if p.returncode:
            raise RuntimeError(p.stderr.decode("utf-8", errors="replace"))
        return p.stdout.decode("utf-8", errors="replace")

    def connected(self):
        if not getattr(self, "session_lock", None):
            lock = (WORK / "device-session.lock").open("a+b")
            try:
                if os.fstat(lock.fileno()).st_size == 0:
                    lock.write(b"0")
                    lock.flush()
                lock.seek(0)
                if os.name == "nt":
                    import msvcrt
                    msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
                else:
                    import fcntl
                    fcntl.flock(lock.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            except OSError:
                lock.close()
                raise RuntimeError("另一采集进程占用手机，未执行导航或 dump") from None
            self.session_lock = lock
        result = self.run("get-state").strip()
        if result != "device":
            raise RuntimeError(f"USB 调试尚未就绪：{result}")

    def dump(self):
        if getattr(self, "capture_date", None) is not None:
            require_capture_date(self.capture_date)
        for attempt in range(4):
            try:
                result = self.run("shell", "uiautomator", "dump", "/sdcard/window-gaode.xml", timeout=20)
                if "dumped to:" not in result:
                    raise RuntimeError("界面未静止或 dump 失败，重试，不能读取旧 XML")
                content = self.run("shell", "cat", "/sdcard/window-gaode.xml")
                root = ET.fromstring(content)
                packages = {n.get("package") for n in root.iter("node") if n.get("package")}
                if PACKAGE not in packages:
                    raise RuntimeError("当前不是高德，停止操作")
                apps = [n.get("package") for n in root.iter("node") if n.get("package") and
                        n.get("package") not in ("com.android.systemui", "com.miui.home")]
                if apps and apps[-1] != PACKAGE:
                    raise RuntimeError("高德被其他应用遮住，停止操作")
                (WORK / "ui.xml").write_text(content, encoding="utf-8")
                if getattr(self, "audit_dir", None):
                    self.audit_page += 1
                    (self.audit_dir / f"{self.audit_page:04}.xml").write_text(content, encoding="utf-8")
                self.last_root = root
                return root
            except (ET.ParseError, subprocess.TimeoutExpired, RuntimeError):
                if attempt == 3:
                    raise
                time.sleep(1)

    def tap(self, x, y, pause=.9):
        self.run("shell", "input", "tap", str(x), str(y))
        time.sleep(pause)

    def swipe(self, x1, y1, x2, y2, ms=800):
        self.run("shell", "input", "swipe", str(x1), str(y1), str(x2), str(y2), str(ms))
        time.sleep(.4)


def require_capture_date(expected):
    if local_now().date() != expected:
        raise RuntimeError("采集跨过自然日，保留已读取证据，不发布时刻表")


def bounds(node):
    values = list(map(int, re.findall(r"\d+", node.get("bounds", ""))))
    if len(values) != 4:
        raise ValueError("界面节点缺少 bounds")
    return values


def texts(root):
    return [n.get("text", "") for n in root.iter("node") if n.get("text")]


def center(node):
    x1, y1, x2, y2 = bounds(node)
    return (x1 + x2) // 2, (y1 + y2) // 2


# ---------- 页面结构 ----------

def overlay_open(root):
    # 覆盖层关闭时，时刻表滚动区不在树里；上车站标题会随表滚动，不能当开合判据。
    try:
        table_scroll(root)
        return True
    except RuntimeError:
        return False


def close_overlay(device):
    root = device.dump()
    if overlay_open(root):
        # 时刻表覆盖层标题栏右侧 X（站名页同一位置没有可点元素）。
        device.tap(1135, 349, pause=1.0)
        root = device.dump()
    return root


def station_strip(root):
    cands = [n for n in root.iter("node") if n.get("scrollable") == "true" and
             "Horizontal" in n.get("class", "")]
    if not cands:
        raise RuntimeError("找不到站点横向列表")
    return cands[-1]


def visible_stations(root):
    strip = station_strip(root)
    out = {}
    for n in strip.iter("node"):
        name = n.get("text")
        if name in LINE_ORDER:
            x1, _, x2, _ = bounds(n)
            out[name] = (x1 + x2) // 2
    return out


def select_station(device, station):
    root = close_overlay(device)
    for _ in range(60):
        vis = visible_stations(root)
        if station in vis and 20 <= vis[station] <= 1200:
            device.tap(vis[station], 2200, pause=1.2)
            root = device.dump()
            names = [t for t in texts(root) if t == station]
            # 卡片标题（站名）在 y≈1455；底部站名条的同名文字在 1994 以后。
            if any(1400 <= bounds(n)[1] <= 1600 for n in root.iter("node") if n.get("text") == station):
                return root
            raise RuntimeError(f"点选 {station} 后卡片站名不符")
        idx = [LINE_ORDER.index(k) for k in vis]
        strip = station_strip(root)
        x1, y1, x2, y2 = bounds(strip)
        y = (y1 + y2) // 2
        target = LINE_ORDER.index(station)
        if target > max(idx):
            device.swipe(1000, y, 200, y)
        else:
            device.swipe(220, y, 1000, y)
        root = device.dump()
    raise RuntimeError("站点横向列表滚不到 " + station)


def open_table(device, root):
    for n in root.iter("node"):
        if n.get("text") == "到站时刻表" and bounds(n)[1] > 1000:
            point = center(n)
            for _ in range(4):
                device.tap(*point, pause=.8)
                for _ in range(6):
                    time.sleep(.8)
                    root = device.dump()
                    if overlay_open(root):
                        return root
    raise RuntimeError("找不到到站时刻表入口或点击未打开")


def direction_cards(root):
    """覆盖层顶部两张方向卡：返回 [(texts, node)]，每张恰好两个站名、含迪士尼。"""
    cards = []
    for n in root.iter("node"):
        ts = [t for t in texts(n) if t in LINE_ORDER]
        if n.get("clickable") == "true" and len(ts) == 2 and EAST_TERMINUS in ts and \
                all(t in LINE_ORDER for t in ts) and bounds(n)[1] < 1000:
            cards.append((ts, n))
    # 同一张卡有内外两层，按 bounds 去重。
    seen, unique = set(), []
    for ts, n in cards:
        key = (tuple(ts), tuple(bounds(n)))
        if key not in seen:
            seen.add(key)
            unique.append((ts, n))
    return unique


def select_direction(device, direction):
    root = device.dump()
    cards = direction_cards(root)
    if len(cards) < 2:
        raise RuntimeError(f"方向卡不足：{[(t, bounds(n)) for t, n in cards]}")
    if direction == "DN":
        target = [c for c in cards if c[0][-1] == EAST_TERMINUS]
    else:
        target = [c for c in cards if c[0][0] == EAST_TERMINUS]
    if not target:
        raise RuntimeError(f"找不到 {direction} 方向卡：{[c[0] for c in cards]}")
    ts, node = target[0]
    device.tap(*center(node), pause=1.2)
    return ts


def check_identity(root, station, direction):
    ts = texts(root)
    stations = {s for s in ts if s.startswith("上车站：")}
    if stations and stations != {f"上车站：{station}"}:
        raise RuntimeError(f"采集时上车站被切换：预期 {station}，实际 {stations}")
    labels = {s for s in texts(table_scroll(root)) if s.startswith("开往")}
    if not labels:
        return labels
    here = LINE_ORDER.index(station)
    for label in labels:
        m = LABEL.fullmatch(label)
        if not m or m.group(1) not in LINE_ORDER:
            raise RuntimeError(f"无法识别的方向标签：{label}")
        dest = LINE_ORDER.index(m.group(1))
        if direction == "DN" and not (dest > here or dest == here):
            raise RuntimeError(f"东行表混入往西方向：{label}")
        if direction == "UP" and not (dest < here or dest == here):
            raise RuntimeError(f"西行表混入往东方向：{label}")
    return labels


def table_scroll(root):
    candidates = [n for n in root.iter("node") if n.get("scrollable") == "true" and
                  any(HOUR.fullmatch(s) or ARRIVAL.fullmatch(s) for s in texts(n))]
    if not candidates:
        raise RuntimeError("没有找到时刻表滚动区域")
    return candidates[-1]


def rewind(device):
    previous = None
    for _ in range(100):
        root = device.dump()
        scroll = table_scroll(root)
        signature = [(n.get("text"), n.get("bounds")) for n in scroll.iter("node") if n.get("text")]
        if signature == previous:
            return root
        previous = signature
        x1, y1, x2, y2 = bounds(scroll)
        # 手指往下拨 = 回到更早的时刻（表头方向）。
        device.swipe((x1 + x2) // 2, int(y1 + (y2 - y1) * .55),
                     (x1 + x2) // 2, int(y1 + (y2 - y1) * .88))
    raise RuntimeError("回到表头超过滚动上限")


def row_layout_audit(scroll):
    parents = {child: node for node in scroll.iter("node") for child in node}
    bodies = set()
    for node in scroll.iter("node"):
        if ARRIVAL.fullmatch(node.get("text", "")):
            row = parents.get(node)
            if row is None or row.get("clickable") != "true":
                raise RuntimeError("到站行容器结构不明，不能完成布局行数与 XML 计数复核")
            bodies.add(parents[row])
    top, bottom = bounds(scroll)[1::2]
    counts = Counter()
    checked = 0
    for body in bodies:
        for row in body:
            if row.get("class") != "android.view.ViewGroup" or row.get("clickable") != "true":
                continue
            _, y1, _, y2 = bounds(row)
            lines = texts(row)
            if any(HOUR.fullmatch(s) for s in lines) or y2 - y1 < 35:
                continue
            if y1 <= top or y2 >= bottom:
                continue
            entries = [service_time(m[1]) for s in lines if (m := ARRIVAL.fullmatch(s))]
            destinations = [s for s in lines if s.startswith("开往")]
            if len(entries) != 1 or len(destinations) != 1:
                raise RuntimeError("标题下的完整行容器与 dump 到站行数不一致，未覆盖正式文本")
            checked += 1
            counts[entries[0][:2]] += 1
    return {"complete_row_containers": checked, "parsed_arrival_rows": sum(counts.values()),
            "hour_counts": dict(counts)}


def ui_times_increasing(values):
    nums = [minutes(v) for v in values]
    civil = [v % (24 * 60) for v in nums]
    return (all(b > a for a, b in zip(nums, nums[1:])) or
            all(b > a for a, b in zip(civil, civil[1:])))


def read_expanded(device, station, direction, max_pages, *, reverse=False, rewind_first=True):
    root = rewind(device) if rewind_first else device.dump()
    values, groups, labels = set(), set(), set()
    previous, stationary, previous_values = None, 0, set()
    pages = []
    for page in range(max_pages):
        if page:
            root = device.dump()
        scroll = table_scroll(root)
        labels |= check_identity(root, station, direction)
        lines = texts(scroll)
        row_values = [service_time(m[1]) for s in lines if (m := ARRIVAL.fullmatch(s))]
        page_values = set(row_values)
        if len(row_values) != len(page_values):
            raise RuntimeError("同一屏有重复到站节点，不能以去重掩盖行数差异")
        if not ui_times_increasing(row_values):
            raise RuntimeError("屏内到站行不是严格递增，不能排序掩盖错误")
        if previous_values and page_values and not previous_values & page_values:
            raise RuntimeError("翻页缺少重叠行，本遍作废，未覆盖正式文本")
        if page_values:
            previous_values = page_values
        values |= page_values
        headers = [s for s in lines if HOUR.fullmatch(s)]
        groups.update(headers)
        if any("展开更多" in s or "查看更多" in s for s in lines):
            raise RuntimeError("稳定读取时仍有展开更多，必须先展开，未覆盖正式文本")
        counts = Counter(v[:2] for v in row_values)
        layout = row_layout_audit(scroll)
        pages.append({"page": page, "headers": headers, "rows": row_values,
                      "row_nodes": len(row_values), "hour_counts": dict(counts),
                      "layout_audit": layout})
        signature = [(n.get("text"), n.get("bounds")) for n in scroll.iter("node") if n.get("text")]
        stationary = stationary + 1 if signature == previous else 0
        if stationary >= 2:
            break
        previous = signature
        if page % 10 == 0:
            print(f"{station} {direction}: 独立读取{page}屏，{len(values)}行", flush=True)
        x1, y1, x2, y2 = bounds(scroll)
        if reverse:
            device.swipe((x1 + x2) // 2, int(y1 + (y2 - y1) * .55),
                         (x1 + x2) // 2, int(y1 + (y2 - y1) * .88))
        else:
            device.swipe((x1 + x2) // 2, int(y1 + (y2 - y1) * .88),
                         (x1 + x2) // 2, int(y1 + (y2 - y1) * .55))
    else:
        raise RuntimeError("独立读取超过翻页上限，未覆盖正式文本")
    ordered = sorted(values, key=minutes)
    counts = Counter(v[:2] for v in ordered)
    expected_hours = set(range(minutes(ordered[0]) // 60, minutes(ordered[-1]) // 60 + 1)) if ordered else set()
    normalized = {minutes(service_time(s[:5])) // 60 for s in groups}
    if expected_hours != normalized:
        raise RuntimeError(f"小时标题不完整：缺{sorted(expected_hours-normalized)}；多{sorted(normalized-expected_hours)}")
    for group in groups:
        h = service_time(group[:5])[:2]
        if not counts[h]:
            raise RuntimeError(f"小时分组 {group} 没有到站行，不能视为已展开")
        print(f"{station} {direction}: 分组 {group} / 独立 XML {counts[h]}行", flush=True)
    return ordered, groups, labels, pages


def expand_groups(device, station, direction, max_pages):
    groups, audits, seen_hours = set(), [], set()
    previous, stationary = None, 0
    for page in range(max_pages):
        root = device.dump()
        scroll = table_scroll(root)
        check_identity(root, station, direction)
        lines = texts(scroll)
        page_times = [service_time(m[1]) for s in lines if (m := ARRIVAL.fullmatch(s))]
        seen_hours.update(v[:2] for v in page_times)
        headers = [n for n in scroll.iter("node") if HOUR.fullmatch(n.get("text", ""))]
        groups.update(n.get("text") for n in headers)
        audits.append({"page": page, "headers": [n.get("text") for n in headers],
                       "layout_audit": row_layout_audit(scroll)})
        more = [n for n in scroll.iter("node") if any(s in n.get("text", "") for s in ("展开更多", "查看更多"))]
        if more:
            x, y = center(more[-1])
            device.tap(x, y, pause=1.0)
            previous, stationary = None, 0
            continue
        pending = []
        for node in headers:
            title = node.get("text")
            index = lines.index(title)
            if (index + 1 < len(lines) and HOUR.fullmatch(lines[index + 1]) and
                    bounds(node)[3] - bounds(node)[1] >= 35):
                pending.append(node)
        if pending:
            for node in reversed(pending):
                x, y = center(node)
                device.tap(x, y, pause=.6)
            time.sleep(.5)
            previous, stationary = None, 0
            continue
        signature = [(n.get("text"), n.get("bounds")) for n in scroll.iter("node") if n.get("text")]
        stationary = stationary + 1 if signature == previous else 0
        if stationary >= 2:
            if headers and not any(ARRIVAL.fullmatch(s) and s[:2] == headers[-1].get("text")[:2]
                                   for s in lines):
                x, y = center(headers[-1])
                device.tap(x, y, pause=1.0)
                previous, stationary = None, 0
                continue
            unread = [g for g in groups if service_time(g[:5])[:2] not in seen_hours]
            if unread:
                raise RuntimeError(f"展开收尾仍有未读小时：{sorted(unread)}，未覆盖正式文本")
            return groups, audits
        previous = signature
        if page % 10 == 0:
            print(f"{station} {direction}: 展开{page}屏，见到{len(groups)}小时", flush=True)
        x1, y1, x2, y2 = bounds(scroll)
        device.swipe((x1 + x2) // 2, int(y1 + (y2 - y1) * .88),
                     (x1 + x2) // 2, int(y1 + (y2 - y1) * .55))
    raise RuntimeError("展开超过翻页上限，未覆盖正式文本")


def capture(device, station, direction, day, max_pages=500):
    now = local_now()
    if (day == "weekend") != (now.weekday() >= 5):
        raise RuntimeError("高德此页面未提供日期选择；不能把今天的数据标成另一日类型")
    audit_dir = WORK / "runs" / f"{station}-{direction}-{day}-{now:%Y%m%d-%H%M%S-%f}"
    audit_dir.mkdir(parents=True, exist_ok=True)
    device.capture_date = now.date()
    device.audit_dir, device.audit_page = audit_dir, 0
    root = rewind(device)
    if f"上车站：{station}" not in texts(root):
        raise RuntimeError(f"上车站不匹配，预期 {station}；当前页面文字："
                           + " | ".join(t for t in texts(root) if t.startswith("上车站") or HOUR.fullmatch(t))[:300])
    groups, expansion_audits = expand_groups(device, station, direction, max_pages)
    ordered, read_groups, labels, pages = read_expanded(
        device, station, direction, max_pages, reverse=True, rewind_first=False)
    require_capture_date(now.date())
    if groups != read_groups:
        raise RuntimeError(f"展开遍与独立读取的小时分组不一致：{sorted(groups ^ read_groups)}")
    errors, warnings = validate(station, direction, ordered)
    if not labels:
        errors.append("独立读取没有方向标签")
    data = {"station": station, "direction": direction, "day": day, "values": ordered,
            "captured_at": now.isoformat(), "independent_runs": 1,
            "groups": sorted(groups), "labels": sorted(labels), "errors": errors,
            "warnings": warnings, "hour_counts": dict(Counter(v[:2] for v in ordered)),
            "pages": pages, "expansion_audits": expansion_audits}
    (audit_dir / "result.json").write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    device.audit_dir = None
    device.capture_date = None
    if errors:
        raise RuntimeError("采集保留在 work/，未覆盖正式文本：" + "; ".join(errors))
    return data


def publish_capture(data):
    station, direction, day = (data[k] for k in ("station", "direction", "day"))
    ordered, labels, warnings = (data[k] for k in ("values", "labels", "warnings"))
    now = datetime.fromisoformat(data["captured_at"])
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"{station}-{direction}-{day}.txt"
    label = next(iter(labels), "开往" + EAST_TERMINUS)
    header = [f"# 抓取日期：{now:%Y-%m-%d %H:%M:%S} +08:00 星期{'一二三四五六日'[now.weekday()]}",
              f"# 上车站：{station}；方向：{direction}；方向标签原文：{label}",
              f"# 日类型：{day}；行数：{len(ordered)}；来源：高德到站时刻表 UI XML（非 OCR）",
              "# 运营日：凌晨 00–03 点记为 24:xx–27:xx；只含到站记录，不推断交路。"]
    if data.get("independent_runs") == 2:
        header.append("# 完整性：两次从线路页重新进入；全部小时展开后独立读取；1/3屏滑动逐屏重叠；两遍逐分钟一致。")
    else:
        header.append("# 完整性：全部小时展开后单次独立完整读取；1/3屏滑动逐屏重叠；布局行数与到站节点核对通过。")
    if warnings:
        header.append("# 校验提示：" + "; ".join(warnings))
    path.write_text("\n".join(header + ordered) + "\n", encoding="utf-8")
    print(f"已保存 {path.name}: {len(ordered)}行 {ordered[0]}–{ordered[-1]}", flush=True)
    return path


def verified_capture(device, station, direction, day):
    runs = []
    capture_date = local_now().date()
    for attempt in (1, 2):
        require_capture_date(capture_date)
        print(f"{station} {direction}: 从线路页重新进入，第{attempt}/2次", flush=True)
        select_station(device, station)
        root = device.dump()
        open_table(device, root)
        select_direction(device, direction)
        runs.append(capture(device, station, direction, day))
        require_capture_date(capture_date)
    a, b = (set(r["values"]) for r in runs)
    if a != b or runs[0]["groups"] != runs[1]["groups"]:
        raise RuntimeError("两次重新进入结果不一致，不覆盖正式文本："
                           f"仅第一遍 {sorted(a-b, key=minutes)}；仅第二遍 {sorted(b-a, key=minutes)}")
    data = runs[1]
    data["independent_runs"] = 2
    path = OUT / f"{station}-{direction}-{day}.txt"
    old = set(read_table(path)[3]) if path.exists() else set()
    print(f"{path.name}: 对旧文本新增 {' '.join(sorted(b-old, key=minutes)) or '无'}；"
          f"删除 {' '.join(sorted(old-b, key=minutes)) or '无'}", flush=True)
    (WORK / f"{station}-{direction}-{day}.json").write_text(
        json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return publish_capture(data)


def update_summary():
    if not list(OUT.glob("*.txt")):
        raise RuntimeError("没有正式采集文本，保留现有汇总")
    begin, end = "<!-- gaode-scrape:start -->", "<!-- gaode-scrape:end -->"
    rows = [begin, "## 手机自动采集汇总", "",
            "正式时刻以以下文本为准。UP 往西（迪士尼→花桥/嘉定北）、DN 往东（花桥/嘉定北→迪士尼）；"
            "时刻来自 UI XML，非 OCR。行内“开往X”只表示该班车终点，不能据此认定交路。", "",
            "| 车站 | 方向 | 日类型 | 行数 | 首班 | 末班 | 首末班校验 |", "|---|---|---|---:|---|---|---|"]
    tables = []
    for path in sorted(OUT.glob("*.txt"),
                       key=lambda p: (STATIONS.index(read_table(p)[0]) if read_table(p)[0] in STATIONS else 99,
                                      read_table(p)[1], read_table(p)[2])):
        station, direction, day, values = read_table(path)
        errors, warnings = validate(station, direction, values)
        status = "；".join(errors + warnings) or "一致"
        link = Path(os.path.relpath(path, SUMMARY.parent)).as_posix()
        rows.append(f"| [{station}]({link}) | {direction} | {day} | {len(values)} | "
                    f"{values[0]} | {values[-1]} | {status} |")
        tables.append((station, direction, day, Counter(v[:2] for v in values)))
    rows += ["", "每小时班次数及站间差异：运行 `python _tools/scrape11.py validate`。",
             "相邻采样站的小时差异可能来自跨小时行车或区间始终发，不能直接当成漏抓或补造车次。", "",
             "**小时差异复查提示**（前后数字对应站名顺序，非漏行判定）：", ""]
    rows += ["- " + s for s in hourly_differences(tables)] or ["- 当前没有达到提示阈值的差异。"]
    rows += ["", "**夹心检查**（同方向、同小时，本站比上下游相邻采样站各少至少 3 班；只报警，不补车次）：", ""]
    rows += ["- " + s for s in sandwich_differences(tables)] or ["- 当前没有达到提示阈值的差异。"]
    rows += ["", "完整性：每站每向两次从线路页重新进入，全部小时展开后从表底反向独立读取，"
                 "两遍逐分钟、逐小时一致才发布；原始 XML 与逐屏计数在 `work/runs/`。",
             "当前缺少车号，行数只用于完整性复核，不推断车底接续。", end]
    block = "\n".join(rows)
    source = SUMMARY.read_text(encoding="utf-8") if SUMMARY.exists() else "# 高德 11 号线到站时刻表\n"
    if begin in source and end in source:
        source = source[:source.index(begin)] + block + source[source.index(end) + len(end):]
    else:
        pos = source.find("\n## ")
        source = source[:pos] + "\n\n" + block + "\n" + source[pos:] if pos >= 0 else source + "\n\n" + block + "\n"
    SUMMARY.write_text(source, encoding="utf-8")
    print("已更新 " + SUMMARY.name, flush=True)


def hourly_differences(tables):
    result = []
    for direction in DIRECTIONS:
        group = sorted((t for t in tables if t[1] == direction),
                       key=lambda t: LINE_ORDER.index(t[0]))
        for a, b in zip(group, group[1:]):
            differences = [f"{h}点 {a[3][h]}/{b[3][h]}" for h in sorted(a[3].keys() | b[3].keys())
                           if abs(a[3][h] - b[3][h]) >= 5 and
                           abs(a[3][h] - b[3][h]) > max(a[3][h], b[3][h]) * .25]
            if differences:
                result.append(f"{a[0]} / {b[0]} {direction} {a[2]}: " + ", ".join(differences))
    return result


def sandwich_differences(tables):
    result = []
    for direction in DIRECTIONS:
        group = sorted((t for t in tables if t[1] == direction), key=lambda t: LINE_ORDER.index(t[0]))
        for a, b, c in zip(group, group[1:], group[2:]):
            hours = sorted(a[3].keys() | b[3].keys() | c[3].keys())
            for hour in hours:
                if min(a[3][hour], c[3][hour]) - b[3][hour] >= 3:
                    result.append(f"{direction} {a[2]} {hour}点 {a[0]}→{b[0]}→{c[0]}："
                                  f"{a[3][hour]}/{b[3][hour]}/{c[3][hour]}班")
    return result


def report(paths):
    if not paths:
        print("没有正式时刻文本可校验", flush=True)
        return True
    tables, failed = [], False
    for path in paths:
        station, direction, day, values = read_table(path)
        errors, warnings = validate(station, direction, values)
        counts = Counter(v[:2] for v in values)
        print(f"{path.name}: {len(values)} 行 {values[0] if values else '-'}–{values[-1] if values else '-'} "
              f"{'FAIL' if errors else 'PASS'}", flush=True)
        print("  小时班次数 " + " ".join(f"{h}:{counts[h]}" for h in sorted(counts)), flush=True)
        for item in errors + warnings:
            print("  " + item, flush=True)
        failed |= bool(errors)
        tables.append((station, direction, day, counts))
    for item in hourly_differences(tables):
        print("  复查提示 " + item, flush=True)
    for item in sandwich_differences(tables):
        print("  报警 " + item, flush=True)
    return failed


def probe(device, station):
    root = overlay_open(device.dump()) and device.dump() or select_station(device, station)
    print("选中:", [t for t in texts(root) if t == station])
    print("卡片:", [t for t in texts(root) if t.startswith("开往")])
    root = open_table(device, root)
    print("上车站:", [t for t in texts(root) if t.startswith("上车站")])
    print("方向卡:", [t for t, _ in direction_cards(root)])
    print("行:", [t for t in texts(table_scroll(root)) if ARRIVAL.fullmatch(t) or t.startswith("开往")][:10])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["capture", "batch", "validate", "summary", "probe"])
    parser.add_argument("--adb")
    parser.add_argument("--serial")
    parser.add_argument("--station")
    parser.add_argument("--direction", choices=list(DIRECTIONS))
    parser.add_argument("--day", choices=["weekday", "weekend"], default="weekday")
    parser.add_argument("--resume", action="store_true")
    args = parser.parse_args()
    if args.station and args.station not in LINE_ORDER:
        parser.error(f"不属于 11 号线的车站：{args.station}")
    if args.command == "summary":
        update_summary()
        return
    if args.command == "validate":
        raise SystemExit(int(report(sorted(OUT.glob(f"*-{args.day}.txt")))))
    device = Device(args.adb, args.serial)
    device.connected()
    if args.command == "probe":
        if not args.station:
            parser.error("probe 要求 --station")
        probe(device, args.station)
    elif args.command == "capture":
        if not args.station or not args.direction:
            parser.error("capture 要求 --station 和 --direction")
        verified_capture(device, args.station, args.direction, args.day)
        update_summary()
    else:
        stations = [args.station] if args.station else STATIONS
        for station in stations:
            for direction in ([args.direction] if args.direction else ["DN", "UP"]):
                existing = OUT / f"{station}-{direction}-{args.day}.txt"
                if args.resume and existing.exists():
                    content = existing.read_text(encoding="utf-8")
                    if (content.startswith(f"# 抓取日期：{local_now():%Y-%m-%d}") and
                            "# 完整性：两次从线路页重新进入" in content and
                            not validate(station, direction, read_table(existing)[3])[0]):
                        print(f"跳过今天已通过校验的 {existing.name}", flush=True)
                        continue
                verified_capture(device, station, direction, args.day)
                update_summary()
        report(sorted(OUT.glob(f"*-{args.day}.txt")))


if __name__ == "__main__":
    main()
