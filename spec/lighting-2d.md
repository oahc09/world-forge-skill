# 2D 光照与程序化法线规格（引擎无关）

> 来源：MAGE 2D 光照与程序化法线生成研究 v1.0（2026-12-18，用户上传
> 任务计划书）蒸馏。研究对 Unity URP 2D / Godot Canvas / Box2DLights /
> Skia / Laigter / Material Maker / Nez / LTBL2 / Phaser / RC / HRC 做了
> 源码级静态阅读（证据级 S）与独立数学实验（M）；本文只吸收原理，
> 全部实现原创，未移植或逐行改写任何第三方代码，未复制预设值。
> Laigter 为 GPL-3.0、Unity 源码受其仓库授权约束、RC/HRC 参考实现
> 授权未完整核验——三者只学原理。数值按证据级标注
> measured/derived/estimated/tuned/artistic，研究中未验证的数字标
> unverified。参考实现 `adapters/threejs/systems/lighting2d.js`
> （纯 JS CPU oracle，无 THREE 依赖），单测 `tests/lighting2d.test.mjs`。
> MAGE 现有接口审计与真机对照 BLOCKED（本机无 MAGE 源码/设备），
> 本文数据语义是候选设计，不宣称 MAGE 已有这些接口。

## 0. 五问题分解（先分账，再选技术）

「2D Light」不是一个 shader。五种彼此独立的问题，混在一起做必然
互相污染：

| # | 问题 | 输入 -> 输出 | 失败长相 |
|---|---|---|---|
| 1 | 法线生成 | 形状/高度/alpha -> 局部起伏方向 | 浮雕假、边框黑、翻转后光从反面来 |
| 2 | 直接受光 | 法线+光源+材质+位置 -> 表面辐射 | 衰减与方向混账、高光冒充 PBR |
| 3 | 可见性 | 光源到表面的遮挡 -> 可见率/透射 | 漏光、影边游泳、透明层丢法线 |
| 4 | 面积可见率 | 有限发光体被挡比例 -> 半影 | 固定 blur 柔边，换距离就错 |
| 5 | 辐射传输 | 空间+角度域传播 -> 间接光 | 把直接光采样叫 GI、无反弹却宣称 bounce |

前四项构成可生产的 2.5D 光照；第五项不是前四项的替代品。
选型顺序：先定数据语义与评价方法，再选后端；不要把各引擎的
shader 拼成一个大 shader。

## 1. 坐标、单位、色彩约定

- 世界：XY 平面，x 右、y 上、z 朝观察者。纹理 V 向下时显式转换，
  不靠约定俗成（`rowDirection` 参数就是为此存在）。
- 高度 h 以材质/物理单位定义；alpha 是覆盖率不是高度；RGB 明暗
  不是必然高度（预烘焙高光、印刷文字、色块都不是几何）。
- 一切光照在**线性空间**相加，HDR 中间结果；透明物体用
  premultiplied alpha 规范合成；tonemap 与输出转换只在最后。
- 法线/距离/mask 是线性数据纹理，不做 sRGB 解码；albedo 明确
  标注 sRGB 并在输入端解码。
- 法线编码：RGB UNORM `(N+1)/2`，解码后重新归一化；RG 存 xy
  重建正半球 z，只适用于高度场法线（z>=0），任意切空间法线用
  完整编码或八面体编码。
- z 是灯高/受光语义，不是真实几何高度：受光点都在 z=0 时
  normal map 只改方向，不制造凸起自遮挡。体积厚度、视差、
  height-field shadow 是另一个能力，单独声明。

## 2. 数据语义（候选设计，MAGE 接口未核验）

| 对象 | 必需字段/语义 |
|---|---|
| Surface2D | baseColor（明确 sRGB）、coverage、normal（线性+坐标约定）、height（单位+scale）、roughness、emission（HDR）、material mask、orientation、atlas transform |
| NormalRecipe | source（height/alpha/SDF/procedural graph）、profile、physicalScale、derivative kernel、boundary policy、detail layers、seed、precision、cache key |
| Light2D | type（point/spot/directional/freeform/area）、world XY、height/方向、source radius、range、linear color/intensity、attenuation、cookie、layer masks、blend mode、shadow quality |
| Occluder2D | convex polygon/contour/alpha mask、transform、layer mask、casts shadow、receives light、opacity/transmittance |
| Renderer2DContext | surface/camera ID、viewport、logical pixel scale、visibility layer domain、lightmap scale、HDR/format capabilities、frame budget |
| Visibility | 向量/atlas/SDF 后端可替换；API 输出遮挡率/透射，不直接改 albedo |
| GI Context | grid domain、interval config、emission/occlusion、bounce count、dirty/version、camera-relative policy、memory budget |

Cache key 规则（参考实现 `normalRecipeCacheKey`/`visibilityCacheKey`
已锁单测）：

- NormalRecipe key 必须含来源、profile、尺度、输出分辨率、边界、
  图集排布、坐标方向、算法版本；**灯的位置/颜色不在 normal key**
  ——灯动不使法线缓存失效。
- Visibility key 依赖几何/变换/层、light id 与其参数；动态表面
  颜色变化不应无条件使遮挡失效。
- GI 单独追踪光源、emission、caster、bounce 变化。
- 多 Surface 共享不可变纹理与 recipe bake cache（同 GPU
  context 可共享时）；动态 RT 按 Surface/camera 隔离预算复用，
  不可跨 Surface 复用屏幕坐标场。生命周期与宿主
  pause/resume/context loss、线程安全、场景销毁一致。

## 3. 法线生成

### 3.1 高度 -> 法线

图面 P(x,y)=(x,y,h)，切向量 (1,0,hx)、(0,1,hy) 叉积归一化：
`N = normalize(-hx, -hy, 1)`（derived）。

导数核必须先归一化到**同一单位坡增益**再选核、再谈 strength：

| 核 | 权重 | 归一化 | 单位坡增益 |
|---|---|---|---|
| central | 差分 | /(2 dx) | 1 |
| Sobel | [1,2,1] | /(8 dx) | 1 |
| Scharr | [3,10,3] | /(32 dx) | 1 |

原始权重直接套同一 strength 会差 8 倍/32 倍（已知反模式，§12）。
核的选择只影响抗噪与方向误差：研究前轮正弦表面实验（M，
unverified 于本包复现）显示 Scharr 方向角误差最低，但这不证明
它所有频率下最优；增益校准优先于选复杂核。

- 步长 dx/dy 是每 texel 的**物理间隔**。同一纹理在 128/512/1024
  分辨率或不同显示尺寸下坡度一致，靠物理步长与 heightScale 的
  定义，不靠调 strength 凑。UV 求导必须乘 UV->表面尺度的逆。
- 边界策略显式三选一：`clamp` 复制边缘（坡度在边框减半）、
  `wrap` 周期平铺（可平铺纹理接缝连续）、`flat` 边框该轴梯度
  为 0。任何策略都不得产零法线——1x1/2x2 输入也必须有单位
  法线（单测锁死，含边框零填充负对照）。
- alpha 边缘采样用显式 padding/扩边，防邻接 sprite 串色；不依赖
  透明像素 RGB 侥幸正确。

### 3.2 法线变换（翻转/旋转/缩放/atlas）

局部->世界 xy 线性映射 A 作用到法线用逆转置：`n_xy' = A^{-T} n_xy`，
z 不变。镜像翻对应分量；旋转 90° 交换分量带号；非均匀缩放
x2 使 nx 减半（坡变缓）而非乘 2；atlas 中 sprite 旋转存放的
角度必须参与转换。**只翻 UV 不翻法线是反模式**（§12）。
参考实现 `transformNormal2D/mirrorNormalX/rotateNormalZ/
atlasQuarterTurnNormal` 已对解析分量单测。

### 3.3 Alpha 距离剖面法线

