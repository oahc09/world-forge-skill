# 粒子流体机制（jeantimex/fluid 提炼）

> 来源与证据边界：2026-12-23 用户发 https://github.com/jeantimex/fluid
> （MIT，Copyright 2026 Su，commit 9daf3ae，约 4.5 万行 TS/WGSL），
> 只读深挖未运行/构建/修改。其上游为 Sebastian Lague Fluid-Sim 与
> David Li fluid 的移植探索，帧数/粒子数宣称作者自述不作定数。
> 本文件只吸收机制原创落地，未复制代码/着色器/调参值。
> 生成件 `detail/particle-fluid` 纯核 + 单测 13 项，PARTIAL
> （未实渲、真 GPU UNVERIFIED）。

说人话：咱们有欧拉气体、水面高度场和 PIC-lite 近似，缺的是
真粒子流体——SPH 双密度松弛、MAC 网格 FLIP/APIC 传输与压力
投影、白水三态、屏幕空间流体。这仓四套渲染器加四种求解器
同场对照，值钱在对照本身；它的缺陷（粘度未归一化、哈希重复
计数、无 CFL、厚度被深度截断）修正后吸收，不照抄。

## 1. 对照账：已有 vs 真缺口

分母：三线深挖共 20 项机制逐项处置——已有 5、补 12、
登记未做 3。shot-element 登记的「真 FLIP/SPH 纯核缺」本轮补齐。

| 机制 | 包内已有 | 处置 |
|---|---|---|
| 欧拉气体/体积链/水面高度场/海洋 FFT | fluid-kernels、volume-kernels、water-* | 已有，不重做 |
| 密度 splat 体积渲染/空跳/段积分 | volume-kernels、caustic-grid | 已有 |
| 解析球 AO/延迟 G-buffer | gtao、diagnostic-views | 已有原则 |
| 交互径向力场（推拉+阻尼刹停） | aim-casting、particle-fx 力场 | 已有 |
| 设备倾斜重力/动态容器平滑逼近 | weather、camera-feel | 已有原则 |
| SPH 双密度松弛（pow2/pow3 核+近压） | 无（PIC-lite 近似） | **补 sphKernel/Densities/Pressures** |
| 对称压力加速度守动量 | 无 | **补 sphPressureAccel（改 Monaghan 式）** |
| 粘度速度平滑 | 无 | **补 sphViscosity（归一化+双缓冲）** |
| MAC tent 权重/PIC-FLIP 混合/APIC 仿射 | 无 | **补 tentWeight/picFlipBlend/apicAffine** |
| 速度外推自由面 | 无 | **补 extrapolateFaces（含真零速）** |
| 红黑 GS 压力泊松+残差账 | pressureDiagonal 仅对角 | **补 pressurePoissonRB** |
| 漂移补偿（仅压缩侧） | 无 | **补 driftCompensation** |
| 白水三态发射势/分类/动力学 | foam 仅材质层 | **补 whitewaterClass/Emission/Step** |
| 屏幕空间厚度/双边平滑/吸收 | planar-reflection 部分 | **补 impostorThickness/bilateralWeight/thicknessAbsorption** |
| MC 等值面边插值/梯度法线 | voxel-mesh 贪心 | **补 isoEdgeVertex/densityNormal** |
| 空间网格前缀和/哈希碰撞审计 | 无 | **补 exclusiveScan/hashCollisionAudit** |
| CFL 子步计划 | 无（源仓亦无） | **补 cflSubstepPlan** |
| 视觉/物理半径解耦审计 | 无 | **补 radiusDecouplingAudit** |
| GPU compute 编排（排序/原子/subgroup） | 宿主工程 | 登记未做 |
| PCG/多重网格压力求解 | 源仓亦无 | 登记未做 |
| 真表面张力/边界粒子密度修正 | 源仓亦无 | 登记未做 |

## 2. SPH 双密度松弛

- 核形状与归一化分离：pow2 密度、pow3 近密度、poly6 粘度
  权重，2D/3D 常数解析归一（单测数值积分=1）。密度核与压力
  梯度核同源导数自洽，不用 Poly6 算密度。
- 双密度：ρ 含自项、p=k(ρ−ρ₀) 可负（自由表面靠负压成团，
  代价拉伸不稳定）；ρ_near 更尖、p_near 无静止项恒斥，是
  表面张力/防团聚替身，内部同样作用须小 k_near。无质量项
  时密度是核求和量纲，换 h/间距必须重标定，declare 写明。
- 压力加速度改 Monaghan 对称式 p_i/ρ_i²+p_j/ρ_j² 逐对严格
  反对称守动量（源仓 Mueller 平均式逐对不等，单测抓出）。
  重合粒子方向未定义：跳过并计数上报，不静默零力。
