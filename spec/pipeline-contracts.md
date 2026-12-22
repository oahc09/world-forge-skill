# 管线契约四核（2026-12-21 六技能框架对照吸收）

用户发六技能框架（Look-dev 原语/无头脚手架/渲染自检闭环/
仿真近似配方/Profiler 调优/分镜合片）。逐项盘点：主体已覆盖
（材质目录+transparent IOR 表+color/ACES、engine-adapter、
diagnostic-views 十模式、shot-elements VAT/降级阶梯、
perf-tiers+mobile-tbdr、director-protocol），不整包照单全收。
真缺口四件，均为「写在纸上靠自觉、无机械核对」型，
原创实现 `detail/pipeline-contracts`（@bound PARTIAL）。

## 1. 坐标系契约（框架 2 的真缺口）

病灶：左手/右手、Y-up/Z-up、米制单位、引擎版本靠记忆，
转换镜像不翻绕序→法线全反/面朝内，查半天。
机制：`coordConversion(basis)` 基行列式定手性（det<0 镜像，
flipWinding/flipNormals 必真）；`coordDeclareVerdict` 四项
（up/handedness/unitMeters/engineVersion 版本锁定）缺一 FAIL，
镜像未声明翻绕序 FAIL，基自带缩放与单位声明并存未声明 FAIL
（双重缩放）。验收：Y-up→Z-up 交换轴 det=+1 单测锁定。

## 2. 拼接板账（框架 3/6 的真缺口）

病灶：诊断十模式有规格，但散图交付、缺帧无账、关键帧只拼
头尾冒充全程。机制：`planBoard` 固定行主序布局（位置即语义，
缺帧占位不塌缩）；`boardVerdict` 缺失/重复/未知逐项列，
缺帧声明降 PARTIAL、无声明 FAIL；`keyframeCoverage` 板帧
时刻覆盖 [0,dur] 且最大间隔有靶。板图本身由宿主拼，
本核只判账——不判画面优劣。

## 3. 画质+帧时双门（框架 5 的真缺口）

病灶：优化只报帧时，画面坏了没人拦；perf-budget 只有预算账，
无参考图画质误差。机制：`ssim` 全局版（同图=1、常数图不
NaN；局部窗版待标定）+ `psnrOf`；`dualGateVerdict` SSIM/
PSNR/frameMs 三行同判，任一 FAIL 全 FAIL、缺测 PARTIAL
不假 PASS（起始带 ssim≥0.95/psnr≥30/≤16.7ms，tuned
逐项目标定）；`bottleneckClass` ALU/BW/register 决策树
起始版，无 util 信号判 unknown 不猜——真 profiler
（RenderDoc 等）数据为准，本核不冒充抓帧。

## 4. 镜头元数据契约（框架 6 的真缺口）

病灶：多镜头并行生成后合片，单位/原点/相机口径漂移才发现。
机制：`shotContractVerdict` 每镜头必填 id/durationSec/
camera.fovDeg/origin/unitMeters/seed，跨镜头单位漂移 FAIL、
原点漂移未声明 FAIL、id 重复 FAIL；`avSyncVerdict`
镜头时长和与音轨差 >1 帧 FAIL。

## 边界

PARTIAL：SSIM 全局版对局部伪影不敏感；双门阈值 tuned
未标定；瓶颈树无真机 util 数据验证；拼接板只判账不拼图。
真 GPU 帧时/真 profiler UNVERIFIED。未打包未 push。

## 深挖细化（2026-12-22，探针实测后修复）

输入纪律：数值核域外/NaN 抛 Error；verdict 核收集 issues 判 FAIL 不崩溃。