alpha 硬边缘的梯度只集中在轮廓一像素内、内部恒平（浮雕感弱）；
距离剖面把起伏摊到整段过渡带，表现圆润厚度：

```
d = 轮廓内距离（EDT 精确，§6）
t = clamp(d / radius, 0, 1)
h = H * profile(t)
∇h = (H / radius) * profile'(t) * ∇d
```

profile 族（形状是 artistic 参数，导数行为是 derived）：

| profile | h(t) | 性格 | 导数注意 |
|---|---|---|---|
| linear | t | 斜角/锥台 | 轮廓与顶面有折痕 |
| smoothstep | 3t²-2t³ | 软胶/圆角按钮 | 两端导数为 0，最平滑 |
| round | sqrt(2t-t²) | 圆截面/金币/凸起 | t->0 导数发散，**必须正则化** |
| concave | t² | 内凹/碗口 | 轮廓处平、向内渐陡 |

圆剖面正则化：分母换 `sqrt(2t-t²+δ²)`，导数上限约 1/δ，再叠
maxDerivative 硬钳。δ 默认 0.08、钳 16 是 tuned 起始值，须按
radius 与 texel 尺寸标定：radius 越小，同 δ 的实际坡越陡。
距离量到像素中心，轮廓边约在 0.5 texel 处，`contourOffset`
修正之。透明区给平法线（覆盖率为 0 不参与受光，但不得零向量）。

RGB 明暗只作低置信度细节：主高度优先来自 mask/SDF/程序化参数，
微细节合成前分离频段（粗形/meso/micro 分开生成，砖轮廓、破损、
颗粒各一份）。

### 3.4 法线融合（RNM）

高度可微且同单位时先加高度/梯度再求法线。已编码法线用 RNM
（reoriented normal mapping）把 detail 重定向到 base 朝向，
**不得直接相加两张 RGB**。可测不变量：detail 平坦时输出恒等于
base（单位元），base 平坦时输出等于 detail。单测锁死。

### 3.5 程序化生成纪律

- 以稳定 seed、单位、空间频率、可平铺边界控制生成结构；算子是
  可验证 DAG。CPU 执行核已实现（`RecipeGraph`：声明式节点
  const/gradient/radial/stripes/noise/shape-alpha/add/scale/
  height-normal/profile-normal/rnm-fuse/material-pack，拓扑
  求值、环检测报错带环路径、cache key=type+params+输入 key、
  改一参数只重算下游且 executions 计数可证、同 seed 输出逐
  元素一致，单测锁死）。常量折叠/公共子表达式/分辨率分级与
  GPU bake 仍 PARTIAL：图语义与 dirty/cache 纪律不变，节点
  换 shader。
- 编辑器式同步调度不照搬到每帧渲染；仅对真正动画的参数实时
  重算，其余 bake+cache。CPU 读回+上传只适合资源导入期。
- 资产/程序化生成阶段与运行时光照阶段分离；两者共享声明式
  数据语义，不共享编辑器依赖。

## 4. 直接受光

```
L = normalize(light.xyz - P.xyz)
C = E + A * (ambient + Σ I_j * F_j * V_j * max(dot(N, L_j), 0)) + Σ spec_j
```

A=albedo、E=emission、F=距离衰减/灯形、V=几何可见性。
三条语义分离，混账即 bug：

1. **衰减与方向分离**：可用 xy 距离做艺术衰减、3D L 做方向，
   但必须显式声明（`attenuationDistance: 'xy' | '3d'`）。衰减
   模型（linear/smooth-window/inverse-square+window）是
   artistic/estimated 选择，声明即可，不冒充物理必然。
2. **visibility 是透射不是黑混合**：标量或 RGB 逐通道乘入射光；
   彩色隔板用 RGB 透射表达。拿黑色 lerp 当通用阴影模型会
   破坏多光与彩色透射语义。
3. **emission/ambient 分账**：emission 独立线性项；满自照明仍
   叠 ambient 是已知反模式（§12）。ambient 是环境光近似，
   不是反射装饰（与 spec/color-and-light.md §6 IBL 标定同源
   纪律：环境强度逐材质标定，防双份环境光）。

高光两档，不许混称：

- **Blinn-Phong 经验档**：`strength * max(N·H,0)^shininess * N·L`。
  UI/浮雕够用，参数 tuned。
- **GGX 镜面瓣档**：D/G/F 三项齐全（roughness、Fresnel F0、
  Smith 遮蔽），但缺多重散射能量补偿与漫反射耦合时**不得称
  完整 PBR**。完整 PBR 语义归 spec/lighting-theory.md 与
  systems/filament-system，本节只给 2D 表面可用的镜面瓣。
  金属 F0 带色、介质 F0 约 0.04（derived，物理量级）。

spot 锥用 cos 角 smoothstep 插值；cookie 是灯形倍率，与衰减
分开记账。

## 5. 可见性与面积光

### 5.1 后端分层 Tier 0-3（选型表）

| Tier | 后端 | 半影性质 | 成本形态 | 适用 |
|---|---|---|---|---|
| 0 | 硬阴影 / CPU 可见多边形（射线扇） | 无/固定柔边 strip（非面积模型） | O(灯×射线×空间查询) CPU | 低端 fallback |
| 1 | 径向 shadow atlas + PCF | 宽度以角度 texel 定义，不随距离正确生长 | atlas 采样 | 小范围即时光、灯少 |
| 2 | 几何半影 wedge（凸 caster 投射+反本影） | 随距离生长的几何近似 | O(灯×caster 边数+RT) | 少量主角灯、系统交互 |
| 3 | SDF/shadow map 多采样面光源 | 采样积分逼近真值 | 采样数×步进 | 复杂遮挡、参考真值 |

- Tier 0 射线扇：均匀角采样横向间隔约 r·Δθ，远处 1px 遮挡需
  极高射线数；事件角（遮挡顶点角+epsilon）或径向 atlas 更经济。
  固定宽 soft strip 不是有限面积光的解析遮挡，拒绝当画质上限。
- Tier 1 PCF 是过滤近似不是面积积分；角分辨率有限，近光小
  遮挡、高角度变化物体必须实测。atlas 格式/尺寸是平台参数
  （研究中某引擎 2048x512/R32F 为 unverified 配置值，不照搬）。
- Tier 2 wedge：圆形发光体真切点不等于对每顶点简单垂线偏移；
  近光、光源进入遮挡体、凹形/退化边、重叠 caster 需独立处理
  与 fallback。多个 caster 遮同一角区间时，单遮挡可见率相乘
  不是精确并集。数值风险：零长边 normalize、acos 域、环绕
  排序、投影长度不足。CPU wedge 已实现（§5.2）：凸 caster
  裁剪+投影解析区间、多 caster 区间并集、圆盘光弦积分；
  GPU wedge/RT 组织仍 PARTIAL。
- Tier 3 SDF 软影 `min(k·d/t)` 是经验近似（k 为 artistic），
  不等于可见面积积分；SDF 高估距离会跨薄遮挡漏光（§6）。

延迟（MRT G-buffer）路线定位：不透明子场景的验证方案。优势是
每像素保留最终可见表面法线、灯重叠不重复算被遮挡层；代价是
透明叠层丢失底层 normal/材质（CPU 模拟量化见 §7.5）。默认走
兼容 sorted premultiplied sprite 的 forward 或按 layer batch
的 lightmap；真机测得大量重叠光且材质/排序约束允许时才启用
optional deferred。
1080x2400 三张 RGBA8 RT 约 29.66 MiB（derived，不计对齐）；
lightmap 降到 quarter-linear 单张约 0.62 MiB，但 normal buffer
须保清晰边缘，不能整套降采样。

### 5.2 面积光解析基准（独立公式，可测真值）

