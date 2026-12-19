# lod-system @approx

> 参考实现（可移植）：理论/成本表见 spec/perf-tiers.md，本文件只留
> Three.js 用法与验证记录。纯函数核单测 69/69
> （tests/lod-system.test.mjs），本件不 import THREE，鸭子类型操作
> Object3D，移植其他引擎时保留纯核、换场景遍历即可。

## 机制

- **屏占比判据** `screenShare({radius, distance, fovYDeg,
  viewportHeight, viewportWidth})`：包围球投影直径
  `diameterFrac = radius/(distance·tan(fovY/2))`（physical），
  另出 diameterPx 与面积占比 shareArea（封顶 1）。距离翻倍占比
  减半，与 detail/engine-kernels `screenSpaceErrorPx` 同源。
- **分档** `tierForShare(frac)`：high ≥0.18 / medium ≥0.05 /
  low ≥0.012 / 以下 culled（tuned，perf-tiers.md §5）。
- **距离上限闸** `tierCapForDistance(distance, bands)`：只压粗
  不抬升，防远处巨物占高档预算；`selectTier` = 占比档与距离闸
  取更粗者。纯距离分档是反模式（远山误降、近碎件误升）。
- **迟滞防抖** `updateTier(prevTier, frac, {hysteresis=0.15})`：
  升档须越阈值×1.15、降档须跌破阈值×0.85，带内保持；大跳变
  （传送/切镜头）一次到位，部分升档只升到满足上边条件的最细档。
  单测锁：阈值附近 50 帧往返抖动零切换，无迟滞负对照会切。
- **预算估算** `lodBudgetPlan(items)`：逐件分档后按三角保留比
  high 1 / medium 0.45 / low 0.18 / culled 0（tuned）估总量，
  culled 件 draw 记 0，与 declare 预算档对账。
- **场景降级** `applySceneTier(root, camera, 'high'|'medium'|'low')`：
  按 SCENE_TIER_PRESETS 原地改 visible/castShadow/影图尺寸并返回
  审计（逐档计数、隐藏数、关影数、透明层隐藏数）。medium：
  阈值×1.6、占比 <0.04 不投影、<0.008 隐藏、无光照透明叠加层保留 ≤4、
  影图 1024；low：阈值×2.8、<0.10 不投影、<0.02 隐藏、透明
  ≤2、粒子层隐藏、影图 512；high 为 bypass 不改场景（对照基线）。
  `keepVisible(obj)` 豁免 hero 隐藏；`prevTiers` Map 传入时逐帧
  迟滞更新。已 invisible 物件不复活。档位戳记 `obj.userData.wfLod`。

## 用法

```js
import { applySceneTier, lodBudgetPlan } from
  '.../adapters/threejs/systems/lod-system.js';
// 静帧/首帧: 按 declare 档位降级后渲染, 审计进交付报告
const audit = applySceneTier(scene, camera, 'medium',
  { viewportHeight: 600, viewportWidth: 960,
    keepVisible: o => o.userData.hero === true });
renderer.render(scene, camera);
const stats = { tier: 'mobile-mid', tris: renderer.info.render.triangles,
  drawCalls: renderer.info.render.calls };
// 交互逐帧: 传 prevTiers 走迟滞, 防阈值附近 popping
const prevTiers = new Map();
// 每帧: applySceneTier(scene, camera, tier, { prevTiers, ... });
```

注意：隐藏逐 mesh 判定、组节点不隐藏（防整组误杀）；半径取
包围球与包围盒半对角较小者（部件几何烘焙偏移时包围球虚高到
整栋尺度，building 窗件实证球半径 5–7m vs 盒 <1m）；占比仍是
上界代理，细长/镂空物件会高估档位（宁可多留不可误杀主体）；
影图尺寸改动会 dispose 旧影图，逐帧调用时只在切档时传
shadowMapSize 预设、不要每帧重设。

## 验证

- 纯核 69/69：投影公式真值（fov90 frac=r/d）、单调不变量、
  分档边界含下限、距离闸压粗、迟滞零切换+负对照、大跳变、
  预算估算、假 Object3D 场景降级（隐藏/关影/透明上限/粒子/
  影图 512/high bypass/keepVisible）、异常输入全抛错。
- 场景实测：AB5 B 版光照修复版湖泊/古镇三档同渲染量测，
  图与数值在包外研究目录
  astra-theory-kb/validation/perf-tiers-20261217/（report.md
  画质-成本数据）；SwiftShader 非真 GPU，帧时间 UNVERIFIED，
  MAGE 真机 UNVERIFIED。
- 失败模式：阈值带未按题材标定（tuned 起始带）；透明上限只管
  MeshBasicMaterial 叠加层，shader/物理透明表面（水面/玻璃）
  不运行时隐藏（量测实证曾误砍湖面，已回归锁定）；按材质合并
  的细节层（building 20 mesh/栋、每层跨整栋）逐 mesh LOD 切
  不动，须资产构建期三档参数（perf-tiers §4/§7）；粒子整层隐藏在
  low 档改变氛围（declare 须声明损失）。
