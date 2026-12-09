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

- 12 月 7 日双向和 12 月 8 日莘庄至人民广场共三趟。往富锦路的宝安公路、友谊西路能看到约 **76–77→63–65 km/h** 的快速降档形态。GPS 可以核对速度台阶及降速时间，逐区段码值仍需同步速度码记录。原件见 [12 月 7 日](Measured_Data/Train_Performance/) 和 [12 月 8 日](../../work/zip1208/20261208_221532_1号线_往富锦路_010708/)。
- 旧 GRS 的 **0.97 m/s²** 可作为历史调速基准。“提前发 65 后能否缓刹”取决于车载如何认定降码超速。已查到超速后的制动保证时序，尚未查到 **80→65、65→45** 的超速触发偏差、降码专用容许时间或距离，也未找到 PZB 式预告及下降监督曲线的上海应用依据。
- 尚未查到上海版 GRS 车载原厂应用手册、全线轨道电路边界与进路/占用对应的发码表、各车型和软件版本参数。全网配线图可用于对齐拓扑，完整区段及发码表仍需信号平面图和编码表。
- 检索覆盖 FRA/ROSA P、NTSB 案卷、TRB/TRID、美国专利、供应商目录、美国铁路博物馆与史密森档案索引，以及中文期刊、行业转载、采购与披露。交叉检索了 `Micro Cabmatic`、`Micro-Cabmatic`、`Microcabmatic`、`GRS / General Railway Signal`、`AF-900`、上海 1 号线发码、降码监督、轨道电路及制动保证。公开结果未补齐上述上海应用数据。