平行截线：发光段 x=0, y∈[-a,a]；挡板 x=b, y∈[-h,h]；接收点
(c,y), c>b。射线在挡板处 `yb=(1-b/c)q+(b/c)y`，被挡发光段
`q∈[(-h-(b/c)y)/(1-b/c), (h-(b/c)y)/(1-b/c)]` 与 [-a,a] 求交，
`V = 1 - clamp(blocked/(2a), 0, 1)`（derived）。这是均匀线段
位置加权的几何可见比例，不是角度/距离加权辐照度。

- 单侧半影宽 `w = 2a(c-b)/b`：光源越大、遮挡->接收越远，
  半影越宽；c->b 变尖；a->0 退化硬阴影。a>h 时本影在有限 c
  处消失转 antumbra（反本影）。
- 固定宽 blur 在某个距离调得像、换距离必错——这是几何性质
  不是美术感觉。研究实验（M）与本包单测复现：a=4,b=20,h=5 时
  解析 vs 4000 样本最大误差 c=160 处约 1.1e-4（measured，
  本包单测），固定 4px ramp 的 MAE 随 c 增大恶化一个量级以上。
- 圆盘光直边切圆面积比例 `(acos t - t·sqrt(1-t²))/π`（derived）
  可作 3D 圆盘近似；多 caster 求并集/积分，不相乘。
- 视觉验证（本包实渲，包外证据）：面光源 64 采样、近光遮挡板
  半影过渡宽 42px vs 近墙板 9px（measured，CPU 软件渲染）。
- Tier 2 CPU wedge（`segmentLightVisibilityPolygons`）：凸
  caster 先裁到光线接收侧+接收点前方半平面，顶点投影到光
  段取被挡区间（解析，非采样）；多 caster 区间并集满足
  v≤min(v1,v2) 且 v≥v1+v2-1（不重复扣减，单测锁死）。
  对照 measured：antumbra 配置（a=8,h=5,c=160）中心可见率
  0.283 vs 解析段模型 0.286，4000 分层采样差 <0.002；双
  caster 重叠 66 点随机 MC MAE 0.0045；圆盘光弦积分（32 弦）
  vs 盘内 20000 MC 差 <0.01，24 vs 96 弦差 <0.005。退化：
  接收点在 caster 内全挡、光在 caster 内近全挡、零长边不崩
  （单测）。凹 caster 须先凸分解（未实现，PARTIAL）。

## 6. 两种 SDF 与 EDT/JFA

- **Sprite 局部 SDF**：轮廓内/外距离，资源坐标系、可缓存、与光
  无关，用作圆角/浮雕/剖面法线（§3.3）。
- **Scene Occluder SDF**：世界/屏幕遮挡场，随几何/相机/分辨率
  变，供 sphere tracing/阴影/传输。两者混用是反模式。
- 精确 EDT（可分离抛物线包络）是 CPU 基准；GPU JFA 以递减步长
  W/2,W/4,...,1 传播最近种子，误差集中在种子竞争边界、对角
  细线、小孤岛。JFA+1（步长 1 后多跑一轮）降误差不保证精确。
  本包单测：128² 32 随机种子 JFA 错像素与最大误差如实计数，
  JFA+1 不劣于 JFA（measured）。研究前轮个例（7 轮 halving
  5 像素错、递减 reciprocal 0 错）为 unverified 个例，不推导
  「更长序列必然精确」。
- 保守性：SDF 值是距离上界/下界问题。高估距离 -> sphere
  tracing 跨越薄遮挡 -> 漏光。不保证保守就不能保证无漏光；
  量化须定义范围、符号、空区与无种子值（无种子返回 Infinity，
  不得伪装成 0）。
- 解析 SDF（圆/盒/多边形）适合矢量 UI；多形状 min/max 组合
  局部不一定保持严格欧氏距离，梯度方向仍可用、距离值降级
  为近似并声明。

## 7. 辐射传输（RC / HRC）与 GI 命名

### 7.1 Fluence 合并代数（共同地基）

区间返回 `F=(C,T)`：C 辐射（线性 RGB），T 透射（标量或 RGB
彩色过滤）。空区间 (0,1)，不透明遮挡 (0,0)，不透明发光 (E,0)。
近 a 远 b 串联：`a ⊕ b = (Ca + Ta·Cb, Ta·Tb)`（derived）。
**结合律成立、交换律不成立**：先遇不透明墙，后面的光不泄漏
（单测：墙后强光泄漏恒 0；10000 组随机三段结合律误差
<1e-12，measured，FP64；FP16 精度未证）。体积吸收
T=exp(-σd)，emission 积分按单位长度与吸收定义，不重复累加
普通颜色。

方向积分与距离拼接是不同运算：先在一致路径上合并 C/T，再做
方向平均/加权。先平均透射再乘远处辐射会造假可见性（一条方向
被挡、一条看到灯，平均后灯光穿墙）。

### 7.2 RC 布局

半影约束决定采样分配：近处遮挡变化快需高空间分辨率、方向可
粗；远处光源角尺寸小需多方向、空间可稀。示例布局（工程选择
非定理）：spacing 每级 ×2、方向数 ×4、区间长 ×4、起点
`l0(4^k-1)/3`，probe 数每级约 ÷4、每级记录数近似恒定。
512²、s0=2、D0=4、l0=4 五级每级 262144 记录、RGBA16F 名义
10 MiB（derived，单测复现）；正确调度 ping-pong 可约 4 MiB，
但需保留全部 local intervals 时不能直接降两张。**记录数不是
GPU 采样次数**：每 ray 多次 march、merge 读多 probe。
位置优先 vs 方向优先排列影响 bilinear 借用；存 RGB+T 时 T 是
透射不是普通 alpha（注意有的实现存 hit alpha，意义相反，
移植时先对齐语义）。困难：thin wall 漏光、探针图案、角度
分辨率、局部 SDF 非保守、相机移动 grid 抖动。先 CPU DDA 参考
对齐再选优化，不靠调 blur/亮度掩盖漏光。
CPU 传输原型已实现（`rcTransportCPU`+`marchFluence` DDA 精确
cell 遍历+`bruteForceIrradiance` 720 方向 oracle；布局
spacing/方向/区间每级 ×2，默认 spacing0=1、directions0=16、
mergeMode='remarch-occlusion'：远区间从真实端点精确重走、
更远级遮挡权重采样）。measured（64² 缺口墙场景，emission
峰值 3）：vs oracle MAE 0.032、相对 MAE 14.6%、maxErr 0.26；
全高 1cell 薄墙（oracle 墙后恒 0）bilinear 合并漏光均值
0.054/峰值 0.21，remarch-occlusion 均值 0.018（约降至
1/3）但峰值 0.30 不归零——薄墙漏光是插值固有伪影，CPU
原型不宣称无漏光；均匀背景解析真值误差 <1e-9。GPU 传输
本体仍 PARTIAL（P2 受控原型，须同 oracle 对照漏光/闪烁）。

### 7.3 HRC 方向分区与内存警告

HRC 与 RC 的区别不是「多加几级」：用有方向的分区，沿传播方向
空间步长增大、垂直方向保持密集，短线段拼成长线段，避免 far
probe 在 XY 双向变稀跨越薄壁。偶数方向同向拼接、奇数方向双
中点路径 over 合并再 blend；合并的是透射率不只是 RGB。
位置映射与边界 clamp/空值是关键，不可简化成普通 mipmap。
（本节为 HRC 原理与警告；RC CPU 传输实测在 §7.2 末。）

