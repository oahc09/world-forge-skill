# volumetric-cloud @approx PARTIAL

> 参考实现（可移植）：机制见本文件，参数/预设在 .js 头部注释与 CLOUD_PRESETS。
来源: 2026-12-18 深实现轮，机制提炼自 Schneider/Hillaire 体积云公开原理，原创重写（整数哈希值噪声/coverage remap/高度梯度/侵蚀/多重散射八度/powder/时序重投影本包实现）；单测 tests/volumetric-cloud.test.mjs
精确度: @approx PARTIAL 密度场/积分/时序机制成立、数值经验标定，已实渲标定（validation/deep-impl-20261218/cloud-ocean，未随包）/未独立盲评

## 分工（去重）
- 本件：单层体积云 raymarch（密度场+光照近似+时序累积），补 weather-system「2D 云+解析云影非体积云」缺口。
- systems/weather-system：天气状态机/降水/雾/云影参数（云量可映射到本件 coverage，云影仍解析式，本件不投射云影）。
- systems/skybox：天空外观主推；本件 background 模式自带梯度天+太阳盘（二选一，勿叠双天）。
- systems/thickness-volume：slab 层叠体积近似（森林/舞台雾）；真 raymarch 云用本件。

## 机制
- **密度场** cloudShapeAt：weather 低频场调制局部 coverage → 基础 fbm 对比度整形（值噪声 fbm 分布集中 0.5±0.1 实测分位，shapeContrast=2.2 才有宽分布）→ Worley 花椰菜调制（2026-12-18 修复云形团块：两八度 Worley fbm 对比度拉伸后乘性 shape×(0.4+1.2w)，瓣心抬升胞界压槽，覆盖 hit 近不变、切片周长/面积约 2×；worleyAmt 0=关/bypass、1=全量，worleyScale=基础 Worley 频率/baseFreq 无量纲保尺度不变；特征点偏移取哈希 uint 字节 CPU/GLSL 逐位一致）→ coverage remap（阈值 1−cov）→ 高度梯度（积云顶圆早衰/层云顶平，type 插值，云底平）→ 高频侵蚀 remap 只啃边缘（侵蚀细节混 Worley 胞界沟槽，侵蚀量随 d→1 淡出保云心实心；太阳光照 march 跳细节侵蚀，τ 由基础形主导）。σ=shape×density（消光系数 1/m）。
- **光照** marchCloud：slab 交 + 前向 Beer-Lambert 积分（T·(1−e^{−σds})·S），太阳项=短程指数步长光照 march 光学深度 τ → 多重散射八度（衰减 e^{−τ·0.5^i}/相位 g·0.5^i/权重 0.55^i 归一，τ=0 不造能）× 双瓣 HG（g1=0.80 前向/g2=−0.30 背瓣）× powder 薄边暗化；环境项高度梯度 ambient。早退 T<0.008。
- **时序**：半分辨率（resolutionScale）HalfFloat 历史 RT ping-pong + IGN 逐帧抖动步进起点 + slab 中点距离重投影（远层近似）+ 历史邻域钳制 + alpha 通道突变提权 + 切镜/参数突变/bypass 切换重置历史。纯函数核 cloudTemporalAlpha/blendCloudTemporal 可单测。
- **CPU/GLSL 同公式**：整数哈希值噪声（Math.imul ↔ GLSL uint 模 2^32，格点逐位一致），marchCloud 为参考实现；实渲 GPU vs CPU 逐像素 meanAbsDiff 3.2e-4、max 0.019（太阳盘边缘/HalfFloat，validation 记录）。
- **尺度不变性**：长度缩放 s 时 baseFreq/detailFreq/weatherScale 与 density 同除 s，画面不变（单测 alpha 差 <0.02）。预设为物理尺度（米），场景尺度按此换算。
- **bypass**：setBypass(true) 只关云密度（天/山体/合成链不变），对照帧用；coverage 参数是 remap 控制量非实测天空占比，实测用 estimateCloudCoverage。

## 用法
```js
import { makeVolumetricCloud } from '.../systems/volumetric-cloud.js';
const cloud = makeVolumetricCloud(THREE, {
  ...CLOUD_PRESETS.cumulusFair, // 或场景尺度换算后的参数
  sunDir: [0.52, 0.42, -0.74], resolutionScale: 0.5,
  temporalAlpha: 0.14, steps: 48, lightSteps: 5 });
scene.add(cloud.mesh); // background 模式先画不写深度
// 每帧:先 cloud.render 再主渲染
cloud.render(renderer, camera, { time: t });
renderer.render(scene, camera);
cloud.setParams({ coverage: 0.6 }); // 参数突变自动重置历史
```
返回 {mesh, uniforms, stats, render, params, setParams, setBypass, readback, dispose}。stats 含 rtWidth/rtHeight/frame/alphaUsed/bypass。composite 模式（background:false）输出预乘 alpha，宿主自理排序。

## 三档参数（spec/perf-tiers.md §4 纪律）
| 档 | resolutionScale | steps/lightSteps | 适用 |
|---|---|---|---|
| low | 0.25 | 16/4 | mobile-low（时序 alpha 0.15 必配；edge 保留约 79%，上采样糊） |
| medium | 0.5 | 16/5 | mobile-mid（时序 alpha 0.15 必配，s16 单帧 edge 噪声靠时序治） |
| high | 0.5 | 32/6 | desktop/hero（alpha 0.15；res1.0/steps64 只作 hero 特写例外声明） |

分档依据（2026-12-18 perf 实测，SwiftShader 机制对照场，比例可迁移绝对值不可，真 GPU UNVERIFIED）：成本 ∝ resolutionScale²×steps；res0.5+steps32 省约 13×、MAD 0.0017、edge 保留 94% 为甜点；res0.5+steps16+alpha0.15 再省约 1.9×（MAD 0.0047 拖影+残噪）；alpha 本身零边际成本，买的是降步数资格（a0.3 拖影 MAD 0.0019/a0.15 为 0.0037，匀速 pan；入云飞行拖影未测 PARTIAL）。胜轮参数：cumulusFair erosion 0.48→0.55（范围 0.52–0.58）、sunIntensity 默认 10→7（范围 6.5–8 按时段/EV），iterate R2/R3 盲评胜；worleyScale 保持 3.0（4.2 输：细瓣升覆盖/白度）。

降级顺序：resolutionScale→steps→lightSteps→msOctaves 3→2；不降密度场结构（coverage/高度梯度/Worley/侵蚀为身份项，worleyAmt 降档只作性能应急且云形回团块）。Worley 两八度使单样本哈希量约 2.3×（光照 march 跳细节侵蚀部分抵消）；SwiftShader 实渲 360×225、48 步约 3.4s/帧为 Worley 前数（软件渲染，非 GPU 帧时间）；真 GPU 帧时间 UNVERIFIED。

失败模式: coverage 当天空占比读（remap 控制量，实测占比低一截，用 estimateCloudCoverage 审计）；density 与 thickness 不配（σ×厚度=光学深度量级，太薄读作烟、太厚读作黑墙）；入云/贴云飞行时序拖影（远层重投影近似，近云应降 temporalAlpha 或关时序）；透明物体与 composite 模式排序穿插；太阳盘与 skybox 叠双天。
诚实边界: 单层 slab（无多层/独立卷云层，cirrusThin 只是薄层近似）；无大气散射 LUT（梯度天）；无云影投射；无闪电照明云内（weather-system 闪电光可外加 ambient 脉冲，未接线）；真机帧时间 UNVERIFIED。
