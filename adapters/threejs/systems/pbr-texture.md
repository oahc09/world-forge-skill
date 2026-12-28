# pbr-texture @bound 程序化 PBR 贴图生成

> 参考实现（可移植）：理论/参数见 spec/render-systems.md §5，本文件只留 Three.js 用法与验证记录。

高度场 → 法线贴图(Sobel)/粗糙度图/腔体 AO,canvas 生成,THREE 注入。`pbr-texture.js`,纯函数核可 node 单测。

## 为什么(病灶)
fresh3 实测:全场 `bumpMap:同彩色map`(亮度≠高度,窗框/图案全变凹凸)、零 normalMap、roughness 全标量。
PBR 材质类用对了,贴图是假的→材质维卡 3.17。本资产三图同源于一个周期高度场,构造性对齐。

## API
```js
import {pbrSet, applyPBR, HEIGHT} from './pbr-texture.js';
const set=pbrSet(THREE,{preset:'rock',size:256,seed:1,strength:3,roughBase:.92,roughAmp:.2,aoStrength:3,repeat:[2,2]});
applyPBR(mat,set,1); // 设 normal/roughness/ao 图,roughness=1(图含 base),清 bumpMap
```
- 预设:`grain` 沙粒 / `rock` 岩棱脊 / `plaster` 灰泥麻点 / `strands` 毛流 / `bark` 树皮纵脊环纹 /
  `ripples` 沙波纹 / `shingle` 瓦片砖缝 / `cloth` 编织;或传自定义 `(u,v,seed)=>[0,1]`(须周期 1)。
- `roughMode:'cavity-rough'`(默认,凹处积尘更糙)/`'cavity-smooth'`(凹处积水更滑,湿岩/沙洼)。
- `strength` 法线强度 1.5–4 细节、6–12 强凹凸;`normalScale` 材质级再乘。

## 机制
- 周期 value noise(period 格一循环)→ 高度场天然可平铺;Sobel/模糊全 wrap 采样,接缝差 ≤ 正常相邻差(已单测)。
- 法线 OpenGL 约定(+Y 绿通道):canvas y 向下 + flipY ⇒ G=+dh/dy;斜坡单测 R/G 方向已验。
- AO 近似=多半径(2/6/16)box blur 腔体量 `max(0,blur-h)` 加权压暗;无方向性,不是真遮蔽。
- 粗糙度=base+腔体项+高度微变;数据图不设 SRGB(anisotropy 4)。
- fbm 高度对比压缩,pbrSet 内归一化到 [0,1] 再派生。

## 失败模式 / 边界
- aoMap 在 three r152+ 默认 channel 0 共用 uv,旧版需 uv2。
- 毛流各向异性靠 repeat 拉伸(如 [3,1])对齐 UV 方向,几何 UV 乱则毛流乱——救不了团块形体本身。
- 法线只骗光照不改轮廓;剪影/形体完成度仍靠几何。@bound 指参数有界已验证,非材质达标证明。
- size 512 三图生成约数十 ms 级(CPU),每材质一份勿滥开;同 preset+seed 可共享 set。
- hash 修复(2026-12-17):hash2 有符号 `>>` 清最高位使 pnoise/fbm 值域恒 [0,.5] 均值 .25,改无符号 `>>>`+`Math.imul`,值域 [0,1) 均值 .5(格点实测均值 .504)。下游 materials/built 与 nature 的 pnoise×2 补偿已连带去除(去补偿后各条目 height/tint 均值与修复前差 ≤.02 量级),organic pit 阈值 .7-.85 由永不触发变为触发率 4.7%-18.9%。**同种子纹理形态会变**,旧截图/标定不可直接对照;分布回归锁在 tests/material-router.test.mjs。

## 按表面状态生成贴图

见 [材质扩展 §11](../../../spec/material-extensions.md)。使用路由器时，传入同一组状态即可让贴图和审计共享变体、种子、分辨率与湿润磨损响应。

```js
import {materialResponse, makeMaterial, roughnessAudit} from '../materials/material-router.js';
const opts = {wetness: .8, wear: .2, seed: 3, size: 256};
const response = materialResponse('stone', opts); // 无 DOM 的可序列化参数
const mat = makeMaterial(THREE, 'stone', opts);
const audit = roughnessAudit('stone', opts); // 对照 roughnessMap 的 G 通道
```

直接调用 `pbrSet` 时，同时传 `response` 和 `roughBase: response.roughness`。图中已包含名义粗糙度，材质上的 roughness 保持 1。基色响应由材质在线性空间乘入，targetColorPlan 仍记录干态贴图目标。未传 wetness 和 wear 时沿用原流程。

`mat.userData.materialResponse` 和 `applyToScene` 成功行记录响应。检查 fallbacks 中的 `scalar-only`（noMaps 省略基础贴图）、`standard-only`（无 MeshPhysicalMaterial，改用 MeshStandardMaterial，扩展参数留存 physicalExtras）及 `albedo-scale-unavailable`（宿主色对象不支持线性乘法）。粗糙度审计始终模拟有图路径，关闭贴图时直接查材质的 roughness。