**参考实现内存下界警告**（derived，非实测显存）：某公开参考
布局 cache 记录 `8·Σ(s>>i)·s·((2<<i)+1)`（s=W/2），每记录逻辑
12B（RGB FP16 辐射+RGB FP16 透射）：256² 合计约 31.5 MiB、
512² 约 138 MiB、1024² 约 600 MiB（单测复现量级），不含
world/occupancy/临时资源与对齐。这是该布局的账、不是 HRC
理论必然下界，但量级已说明**不可直接搬上手机**，多 Surface/
后台宿主尤其危险。桌面帧时数字（研究引预印本 RTX3080 Laptop
512² 1.85ms）为 unverified 于 Android，不推广。改造方向：
灰度透射（12B->8B）、方向分区流式、tile ROI、部分层重算换
存储——先证明路径对应与误差再优化带宽。定位 **P3 研究，
不承诺量产**。

### 7.4 GI 命名准确性

只把 emissive+遮挡+透射喂进 RC/HRC 得到的是可见性正确的直接
照射与环境辐射采样，**不自动产生 albedo 反弹**。真正 diffuse
bounce 须把接收照度乘反射率与几何/角度权重再作下一次 emitted
radiance，区分 direct/indirect/原始 emission，防每帧重复积累
同一 emissive。先一跳再两跳，独立 bounce ping-pong。2D 平面
传输方向映射到 2.5D 入射方向须显式定义，避免平法线在纯 XY
方向上恒 N·L=0。本包 3D 侧 GI 归 systems/gi-system（SH 探针
一次反弹）。
一跳 bounce CPU 已实现（`rcBounceCPU`：direct/indirect/total
分账，bounceEmission=albedo×邻域 direct 入射，原始 emission
只进 direct）。measured：红墙场景近墙 indirect 均值
R0.082/G0.012（泛红比约 6.7、随距离衰减），indirect 峰值
≤bounce 源峰值、总量约 direct 的 3%（能量不增，单测锁死）。
两跳以上与 GPU ping-pong 仍 PARTIAL。

### 7.5 Deferred MRT CPU 模拟结论（可用/禁用判据）

`renderDeferredCPU`（diffuse/normal/emission 三 buffer+coverage，
alpha cutoff，顶层覆盖）与 `renderForwardCPU` 同 shading 函数
对照，measured：不透明场景逐像素 maxErr 约 1e-15（机制等价）；
透明玻璃（alpha 0.35）叠浮雕底时 cutoff 0.5 把玻璃整层丢弃
（1600px，MAE vs forward 0.12），cutoff 0.3 玻璃覆盖下层
（layerLoss 1600px，MAE 0.22，玻璃区 normal buffer 全平而
底法线起伏像素 >500——下层法线丢失的直接证据）。
判据：**可用**——不透明/alpha-cutout 子场景、灯重叠多且排序
语义可放弃；**禁用**——透明叠层（玻璃卡、半透明 UI、叠加
特效）承载材质信息时走 forward 或 layer lightmap，deferred
只作其下不透明层的可选加速。GPU MRT 本体与 tile 成本仍
PARTIAL/BLOCKED（§9/G6），CPU 等价不证明 GPU 更快。

## 8. 调度与预算

- **layer 分批**：相邻排序层只有在影响光源/caster 集合等价时
  才合并 lighting batch；排序层复制边界阻断合并。相同灯组共享
  昂贵 lighting 计算，不同层遮挡不错误共享。参考实现
  `groupAdjacentByLightSet` 锁单测。
- **索引化 light list**：per-item 按 mask/z/layer/range 筛选，
  不让每个 sprite 遍历所有场景灯；按影响度排序截断到预算上限，
  **被截断的灯计数上报**，静默丢灯是反模式。上限是引擎预算
  参数，不照搬任何引擎固定数字（研究中 15 索引/10 灯等为
  unverified 配置值）。
- 成本模型（derived）：forward/lightmap 约
  `O(Σ_group Σ_light A_light·samples + Σ_sprite A_sprite)`；
  主要风险是组数、全屏灯覆盖面积、RT 切换，不是只数灯。
  CPU 射线扇 `O(灯×射线×空间查询+命中边数)`；wedge 由灯×
  caster 相交数、边数、屏幕覆盖、RT 次数决定。空间索引
  （quadtree/空间哈希）先找可见灯、再找灯 AABB 内 caster。
- 静态光 dirty 复用几何/缓存；动态参数才重算。预算模型写进
  declare：组数、灯覆盖面积、RT 尺寸/切换、采样数四账。
- CPU 成本量级（measured，本机 Node 单线程中位数，非 GPU/
  真机）：heightToNormals 256²/512²/1024² 约 14/38/118ms；
  EDT 约 6/26/91ms；alphaProfileNormals 约 11/39/184ms；
  wedge 线段可见率场（2 caster）约 48/178/673ms；RC 传输
  默认档 64²/128²/256² 约 0.32/1.36/5.6s，bilinear
  spacing2/dir8 档约 26/64/257ms（约快 20 倍、漏光更重）。
  分档建议（estimated）：法线/剖面/EDT 适合 bake 与导入期
  CPU、运行时走 GPU；wedge CPU 只适合低分辨率光图/ROI，
  全屏逐像素走 GPU；RC CPU 只作 oracle/bake，实时必须 GPU
  且先过漏光对照。

## 9. Android GLES / Vulkan 分层

与 spec/mobile-tbdr.md 同源纪律（tile 内存、load/store、带宽
账），本节只补 2D 光照特有项：

- GLES：基础生成 fragment render-to-texture；MRT 与非 MRT 都
  比较，不假定 MRT 在 tile GPU 上一定更快（跨 pass 采样 RT
  涉及 store/load，须实际捕获）。ES 3.1 compute capability
  gate。HDR 可渲染与可混合是两回事：查询浮点 RT/混合/采样
  格式与 FBO 完整性，不支持时降级而非黑屏/错误 blend。
- Vulkan：中间资源标 transient 与需采样读取者；后续 pass 要读
  就不能假定 attachment 无需 store。同步含 producer/consumer、
  layout、queue；compute 写 storage image 转 sampling 需 barrier
  （与 spec/explicit-api.md 同纪律）。
- 带宽量级（derived，逻辑传输非实测）：1080x2400 RGBA8 约
  9.89 MiB、RGBA16F 约 19.78 MiB，单次全屏 RGBA16F 读+写约
  39.55 MiB，60fps 约 2.32 GiB/s；tile on-chip/压缩/缓存会
  改变实际值。不每帧全屏生成 normal，不频繁 CPU readback。
- 优先 256/384/512² 局部灯图、tile/scissor ROI、static
  generation、光图适度降采样+edge-aware upsample。
- 背屏/桌面卡片/锁屏等多 Surface 宿主不按主屏全分辨率 GI
  预算；单/双 Surface、低端设备分别测；省电/不可见/未变化
  时减少更新。真机成本 Gate G6 BLOCKED（无设备）。

## 10. 与包内已有机制的去重与冲突裁决

| 已有 | 关系 | 裁决 |
|---|---|---|
| spec/lighting-theory.md | 3D 渲染方程/EV/HDR/GI 五代 | 原理同源不重复；2D 表面语义（剖面法线/面积可见率/fluence）以本文为准，物理单位与曝光仍归 lighting-theory |
| spec/color-and-light.md | 配色/阴影/IBL 标定数值单点源 | 本文不复制其参数表；ambient/环境强度标定引用其 §6，阴影色=环境光色纪律一致 |
| systems/gi-system | 3D SH 探针一次反弹 | 互补不替代：gi-system 管 3D 近场反弹染色，本文 fluence/RC 管 2D 平面传输；两者都须防双份环境光 |
| systems/pbr-texture | 高度场->法线/粗糙度/AO 三图 | pbr-texture 是周期纹理生成（wrap 采样）；本文 heightToNormals 是通用核（物理步长/三边界/三核归一化），新代码用本文核，pbr-texture 保留预设与三图同源 |
| spec/mobile-tbdr.md | tile/带宽/分档 | 带宽账与 load/store 纪律归 mobile-tbdr，本文 §9 只补 2D 特有项，数字口径一致（derived） |
| spec/ui-and-motion.md | UI token/玻璃控件 | 玻璃控件视觉 token 归 ui-and-motion；玻璃卡的法线/受光机制归本文 §3.3/§4 |
| systems/lighting / shadow-system | 3D 布光/PCSS 软影 | 3D 阴影半径标定不迁移到 2D 面积可见率；2D 半影以 §5.2 解析式为准 |
| spec/geometry-theory.md | SDF 隐式融合 | 3D SDF 形体归 geometry-theory；本文 SDF 是 2D 距离场（EDT/JFA/保守性），不混 |

