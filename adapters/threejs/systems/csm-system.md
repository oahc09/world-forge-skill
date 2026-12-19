# csm-system @approx

> 参考实现（可移植）：理论/验收见 spec/graphics-foundations.md §5，本文件只留 Three.js 用法与验证记录。
来源: GAMES202 深学下一杠杆①（2026-12-17 落地）。纯函数核单测 58/58
（tests/csm-system.test.mjs），THREE 与 three/addons CSM 类由调用方注入。

## 分工与 PCSS 组合结论：二选一，不叠加
CSM 管覆盖与 texel 世界尺寸分配，PCSS（shadow-system）管滤波半影。
当前**不能组合**，三条实查理由：①addon `setupMaterial` 直接覆写
`material.onBeforeCompile` 不串联，顺序错 PCSS 注入被吞；②PCSS uniform
只有一份标定（texelWorld/depthRange），各级联 texel 差数倍且 `getShadow`
签名不带级联索引，半影半径必然逐级错标定；③`getShadow` 签名随 three
版本漂移（r186 多 `shadowIntensity`），PCSS 旧签名定义在新版调用点不匹配。
故：小场景单紧框用 PCSS；大场景用 CSM + PCF（`shadow.radius=2` texel，
非 PCSS 倍率语义）。逐级 PCSS 需改 CSMShader 传级联索引，后续项。

## 机制
- **分割** `cascadeSplits`：practical scheme `C=λ·C_log+(1-λ)·C_uniform`
  （λ 默认 0.8，1–4 级），单调覆盖 [near,far]；经 addon custom 回调注入
  （构造器内即调 updateFrustums，须先 practical 构造再切 custom，r186 实测）。
- **稳定拟合** `sliceLightFit`：半径=切片角点最大两两距离/2，与相机
  位置/朝向无关，extent 不随转头缩放（防缩放游泳）；extent 含 padMeters
  （默认 0.5m）覆盖 fade 混合带与 snapping 位移。
- **texel snapping**：光空间 AABB 中心 x/y 量化到 texel 整数倍，影图网格
  世界锚定；相机微移 <1 texel 时影相机不动（纯核+审计中心序列验证）。
- **逐级标定**：bias/normalBias 按本级 texel 复用 `shadowCalibration` 口径。
- **启用判定** `shouldEnableCSM`：场景半径 >60m 或单图 texel >2cm 靶才启用，
  否则单紧框不回归。`cascadeAudit` 出每级 extent/texel 审计表。
- **fade**：addon 级联边界混合（`setFade` bypass）；混合带内邻级覆盖靠 pad。

## 用法
```js
import { CSM } from 'three/addons/csm/CSM.js';
import { makeCSM, shouldEnableCSM } from '.../adapters/threejs/systems/csm-system.js';
if (shouldEnableCSM({ sceneRadius: 100 }).enabled) {
  const csm = makeCSM(THREE, CSM, { scene, camera,
    lightDirection: [0.85, -1, -0.25], cascades: 3, mapSize: 2048,
    lambda: 0.8, maxFar: 160 });
  csm.setupSceneMaterials(); // 须在其他 onBeforeCompile 注入之前
  // 每帧: csm.update(); renderer.render(scene, camera);
  // bypass: csm.setSnapping(false) / csm.setFade(false); 审计 csm.audit()
}
```
`lightDirection` 是光传播方向（指向场景）。材质须 standard/physical；
renderer.shadowMap.type 用 PCFShadowMap。

## 验证（SwiftShader 512²，100m 街景：近栅栏+中建筑+远塔，图 包外研究目录 astra-theory-kb/validation/worldforge-systems/csm-*.png）
- **texel**：分割 0.5/13.47/40.08/160m，每级 2048² texel =
  **1.02 / 2.93 / 11.55 cm**，近级 ≤2cm 靶达成；单张同分辨率覆盖半径 60m
  texel 5.86cm，同总 texel 数（3547²）单图 3.38cm，均超靶。
- **远景影存在**：远景 ROI 影区像素占比 CSM **2.33%**、单宽框 2.45%、
  单紧框（半径 14m）**0%**（远景无影 bypass 成立）；近景 ROI CSM 1.24%。
- **平移抖动**：匀速平移 60 帧（0.01m/帧）固定影边位置去趋势残差
  RMS **0.20px**、max **0.36px** <1px 靶。诚实标注：关 snapping 残差
  几乎相同（0.20/0.36px）——此配置 texel≈0.3px 且 PCF 半径 2 texel，
  游泳低于像素测量地板，残差由斜边光栅化台阶主导；snapping 机制证据在
  中心量化（开：中心恒为 texel 整数倍、微移时静止/整步跳；关：连续漂移，
  纯核单测+审计序列），不冒充渲染差分。低分辨率影图（512²，texel 4.07cm）
  对照同样不可分辨，结论不变。
- **接缝**：fade 开/关全帧差分像素占比 **0%**（meanAbs 0.0008/765），
  两图亲眼无接缝亮带；此场景级联边界处两级影一致，fade 收益未被触发，
  不宣称 fade 已证明必要。
失败模式：fade 带邻级覆盖不足漏光（pad 不足时接缝亮带）；远级 texel
11.55cm 远景影边台阶是预算内代价；动态大物体跨级联无特殊处理；
真机帧时间 UNVERIFIED（SwiftShader 只证正确性，3×2048² 影图填充成本
须真机量）。
