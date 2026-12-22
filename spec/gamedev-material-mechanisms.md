# GameDev-AI 材质效果机制提炼（引擎无关）

> 来源：csdjk/GameDev-AI（https://github.com/csdjk/GameDev-AI ，站点
> https://csdjk.github.io/GameDev-AI/?lang=zh&tag=material#catalog ，
> 2026-12-21 只读盘点，仓 HEAD 2377e42）。许可证：仓根 MIT
> （Copyright 2026 csdjk）；README 明示模型/纹理/改编 shader 保留各自
> credit 与条款，162 件 Unity studies 为移植研究——**本包只学机制，
> 不复制其代码、资产、参数与演示构图**，实现为通用图形学原理的原创纯核
> `detail/material-effects`。站点为 SPA，文本抓取无可读内容，目录以仓内
> `skills/` 清单 + README atlas 表为准，tag=material 的确切子集未亲核，
> 不冒充已逐项核对站点筛选结果。

## 0. 盘点与分母

仓内 skills 共 **46 件**。按与本包关系分类（分类为本包判断，非站点标签）：

| 类 | 件 | 与本包关系 |
|---|---|---|
| 材质/表面（本次吸收对象） | noise-dissolve、fresnel-rim、matcap-lookdev、flow-map、triplanar-mapping（README atlas 另列 thin-film interference，仓内无独立 skill 目录） | 本包此前只有散点提及（溶解在 vfx 配方、菲涅尔散在各 spec、MatCap 仅 scene-merge 一句、流向图仅 water 一句、三平面在 uv-pole、薄膜在 material-extensions §4），缺统一纯核与不变量 → 本次补齐 |
| 后期/色彩 | auto-exposure、channel-mixer、color-curves、color-grading-lut、film-grain、fxaa、image-sharpening、lens-distortion、lens-flare、lift-gamma-gain、msaa、panini-projection、smaa、vignette、white-balance | 本包 post-system/color-management 已覆盖大半；色彩方向与并行三方向线（场景比例/水体/色彩）重叠，本次不重复吸收，避免双线冲突 |
| VFX/技能演出 | astral-seal、basalt-tide、elemental、ember-brand、frost-shatter、ink-slash、lava-flow、leaf-cyclone、meteor-fall、mirror-fracture、molten-cleave、parallax-foil、perfect-parry、prismatic-black-hole、rainbow-black-hole、rift-strike、rose-aegis、rose-shafts、tidal-lance、vesper-duel、vfx-portal | 题材演出件，机制多为粒子/拖尾/扭曲组合，本包 particle-fx/vfx-recipes 已有对应层；逐件吸收=题材堆积，不做。parallax-foil（视差箔面）与 frost-shatter（冰裂）留作后续候选，未验证不登记为已吸收 |
| 系统/工具 | fog-of-war、instanced-grass、mesh-painter、mesh-particles、sdf-particle-collision | 本包 grass-system/particle-system 已覆盖；fog-of-war、mesh-painter 为真缺口候选，属系统层非材质，本次只登记不实现 |

吸收判据（防堆积）：只补「本包散点提及、无纯核、无不变量」的机制层；
已有系统件覆盖的不重复建件；题材演出不按件数吸收。

## 1. 噪声溶解 dissolve

- 机制：线性噪声场 n∈[0,1]（纹理 R 通道或程序噪声，同种子可复现）与阈值
  t 比较，n<t 的片元 discard（双面露背景，非 alpha 混合——混合溶解会露
  内部面排序伪影）；发光边只画在**存活侧** [t, t+edge)。
- 不变量：t=0 全存活、t=1 全切除、覆盖率随 t 单调；**改 edge 不改变
  切除覆盖率**（边带跨阈值两侧的实现调 edge 会偷改消失进度，是常见病）。
- 坐标分账：noiseSpace 必须声明 uv/object/world——uv 溶解随展开接缝撕裂，
  world 溶解在移动时"游泳"，object 最稳但需三维噪声或 triplanar 采样。
- 同步纪律：阴影/深度材质必须同步切除（depthCutout），否则影子与本体
  消失不同步；蒙皮/变形宿主把切除移植到其变形与 customDepth 路径。
- 纯核：`dissolveField/dissolveCoverage/dissolveVerdict`。

## 2. 菲涅尔边光 fresnel-rim

- 机制：rim=(1−|N·V|)^power·intensity，轮廓带而非描边；power↑ 带变窄，
  半峰临界 cos 解析可查（`rimHalfCos`）。
- 叠加层纪律：不透明本体先画；边光同几何子网格、恒等变换、transparent
  +additive+depthTest 开+**depthWrite 关**；N 与 V 必须同空间。
- 能量账：边光不是物理反射，是高亮信号（锁定/瞄准/敌人轮廓）；强度封顶
  （起始带 intensity≤2、power∈[1,8]，tuned）防洗白；零强度只剩本体是
  bypass 判据。真实掠射反射走 material-extensions 的 F，不用边光冒充。
- 纯核：`fresnelRim/rimHalfCos/rimVerdict`。

## 3. MatCap 材质捕获

- 机制：uv=N_view.xy·0.5+0.5 查捕获图；高光钉在**视空间**——转相机高光
  不跟世界走，这是定义也是边界。
- 定位纪律：只作 lookdev/黏土预览/快速外观（role=lookdev|preview），
  **不冒充真实光照**（无阴影、无环境一致性、无反射场景）；终版画面用
  MatCap 顶替 PBR 判 FAIL（`materialEffectVerdict` 机械查）。