冲突总则：数值标定冲突以 color-and-light 为准；2D 机制语义
冲突以本文为准；性能分档冲突以 mobile-tbdr/perf-tiers 为准。

## 11. Gate 与验收（阈值待基线确认）

分阶段：P0 数学 oracle+NormalRecipe+基础 direct+UI 透明；
P1 shadow backend+layer 调度；P2 RC 单场景受控原型；P3 HRC
研究与移动端压缩，不承诺量产。

| Gate | 必须证明 | 本包状态 |
|---|---|---|
| G0 坐标/单位/Gamma/premul/光层语义 | 单轴正负坡、镜像、旋转 90°、非均匀缩放、atlas 旋转；无光/全亮 | CPU 已验（单测） |
| G1 高度法线与 alpha 边缘 | 常数/斜平面/球冠/1x1/2x2/透明孔/tile seam/分辨率变化 | CPU 已验（单测+视觉） |
| G2 UI/Sprite 主光照与排序 | 光移动、三型灯、多光、发光、材质、两层透明重叠 | PARTIAL（CPU 三型灯+held-out 移动光三帧+deferred/forward 透明对照；引擎排序未验） |
| G3 几何遮挡与半影 | 解析线段、顶点奇异、光在 caster 内/边上、凸凹组合、重叠 caster、薄墙 | CPU 已验（wedge 解析区间/并集/antumbra/退化 vs MC；凹 caster 凸分解与 GPU wedge PARTIAL） |
| G4 SDF 正负与保守性 | brute/EDT 对照、误差 heatmap、1px blocker、动态 dirty、空 mask | CPU 已验（EDT/JFA/空 mask）；GPU dirty 未验 |
| G5 RC/HRC 辐射正确 | opaque wall 后无漏光、透射串联、四方向均匀发光、角度插值、相机平移、vs CPU DDA oracle | PARTIAL（RC CPU 传输+一跳 bounce vs oracle 已验、薄墙漏光量化未归零；GPU 传输/HRC/相机平移未验） |
| G6 真机成本 | GPU timer、RT 分配、draw/dispatch、带宽代理、CPU 同步、p50/p95/p99、热稳定、多 Surface | BLOCKED（无设备） |
| G7 自动生成可复现与美术价值 | 同 seed 一致、height/normal/roughness 匹配、代表材质移动灯走查 | PARTIAL（同 seed 一致单测+held-out 五材质移动光三帧+bypass；美术价值未独立评审） |

验收阈值（estimated，待用户/MAGE 基线确认，不能宣称已通过）：
float oracle 斜平面最大角误差 <0.5°（不含量化、排除人工边缘，
本包单测实际约 0）；GPU 与 CPU 同核/同边界/同精度最大角误差
<1° 或记录精度上限；opaque wall 下游直接光泄漏面积与最大
强度实测上报；解析半影边界误差 <1 logical px、visibility
MAE <0.02（统一采样区域）；导数核在相同单位坡增益下比较。
GI 基线用线性 HDR MAE+相对误差+漏光+时序闪烁+方向性误差+
tonemap 后视觉对比，不用单一 SSIM 宣称像素级一致。
性能预算未承诺：60Hz 帧预算 16.67ms 不是 2D light 可全占；
须既有帧成本后分配新增 P95 预算，每配置 300+ 稳态帧、至少
3 次重复，注明分辨率/GPU/温度/功率/背景进程/帧率限制。

测试素材集（原创程序化，不依赖第三方资产）：圆形按钮、圆角
金属边框、玻璃卡片、凸/凹浮雕文字、金币、软胶、皮革、纸张、
木纹、砖/石、金属拉丝、织物、透明宝石、漆面、磨砂雨滴、
羽毛/叶片、发光描边、带孔图案、1px 线段墙、双 occluder、
彩色透射隔板、Cornell-like 彩色隔间、多光源、两层透明
sprite、移动相机、多 Surface。本包视觉帧已覆盖砖墙/玻璃卡/
金币/按钮/双遮挡板（包外证据目录）。

## 12. 反模式清单（检查项，命中即停）

源自研究中的静态可定位问题与机制推导，写成检查项不抄代码：

1. 导数核未归一化：Sobel/Scharr 原始权重套同一 strength，
   增益差 8/32 倍。检查：单位坡增益恒 1（单测+负对照）。
2. 边框法线缺失：只遍历内圈、边框零填充，1px/2px 纹理全无
   有效法线。检查：1x1/2x2/边框单位长断言。
3. ambient 未用/重复叠加：算了随自照明变弱的 ambient 却输出
   原 ambient，满 emission 仍叠环境光。检查：emission/ambient
   分账单测。
4. 法线解码后不重新归一化：采样插值/量化改变长度，N·L 系统
   性偏。检查：decode 后 normalize。
5. 只翻 UV 不翻法线 / 旋转 sprite 不校正法线 / atlas 旋转不
   参与转换。检查：镜像/旋转/atlas 分量单测。
6. alpha 当高度、RGB 明暗当高度：硬边缘梯度集中、印刷文字变
   浮雕。检查：主高度来源声明（mask/SDF/程序化）。
7. 固定宽 blur 当面积光半影：换接收距离必错。检查：半影宽
   随距离解析对照（§5.2）。
8. PCF/SDF 软影冒充面积积分；`min(k·d/t)` 冒充可见率。
   检查：后端 Tier 声明与真值对照。
9. 两种 SDF 混用：sprite 局部距离当场景遮挡场（或反之）。
   检查：SDF 坐标系与失效条件声明。
10. JFA 距离当保守距离：高估跨薄遮挡漏光。检查：EDT 对照
    误差计数、1px blocker 测试。
11. 直接光采样叫 GI、无 albedo 反弹宣称 bounce、每帧重复
    积累 emissive。检查：bounce 数据流声明（§7.4）。
12. 先平均透射再乘远处辐射：遮挡相关性破坏、假可见。
    检查：一致路径先合并后平均（§7.1）。
13. 多 caster 可见率相乘当并集；透明叠层用 deferred 丢底层
    法线。检查：重叠 caster/两层透明测试。
14. 静默丢灯/静默截断：light list 超预算不计数。检查：
    dropped 计数上报。
15. 每帧全屏生成 normal、动态 CPU readback、跨 Surface 复用
    屏幕坐标场。检查：cache key 与 RT 生命周期审计。
16. 把任意高光称 PBR；把引擎配置数字（灯数上限/atlas 尺寸）
    照搬为通用预算。检查：高光档位声明、预算来源标注。
17. 复制第三方代码/预设值冒充理解；GPL/授权未核验代码移植。
    检查：来源与许可证登记，原理吸收、原创实现。

## 13. 覆盖与边界（分母不缩）

