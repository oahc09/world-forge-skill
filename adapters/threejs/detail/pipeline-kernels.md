# detail/pipeline-kernels @bound 流水线核（GAMES106 深学）

来源：GAMES106《现代图形绘制流水线原理与实践》（霍宇驰等）深学——PPT 13/13·596 页、作业 HW0–HW5 对照、官方框架 homework0 在 lavapipe 软件 Vulkan 真编译真跑并离屏出图（RGB 三角覆盖率恰 50.0% 对解析真值）、逐讲推导+实现+单测（tests/pipeline-kernels.test.mjs，61 断言）。总纲：流水线三本账——数据流账、频率账、同步账。原创纯函数零依赖。

用途：减面保纹理、纹理足迹/压缩预算、绘制提交排序、Pass 资源生命周期分析。WebGL2 不可迁移项（compute/mesh shader/sparse texture/硬件光追/VRS）不假装，见 spec/graphics-foundations.md §10 与 engine-architecture.md §9。

## 函数清单

- solveLinear（高斯消元+部分主元，奇异返回 null，不改入参）。
- simplifyQEM（保属性 QEM：广义顶点 w=[位置,UV,法线]∈R⁸，三组仿射约束残差加权二次型；weights 默认 position 1/uv 1/normal 0.25，权重即量纲换算）。
- buildMipChain、anisoFootprint（由屏幕导数估足迹 σ、选层 λ 与 tap 数）。
- bc1Palette/bc1EncodeBlock/bc1DecodeBlock（PCA 初始化+最小二乘迭代拟合端点）、psnr。
- SWITCH_COST、countSwitches、sortDrawItems（不透明按状态排序、透明序不变）。
- analyzeFrameGraph（拓扑序+环检出+资源生命周期区间）、aliasResources（生命周期不重叠资源共享槽位）。

## 不变量（单测实测）

- 保属性 QEM 512→64 面：UV 最大偏差 0.0071、位置偏差 0.020、累积误差随面数单调、平面误差恒零；bypass 仅保位置 UV 偏差 1.31（纹理毁）——保属性是保纹理减面的定义本身。
- mip 7 级均值逐级守恒（1e-6）；无 mip 棋盘点采样方差 0.25（闪烁源）。aniso σ=(8,1)→λ=3、ratio=8、taps=8 解析 exact。
- BC1 纯色无损（565 可表示时）、平滑渐变 33.6dB、固定 0.5 B/px；四色相块 9.8dB（线段模型对色相弯曲必败，BC7/ASTC 多分区的理由）。
- 绘制排序切换代价 2776→878（−68%）、透明序不变；随机序 524 次切换。
- frame graph 拓扑/生命周期 exact、环检出、alias 峰值 208→168MB；无 alias 全量驻留。

## 失败模式（错题本真 bug）

- 属性仿射系数病态：α 不约束切平面则等价类未商掉、解爆炸 NaN；α 须=曲面梯度（模长最小解）。
- 二次型 b 项系数漏 2：平面零误差断言抓包——退化情形解析真值是最便宜的审计。
- frame graph 前向引用漏边：依赖是语义关系不是文本顺序，须全局写者表建边，否则环检不出。
- 未做：UV 接缝/材质边界边保护、边界惩罚二次型、渐进网格序列输出——跨接缝折叠会撕纹理，声明后使用。
- HW2 VRS 需 NV shading-rate 扩展本机跑不了；HW4/HW5 未逐个跑（诚实边界）。

## QEM 去重

本件 simplifyQEM 是保属性工业版（保外观资产）；detail/geometry-kernels 的 qemSimplify 是位置版地基（保形、link 条件）。同骨架，位置版=本件 uv/normal 权重=0 特例，bypass 实测量化差异（UV 偏差 1.31 vs 0.0071）。先位置版派生形体 LOD，再开属性权重，最后补接缝保护。
