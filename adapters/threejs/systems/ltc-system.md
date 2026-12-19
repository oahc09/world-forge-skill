# ltc-system @approx

> 参考实现（可移植）：理论/分账见 spec/graphics-foundations.md §6，本文件只留 Three.js 用法与验证记录。

## API（一句话）
`makeAreaLight(THREE, RectAreaLightUniformsLib, {preset:'window'|'strip'|'softbox'|'warmLamp', position, lookAt})`
返回 `{light, setIntensity, audit()}`；`applyBoxProjection(material,{capture,boxMin,boxMax})`
返回 handle，`setEnabled(false)` uniform bypass。

## 纪律
- **必须先 init LUT**：未调 `RectAreaLightUniformsLib.init()` 时 RectAreaLight 静默不出光，
  `makeAreaLight` 强制 init，缺注入直接抛错。
- **语义声明**：无阴影、只对 MeshStandard/Physical 生效。面光管高光形态与柔衰减，
  阴影由方向/聚光承担；同一窗光不许面光+等效点光双份。
- **分账换算**：通量 Φ=π·L·A；轴上等效点光 I=L·A（`rectToPointIntensity`），
  各向同性等效 I=L·A/4。预设强度是 tuned 起始带，标定法：关其他光，
  窗正对墙面中心亮度对 declare 靶调 intensity，再开方向光补阴影。
- **盒投影**：室内题启用、室外关；只校正镜面 env 采样（漫反射辐照度仍单点）。
  注入整段替换 `#include <envmap_physical_pars_fragment>`（onBeforeCompile 时
  include 未展开，锚内部行必失效——2026-12-17 实渲查获），chunk 基于 three r186，
  升级须对照五函数签名复核；自带 `vWfWorldPos` varying（three 的 vWorldPosition
  仅法线/凹凸贴图时声明）。

## 纯函数核（单测 23）
余弦瓣边积分 `rectIrradiance`（投影立体角，半球裁剪）vs 蒙特卡洛
`rectIrradianceMC` 固定种子对照：正对 0.38741 vs 0.38734、倾斜面差 <0.005；
小面积退化 E=L·A/r²；盒投影射线-AABB 已知值；绕序约定：法线=cross(e1,e2)=发光方向。

## 实渲验证（SwiftShader 640×480 室内窗光诊断，包外研究目录 astra-theory-kb/validation/worldforge-systems/ltc-gtao-*.png）
- (i) 背墙金属面高光拉长比（相对阈值二阶矩 stdY/stdX）：面光 **1.88** vs
  同轴上强度点光 **1.05**（窗形拉长 vs 圆点）。
- (ii) 地面光池边缘宽（25–75% 过渡）：近行面光 101px vs 点光 86px（面光更柔）；
  远行 5px vs 0px（远处边缘本就锐，柔度随距离/入射角变）。
- (iii) 盒投影开/关：金属球反射亮斑质心 cy 248.4 vs 251.1（**移 2.7px**），
  cx 差 0.3px；小但方向正确，捕获点越偏/房间越小收益越大。
- 边界：LUT 掠射/极低粗糙残差；房间非 AABB 时盒投影失真；真机帧时间 UNVERIFIED。