11 方案处置（第二轮后）：adapted 8（Unity 调度、Godot light
list+径向 atlas、Box2DLights 射线扇、Laigter 距离剖面、
Material Maker RNM+cache+DAG 执行核、LTBL2 解析可见率+wedge
CPU、RC 布局+代数+CPU 传输/一跳 bounce、Nez deferred MRT
CPU 模拟与可用判据）、implemented+verified 2（Skia alpha
梯度法线机制、Phaser forward light list+旋转法线机制）、
spec-only PARTIAL 1（HRC 传输，P3）。整方案 rejected 0；子行为 rejected 见 §12
（固定柔边当面积模型、ambient 重复叠加、未归一化核、边框
零法线等）。BLOCKED：MAGE 源码审计、GPU 实现对照、真机 G6、
HRC 量产——关闭条件见执行报告（包外研究目录）。
K01-K12 与 G0-G7 逐项处置在执行报告计数，本文 §11 给 Gate
状态。未吸收：二线生态（PixiJS Lights/Defold/Bevy/Paper2D/
Cocos Creator/Penumbra）研究本身未做源码级核验，不冒充已吸收；
shape-from-shading 与生成模型法线因病态/许可证/推理成本不
优先，记录为决策而非遗漏。

## 14. 精致化（第三轮：从「机制成立」到「画面精致」）

第二轮 held-out 帧机制全对但用户判定「不够精致」。诊断结论：
粗糙感主要不在光照公式，而在四类缺失——物体与承托面无明暗
耦合（贴纸感）、材质只有单尺度噪声、边缘覆盖率靠 alpha 羽化
猜、布光只有一层。以下机制全部原创实现于 `lighting2d.js`
精致化通用件，参数证据级标注：measured=本轮实测代理指标，
tuned=本轮场景调参（换题材须重调），artistic=风格选择。

### 14.1 接触影（贴纸感的第一修复）

投射影（wedge）管方向性长影，接触影管贴合处环境遮蔽，两者
分账不可互相替代。做法：物体 alpha 沿背光方向偏移
（偏移量≈半径 0.5 倍，tuned）后多级盒模糊（3 pass 近似
高斯），乘 `(1-alpha)` 只落物体外侧；半径按物体厚度取
（纸 8-10px、钱包 12-14px @960 宽，tuned），强度 0.4-0.75
（artistic，棚拍强、插画弱）。验证代理：物体外侧窄带与远处
承托面亮度比——本轮 final 0.40 vs 去接触影 bypass 0.50
（measured），比值越低贴合越实；过低（<0.3）显脏。
反模式：只用投射影不用接触影（物体浮）、接触影不乘
`(1-alpha)`（自压暗边缘一圈）。

### 14.2 超采样 AA

2x 渲染 + 盒式降采样，边缘覆盖率由子像素采样自然产生；
alpha 羽化宽度从此只管美术柔边、不管抗锯齿。代理指标：
边缘带拉普拉斯能量 SS2 0.079 vs SS1 0.096（measured，
-17%）。CPU 成本约 4x 像素，引擎侧对应 MSAA/分辨率档，
预算见 §8 分档。细线结构（缝线、叶脉）受益最大。

### 14.3 材质微细节分层（macro/meso/micro）

单尺度噪声 = 塑料感。每材质至少三层且尺度比 ≥3x：
macro 大色斑/形体剖面、meso 结构（毛孔细胞、木纹走向、
叶脉分叉）、micro 颗粒纤维。原料：确定性 value noise /
fBm / cellular（F2-F1 小=细胞边界，适合皮革毛孔）。
高度与 albedo 同源派生（毛孔既凹陷又压暗），粗糙度随
微细节联动（孔内更糙、磨损边更亮更滑）。代理：钱包区
亮度标准差 final 0.030 vs 去微细节 0.012（measured）。
配方要点（tuned，参数带量级非死值）：
- 皮革：cellular 毛孔（cell≈4-6px）+ fBm 粒面 + 折痕
  曲线凹陷 + 沿周长等距针脚胶囊缝线（针脚沿周长布点，
  禁用 (x+y) 条纹伪造）+ 边缘磨损提亮 + 侧壁压暗。
- 纸：纤维 micro + 大尺度色温漂移 + 卷边高度场（角部
  抬起+自阴影渐变）+ 厚度边窄带压暗；横线柔和低对比。
- 叶：主脉+不规则分叉侧脉（线段集，间距/长度带随机，
  禁等距梳齿）+ 基部到尖端色渐变 + 两侧不对称轮廓 +
  边缘透光（wrap 光照+边缘 emissive 小剂量）+ 卷曲法线。
- 木：走向 warp 的年轮 + 各向异性条纹 fBm + 结疤（径向
  环+中心压暗）+ 板间色相差 + 板缝凹陷；纹理对比宁低
  勿高，高对比条纹是廉价感来源。
- 宝石：禁放射对称刻面（像伞）。台面多边形+冠部刻面环，
  每刻面独立法线与色调（相邻刻面明暗跳变）、台面内反射
  马赛克、棱线高光、少量色散闪点（RGB 错位星芒，剂量
  小——闪点是点缀不是主体，artistic）。

### 14.4 三层布光与色调

主光（方向性+投射影）/ 填充光（对侧冷色低强度，防死黑）/
环境梯度（法线朝向采样上下梯度 + 环境反射 Fresnel 层次）。
单层布光必然平。色调：filmic 曲线压高光、曝光先行（纸面
不吹白为准）、饱和与亮度联动（暗部略提饱和、亮部收，
防灰防艳）、轻微暗角收构图。过曝是精致感头号杀手：
本轮候选 A 初版曝光过高致纸吹白、木橙、叶艳，降曝光
约 20% 后层次才成立（tuned）。

### 14.5 精致化验证纪律

- 多候选同骨架出帧再选优（本轮：写实摄影/柔和插画/棚拍
  三向），量表逐维评分+可测代理（接触影比、边缘拉普拉斯、
  微细节标准差、亮度分位），输案留档写淘汰理由。
- 逐轮一机制变量（光/材质/影与闪点），每轮亲眼看图；
  bypass 去单机制证明贡献，不靠自述。
- 自评评分声明非独立评审；达不到的维度归因到先验
  （形体/构图）还是机制，不用「基本精致」糊弄。
- wedge 影缝教训：光段近径向时顶点投影 clamp 法漏判
  全挡（影内斜亮带）；被挡集须用候选切点+中点判定
  （`blockedIntervalsOnSegment`），回归单测含旧法负对照。
  教训泛化：解析几何捷径必须测退化朝向（近径向/近共线），
  只测正交构型等于没测。

### 14.6 形体层精致化（第四轮：剩余缺陷修复）

第三轮后剩余粗糙感不在光照而在形体缺失：叶平、纸空、宝石
闪点假、钱包无结构、构图物件孤立。修复机制（通用件在
`lighting2d.js` 第四轮件，参数 tuned/artistic，换题材重调）：

- 叶片做厚：中脉隆起加强、叶面波浪起伏（沿长轴正弦×横向
  收缩）、边缘微卷上（|ly| 三次项）、叶尖下垂（尖端高度
  渐降+压暗）、基部叶柄胶囊（`capsuleDistance`）。颜色去艳
  走橄榄→黄绿渐变，斑驳低频阈值小剂量（黄斑/褐点过量
  即病叶感）；粗糙度升、高光降去塑料，透光只留边缘。
  侧脉提亮剂量宁低：脉太白=梳齿塑料感。
- 纸面内容与卷边：卷边用折线场 `cornerCurl`（height/
  underside/shadow 三分账：折线外露纸背、折线内自阴影，
  高度场近似非真弯曲几何，须声明）；内容层次填空——
  手写感波浪笔画（多频正弦+词间断续，振幅过大像心电图）、
  印章/折痕/铅笔草图（原创抽象图形，不抄文字素材）；
  边缘毛边用 SDF 噪声扰动（只在 |d|<6 带内）。
- 宝石闪点物理感：`dispersionSparkle` 小核心（sigma≈1px）
  +短星芒+RGB 沿色散方向错位 fringe，白十字星芒是
  clip-art 来源；刻面明暗比拉开（相邻刻面 tone 比 ≥1.8x）；
  内反射亮斑位置由光源方向推导（随光动），台面边缘暗环
  给亭部深度；桌面焦散光斑耦合（背光侧青色斑，近似非
  光追，声明）。仍非真折射/色散物理。
