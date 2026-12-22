# particle-fx @approx PARTIAL

> 参考实现（可移植）：理论/参数见 spec/particles-and-post.md §1.9，本文件只留 Three.js 用法与验证记录。
来源: 2026-12-18 吸收 HarukiExplorer/tsubunova (MIT) 原理原创重写（未采用其源码/预设/部件表）；同日 Unity VFX 练习补画面层（spec §1.10）
精确度: @approx 机制成立、参数经验标定；网格碰撞/flipbook 导出/逐粒子事件生子 PARTIAL；真 GPU 帧时间 UNVERIFIED

## 机制
- **解析运动路径族** pathPosition: vortex/orbit/burst/fountain/rain/drift/nova/arc/surge/bolt/debris/gas 十二族闭式轨迹，年龄错峰纪律（burst 近同步/continuous 周期/arc·surge 错峰），稳定下标哈希种子流。
- **力场扰动积分** traceWithForces: 自然速度+drift 偏离积分、隐式阻力、wind/pull/spin/gust、地面+球扫掠碰撞（restSpeed 静止不反弹），从出生固定步长重积分保 scrub 一致；无力逐位回解析路径。
- **拖尾 ribbon** ribbonGeometry: 8 段、相机面边向、尾端收细 32%、退化不 NaN。
- **PIC-lite 气体** createGas/stepGas/seekGas: 18³ 网格 scatter→浮力→压力投影→gather，障碍球投影，seek 回退重置重放；渲染按重叠数反解 alpha cap 防饱和气球，mist 噪声侵蚀边。
- **时序组合** curveEval/layerCurves（5 通道含 progress 时间重映射）、resolveTimeline（单父事件链 cue/end/follow、环检测）、detachLayer 冻结、transformLayer 6 旋钮+maxScale 预检、travelOffset 发射器路径。
- **排序/LOD/足迹** bucketSortOrder 256 桶远→近、lodWeight 稳定下标尾部先退（地板 25%/12、accent 豁免）、footprintSpread 能量守恒扩散、fxBudgetAudit 硬预算（24 层/8192 粒子/空间层≤6/overlap 估算）。
- **画面层补件（Unity VFX 映射 §1.10）** ramp 多段渐变（线性 HDR 值）/size·alpha 随龄曲线/spin 旋转随龄/stretch 速度拉伸 billboard/flame·smoke fbm 侵蚀溶解+glow 柔径向 sprite/curlNoise3 真无散湍流（forces.curl）/软粒子深度淡出（setSoftDepth，RGBADepthPacking alpha 最高位）/地面反馈 makeGroundFeedback（冲击环/焦痕/填充光晕池，groundFeedbackState 纯函数）/flipbookFrame 量化/expand2 形态语言形状库 tongue 火舌泪滴侵蚀/crystal 多面冰晶/mote 圆软点/wisp 魂雾缕侵蚀/floc 尘絮团块（FX_SHAPES 追加、旧索引不变）+拖尾连续性 streak/trailFade/headTaper（默认旧值）/bolt 分叉层（spread>0.55 时每支从主干中段出发向外下方锯齿延伸并空中收尾，防锥形蛛网）。配方四道见 systems/vfx-recipes。

## 用法
```js
const { makeFxEffect, fxLayer } = await import(A + 'particle-fx.js');
const fx = makeFxEffect(THREE, [
  fxLayer({ motion: 'burst', shape: 'spark', count: 520, size: 0.028, glow: 2.6,
    life: 1.9, radius: 1.9, height: 1.7, spread: 0.7, gravity: -4.5, offset: 0.75,
    trail: 0.28, colorA: [1, 0.9, 0.6], colorB: [1, 0.32, 0.08],
    forces: { wind: [0.55, 0, 0.15], drag: 0.35, floorY: 0.02,
      sphere: { center: [0.9, 0.42, 0.2], radius: 0.58 }, bounce: 0.55, friction: 0.25 } }),
  fxLayer({ motion: 'gas', gasMode: 'blast', shape: 'mist', count: 850, size: 0.085,
    glow: 0.85, life: 2.6, linger: 0.7, radius: 1.15, spread: 0.65, offset: 0.55,
    blending: 'normal', opacity: 0.55, colorA: [1, 0.72, 0.42], colorB: [0.32, 0.3, 0.34] }),
], { seed: 42 });
scene.add(fx.group); // fx.audit 报预算, fx.duration 总时长
// 帧循环: fx.update(t, camera) 任意 t 可 seek, 与播放历史无关
```
分工：常驻氛围粒子仍 systems/particle-system；本件管事件特效。
失败模式：全员同龄轨迹叠成实心刃（错峰纪律）；气体 alpha 饱和气球（cap 已钳、count/size 增大须同步降 opacity）；additive 能量预算失控白爆（中心重叠 30+ 时 glow ≤0.35 量级）；深度解包字节序错软粒子层静默消失；CPU 逐粒子求值，8192 上限内桌面可行、移动端未测；碰撞只地面+球，网格 BVH 未实现（PARTIAL）。
验证：tests/particle-fx.test.mjs 解析真值/守恒/brute-force 对照；实渲 check/bypass/held-out 见 spec/evidence-ledger.md tsubunova 条（证据图未随包）。
