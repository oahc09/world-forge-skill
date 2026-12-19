# scene-merge @approx

> 参考实现（可移植）：理论/预算档见 spec/perf-tiers.md §3/§7、
> 提交账见 spec/engine-architecture.md，本文件只留 Three.js 用法与
> 验证记录。单测 46/46（tests/scene-merge.test.mjs，fake THREE），
> 本件不 import THREE，宿主注入；移植其他引擎时保留签名/分桶逻辑，
> 换几何拼接与顶点色 API。单档资产声明：无三档参数，合并本身与
> 预算档无关——它是把已分档场景的 draw 账压进档的冻结步，
> mobile-low/mid/desktop 均适用（下表实测）。

## 机制

- `mergeStaticScene(THREE, root, opts)`（别名 `mergeSceneByMaterial`）：
  遍历 root 可见子树，静态 mesh 按「材质签名 + castShadow +
  receiveShadow + renderOrder + layers.mask + 属性集（+ keyFn）」
  分桶，每桶烘成 1 个 mesh 挂 root 直属（世界变换相对 root 烘入
  几何），源 mesh 摘除但不 dispose。返回 `{merged, audit, restore}`。
- 材质签名 `materialSignature(mat, {mode})`：type + 全部自有属性
  序列化（排除 uuid/name/version），roughness/metalness/emissive+
  强度/贴图身份/side/transparent/opacity/blending/depth/stencil/
  alphaTest/flatShading/fog/userData/defines/clippingPlanes 全进
  签名，任一不同即分桶。含函数值（onBeforeCompile 等）返回 null
  整件跳过——不可核验的语义不合并。
- `mode:'bake'`（默认）：diffuse 色烘进顶点色（材质 color 线性分量
  直乘，原顶点色相乘保留），克隆材质 color 置白 + vertexColors。
  颜色不同、其余全同可同桶——跨栋墙色/瓦色/街面色靠这条进一桶。
  贴图不同永不同桶（程序纹理不同种子/repeat 各自成桶或单例），
  emissive 不同分桶（亮窗不被烘进 diffuse 冒充）。白名单材质
  Standard/Physical/Basic/Lambert/Phong/Toon/Matcap，其余跳过。
- `mode:'exact'`：签名含 color 逐项全等才合并，零烘焙。
- 负行列式（镜像缩放）烘入时翻转三角形绕序；three
  `applyMatrix4` 不翻绕序、渲染器靠 matrixWorld 行列式翻
  frontFace，烘焙后须自理（单测锁）。
- 单材质 geometry.groups（BoxGeometry 六面组）照常合并：渲染器
  只在材质数组时逐组提交，单材质忽略 groups，丢组无语义损失。
  多材质整件跳过。
- 安全跳过逐件审计（`audit.skippedByReason`）：不可见子树、
  InstancedMesh（实例色/矩阵不展开）、Skinned/Batched、
  ShaderMaterial、透明（默认；`transparent:true` opt-in 并在
  `audit.warnings` 声明逐物排序变逐桶排序）、customDepth/
  DistanceMaterial、morph、drawRange、交错属性、渲染回调、
  `userData.noMerge/wfDynamic/wfPickable`、`filter` 否决。
  单例桶（`minBucketSize` 默认 2）不动场景。
- `restore()` 可逆：摘合并件并 dispose 其几何/克隆材质，源 mesh
  按原父节点+原序位放回；二次调用返回 false。构建全成后才动
  场景图，构建抛错不留半成品。
- audit 报账：scanned/mergedSource/mergedMeshes/单例/跳过原因/
  合并三角与顶点前后（恒等）/estMainDrawSaving/estShadowDrawSaving
  （估算口径：源数−桶数，影图按 cast 桶；renderer.info 为准）。

## 用法

```js
import { applySceneTier } from
  '.../adapters/threejs/systems/lod-system.js';
import { mergeStaticScene } from
  '.../adapters/threejs/systems/scene-merge.js';
// 顺序纪律:先分档决策(隐藏小件/关影/透明上限)再合并冻结——
// 合并后包围体是整桶尺度,逐 mesh LOD 判据失效。
applySceneTier(scene, camera, 'low', { viewportHeight: 600 });
const { audit, restore } = mergeStaticScene(THREE, scene, {
  // mode: 'bake' 默认;transparent: false 默认(光晕池等留原样);
  // filter: m => !m.userData.hero,       // 动态/hero 件排除
  // keyFn: m => cellOf(m),              // 空间格分桶换剔除粒度
});
renderer.render(scene, camera);
const stats = { tier: 'mobile-low',
  tris: renderer.info.render.triangles,
  drawCalls: renderer.info.render.calls };
```

注意：静态冻结——合并后源物件位移/显隐/材质动画失效，动态件
必须排除；视锥剔除与拾取粒度粗化到桶包围体（跨场景桶≈恒提交，
keyFn 按空间格分桶可换回剔除，代价桶数回升，declare 写取舍）；
合并几何保留索引（无索引源合成顺序索引），顶点数不变、索引
内存按桶内总三角计；透明 opt-in 后重叠透明面排序可能变化。

## 验证

- 单测 46/46：签名分桶（色/roughness/emissive/贴图/userData/
  函数 null）、bake 顶点色线性恒等+原顶点色相乘、cast/renderOrder/
  layers/属性集/keyFn 分桶、跳过审计九类、透明 opt-in+警告、
  镜像绕序翻转、嵌套+root 变换相对烘焙、restore 序位逐位还原+
  dispose+幂等、exact 模式、单材质 groups、参数校验。
- 古镇实渲（measured 2026-12-17，包外
  astra-theory-kb/validation/town-merge-20261217/：town-detail.html
  逐字 + merge 开关，960×600 SwiftShader，renderer.info 全 pass
  含影图，applySceneTier 后合并）：

  | 档 | 合并前 tri/draw | 合并后 tri/draw | perf 门 |
  |---|---|---|---|
  | low | 69230 / 217 | 69310 / **36** | mobile-low OVER→**OK**（draw 顶 36%） |
  | medium | 167474 / 279 | 167594 / **46** | mobile-mid **OK**（31%） |
  | high | 295494 / 318 | 295638 / **59** | desktop **OK**（20%） |

  low 明细：可见 mesh 219→36（195 源并成 12 桶，21 单例不动：
  逐栋不同贴图的石基/木墙面等；跳过 skybox shader 1、透明光晕
  池 2、tier 隐藏 13）；合并三角 64566 前后恒等，全帧三角
  +80（0.12%）来自影图剔除粒度粗化——桶包围体进影相机后多
  提交的 caster 三角，declare 时按此口径预估。画面同机位配对：
  MAD 0.021/255、变化像素 0.17%（>8 灰阶 0.08%，共面件绘制
  序变化的 z 竞争像素），亲眼对照无可辨差异；restore 后帧与
  合并前逐像素相同（MAD 0）、draw 回 217。独立盲评二选一未做
  （盲对文件留验证目录待父级/用户判），不冒充。
- 诚实边界：SwiftShader 非真 GPU，draw/tri 是提交账实测、
  帧时间 UNVERIFIED；合并省提交不省片元/顶点处理，TBDR 上
  收益须真机量；跨场景大桶在相机只看局部时反而多提交三角，
  大场景用 keyFn 分格并复测。
