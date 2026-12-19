# swash-system @approx PARTIAL

> 参考实现（可移植）：理论/参数见 spec/swash-system.md，本文件只留 Three.js 用法与验证记录。
来源: 2026-12-18 吸收轮，机制提炼自 Zicore/swash（MIT）公开原理，原创重写（CPU 交错网格浅水/沙耦合/泡沫输运本包实现，参数文献量级+本包标定）；单测 tests/swash-system.test.mjs
精确度: @approx PARTIAL 机制成立（面水深干湿/前向后向/Culmann 壁高/MPM/体积工具），单测 23/23、实渲对照已做（validation/swash-20261218，未随包），未独立盲评 PARTIAL 不摘

## 分工（去重）
- 本件：近岸冲流——bore/run-up/backwash、干湿岸线、泡沫输运、湿沙痕、沙滑塌/侵蚀/挖倒工具。
- systems/ocean-system：开阔海面 FFT 谱（远海视觉，不求解）。
- systems/water-system：池塘解析水面（泡沫解析掩码，无输运历史）。

## 机制
- **求解** createSwashSim：C 网格 (h,u,v,bed)，面水深（sill 门槛+上游水面）统一干湿，前向-后向两趟，通量加权迎风平流+calm 散度粘性+Manning 半隐式摩擦+速度帽；CFL 子步封顶 20 慢动作不爆炸。
- **驱动**：海侧松弛带（只在真海区）向解析双涌浪 swellAt 松弛，cnoidal 二阶谐波窄峰；gain=0 关驱动（静水/封闭域审计）。
- **泡沫**：半拉格朗日输运+破碎/舌尖诊断源+τ5.5s 衰减。
- **沙**：湿度（保留曲线诊断+覆盖饱和）/压实/毛细桥非单调强度，Culmann 壁高临界坡成对滑塌，MPM 床载 Exner+自愈（故意非守恒声明），渗流吸入加速退水。
- **工具** tool('dig'|'pour'|'press',x,z,r,volume)：形面填充二分保体积 ±1%。

## 用法
```js
import { createSwashSim, makeSwashBeach } from '.../systems/swash-system.js';
const sim = createSwashSim({ nx: 160, nz: 160, dx: 0.18, sea: { hs: 0.42, period: 7.7 } });
const beach = makeSwashBeach(THREE, sim);
scene.add(beach.sand, beach.water);
// 预热:涌浪增益爬升+泡沫建立(固定步,确定性)
for (let i = 0; i < 60 * 12; i++) sim.step(1 / 60);
beach.update();
// 每帧 sim.step(dt); beach.update(); stats: volume/wetFrac/foamFrac/maxRunupZ
```
三档：96²（dx 0.3，预览）/160²（默认）/256²（dx 0.11，CPU 每帧数子步、只作离线/短时）。降级顺序：网格→关泡沫源诊断→静态沙（sandStep 跳过）；不降面水深/前向后向/CFL（身份项）。

失败模式: gain 过大 rim 内提前破碎（先降 sharpen 再动 hs）；dx 过粗舌尖阶梯（降 dx 不加泡沫掩盖）；湿堆不立壁先查 moisture 是否被覆盖饱和冲到 1（饱和塌陷是物理不是 bug）；自愈关掉后滩面被 MPM 长期挖穿。
诚实边界: CPU 参考非 GPU 实时大网格；无前锋面重建/detail 细部/transit 账本/石周冲刷/rills；泡沫密度场顶点色非 lace 气泡光学；真机帧时间 UNVERIFIED（SwiftShader）。
