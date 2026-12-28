# motion-system @approx

> 参考实现（可移植）：理论/参数见 spec/motion-system.md，本文件只留用法与验证记录。
来源: 2026-12-17 P2 动态表现补齐（AB5 b/5-wallpaper 静态代表帧实证缺口:
指针视差一次性偏移/涟漪冻结圆环/萤火定格,交互仅注释声明）;
单测 tests/motion-system.test.mjs 71/71,独立评审待定。

## 机制（纯函数核,零依赖,THREE 由调用方注入场景侧）
- **循环相位**: loopPhase/quantizeCycles（频率量化为整数周期）/loopSin;
  periodicNoise1/periodicFbm1 格点哈希按周期取模,先折回周期内,
  浮点下周期性近逐位成立（单测 exact）。
- **缓动**: EASING 七种（与 detail/motion-beat 五种同源+ easeIn/easeOutBack）,
  cubicBezier CSS 口径求值。缓动管编排,物理响应用弹簧,不混。
- **弹簧-阻尼**: springStep 半隐式+自动子步（步长≤1/(8ω)）,
  springAudit 报过冲/settle; damp 指数阻尼帧率无关（单测一步=多步逐位）。
  pressScale 按压回弹解析式。
- **自然运动**: sway（loopT 时整数周期量化）/instancePhase/instanceFreq
  去同步/lagged 次级滞后。
- **单端弯曲**：`flexBend(s,load,stiffness)` 供 windBend 和 branch-curve 共用，参数见 spec/motion-system.md §5。
- **共享风场**: windField(x,z,t) 一份声明,草 windBend∝gust²h²、
  粒子 particleWindVelocity 耦合×龄包络、gustModulation 亮度调制封顶;
  loopT>0 时风场本身无缝循环（单测周期 exact）。
- **景深视差**: parallaxFactor(d)=clamp(d_focus/d−1,−1,max) 焦点零位移、
  近层大、远层反向封顶;parallaxOffset;coc01 与 post DOF 三数同口径。
- **镜头**: cameraDrift Lissajous 整数周期/handheldShake 周期噪声/
  cameraPathAt Catmull-Rom（与 helpers/camera-table 分工:彼为 smoothstep
  机位表,此为路径+弧长 pathArcLengths）。
- **触摸**: rippleAmplitude 波前高斯环带×exp 衰减/rippleField 多事件叠加。
- **帧序列指标**: frameSequenceStats（帧间差/接缝比,分母用接缝前一步
  局部帧差——中位口径正弦无缝误判 1.63 实测后修正）/flickerIndex/
  motionSmoothness（jerk 比,匀速圆周≈2π/N 单测锚定）/seamVelocityJump。

## 用法
```js
const M = await import(A + 'motion-system.js');
const T = 8; // 循环周期,全场共用一个相位源
function renderAt(t){
  const drift = M.cameraDrift(t, T, {ampX:.5, ampY:.2});
  camera.position.set(base.x+drift.x, base.y+drift.y, base.z);
  const wind = M.windField(0,0,t,{loopT:T});
  pine.rotation.z = M.sway(t,{amp:.012,freq:.5,loopT:T,phase:M.instancePhase(7,i)});
  // 粒子/草/水面读同一 wind;触摸事件表驱动 rippleField
}
```

## 验证记录
- validation/motion-20261217/（动态壁纸帧序列:25 帧/周期+接缝帧+
  非整数周期负对照,strip+report.md 量测接缝比/帧间差/闪烁/jerk）。
- 失败模式:非整数周期量混入循环必跳（负对照实证）;事件型量
  （涟漪）须调度进循环且接缝前衰减或声明排除;时域 AA 会掩盖
  接缝,验收帧关 TAA 或双报（spec §8）。
- hash 修复(2026-12-17):hash1 有符号 `>>` 清最高位使输出恒 <0.5,逐实例相位只占半圈 [0,π)、频率微扰恒 ≤ 基频、windField gust 均值 .26;改无符号 `>>>`+`Math.imul` 后相位均值 ≈π 全圈覆盖、频率因子均值 1.00 双侧、gust 均值 .54。**同种子相位/噪声形态会变**,旧标定不可直接对照;分布锁在 tests/motion-system.test.mjs。


## 固定步通道

`createMotionSampler(channels, loadAt, {hz:120,maxSteps:120000})` 返回按绝对秒查询的函数。每项以唯一 id 标识，可传 mass、damping、stiffness、rest、position、velocity、min、max。每步开始调用 loadAt(t)，须按 id 返回有限载荷，静止通道显式给 0。结果含 tick、time 和 channels[id] 的 position、velocity。向后查询从初态重算，单次超步数上限报错。示例见 examples/field-study/model.js。