- 程序化捕获：clay（漫反射棚光）/chrome（环境明暗带+锐高光）/jade
  （中心厚边缘透的半透感）解析式生成，tint 在线性域乘、输出转换前；
  圆外无捕获。平滑法线必需，刻面几何会把捕获切成色块。
- 纯核：`matcapUV/matcapShade`。

## 4. 流向图双相位 flow-map

- 机制：RG 解码有符号速度（0.5=静止）；两相位锯齿错开半周期，三角权重
  交叉淡化，**回绕相位权重恰为 0**——单相位滚动的接缝跳变由此消除。
- 分账：strength（位移量）与 tiling（纹理频率）分离，混用调密纹理会
  顺带改流速；时间由宿主时钟喂秒数，strength=0 时与时间无关（静止
  不变量，暂停/冻结帧判据）。
- 适用：水流/熔岩/能量流的方向滚动；与 water 系统分工——本核只管表面
  细节平流，不替代水面光学（菲涅尔/折射/泡沫归 water-rendering）。
- 纯核：`flowDecode/flowPhases/flowUV/flowSample`。

## 5. 三平面采样 triplanar

- 机制：世界/物体位置三向投影（X→ZY、Y→XZ、Z→XY），权重 |n|^k 归一
  （复用 `detail/uv-pole` triplanarWeights，不重复实现）；轴对齐面单投影，
  sharpness↑ 混合带变窄。
- 锚定分账：anchor=world 纹理钉在世界（地形/岩石，网格移动纹理不动）；
  anchor=object 纹理跟随道具——移动道具误用 world 锚定出现"纹理游泳"。
- 边界：本核合成颜色/标量场；法线贴图三平面混合需白出（whiteout）/RNM
  法，不在此冒充；非均匀缩放须逆转置法线变换后再算权重。
- 纯核：`triplanarUVs/triplanarSample`。

## 6. 薄膜干涉 thin-film

- 机制：相位 δ=4π·n·d·cosθt/λ（θt 为 Snell 折射角），三波长采样；
  膜厚 100–1000nm 可见彩带区。能量账为**替换型**（改写 Fresnel 光谱，
  不新增能量），规格与白炉判据见 material-extensions §4，本核只补
  可计算的 RGB 近似 `thinFilmRGB`。大面积纯绿=冒充实现。

## 7. declare 与验收

效果件 declare 必须带定位字段，`materialEffectVerdict(effect, declare)`
机械审计：dissolve 查 noiseSpace/depthCutout/edgeSide；fresnel-rim 查
power/intensity 封顶与叠加纪律；matcap 查 role；flow-map 查
strength/tiling 分账；triplanar 查 anchor；thin-film 查能量账。
验收走不变量（端点/单调/权重和/零强度静止/轴对齐单投影）+ bypass
（关效果只剩本体）+ 实渲帧亲眼判，不以参数表代替画面。

## 8. 证据状态

- 纯核单测 `tests/material-effects.test.mjs`（不变量+负对照）。
- 实渲验证：validation/gamedev-material-20261221（包外，Standard 全流程：
  trigger 预检/declare/灰模/三变体/bypass/门日志/盲评），结论以该报告
  为准；真实 GPU 帧时 UNVERIFIED（SwiftShader 软件渲染）。
- 未吸收登记：fog-of-war、mesh-painter（系统层缺口候选）、
  parallax-foil、frost-shatter（VFX 候选），后续按缺口判据再议，
  不因目录里有就堆进包。

## 9. 深挖细化（2026-12-22，探针实测后修复）

- **NaN fail-closed（六机制通则）**：有限越界 clamp，NaN/Inf
  抛错。旧版 NaN 穿 clamp 后 edgeFactor/rim/MatCap 颜色全
  NaN 静默进帧缓冲。power≤0 的边光旧版 clamp 成近均匀辉光
  洗白、零法线三平面权重全零输出黑、未知 MatCap finish 静默
  clay——均改抛错。
- **溶解端点与边光极端**：threshold=1 修为全切除（旧 noise=1
  像素存活）；edge>1−threshold 时存活区全是边带（烧到最后
  整片亮）是语义非 bug，declare edge∈(0,0.5] 起始带入审计。
- **边光审计补 depthTest**：spec 要求开、旧 verdict 漏查，
  关深度边光穿墙显形可假 PASS，已补。
- **MatCap 背半球**：nz<0 与 nz>0 同 uv（投影丢符号），双面/
  薄片须翻转法线；闭合不透明体无碍。边界写明不冒充。
- **流向**：speed<0 反向流合法（回绕权重仍恰 0）；speed=0
  冻结在 phaseB 偏移，暂停帧对照须同口径。
- **薄膜能量账修复（真 bug）**：旧 sin² 归一到 1 违
  material-extensions §4（逐波长 F≤1、总反射≤无膜量级），
  实测三通道和峰值 2.89、d=100nm 近全白。改 Airy 多次反射
  物理反射率：肥皂膜（1.33/空气）峰值≈0.077，油膜
  （1.45/水 1.33）≈0.02–0.05 调制浅，d→0 回基底 Fresnel；
  normalize vivid 形保留但须 declare artistic 降级。掠射
  偏振分裂不在三波长正入射系数近似内，大角度色偏须声明。
- PARTIAL 处置：纯核不变量层升级，仍 PARTIAL——实渲盲评与
  真实 GPU 帧时未独立复核（SwiftShader 口径不变）。
