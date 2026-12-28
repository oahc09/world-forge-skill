# branch-curve @approx

> 参考实现（可移植）：对象拆解流程见 spec/object-analysis.md，
> 本文件只留 Three.js 用法与验证记录。
来源：2026-12-17 从 detail/jellyfish 专项提炼（ribbon 触须合并
几何+aPhase shader 摆动+frill 褶边、canal 放射管读法）。数值
estimated+tuned，跨题未标定。
精确度：@approx 图结构与 Murray 标度解析精确，形态参数待标定。

## API 分工
| 类 | 入口 | 题材 |
|---|---|---|
| 分支网络生成 | `branchNetwork`（段表图）→ `branchGeometry`（合并锥管）+ `branchAudit` | 叶脉/血管/珊瑚/树枝/闪电 |
| 柔性曲线系统 | `flexibleCurvePoint(s)` → `curveTubeGeometry`（管）/ `ribbonStrandsGeometry`+`strandMaterial`（带） | 毛发束/藤蔓/丝带/触须/海草 |

起始档范围公式：`branchStart({span,depth,triBudget})`（段数上界由
三角预算反推）、`curveStart({span})`（绝对量随 span 缩放）。

## 机制
1. **分支图是事实源**：`branchNetwork` 返回段表
   `{id,parent,depth,a,b,r0,r1,tip}`+tips+bounds+stats，几何只是
   投影；超 maxSegments 截断并在 stats.truncated 声明，不静默丢段。
2. **Murray 定律**：子半径 r·f^(1/3) 与 r·(1−f)^(1/3)，守
   r³=r1³+r2³（血管/叶脉最小功耗标度）；段内收分 0.92 因子在
   branchAudit 残差口径中声明。asymmetry 使主枝更直更长、侧枝
   更斜；planar 锁 XY 平面（叶脉）；tropism 逐层弯向（下垂/趋光）。
3. **平行移动标架**：沿折线传播法向（最小扭转），避免 Frenet 标架
   在直段/拐点翻转；管与带共用。
4. **柔性曲线**：curl 二次弯+wave 沿程波+sway 时变摆动乘 s²
   （根不动，提炼自触须 shader）；带几何多 strand 合并 1 drawcall，
   `aPhase` 属性驱动 strandMaterial 摆动，frill 宽度波纹，边缘
   alpha 收分（颜色参数化，不再写死水母粉紫）。

曲线的 `field` 与 `stiffness` 接入 systems/motion-system 的 `flexBend`（规格 §5）。
例如水平天线 `{ dir:[1,0,0], field:[0,-0.1,0], stiffness:2, curl:0, waveAmp:0, swayAmp:0 }`
的尖端下偏 0.05。动态外场需按帧采样后重算曲线。带状几何在构建时采样，
`strandMaterial` 另有独立摆动，只需外场时将材质的 `swayAmp` 也设为 0。

## 复用标注（不重复造）
- 种子 RNG：forms/kit `rng`（直接 import）。
- 单条曲线放样（变椭圆截面/封口）：forms/kit `loft`；本件管截面
  为圆、面向多段合并。
- 毛发流场/成簇/双高光：systems/tissue-system；本件只给束几何。
- 植被散布/密度梯度：systems/vegetation-system；本件只给单株图。
- 水母专项组合（伞+器官+触须）：detail/jellyfish 保留，不回退。

## 用法
```js
import { branchNetwork, branchGeometry, branchAudit,
  ribbonStrandsGeometry, strandMaterial } from '.../systems/branch-curve.js';
const veins = branchNetwork({ seed: 3, planar: true, depth: 6,
  length: 0.5, rootRadius: 0.008, spreadDeg: 38 });
const veinMesh = new THREE.Mesh(branchGeometry(THREE, veins),
  new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
console.log(branchAudit(veins)); // Murray 残差/总长/尖根半径
const strands = Array.from({ length: 40 }, (_, i) => ({
  origin: [Math.cos(i) * 0.3, 0, Math.sin(i) * 0.3], dir: [0, -1, 0],
  length: 1.4, width: 0.05, phase: i * 2.4, frill: 0.4 }));
const ribbons = new THREE.Mesh(ribbonStrandsGeometry(THREE, strands),
  strandMaterial(THREE, timeU, { top: 0xd8f3dc, bot: 0x40916c }));
```

失败模式：depth 过大段数指数爆炸（先查 branchStart 预算）；spread
过大读作爆炸星芒、过小读作扫帚；planar 叶脉贴膜面时须与薄膜
曲面同参数化否则悬空/穿插；带几何无厚度掠射消失（hero 件改管）；
分支自交不处理（珊瑚密丛须靠 spread/密度控制）。诚实边界：无
生长模拟（静态图）、无碰撞避让、半径标度为 Murray 近似非实测；
真实 GPU 帧时间与跨题视觉效果 UNVERIFIED。

## 验证记录（2026-12-28）
单测 tests/organic-generators.test.mjs 24/24（含本件 9 项：预算公式、
Murray 三次方守恒、网络确定性/planar 锁平面/截断声明/审计残差、
几何计数、标架正交归一与直段连续、曲线根固定/尖摆动、海草与天线横向响应、带合并
计数）。无独立评审、无实渲截图，视觉效果待新题复现。
