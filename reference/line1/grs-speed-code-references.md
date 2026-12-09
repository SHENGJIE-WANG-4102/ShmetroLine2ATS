# 上海地铁 1 号线 GRS 固定闭塞资料

检索日期 2026-12-09。范围为既有 GRS 系统的速度码、ATP 降码监督、ATO 调速和定点停车。PDF 原件保存在本目录的 `source-pdfs/`，供本地查阅。

## 上海线路证据

| 主题 | 查到的内容 | 来源 |
|---|---|---|
| 设备 | 原有车载 ATC 为 GRS Micro Cabmatic。ATP 双套，ATO 单套。1997 年线路介绍独立确认 GRS 与卡斯柯供货。 | [车载信号系统](https://www.chinametro.net/index.php?aid=37510&id=539&m=mobilenewscon) · [JRTR 线路介绍](https://www.ejrcf.or.jp/jrtr/jrtr10/f31_luc.html) |
| 正常调速码 | ATO 专文 §2.2 列出 **20、30、45、55、65、80 km/h**。四线比较 §2 另列 8 个速度码（含 1 个预留）、2 个门控信息及无码停车。两文的计数口径有出入，未查到完整的码率—含义对照表。 | [ATO 分析 §2.2](https://www.chinametro.net/index.php?aid=35230&id=539&m=newscon) · [四线比较 §2、§4](https://www.chinametro.net/index.php?aid=37717&id=539&m=newscon) |
| 轨旁发码 | 四线比较给出 **2250 Hz** 车载信号载频。阻抗联结器资料另列列车检测载频 **2625、2925、3375、4275 Hz** 及 **2、3 Hz** 检测调制。检测频率与速度码率用途各异。四线比较的 G1/G2 是防护示意，给出停车区段及上游降速的概念。 | [阻抗联结器 §1–2](https://www.eepw.com.cn/article/238677.htm) · [四线比较 §2、§4](https://www.chinametro.net/index.php?aid=37717&id=539&m=newscon) |
| ATO 正常降码 | 旧系统资料记载，新限制降低且实速仍高于新速度命令时，正常制动条件下以 **0.97 m/s²** 启动常用制动。ATO 参考速度取 ATP 命令、ATS 运行等级修正速度及定点停车曲线的最低值。 | [ATO 分析 §2.2](https://www.chinametro.net/index.php?aid=35230&id=539&m=newscon) |
| ATP 超速处置 | 历史车载资料记载，ATO 模式下识别超速后通常约 **400 ms** 内撤牵引、施加全常用制动。制动保证装置检查减速度，**3–4 秒**内未达到规定制动率则升级紧急制动。人工模式另有 **3 秒**手柄确认要求。这些时间分别对应全常用制动、制动率检查及人工确认。 | [车载信号系统 §四](https://www.chinametro.net/index.php?aid=37510&id=539&m=mobilenewscon) |
| 定点停车 | **350／150／25／8 m** 标志用于启动、校正和进入最后对位阶段。车载设备文章描述最后对位与全常用制动，历史标称精度 **±0.25 m**。 | [车载信号系统 §三、§四](https://www.chinametro.net/index.php?aid=37510&id=539&m=mobilenewscon) |
| 运行等级 | 车载设备与 ATO 专文记为 **4 个**，四线比较记为 **5 个**。历史资料也未覆盖每种现役车型的参数版本。 | [车载信号系统 §三](https://www.chinametro.net/index.php?aid=37510&id=539&m=mobilenewscon) · [ATO 分析 §2.2](https://www.chinametro.net/index.php?aid=35230&id=539&m=newscon) · [四线比较 §5](https://www.chinametro.net/index.php?aid=37717&id=539&m=newscon) |
| 分段版本 | 2015–2019 年莘庄至上海火车站部分设备大修。2023 年论文记录既有线联锁差异和莘庄闭塞重划。全线新一轮更新另有 2025 年合同披露与 2026 年采购公告。 | [大修后评估](https://umt1998.tongji.edu.cn/article/doi/10.16037/j.1007-869x.2021.11.025) · [倒接割接论文](https://umt1998.tongji.edu.cn/article/doi/10.16037/j.1007-869x.2023.07.039) · [上交所合同披露](https://star.sse.com.cn/disclosure/listedinfo/announcement/c/new/2025-11-26/688009_20251126_74R4.pdf#page=5) · [中国通号采购公告](https://www.crsc.com.cn/news/tsi_2587_6716_101134.html) |

## 美国设备资料

| 资料 | 能回答什么 | 本地原件 |
|---|---|---|
| [FRA 微处理器安全报告，§3.1.1.4.2，纸面 3-9](https://rosap.ntl.bts.gov/view/dot/8869/dot_8869_DS1.pdf#page=23) | 直接讨论 GRS Micro-Cabmatic。码率、实际限速、测速齿轮等是按客户规格配置的数据。 | [FRA PDF](source-pdfs/FRA-1995-microprocessor-safety.pdf) |
| [GRS 华盛顿 ATC 轨旁运维手册，NTSB 案卷附件 16](https://data.ntsb.gov/Docket/Document/docBLOB?FileExtension=.PDF&FileName=Signal+%26+Train+Control%2C+Attachment+16-+GRS%2C+ATC+System%2C+Operation+%26+Maintenance+Manual-Master.PDF&ID=40322834) | 公开件是 **21 页节录**。目录列出 ATP 发码控制线、联锁控制、ATO 标志布局及停站等图，目录条目本身不能当作已取到的图纸。 | [GRS 手册 PDF](source-pdfs/GRS-WMATA-ATC-manual.pdf) |
| [NTSB 华盛顿报告，ATC System 一节](https://www.ntsb.gov/investigations/AccidentReports/Reports/RAR1002.pdf#page=39) | 可读的在役案例，说明固定轨道区段、ATP 速度命令和 ATO 的职责。速度、区段和控制条件适用于 WMATA。 | [NTSB 报告 PDF](source-pdfs/NTSB-RAR-10-02-WMATA.pdf) |
| [GRS US2959669](https://patents.google.com/patent/US2959669A/en) · [General Signal US4732355](https://patents.google.com/patent/US4732355A/en) | 前者说明双向运行时的选码与钢轨传码原理，后者说明码率译码。专利实施例可读设备原理，上海应用需另核。 | [US2959669 PDF](source-pdfs/GRS-US2959669.pdf) |
| [TRB 的 GRS 应用论文摘要](https://trid.trb.org/View/486785) · [NTSB 案卷的 MARTA 车辆规格](https://data.ntsb.gov/Docket/Document/docBLOB?FileExtension=pdf&FileName=EQUIPMENT+SPECIFICATIONS+-+310+311+312+Car+Specs+18+Nov+14-Rel.pdf&ID=19033467#page=3) | 有 WMATA、MARTA 的 Microcabmatic 应用证据。MARTA 资料还把 I、II 型按车组区分。 | [MARTA 规格 PDF](source-pdfs/NTSB-MARTA-equipment-specs.pdf) |
| [KB Signaling 现有产品页](https://www.kb-signaling.com/en/projects/kb-signaling-projects/carborne-and-cab-signaling/) | 可供追查品牌和档案。US&S 的同名 [AF-900 FSK 手册](https://www.scribd.com/document/862807931/Hitachi-AF900-AFTC-Manual-6606-1) 属于另一产品，含线路速度和目标速度报文，不能据此给上海 GRS 增加预告功能。 | 网页 |

上海本地 PDF 补充：[2023 年信号倒接割接论文](source-pdfs/Shanghai-signaling-cutover-2023.pdf)。

## 实测与待证

- 12 月 7 日双向和 12 月 8 日莘庄至人民广场共三趟。往富锦路的宝安公路、友谊西路能看到约 **76–77→63–65 km/h** 的快速降档形态。GPS 可以核对速度台阶及降速时间，逐区段码值仍需同步速度码记录。原件见 [12 月 7 日](Measured_Data/Train_Performance/) 和
[12 月 8 日](Measured_Data/Train_Performance/20261208_221532_1号线_往富锦路_010708/)
（站间时分、加速度和制动平台见 [实测 README](Measured_Data/Train_Performance/README.md)）。
- 旧 GRS 的 **0.97 m/s²** 可作为历史调速基准。“提前发 65 后能否缓刹”取决于车载如何认定降码超速。已查到超速后的制动保证时序，尚未查到 **80→65、65→45** 的超速触发偏差、降码专用容许时间或距离，也未找到 PZB 式预告及下降监督曲线的上海应用依据。
- 尚未查到上海版 GRS 车载原厂应用手册、全线轨道电路边界与进路/占用对应的发码表、各车型和软件版本参数。全网配线图可用于对齐拓扑，完整区段及发码表仍需信号平面图和编码表。
- 检索覆盖 FRA/ROSA P、NTSB 案卷、TRB/TRID、美国专利、供应商目录、美国铁路博物馆与史密森档案索引，以及中文期刊、行业转载、采购与披露。交叉检索了 `Micro Cabmatic`、`Micro-Cabmatic`、`Microcabmatic`、`GRS / General Railway Signal`、`AF-900`、上海 1 号线发码、降码监督、轨道电路及制动保证。公开结果未补齐上述上海应用数据。

## 第二轮补查

| 新线索 | 查到什么 | 来源 |
|---|---|---|
| 上海现场发码个案 | 上海市建交委 2010 年通报经媒体转述。上海火车站临时折返时，调查认定涉事进路的一个上游区段应发 **20 km/h**，实际误发 **65 km/h**，后续区段发出停车命令。这个个案说明还要查**进路条件下的区段编码**，仅靠区段长度推不出码序。材料没有附原编码表。 | [发布会报道](https://news.sohu.com/20100123/n269780709.shtml) · [同期转述](https://news.enorth.com.cn/system/2010/01/22/004459432.shtml) |
| 保持制式的大修 | 2 号线改造论文回顾，1 号线莘庄至上海火车站信号大修保留既有制式。设备替换和闭塞重划仍需按年代区分，旧文参数不能直接套给后来的区段配置。 | [张郁 2020，期刊原文](https://umt1998.tongji.edu.cn/cn/article/pdf/preview/10.16037/j.1007-869x.2020.06.030.pdf#page=2) · [2021 后评估期刊公开页](source-pdfs/Shanghai-signaling-post-evaluation-2021.pdf) |
| 2024 年车载采购 | 招标范围 **11 列**。其中 **5 列 01A02 更新车**要求适应 1 号线既有及改造后系统，**6 列 01A08 增购车**的条款只列改造后系统要求。采购条款体现车型与改造阶段的区别，未披露既有 GRS 参数。 | [原招标公告](https://www.shbid.com/html/jidian/gonggaogongshi/zhaobiaogonggao/1825471322252374018.html) · [公告转载](https://www.sohu.com/a/802054302_180330) |
| 车辆防滑 | 2009 年 1 号线车辆制动系统文章确认电子制动控制包含车轮防滑和轴速传感器。旧车载文章还记载了湿轨时防滑介入的历史现象。两者都没有 2026 年实测趟次的防滑动作记录。 | [车辆制动系统可靠性分析](https://doc.xuehai.net/b6770c52fcdd7ecd6729c84d5.html) · [车载信号系统 §四](https://www.chinametro.net/index.php?aid=37510&id=539&m=mobilenewscon) |
| 美国原厂附件 | 查了 NTSB 案卷目录 **335 项**，GRS 轨旁运维手册对应第 **170** 项，仍是 **21 页公开节录**。同案事实报告和 WMATA 系统工程师访谈可补华盛顿系统背景，未给上海发码或车载配置。另一案卷中的 Micro Cabmatic III 驾驶台说明确认该系列有惩罚制动和紧急制动分流，属于后来的美国车辆配置。 | [DCA09MR007 案卷](https://data.ntsb.gov/Docket/?NTSBNumber=DCA09MR007) · [Micro Cabmatic III 驾驶台说明](https://data.ntsb.gov/Docket/Document/docBLOB?FileExtension=pdf&FileName=Mechanical+-+Operator+Cab+Console-Rel.pdf&ID=15893023#page=1) |
| 既有仿真论文 | 以 1 号线为原型的 ATS 论文使用三显示固定闭塞示例讨论追踪间隔。文中示例可解释阶梯降速，不能当作上海 GRS 六档的实际占用—发码映射。 | [基于上海地铁1号线的ATS仿真系统 §2.2](https://m.chinaaet.com/article/3000014997) |

第二轮核查了案卷目录、历史事故通报的转载、上海工程采购及车辆制动论文。仍缺 **上海版应用手册、全线发码表和 80→65／65→45 的专用监督窗口**。目前可定位的旧线硬数据是**临时折返个案的应报码**、**历史 ATO 常用制动数据**和**ATP 已判超速后的动作时序**，三者各自适用的工况见上表。

## 富锦路机外停车前高速段复测记录

原件是 2026-12-07 往富锦路的 `180551` 会话，备注车号 **10527**。以下时间以 `accel.csv` 首样本 `t_ns=1442846564536128` 为零点，各流保留原始时间戳。车体和轨道振动也会反映在手机上，陀螺变化只用作姿态线索。 [会话原件](Measured_Data/Train_Performance/20261207_203904_1号线_往富锦路_180551/)

| 相对时间 | GPS | 加速度与陀螺独立积分 |
|---|---|---|
| **450–468 s**，高速段 | **460.93–468.93 s 为 64.2–65.5 km/h** | 以末端停稳为零速锚点向前积，未扣陀螺零偏时，**468 s 回推约 35–41 km/h**，比 GPS 低约 **24–30 km/h**。 |
| **469–482 s**，首次降速 | **57.7 → 16.6 km/h** | 能看到制动过程，累计速度变化对姿态和基线敏感，暂不用于标定。 |
| **482–494 s**，低速接近 | **17–20 km/h**，约 **12 s** | 靠近末端时较接近 GPS，往前回推逐渐偏低。 |
| **约 494–500 s**，最后刹停 | 约 **17–19 km/h → 0** | 从停稳反积得到制动前约 **16–18 km/h**。 |

复算先用停稳段 **504–512 s** 估计姿态和陀螺零偏，零速锚点在 **498–499 s** 内做敏感性检查。应用该零偏后的高速段结果进一步降至约 **6–16 km/h**，说明这组姿态补偿对长窗不稳。**保留两路原始结果，不用 GPS 把积分曲线拉齐。**

改 App 或补录时，优先记录各流**原始采样时间戳和回调到达时间**，保留 GPS 的 **speedAccuracy**，并给音频写入**首帧时间锚点**。现场尽量连续覆盖**高速巡航 → 两段制动 → 完全静止 → 再起步**，停车后留一段连续静止样本。对照时把时间对齐误差和积分速度误差分别报告。

复核结论：**24–30 km/h 是当前倒积分算法相对 GPS 的残差**，不能归因于记录 App 或手机传感器。之前该趟的高速曲线主要取自 GPS，没有独立验证这一窗口的 IMU 长积分。停稳处取的重力方向及静止陀螺零偏回推经过变坡区时，误差会累计。按未补偿的纵向投影估算，1% 坡约合 0.098 m/s²，持续 30 秒约合 10.6 km/h 的速度误差。原始高程与气压在停车及制动附近也有漂移或跳变，本段尚无可独立核验的坡度剖面。优先复核分段坡度与姿态算法，再决定是否为此修改采集。

定量复核（同一原始窗口）：GPS 速度差分与 IMU 原始 X 轴低通后，两次制动分别在 GPS 向前对齐约 **0.8 / 0.6 s** 时相关最高（**0.88 / 0.99**）。这是两条信号的相对滞后，尚不能归因到采集时钟。468–498.5 s 固定纵轴反积，以停稳、巡航、分段三种基线分别得到约 **2、56–58、37–40 km/h**。末段同样对基线敏感，约 **9–19 km/h**，之前选定补偿方案得到的 16–18 不能算独立坐实。GPS 468.93–498.93 s 报高程 **19.90→15.67 m**，但停车后高程仍下降，且此版未存高程精度，不能从这次确定站外到站台的坡度。本次判定为 **两路制动时序基本吻合，绝对速度的 IMU 长积分未验证；24–30 km/h 的说法只代表此前一个算法选择**。