- 木色温：去橙加灰棕（base 降红增灰）、板间色差拉开、
  板缝加深加宽、粗糙度沿板长带状变化；饱和全局微收。
- 钱包结构：卡位插槽双道（槽口凹线+下方隆起阴影）、
  露出卡片（芯片/卡号线，槽口皮边必须压住卡片下缘，
  否则像贴纸）、包边窄带、侧厚偏移暗层（只露背光侧，
  过厚过黑显脏）、针脚沿周长等距布点
  （`stitchPointsAlongPolygon`）+针孔两端暗点凹陷。
- 构图关系：物件咬合遮挡（叶压纸、钱包压纸）+对角动线
  +主次大小；候选构图先出帧选优，输案留档（本轮 B 案
  大块矩形影带淘汰——wedge 影在新构图下暴露块面感，
  构图与影形须一起判）。
- 验证：bypass 去形体层（noform）同构图对照证明形体层
  贡献；自评评分声明非独立评审，地板维单独报。

### 14.7 庭院泛化（第五轮：宠物/树/房/装饰）

静物精致化机制换题材验证（证据 `round5/`，自评非独立评审）。
成立的通用机制（`lighting2d.js` 第五轮件，参数 tuned/artistic）：

- 树冠簇覆盖 `clusterCoverage`：圆簇并集天然留空隙，是叶幕墙
  的反机制；三层深度（后大暗/前小亮）+ 簇色高斯加权平均消
  最近簇切换的马赛克硬界（只取最近簇着色必出多边形拼布，
  measured 目视）+ 簇边缘透光（local 近 1 提亮+wrap 透射）。
  空隙剂量须克制：簇太小/太散出星形大洞，太密回实心墙。
- 宠物毛发层：剪影先行（耳/颊/躯干/前腿/后腿团/尾胶囊链
  SDF 并集，灰模可命名才进材质）；绒毛边缘 `furEdgeCoverage`
  用各向异性噪声（横向高频=丝缕走向）扰动边缘带覆盖，内部
  不破洞；毛发三层（macro 色斑/虎斑条纹噪声弯曲/strand
  各向异性细纹）+ 胸口口鼻奶油区 + 眼睛虹膜/竖瞳/双高光。
  形体线（腿/后腿团/尾环）剂量宁淡：描边过实=卡通贴纸。
- 房子：瓦片行 `scallopTile`（半圆柱横截面明暗+行界凹槽+
  相邻行错位半瓦，错位防棋盘感）；窗光分账——玻璃 albedo
  渐变+斜反光条（白天）、emissive+点光溢出+模糊光晕（夜晚），
  同一资产换光只换光照参数与 emissive，不换形体/材质；
  檐下影靠檐口梁高度梯度+接触影，不手绘黑带。
- 装饰光晕 `radialGlowFalloff` 是艺术核非逆平方辐照度，
  直接光衰减仍走 §4；夜晚主体可读靠窗光/路灯点光+环境蓝
  压暗分档，不全局提亮。
- 教训：地面/远山类半平面 SDF 符号写反会整层不画且被天空
  渐变伪装成"洗白"——大面积平色异常先查覆盖率再调曝光；
  投射影只压主光不压环境光时影子几乎不可见，环境项须按
  影场部分遮蔽（本轮 0.45，tuned）。
- 泛化结论：机制层可迁移，形体先验仍是地板——树冠簇叶
  仍偏西兰花团块、宠物正面坐姿偏图标对称，真实叶簇分布/
  动物解剖结构研究未做，不冒充。

### 14.8 图标风反模式与绘画感重做（第六轮，用户否决后）

第五轮庭院图自评 3.7 交付、用户判定「无法接受，太丑」
（改进日志案例 7）。失败路线登记为反模式，禁止默认复用：

- **图标风反模式**：正立面贴纸构图 + 主体正面图标对称 +
  糖果色平涂 + 碎点装饰铺满 + 远景剪纸。SDF 基元的默认
  拼法（矩形墙+三角顶+圆簇冠+对称宠物）天然滑向此风；
  迭代只修参数会越修越精致地丑。出现图标/贴纸/团块/
  糖果色任一且非目标风格 = 路线 FAIL，回概念层换方向，
  不进微调。
- **自评双锚**：机制分（接触影/换光/法线是否成立）与
  画面分（作为一幅画对同类成品图）分开报；地板维 <3
  不得平均收尾交付。第五轮按画面锚重评约 1.8（原自评
  3.7 为机制锚，通胀约一倍）。
- **fresh viewer 门**：交付前不带过程记忆看最终图，
  第一眼命名风格与丑点；看检查清单不算看图。已知弱点
  登记「仍差什么」不等于拦截——地板维弱点必须在交付
  结论里降级表述，不得以机制成立盖过。
- **概念案先行**：新题材先 3 概念小图（构图/光色/姿态
  真不同）量表选优，美术方向显式声明；生物主体灰模门
  加查占幅（宠物高 ≤ 画面高约 28%）、头身比、姿态
  对称性，巨型正面图标剪影直接 FAIL。
- 绘画感成立机制（第六轮，参数 tuned/artistic）：自然
  低饱和色板（饱和全局收 ~0.92）；空气透视
  `aerialPerspectiveMix` 远山/远林向雾色混合保形体；
  透视地面 `perspectiveScaleAtY` 草簇/石板/栅栏随深度
  缩放；房子 3/4 视角（侧墙+侧窗透视四边形+侧屋面
  明暗分开）；树冠枝骨架先画、叶簇 dab 多层多尺度
  按 `dabLightFactor` 选色（暗/中/暖亮），dab 过大过
  圆即五彩纸屑，须小而密+成图轻模糊收边；猫侧面坐姿
  （头突出于胸前、耳位/眼位/前腿/后腿团/尾环绕，
  自然尺度）；黄金时刻主帧（低角度暖光+长影+斑驳+
  窗光），夜帧同资产换光；前景虚化框景+暗角+颗粒。
- 仍差（如实）：猫形体仍简化（身体偏三角、前腿定义
  弱），树冠 dab 纹理近看圆点，石板偏圆点阵；绘画感
  是绘本档不是写实档。瓶颈仍是动物解剖与叶簇分布
  先验，机制层（透视/空气透视/dab 受光）已可复用。

### 14.9 参考驱动 recipe（第七轮，检索学习后）

用户判效果太差并令检索学习后，32 张参考筛选 10 张成品级
（出处与量化见研究目录 round7/参考学习报告.md，参考图不进包）。
机械结论：精致首先来自明度结构而非细节密度——参考暗带
（lum<.35）合计 .39-.53，本包 round6 仅 .11、中带 .67，
全图挤中明度即发灰发平。recipe：暗带目标 .35-.45 且暗团
连通、亮部小面积保留；暖光冷影 split tone（`splitToneGrade`）；
树冠 3-4 明度团块+不对称剪影+3-5 天空洞、叶只点缀受光边缘、
dab 拉长沿流场禁圆点满铺/切向漩涡；笔触粗到细区域裁剪，
高频色抖动=纸屑感；绿调橄榄/蓝绿/黄绿三档禁纯绿；
`valueBandShares` 作交付前机械门（暗带<.25 或中带>.6 判平，
须回明度团块重做，不许加细节补偿）。round7 实测暗带
.11→.32、画面锚 3.2→3.4，离参考仍差约两档（动物解剖/
叶簇分布先验），用户判定待测。

### 14.10 地板修复（第八轮，主体形态优先）

