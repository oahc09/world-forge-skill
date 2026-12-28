# morphology @approx PARTIAL

> 参考实现（可移植）：结构生成规格见 spec/structure-generation.md，
> 本文件只留 Three.js 用法与验证记录。
来源：2026-12-18 外部分析「解析基元系统偏差」落地（任务线 A）：
morphology 三级层级+五类 relationships+非均匀剂量+删结构，
水母为规格示例、花为跨题验证题。数值 tuned 未跨题标定，
效果增益 UNVERIFIED（spec/evidence-ledger.md §11）。
精确度：@approx 关系约束解析精确（附着偏移 0/相位残差 0），
剂量带与形态参数待标定。

## API
| 入口 | 用途 |
|---|---|
| `buildMorphology({seed,groups,variation,flow,prune,separation,thicknessRatioMax,budget})` | 层级节点计划（骨架/锚点/相位为事实源）；groups 父组在前，缺父报错 |
| `morphologyAudit(plan)` | 五关系量（attachmentErrorMax/thicknessRatioMax/tangentAngleMaxDeg/separationViolations/flowPhaseResidualMax）+逐组 CV 达成值+层级计数+删除账 |
| `morphologyStart({span})` | 起始档剂量（spacing .32/width .28/length .22/curvature .4、删 tertiary 18%） |
| `uniformBaseline(opts)` | 规则解析基元版（CV 全零/不删/无流场），before/bypass 对照 |
| `sampleWeights(count,cv,rand)` / `cvOf(xs)` | 对数正态非均匀权重（均值 1）/变异系数 |
| `spinePoint/spineTangent/thicknessAt(node,t)` | 骨架采样（附着/连续性复算） |
| `morphologyGeometry(THREE,plan,{cup})` | 参考投影：骨架 ribbon 合并单几何+顶点色 |

组字段：`{id,level,parent,count/perParent,layout:'ring'|'along',
radius,y,attachT（along 为 [t0,t1]）,tilt,sideOffset,length,
width,thickness,curl,tangentBlend,phase,variationScale,color}`。

## 机制
1. **三级层级**：primary/secondary/tertiary 按组织角色
   （删掉身份还在不在）分级，子组锚点=父骨架 attachT
   采样点，偏移解析为 0。
2. **五关系**：attachment（锚点精确）；thickness_continuity
   （子根厚≤父附着厚×0.9 起始档）；curvature_continuity
   （along 件与父切向混合；环布局件仰角插值绕父轴对称，
   直接与父切向混合会全体偏向父倾斜侧，实证 87.5°→
   修正后 ≤58.2°，见 spec §2.3）；spatial_separation
   （角间隙下限由件宽/有效半径导出，保序松弛、总和
   守恒 2π，不可行留违规给 audit）；shared_flow
   （phase=dot(anchor,flowDir)×freq+组相位，位移 s²
   权重根不动）。
3. **非均匀剂量**：每自由度目标 CV，对数正态采样；
   角距权重与宽度权重几何混合（宽件占大角距，相关
   非均匀）；每组独立种子流（增删一组不移动其他组）；
   CV=0 退化为规则解析基元版。达成 CV 由 audit 报数，
   小样本偏离目标不冒充达标。
4. **删结构**：默认只删 tertiary，salience（宽×长相对
   同组中位）或 random 模式，后代随删，删除账进
   plan.pruned/audit，不静默删。

## 复用标注（不重复造）
- 与 `detail/assembly-frames` 共用三级件数预算 `levelBudget`。
  可选 `budget: { tertiary: 30 }` 按删结构后的存活件计数，
  `morphologyAudit(plan).overBudget` 只列超出的级和件数。
  审计按当前父骨架采样点分别复测子锚点和子骨架起点，取最大偏差。
  依赖局部轴旋转和刚性锚点的部件见 [刚性装配](../../../spec/structure-generation.md#刚性装配与逐帧审计)。
- 种子 RNG：forms/kit `rng`（直接 import）。
- 薄膜/褶皱/周期形变正式离散化：systems/organic-surface；
  本件 ribbon 只是结构关参考投影。
- 分支网络/Murray/柔性曲线：systems/branch-curve；
  毛束流场：systems/tissue-system；散布删株：
  systems/vegetation-system+geology-assets 删株账。
- 水母专项组合：detail/jellyfish 保留作范例。

## 用法
```js
import { buildMorphology, morphologyAudit, morphologyStart,
  morphologyGeometry } from '.../systems/morphology.js';
const plan = buildMorphology({ seed: 7, ...morphologyStart({ span: 1.7 }),
  groups: [
    { id: 'receptacle', level: 'primary', count: 1, length: 0.18,
      width: 0.22, thickness: 0.16, tilt: 1.2, curl: 0.05 },
    { id: 'petals', level: 'primary', parent: 'receptacle', count: 8,
      attachT: 0.95, tilt: 0.18, length: 0.85, width: 0.38,
      thickness: 0.03, curl: 1.15, tangentBlend: 0.85,
      variationScale: 0.8, color: [0.92, 0.45, 0.6] },
    // secondary 萼片/雄蕊、tertiary 瓣缘褶/花药同构续写
  ] });
console.log(morphologyAudit(plan)); // 五关系量+CV+删除账
const mesh = new THREE.Mesh(morphologyGeometry(THREE, plan),
  new THREE.MeshStandardMaterial({ vertexColors: true,
    roughness: 0.65, side: THREE.DoubleSide }));
```

## 验证记录
- 单测 tests/morphology.test.mjs 全过（运行得数）：同种子
  确定性、CV 达成带、分离零违规、流场残差 0、删结构账、
  baseline CV 全零负对照、缺父报错。
- 跨题实渲（花，before 规则解析/after 结构生成同机位，
  CPU 软件光栅，真实 GPU UNVERIFIED）：validation/
  morphology-20261218/cross（未随包），量测与亲眼结论
  见 spec/evidence-ledger.md §11。未独立盲评，PARTIAL。
