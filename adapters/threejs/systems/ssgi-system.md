# ssgi-system @approx

> 参考实现（可移植）：理论/分账见 spec/graphics-foundations.md §8、
> spec/lighting-theory.md GI 分账，本文件只留 Three.js 用法与验证记录。

## API（一句话）
post 链 `makePostChain(..., {ssgi:true})`（对象形 `{strength,radius,occScale,
temporalAlpha,receiverTint,probeStrength,onProbeScale}`，默认关 opt-in）；
独立用 `makeSSGIPass(THREE,{width,height,camera,...})`，`reset()` 切镜后调用。

## 机制
- 半分辨率 gather：地平线切片（6 方向×8 步进，与 GTAO 同骨架）追两侧
  地平线样本，遮蔽占比 0.5·sin²h 即反弹权重、地平线样本色即反弹色
  （遮蔽方向就是反弹方向；全屏螺旋采样被稀释，实渲后改此版）；
  半径默认 2m 近场，天空样本不计（IBL/探针账），无样本回退原色不造光。
  纯核另有余弦×距离×朝向权重版供移植对照。
- 合成是**能量重分配**：`out = c(1-occ·s) + bounce·occ·s`，均匀场严格不变
  （单测锁死），不是加光；双边上采样（深度引导）回全分辨率。
- 时域自带指数累积（半分辨率 ping-pong，alpha 默认 0.25，相机跳变自动 reset）：
  不复用 TAA 历史——SSGI 在链上位于 TAA 累积色之后，再叠 TAA 历史双重拖尾；
  代价动态物反弹拖尾靠 alpha 有界化。
- **探针分账**：探针管远场低频、SSGI 管近场染色；同开经
  `probeStrengthScale(ssgiStrength, base)` 降探针（满强度减半，起始带待标定），
  post 链 `onProbeScale` 回调把缩放值交回调用方，防双份染色洗白。
- 链序：Render→AO→**SSGI**→SSR→DOF→Bloom→ACES（tonemap 前线性域，
  复用深度预通道）；SSR 反射采样含本件反弹的颜色。

## 纯函数核（单测 55）
`bounceSampleWeight` 半径外/切平面下严格零、`normalizeBounce` 均匀场恒原色、
`ssgiComposite` 均匀场任意 occ/strength 不变、`probeStrengthScale` 分账单调、
`upsampleWeight` 深度差降权。

## 实渲验证（SwiftShader 640×480 红墙白地面诊断，包外研究目录 astra-theory-kb/validation/worldforge-systems/ssr-ssgi-*.png）
- 数值见 spec/graphics-foundations.md §8 落地实测。
- 边界：屏外反弹源缺席回退探针；无 albedo 缓冲按白接收面近似
  （`receiverTint` 可声明校正，彩色接收面染色偏强）；样本色为已光照色非辐亮度真值；
  真机帧时间 UNVERIFIED。
