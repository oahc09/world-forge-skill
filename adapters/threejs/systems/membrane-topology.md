# membrane-topology @approx PARTIAL

> 参考实现(可移植):理论见 spec/codevember-mechanisms.md #9 Membrane。
来源:2026-12-18 规格级机制深入实现(PolyForm Noncommercial 只学机制
原创实现);单测 tests/membrane-topology.test.mjs 22/22。

## 机制(纯函数核,零依赖)
- `fuseMembranes(a,b,{neckRadius})` 融合拓扑手术:两闭合膜在接触轴
  附近按帽半角(sin=neckRadius/R)切除帽面,两条边界环按绕轴角序
  双指针缝合三角带;定向自检(有向边配对失败整体翻转)。分量 2->1、
  chi 4->2、亏格 0,颈半径参数扫描即融合孔扩张动画。
- `edgeFlipPass(mesh)` 边交换原语:Delaunay 判据(对角和>pi+凸性)
  翻转内边,拓扑不变量不变、最小角不恶化——缝合后修复细长三角。
- `membraneEnergy(mesh,{sigma,kappa})` 张力 sigma*A + Helfrich 弯曲
  (kappa/2)∫(2H)^2,余切拉普拉斯离散;球面=8*pi*kappa(与半径无关)。
- `relaxMembrane(mesh,{steps,step,sigma,kappa})` Laplacian 平滑+
  能量回溯(上升减步)+每步体积投影:体积守恒 ~1e-15,面积漂移报告。
- `meshStats(mesh)` V/E/F/chi/分量/亏格/面积/体积/流形/闭合机械验收;
  `icosphere/mergeMeshes/minFaceAngle/projectVolume` 助手。

## 数值验收(单测)
球 chi=2、弯曲能 25.02 vs 8pi=25.13(0.4%)且尺度不变;融合两档颈
chi 4->2、分量 2->1、闭合流形、体积偏差<3%;颈太小切不到帽抛错;
翻转保拓扑;松弛能量降、体积守恒、拓扑不变。

## 用法
```js
const M = await import(A + 'membrane-topology.js');
const a = M.icosphere(1, 3, [-0.95, 0, 0]), b = M.icosphere(1, 3, [0.95, 0, 0]);
for (const neck of [0.15, 0.3, 0.45]) {           // 融合孔扩张序列
  const fused = M.fuseMembranes(a, b, { neckRadius: neck });
  const clean = M.edgeFlipPass(fused).mesh;
  const relaxed = M.relaxMembrane(clean, { steps: 40, sigma: 0.1, kappa: 1 }).mesh;
}
```
失败模式:两膜中心距与颈半径不匹配时缝合带拉长(细长三角,靠翻转+
松弛修复,小颈更甚);非球形/非凸膜切帽判定按质心方向近似,复杂形状
须改测地距切帽;无裂变逆手术、无自接触/膜厚、无融合自由能动力学
(颈半径是参数不是极小化结果)。
