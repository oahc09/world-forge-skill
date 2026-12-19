# particle-system @approx

> 参考实现（可移植）：理论/参数见 spec/particles-and-post.md §1，本文件只留 Three.js 用法与验证记录。
来源: versus3 梦核 v7(花粉三层+花瓣); 单测 tests/particle-post.test.mjs
精确度: @approx 机制成立、参数经验标定(独立评审待定)

## 机制
- **GPU 解析运动**: 每粒子只存 origin+aSeed(phase,rand×3), 顶点着色器由 (seed,time) 解析求位置
  (drift×age + sway sin + 生命周期淡入淡出/尺寸曲线/闪烁), CPU 每帧只更新 uTime。
  周期 fract(time/life+phase) 无限循环, 固定 seed 可复现; particleState() 是同公式 CPU 镜像供审计。
- **七预设**: pollen 花粉 / petal 花瓣(椭圆旋转) / firefly 萤火(additive+闪烁) /
  snow 雪 / ember 火星(additive 菱形上升) / dust 室内尘 / smoke 烟羽蒸汽。参数表含 drift/sway/size/双色/opacity/shape。
- **烟雾累积 alpha 上限**: smoke 预设带 expectedOverlap=12, makeParticles 按
  A=1−(1−a)^N≤0.85 反解 cap 钳制 opacity 并经 alphaAudit 报告 clamped
  (Autonomous8 T1 黑气球: a=0.34/N=12 累积仍 0.99)。纯核 smokeAlphaCap/
  smokeAlphaAudit/accumulatedAlpha; 场景重叠不同传 expectedOverlap 覆盖。
- **分层特效** makeParticleLayers: back 小而密 / mid 主层 / front 大而淡, 真实深度产生视差;
  梦核 v7 标定: pollen 700+450+90(opacityMul .45/.55/.22, sizeMul .55/.8/1.4)+petal 160。
  教训: 首版 1400+800+260 全场白团像下雪——粒子宁少勿多, 前层 opacity ≤.25。
- **软粒子**: setDepthTexture(post.depthTexture, camera, w, h, pr) 后按场景深度差淡出,
  治穿插地面硬边; 深度纹理须 post-system 预通道格式(BasicDepthPacking 反转存储)。

## 用法
```js
const {makeParticleLayers} = await import(A+'particle-system.js');
const particles = makeParticleLayers(THREE, [
  {preset:'pollen', seed:11, count:700, area:{min:[-16,.4,-18],max:[28,6,10]}, sizeMul:.55, opacityMul:.45},
  {preset:'petal', seed:51, count:160, area:{min:[-10,1.5,-12],max:[22,6.5,14]}},
]);
scene.add(particles.group); // IBL 捕获之后加, 防粒子进环境贴图
particles.setDepthTexture(post.depthTexture, camera, innerWidth, innerHeight, renderer.getPixelRatio());
// 帧循环: particles.update(t) 与草/相机共用同一时间源
```
失败模式: 点精灵无速度拉伸(雨丝/拖尾做不了); additive 密集叠加过亮; 无地面堆积/碰撞;
area 出生盒与 drift 不匹配时粒子漂出画面后整段生命周期不可见(drift×life 须 < 盒尺寸量级)。