- 粘度归一化：XSPH 式除以权重和、读旧写新双缓冲。源仓未
  归一化求和使有效粘度随邻居数漂移、原地更新有数据竞争
  不可复现，均修正。单测：邻居数翻倍结果漂移 <0.05。
- 预测位置算密度/力是经验技巧：预测提前量必须与子步 dt
  绑定声明，写死常数在帧率/子步变化时脱钩（源仓缺陷）。

## 3. MAC 传输与投影（FLIP/APIC）

- 交错网格 u/v 存面、p 存格心；tent 线性权重 P2G/G2P 共用
  同一核才守恒。PIC/FLIP 混合比 picRatio 语义写死方向
  （1=纯 PIC），快照时序声明 flipDelta 含什么（仅压力还是
  含外力，两变体不同不可混）。
- APIC 仿射：面采样加权最小二乘重建速度梯度 C，幅值钳制+
  退化声明（源仓无钳制，退化邻域 C 爆炸）。
- 外推：无效面取有效邻居平均含真零速（源仓按非零过滤系统
  性偏置），掩码随迭代扩张；外推后 FLIP 修正清零防注入。
- 压力泊松红黑 GS：空气格 p=0 Dirichlet 自由面、固壁
  Neumann，返回最大残差——固定轮数不冒充收敛，残差入账。
  Jacobi 必须 ping-pong，原地读写是混沌 GS 不许冒名。
- 漂移补偿仅压缩侧加散度源，膨胀侧不吸（吸放大表面亏缺）；
  stiffness 是起始带非定数。平流 RK2 后置（投影后采样）
  优于 Euler 前置（位置滞后一帧），新实现默认后者禁。
- P2G 模板必须与交错面偏移对齐全邻域，截断负侧面引入
  方向偏差（源仓 3D 缺陷）；归一化保幅值不保方向。

## 4. 白水三态

- 独立 diffuse 池不回作用流体；分类每帧按所在格重判
  （流体格=气泡、邻流体=泡沫、余=喷雾），非出生定型。
- 发射势三通道：动能+涡量+波峰（邻居质心偏移估法向、
  近空气外冲才计），概率钳 cap，权重 declare 给不抄源值。
- 动力学分工：喷雾弹道寿命 2× 燃烧、气泡浮力趋网格寿命
  0.333×、泡沫拖拽趋网格；先推进后发射防出生偏移；每格
  上限压实回收防池爆炸。

## 5. 渲染四路与解耦

- 同一模拟四种表面表示对照：billboard（固定像素大小须声明，
  远近同大是选择不是 bug）、marching cubes（iso 阈值调胖瘦
  不动物理、边界采样=iso 闭合须声明梯度失真）、体积
  raymarch（粗细步进+回退、单路径 Fresnel 权重选支）、
  屏幕空间（深度/厚度/法线/合成）。
- 屏幕空间厚度用球弦长 2r√(1−d²) 非锥形 1−d；加性累加
  前不做深度截断，截断只剩前层厚度账假（源仓缺陷）。
  双边平滑只平滑厚度、深度参考未平滑图；法线屏幕空间
  近似与世界光向点乘须声明经验近似。
- 视觉半径/物理间距/核半径三参数独立；间距由视觉半径
  导出时必须声明补偿因子，radiusDecouplingAudit 判。
  渲染器热切换保状态须逐项声明保什么（源仓只保相机与
  配置子集，流体状态与旧资源不保，不许宣称保状态）。
- 阴影四机制（粒子 quad/真网格/厚度积分/光空间厚度图）
  软硬不可直接对比，declare 写明所用机制。

## 6. 空间网格与子步

- 线性网格+独占前缀和：每格 [start,end) 区间、rank+start
  无竞争 scatter、条带连续扫描（27 格压 9 段）。哈希 mod N
  相邻格撞 key 会重复计数，hashCollisionAudit 先验；
  远处碰撞只多做距离检查无害。
- CFL 子步：dt≤cfl·h/vmax 且重力位移≤h，帧时均分整数
  子步，超预算声明 overBudget 不静默放大 dt（源仓全无
  CFL/自适应，稳定性靠调参平衡，GUI 极端值可调爆）。
- 定点原子累加快但截断丢小贡献，scale 与误差入账；
  已接线未生效的参数（源仓 maxSteps 等）是审计 FAIL 项，
  declare 参数必须逐个验证生效。

## 7. 验收

- 单测 13 项：核归一数值积分、双密度/压力符号、逐对反对称
  守动量、重合计数、粘度归一化不漂、混合端点、仿射回收
  +钳制+退化、外推含真零、泊松残差下降+Dirichlet、漂移
  单侧、白水三态、弦长>锥形、双边跨表面衰减、红先吸收、
  等值面插值、前缀和、哈希相邻碰撞、CFL 超预算、半径解耦。
- PARTIAL：未实渲、GPU 编排/真机帧时/表面质量 UNVERIFIED；
  参数起始带未标定，实渲标定后写回。