round7 地板三项（猫三角前腿弱/树冠椭圆 dab/地面墙面密度）
修复纪律：生物主体先灰模剪影多候选（头高≈全身 1/4、短吻
鼻近额下、颈肩厚、背 S 形、臀低位外凸、双前腿柱带爪、
尾绕体侧），剪影判过才上毛发；明暗团块先于条纹，定义线
（腿间隙/臀弧/爪）须在毛发层之后重描并整体柔化——毛发
dab 满铺会盖掉定义（实测根因），定义线过硬成条形码须
降宽降 alpha 加模糊。树冠禁椭圆 dab 阵列：不规则团块
（`irregularBlobPoints`，irr≈0.3）+长轴沿枝向流场
（`strokeFlowAngle`）+枝骨架在暗团之上、亮簇之下可见+
显式天空洞；垂叶竖 tick 是新伪影禁加。地面密度靠大明暗
斑块+草丛簇分层，墙面靠灰泥斑驳+窗台投影，密度不靠
均匀噪声/碎点。验收双评审盲评（旧图锚样本同批匿名），
地板维门 ≥3.5 不中途改尺。

### 14.11 形体标准件与先验上限（第九轮）

换杠杆实测：猫/树冠/材质独立大图标准件四轮迭代（剪影三候选、
明暗团块、去毛发斑点、软椭圆 dab 试错回退），双评审盲评
标准件地板仅 1.8-2.5（参考锚 4.5），整图组装后地板 2.5/2.5，
与 round8 同批锚持平、未过 3.5 门。结论：标准件大图把解剖/
叶簇先验上限暴露得更彻底，缩小入场景只是隐藏不是修复；
参数化地标（`catForm`/`canopyForm`）可复用，但形体质量不由
地标保证。纪律：标准件先过大图盲评门再入场景；两轮无提升
停并归因先验，不在整图上调参数冒充资产升级；软椭圆 dab 与
硬边多边形团块在场景尺度都会成单元，团块须不规则+明度分层
+密度克制。下一杠杆是混合资产（参考形体/生成资产）或换
主体表示，不是继续程序化堆形体。

### 14.12 混合资产管线（第十轮，用户选定）

程序化形体先验到顶（§14.11）后换混合路线：主体形体用生成
资产、光照合成仍程序化，边界必须写清并披露来源——生成图
是 AI 资产，不冒充程序化生成；图片本身不进包（包内 0 图
纪律不变），进包的只有合成机制。管线纪律：

- 候选：每类主体至少 3 候选（可一图三候选平色键背景：
  橘主体配青键、绿主体配品红键，背景平色无渐变无地面），
  亲眼按解剖/层次/与场景风格一致性选优，淘汰理由登记；
  候选冠部相触时按列谷切分再键控。
- 抠图判据：色键距离 ramp（`chromaKeyAlpha`）+侵蚀
  1-2px+羽化+去溢色（`despillColor`，只压键色 cast、
  不动主体本色）；特写判无色边无锯齿才入场景。品红键
  叶缘溢色最顽固，ramp 起点须抬高（实测 55→95）。
- 合成职责（程序化）：干净底板（同渲染脚本关主体层重渲，
  不在旧图上修补）、接触影+与光向一致的落影、资产调色
  匹配（`gradeMatchParams`：降饱和 0.72-0.82+中值绘画化
  0.55-0.65+暖亮冷影，单做一项都显贴纸）、前景遮挡、
  颗粒/暗角统一；前景装饰（灌木/路灯）被资产遮挡时
  从底板羽化回贴。
- 何时用混合：主体解剖/叶簇等先验地板且标准件盲评
  不过门时；纯程序化仍适用于形体可参数化、需换光/
  动画/确定性复现的资产——生成资产光向写死，换时段
  须重新生成或接受光向不一致，授权与包体逐资产登记。
- 实测（round10 庭院）：双评审盲评（round8 锚+参考锚
  同批）精致度 3.5/3.5（round8 同批 3.0/3.0、参考
  4.0/4.0），地板维 3.0/3.5（round8 2.5/2.5）——
  主体形体增益 +0.5~+1.0，但一评审地板未过 3.5 门，
  新地板转移到风格统一（房子绘画感 vs 猫树写实感）与
  草地投影层次。混合路线解决形体、不自动解决风格，
  下一杠杆是全场景风格统一（底板材质升级或资产更
  绘画化），不是继续换主体。

### 14.13 全场景风格统一（第十一轮）

混合资产地板转移到风格统一后两向实测：A 向资产靠（底板
材质升级：采样色微笔触补墙面/屋顶/灌木/草地/石板密度+
细节增强，程序化无新生成资产）、B 向底板靠（资产绘画化
梯度 soft .65-.95/median5-9/posterize5-7/Kuwahara 混合）、
A+B 组合（A 底板+B 中档 soft .75/median7/posterize6/
kuwa .35+全图统一后处理 global .32）。共同修复：秋千绳
缩短挂点入冠、树冠斑驳落影、房子/猫方向影统一光向。
双评审盲评（round10 锚同批匿名顺序互换）：A 地板
3.5/3.0、B 强档 2.5/2.5（发糊发雾、猫仍锐利贴入）、
A+B 精致度 3.5/3.5 地板 3.0/3.0，round10 同批地板
3.0/3.0；按评审丑点再迭代一轮（灌木叶簇对比、猫接触
影后置、前景草柔化）地板仍 3.0/3.0。结论：未双过
3.5 门，差 0.5；风格差收窄但地板转移到材质/细节维
（灌木团块、草地平涂、房子扁平 vs 猫写实），后处理
统一只能抹平不能补结构——下一杠杆是底板主体（房子/
灌木）同管线生成资产或底板结构级重绘，不是继续调
绘画化参数。判据：档位差三轴（细节密度/饱和/锐度，
`styleTierGap`，总差 >0.35 或单轴 >0.25 可感知贴入）；
选档 `painterlyGradeParams` 两向各走一半中间相遇，
soft 上限 0.8、posterize 下限 6，超限先补底板。

### 14.14 全混合资产（第十二轮，用户选定）

地板转移到底板主体结构（§14.13）后，房子/灌木/草丛/石板路
也走生成资产管线，只剩天空/远山/草地基底/栅栏/路灯/秋千
程序化。资产清单与披露（庭院 round12）：猫/树（round10）+
房子 B/灌木 A·B·C 轮用/草丛/野花/石板路（本轮三张三候选
品红键表，media.image_gen 生成，源表各约 0.47-0.53MB、抠图
件 0.36-0.91MB，存研究目录不进包，包内 0 图）；授权为生成
工具产出、商用前须按平台条款复核，逐资产登记来源/包体。
程序化职责：列谷切分（`splitCandidateColumns`）、品红键抠图
去溢色（ramp 85-170+cast 强压，草丛种子头粉边靠降饱和
0.5 收尾）、底板旧主体擦除（镜像天空/克隆草地+羽化接缝，
镜像会带入对侧路灯鬼影须克隆擦除）、生成资产自带小猫等
重复主体须补丁修除（邻域翻转贴片+羽化）、落影/接触影/
斑驳/调色/颗粒统一、草地细节笔触补密度。
路线判定 `assetRouteDecision`：地板过门走纯程序化；地板在
主体形体走主体混合；地板在底板结构且不需换光/动画走全
混合；需换光/动画时全混合降级（光向写死是硬约束）。
实测阶梯（庭院线，双评审盲评地板维，跨轮口径不一、只认
轮内锚校正）：纯程序化 round8 2.5/2.5（round10 同批锚）→
主体混合 round10 3.0/3.5 → 风格统一 round11 3.0/3.0
（round11 同批）→ 全混合 round12 **3.5/3.5 双过 3.5 门**
（精致度 4.0/3.5；round11 同批锚地板 2.0/2.0、精致度
2.5/2.5；参考锚地板 4.0、精致度 4.5）。新地板：中景草坪
空平+笔直地平线、灌木圆球重复感、猫仍略贴图、颗粒偏
均匀——全混合解决结构地板，剩余是构图纵深与程序化基底
（天空/远山/草地）档位差。