| 核 | 原理 | 边界 | 失败模式（探针实测→处置） |
|---|---|---|---|
| coordConversion | det 定手性+绕序翻转；退化判据改归一化体积 \|det\|/(Π\|轴\|) | flipNormals 指法线走逆转置（normalTransform 字段明示），额外取负是双重翻转 bug；scale=cbrt\|det\| 只是等效均匀尺度，各向异性看 axisScales | 均匀缩放 1e-4 健康基 det=1e-12 与奇异不可分 → normalizedDet=1 判 preserve；剪切基 det=1 旧版看不见形变 → axisCosMax=0.995 暴露；basis 非[9] 产 NaN → 抛错 |
| coordDeclareVerdict | up/handedness/unit/version 四项+镜像/双重缩放审计 | up∈{±X,±Y,±Z}、handedness∈{left,right} | up='banana' 全假 PASS → 枚举校验；basis 非法收集 issue 不崩 |
| planBoard | 行主序布局位置即语义 | 空 items 返回零板合法 | cols=-2 产负行高、cols=2.5 产半格坐标 → 正整数 |
| boardVerdict | 缺失/重复/未知逐项列，声明缺帧 PARTIAL | — | 未知帧旧版只列名仍 PASS（拼错名冒充齐全）→ FAIL；required 自身重复 → FAIL |
| keyframeCoverage | 板帧覆盖 [0,dur] 最大间隔有靶 | — | 时刻 [-1,5,11] dur=10 旧版 PASS、NaN 时刻产 NaN 间隔 → issues 逐项 FAIL |
| ssim/psnrOf | 全局 SSIM/PSNR，L=1 前提 | 值域[0,1]，HDR 线性值须先归一 | 异长静默截断：5 像素对 1 像素 SSIM=1 假 PASS；NaN 产 NaN → 等长+值域抛错 |
| ssimWindowed（新增） | box 窗滑动 SSIM（积分图 O(n)），mean+min 窗 | box 窗非高斯窗，win 为 tuned；与逐窗暴力计算 mean/min 6 位吻合（16×16 探针） | 全局版局部伪影被稀释：64×64 渐变图 4×4 坏块全局 SSIM=0.99997 近乎不可见，窗 min=0.911 暴露——双门宜以 min 窗或 mean+min 联判 |
| dualGateVerdict | 画质+帧时三行同判，缺测 PARTIAL | 阈值 tuned 未标定（保留） | ssim=1.5/frameMs=-5 旧版 PASS、NaN 混过 → 域外判 FAIL；psnr=Inf（同图）合法 PASS |
| bottleneckClass | ALU/BW/register 决策树，无信号 unknown | 无真机 util 验证（保留） | util=9 仍归类 alu-bound、occupancy=NaN 静默 → 域外判 unknown 并列 invalid |
| shotContractVerdict | 必填+跨镜头单位/原点一致性 | origin 须有限[3]，seed 数或非空串 | duration 字符串旧版 reduce 拼接后崩溃、unitMeters=-1 一致即 PASS、origin 字符串误判漂移 → 类型收紧收集 issues |
| avSyncVerdict | 时长和与音轨差 <=1 帧 | — | fps=0 容差 Inf 恒 PASS（漂移 99s 判 PASS）、fps<0 产负帧数 → 非法输入 FAIL |

PARTIAL 处置：SSIM 局部窗版已落地（原「待标定」升级为 box 窗实现+min 窗，
高斯窗与阈值标定仍 PARTIAL）；双门阈值 tuned、瓶颈树无真机 util、拼接板
只判账不拼图、真 GPU 帧时/真 profiler UNVERIFIED 保留。

打磨轮 C（2026-12-22）：coordConversion 先归一列再算 det/cos——极端
均匀缩放 1e±200 旧版 det 溢出/下溢、1e-200 健康基误报 mirror、
axisCosMax NaN；det 真值超双精度时为 ±Infinity，normalizedDet/scale
仍精确。boardVerdict 空 required、avSync 空镜头表判 FAIL（真空
PASS）；ssimWindowed 附 winEffective 明示实际窗；bottleneck
regSpill 须布尔、shot fovDeg 须有限数（字符串旧版靠强制转换 PASS）。
