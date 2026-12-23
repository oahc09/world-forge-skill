# 路径追踪量测机制（RayEngine 提炼）

> 来源与证据边界：2026-12-23 用户发 3dnchu 介绍文（RayEngine
> 0.1.7 Alpha），追到官方仓 juggrnaute/rayengine（Apache-2.0，
> commit 75dba9b）只读 README 全文，未下载/运行/构建其代码，
> 未读源码实现。文中帧数、驱动版本、功能宣称均为作者自述，
> 不作定数。本文件只吸收机制原创落地，未复制代码/文案/数值。
> 生成件 `detail/ray-measure` 纯核 + 单测，PARTIAL（未实渲、
> 真 GPU UNVERIFIED）。

说人话：这引擎题材（天空/云/雾/水/玻璃同光计算）咱们都有，
值钱的是它怎么证明实时画面没骗人——留一个慢的真值渲染器，
实时版拿线性光跟它对账，降噪没稳不许拍照，缺硬件功能当场
声明降级不许静默换画。

## 1. 对照账：已有 vs 真缺口

分母：介绍文+README 共 12 项机制逐项处置——已有 5、补 5、
登记未做 2。

| 机制 | 包内已有 | 处置 |
|---|---|---|
| 天空/云/雾/水/玻璃/发光同光、无烘焙 | spectral-air、volume/water/transparent、44 类材质 | 已有，不重做 |
| 编辑器与游戏同一渲染器（所见即所得） | diagnostic-views、verify exact 交付物纪律 | 已有纪律，无新件 |
| 混合光追分账/miss 回退/降噪输入契约 | explicit-api §11 | 已有 |
| 离线真值参照（同机位同曝光） | explicit-api §11 真值协议 | 已有原则，量测机械件缺→补 |
| 线性 HDR（曝光/tonemap 前浮点）对账 | 无（comparison-gate 是显示域 SSIM） | **补 linearHdrCompare** |
| 静止时间+确定性往返相机路径+末 N 帧隔 K 采样看闪烁 | motion flicker 指数有定义无件 | **补 cameraPathPose/flickerSwimIndex/capturePlanAudit** |
| 降噪时域 settle 后才捕获、原始信号可切看 | 降噪契约有，settle 账无 | **补 capturePlanAudit** |
| 镜面主表面替换（光滑金属跟反射直接着色） | planar-reflection/SSR 回退链 | **补 mirrorReplacementWeight 门** |
| 按功率选光（roadmap，默认 8 盏，作者自述） | 灯池预算契约（linear-casting） | **补 lightPickPdf/topKLightLedger** |
| 硬件能力探针、缺失当场声明（SM6.10/SER/OMM/协同矩阵） | perf-tiers 分档 | **补 capabilityAudit** |
| 打包只含用到的资产传递闭包+分类体积账+防篡改 | production-governance 去重/增长审计部分覆盖 | 登记未做（专项） |
| MCP/本机 agent 编辑场景 | 流程层已有 agent 协作 | 登记未做（宿主工程） |

## 2. 线性光对账，不拿显示图对账

- 真值与实时帧在曝光/tonemap 之前的线性浮点域比：显示域
  高光被裁剪，错一倍和对的看起来一样，账是假的。
- `linearHdrCompare`：relMSE（暗部加权）+bias（带符号，
  分清系统性偏暗还是偏亮）+meanRatio+maxRel 探针。
  负辐射/NaN 抛错，不静默钳制。
- 真值协议本体仍 explicit-api §11：同场景同材质同光照、
  差异只许来自算法；本件只补机械量测。阈值 declare 给，
  本核不写死（源帧数 8192/512 等为作者自述起始参考）。

## 3. 量测可复现：冻时间、定路径、采序列

- `--test-still` 思想：量测时停时间，云/材质动画冻结，
  否则真值（不推进时间）与实时帧比的是两个时刻。
- `cameraPathPose`：往返路径 frame 0 与 2·move 落点逐位
  精确、move 处精确到目标，每跑同帧同位——路径量测
  （降噪器全程评分）的前提。
- 单帧捕获看不见闪烁/游泳：采末 N 帧隔 K 帧，
  `flickerSwimIndex` 归一时域差；静帧指数 0 为负对照。

## 4. 时域系统 settle 账

- 降噪/TAA 类时域系统刚动相机或切模式时画面软/噪，
  稳定前捕获量到的是瞬态不是稳态。`capturePlanAudit`
  要求 settle 帧数声明（源 README 建议至少 30 帧，
  tuned 起始带，declare 可改）且捕获窗不与 settle 重叠。
- 原始信号可切看（关降噪看噪声账）与逐账 debug 视图
  （反射/漫反射/反射距离/粗糙度）是定位噪声来源的
  诊断纪律，与 diagnostic-views 同族，量测时声明用哪档。

## 5. 镜面主表面替换

- 光滑金属反射信号本身干净，降噪反而糊：跟反射走、
  直接给反射所见着色（primary surface replacement），
  绕开噪声账。`mirrorReplacementWeight` 按粗糙度平滑
  淡出（起始带 0.05 全替换→0.25 不替换，tuned），
  电介质不替换——正入射 Fresnel 低，替换会夸大反射。
- 替换与否可切换对照（bypass），差异进 §2 线性账，
  不凭观感定开关。

## 6. 按功率选光与 pdf 分账

- 光多时每像素只采 K 盏：按 power/d² 选，pdf 必须随
  选择同步进估计器（camellia 估计器分账同纪律），
  改选择不改 pdf = 曝光静默漂移。
- `lightPickPdf` 给归一 pdf；确定性 top-k 截断尾部
  是有偏的，`topKLightLedger` 如实报 omittedFraction，
  不许把截断说成无偏。无光到达（总分 0）抛错。

## 7. 能力探针 fail-visible

- 硬件光追/协同矩阵/SER/OMM 等能力缺失时，启动当场
  说清缺什么、画面降成什么样（无降噪=噪声如实），
  不许静默回退换一张画还标同档。
- `capabilityAudit`：缺失项无声明降级即 FAIL；
  与 perf-tiers 分档、explicit-api 回退链配合：
  回退可以，声明必须先行。

## 8. 未做与边界

- 打包传递闭包/防篡改、MCP 编辑、真降噪网络、
  SER/OMM 本体：登记未做，宿主/专项工程。
- 本机无光追 GPU：全部 PARTIAL，真机帧时、降噪
  质量、真值收敛 UNVERIFIED；纯核只验账算得对。
