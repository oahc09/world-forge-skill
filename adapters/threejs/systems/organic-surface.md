# organic-surface @approx

> 参考实现（可移植）：对象拆解流程见 spec/object-analysis.md，
> 本文件只留 Three.js 用法与验证记录。
来源：2026-12-17 从 detail/jellyfish 专项提炼（abyss-limit 单题
tuned，跨题未标定）。伞体参数曲面+裙边 scallop+canal 近极点淡出+
脉动反相形变，通用化为三类 API，数值 estimated+tuned。
精确度：@approx 参数曲面解析式精确，参数区间待 held-out 标定。

## API 分工
| 类 | 入口 | 题材 |
|---|---|---|
| 有机薄膜曲面 | `membranePoint/Geometry/Material`、`MEMBRANE_PRESETS`（petal/cloth/wing） | 花瓣/布料/翅膀/叶面/鳍 |
| 扭转褶皱曲面 | `rufflePoint/Geometry`（mode annulus/strip） | 花边/裙摆/海藻/飘带褶边 |
| 周期有机形变 | `deformState/periodicDeform`（CPU）+ `PERIODIC_DEFORM_GLSL/deformUniforms`（GPU） | 生物呼吸/植物摆动/软体脉动 |

起始档一律范围公式：`membraneStart({span})`、`ruffleStart({span,mode})`、
`deformStart({span})` 返回区间，绝对量随 span 线性缩放、分段按波长
反推，不定死单值。预设只给区间中点作起点。

## 机制
1. **薄膜**：(u,v) 参数网格，宽度剖面 sin 幂曲线（根/尖收窄、峰位
   可调，cloth 时幂小近矩形）；cup 横向抛物弯、arch 纵向拱、midrib
   中脉脊（高斯衰减）、edgeWave 边缘波纹乘 |u|³·v³（根部不动，
   提炼自伞裙 scallop）；twist 沿 v 线性扭转。几何带 `aFlex=v²`
   形变权重。材质 Fresnel 边缘光+纵向脉纹，脉纹乘
   smoothstep 近根淡出（提炼自 canal 防极点 pinwheel 汇聚）。
2. **褶皱**：annulus 环带半径随 v 外扩（flare），褶皱波幅随 v 增长
   （附着边平、自由边浪）；strip 长带截面绕带轴扭转（twistTurns）。
   约束 segU ≥ 6·foldCount 防混叠（采样命中波节时波纹假消失，
   单测实证）。
3. **周期形变**：径向胀/轴向缩反相（提炼自伞体脉动），行波沿 y
   传播，权重 flex（根 0 尖 1）；整周期严格闭合
   state(t)=state(t+period)，CPU 与 GLSL 同公式。

## 复用标注（不重复造）
- 羽片瓦叠布局：detail/feather-layer（本件只做单片薄膜）。
- 实体融合形体：forms/sdf-form；薄膜不做体积融合。
- 玉石/树脂实体透射：systems/thickness-volume；本件材质是
  半透明薄膜档（Fresnel alpha），禁冒充真透射。
- 循环相位/缓动：systems/motion-system；本件只管形变场本身。

## 用法
```js
import { membraneGeometry, membraneMaterial, membraneStart,
  ruffleGeometry, deformUniforms } from '.../systems/organic-surface.js';
const start = membraneStart({ span: 0.3 });
const petal = new THREE.Mesh(
  membraneGeometry(THREE, { preset: 'petal', span: 0.3, segU: 40, segV: 28 }),
  membraneMaterial(THREE, timeU, { base: 0xf2b8c6, opacity: 0.95 }));
const skirt = new THREE.Mesh(
  ruffleGeometry(THREE, { mode: 'annulus', radius: 0.4, width: 0.3,
    foldCount: 24, segU: 144 }),
  membraneMaterial(THREE, timeU, { opacity: 1 }));
```

失败模式：segU 不足 foldCount 六倍→褶皱混叠/假平；edgeWaveAmp 过大
→边缘锯齿读作破损；脉纹不淡出→根部 pinwheel 汇聚；形变 flex 全 1
→根部脱离附着点；DoubleSide 半透明自排序穿插（薄膜叠层须统一
renderOrder 或改不透明）。诚实边界：无布料物理（无碰撞/自交处理）、
无真实厚度（厚度场见 thickness-volume）、法线由网格差分近似；
真实 GPU 帧时间与跨题视觉效果 UNVERIFIED。

## 验证记录（2026-12-17）
单测 tests/organic-generators.test.mjs 22/22（含本件 7 项：起始档
缩放、宽度剖面根尖收分与 cloth 负对照、波纹根不动+零幅负对照、
几何计数/aFlex、褶皱附着边恒定/自由边起伏、strip 扭转、形变周期
闭合/反相/根不动）。无独立评审、无实渲截图，视觉效果待新题复现。
