# thickness-volume @approx

> 参考实现（可移植）：对象拆解流程见 spec/object-analysis.md，
> 透明介质理论见 spec/transparent-media.md，本文件只留用法与记录。
来源：2026-12-17 从 detail/jellyfish 专项提炼（伞体 Fresnel
alpha=路径长度廉价读法、器官层内部光池）。数值 estimated+tuned，
跨题未标定。
精确度：@approx Beer-Lambert/HG 解析式精确，sigma/密度待标定。

## API 分工
| 类 | 入口 | 题材 |
|---|---|---|
| 厚度驱动透射 | `thicknessProfile/applyThicknessAttribute`、`thicknessTransmittance`、`thicknessMaterialParams`→`makeThicknessMaterial`，预设 jade/resin/ice/wax/honey | 玉石/树脂/冰/蜡/蜂蜜 |
| 体积介质近似 | `volumeDensityAt`、`volumeSlabPlan`→`makeVolumeSlabs`、`phaseHG`，预设 canopy/cloud/stageHaze/fogBank/smoke | 森林冠层/云雾/舞台光雾/烟羽蒸汽（累积 alpha≤0.85） |

起始档范围公式：`thicknessStart({size,preset})`（sigmaScale 按
−ln(targetT)/(sigmaMax·名义厚度) 反解，件越大越小防死黑）、
`volumeStart({span,preset})`（层数由光学深度反推，单层 alpha
上限 0.22 防 slab 条纹）。

## 机制
1. **厚度场**：中心厚边缘薄剖面（edgeFloor 防零厚），可写
   `aThickness` 属性供 shader/审计；透射率路径 L=t/cosT（Snell
   近似），掠射更浓与 Fresnel 同向。
2. **亮度守卫**：名义厚度最弱通道透射低于 floor（默认 0.30）时
   整体缩放 sigma 并置 `guarded=true` 如实报告——饱和靠吸收谱形
   不靠压暗（提炼自 material-identity R4 过暗教训）。
3. **体积 slab**：确定性值噪声 fbm 密度场（团块×高度衰减×径向
   衰减），slab 中心椭球内拒绝采样，单层 alpha=1−exp(−density·
   步长) 钳制上限，远→近排序，合并 billboard 1 drawcall，片元
   径向软边。计划（volumeSlabPlan）是事实源，含 totalAlpha 与
   截断计数。phaseHG 给前向散射亮度参考（g=0 时 1/4π）。
4. **哈希纪律**：值噪声哈希必须用无符号右移 `>>>`；有符号 `>>`
   做 n^(n>>16) 清最高位，输出恒 <0.5、均值 0.25，密度场近乎
   为空（首版实测 totalAlpha 0.005，修复后 cloud 0.72/canopy
   0.91/stageHaze 0.51/fogBank 0.61，24 层口径）。

## 复用标注（不重复造）
- Fresnel/Beer/衰减对：直接 import systems/transparent-system
  （beerTransmittance/attenuationPair/f0FromIOR/fresnelSchlick，
  本件 re-export）；玻璃器皿真透射用其 makeTransparentMaterial，
  嵌套透射纪律见其 spec 8。
- 冰墙/雪/月身份场：systems/material-identity；本件 ice 预设只
  管小件厚度透射。
- 皮肤 SSS：systems/tissue-system；本件 scatter 以 sheen 近似
  奶感，声明近似非真 SSS。
- 氛围粒子：systems/particle-system；本件 slab 管连续体积，
  粒子管离散点，两者可叠。
- 薄膜半透明：systems/organic-surface membraneMaterial。

## 用法
```js
import { makeThicknessMaterial, thicknessStart, makeVolumeSlabs,
  volumeStart } from '.../systems/thickness-volume.js';
const jade = makeThicknessMaterial(THREE, { preset: 'jade', size: 0.12 });
console.log(jade.userData.thicknessParams.guarded); // 守卫是否触发
const cloud = makeVolumeSlabs(THREE, { preset: 'cloud',
  center: [0, 6, 0], radii: [8, 2.5, 8], layers: 32, seed: 5 });
scene.add(cloud); // renderOrder 默认 20,须与透明件统一排序
```

smoke 预设 maxTotalAlpha=0.85：plan 累积超限等比缩放各层 alpha 并 stats.alphaScaled 报告（Autonomous8 T1 累积饱和黑气球）。失败模式：sigma 不随尺寸缩放→大件死黑/小件无色（用 thicknessStart
反解）；transmission 件互相嵌套消失（走 transparent-system 嵌套
纪律）；slab 单层 alpha 过高见层叠条纹（加层不加 alpha）；slab
近相机穿切硬边（softness 拉满仍穿切时须距离淡出，当前未内置
声明）；体积噪声大范围平铺露重复（frequency 按 bounds 选）。
诚实边界：透射屏幕空间单次、无多重内反射；slab 非体渲染积分
（无自阴影/光照步进），HG 只给参考不进 slab 着色；真实 GPU
帧时间与跨题视觉效果 UNVERIFIED。

## 验证记录（2026-12-17）
单测 tests/organic-generators.test.mjs 22/22（含本件 7 项：sigmaScale
反比、厚度剖面与属性、厚/掠射/零厚透射、亮度守卫触发与报告、
层数公式、HG 各向同性与前向、密度界外零/确定性/噪声均值分布锁、
slab 排序/上限/totalAlpha/确定性）。首版两处实证修复：slab 切片
采样中心大半界外、哈希有符号右移偏分布。无独立评审、无实渲
截图，视觉效果待新题复现。
