# contact-patch @bound（2026-12-17 P1 方向接触影唯一主实现）

> 参考实现（可移植）：理论/参数见 spec/render-systems.md §4，本文件只留 Three.js 用法与验证记录。
来源: shadow-system 方向性接触影贴片（bbox 投影扫掠）与 lighting
contactShadowDirectional（径向纹理拉长）双实现合并；保留前者为主实现
（足迹扫掠+penumbra 扩散+拉长封顶 capped 声明+纯函数核单测），
后者降 deprecated 兼容转发。抽独立文件避免 lighting↔shadow-system 循环 import
（shadow 需 lighting.fitShadow，lighting 转发需本件）。

## 用法
```js
import {makeContactPatch, addContactPatches}
  from '.../adapters/threejs/systems/contact-patch.js';
addContactPatches(THREE, scene, [{bbox:{min:[-2,0,-1],max:[2,3,1]},
  toLight:sunDir, groundY:0, opacity:.42}]);
```

## 合并贴片（2026-12-19，N 贴片 1 draw）
逐件 mesh 每锚一 draw 是 Ground6 F 组合 draw 166→241（+45%）主因。
`mergedContactPatchGeometry(items)`（纯核）把全部 quad 烘进单
BufferGeometry（position/normal/uv/RGBA 顶点色，opacity 烘入顶点
alpha），`makeMergedContactPatches` 单 mesh 提交；`addContactPatches`
默认合并（返回 `[mergedMesh]`，逐贴片几何在 `userData.patches`），
`{merged:false}` 回逐件版。ground-contact.makeContactGroup
（`mergePatches` 默认 true）与 lighting.addDirectionalContactShadows
（默认合并）已切换。选合并几何而非 InstancedMesh：长/宽/朝向/lift/
opacity 逐件不同，实例色无 alpha 通道。
视觉等价：角点=PlaneGeometry 经 Rx(-π/2)·Rz(angleZ) 解析像（单测
独立矩阵复算误差 <1e-12）；片元 rgb=color(linear)、
alpha=opacity·texA 两版同式（见下色偏修复），同色重叠合成与
顺序无关。近等价边界：异色贴片重叠合成依赖绘制顺序（合并版
=items 序、逐件版=距离排序）；与同 renderOrder=2 的其它透明物
重叠时相对顺序可变；视锥剔除粒度变粗（整桶包围球）。
量测（Ground6 main 场景同帧，SwiftShader，validation/
ground6-retest-20261219/contact-merge/）：F draw 241→176
（对 A 166 为 +6.0%，原 +45%），三角 1,860,390 不变，像素差
max 2/255、>2 占比 0；合成场景（逐贴片不同 opacity/lift/color
+重叠）draw 52→27、像素差 max 3/255。真实 GPU 帧时间 UNVERIFIED。
旧路径兼容：shadow-system 转发导出 makeContactPatch/addContactPatches/
contactPatchGeometry/contactPatchAlpha/contactPatchColorLinear/penumbraWidthWorld；
lighting.contactShadowDirectional 签名/name/userData.shadowOffset
不变；addDirectionalContactShadows 默认合并单 draw（返回
[mergedMesh]，shadowOffsets 同序，{merged:false} 回逐件）。几何
改走本件（贴片更长：足迹+投影扫掠+penumbra，非旧径向拉长）。
无明确光向的接地压暗仍用 lighting.contactShadow 径向版。
验证：tests/shadow.test.mjs（合并几何/负对照含 fake THREE 组装）。

## color 色偏修复（2026-12-19，单独立项评审后入包）
旧 bug：贴图 rgb 恒 0，material color/顶点色被乘掉，传色偏
（雪地 0x1a2a4a、ground-contact 0x14200f）恒渲纯黑。修法：
贴图改 DataTexture 白 rgb（alpha 不变；避 canvas 预乘 alpha
回读量化、无 document 依赖），逐件版靠 material.color 乘入，
合并版顶点烘 `contactPatchColorLinear(color)`（hex/'#rrggbb'/
[r,g,b] sRGB→linear，与 THREE ColorManagement 同式；THREE.Color
原样；非法输入抛 TypeError 不静默渲黑）。
影响量测（validation/polish-20261219/color-fix/，SwiftShader）：
默认 color=0 场景像素差 **0**（逐位相同）；显式色偏场景才变——
雪地 0x1a2a4a/op.40 变化像素 19.8%、max 41、变化区 B+11.8
但亮度 +5.9（色偏替代纯黑使贴片变亮、压暗变弱，盲评弱偏好
修前同 opacity 版）；forest 0x14200f/op.34 max 11、Ground6 F
真场景 max 8、变化 1.3%（盲评平）。用法提示：亮色偏想保持
原压暗强度，opacity +0.05~0.07 补偿（雪地 .40→.47 实测亮度
差 +5.9→+2.0、蓝偏保留）。合并 vs 逐件修后像素差 max ≤6、
>2 占比 0。真实 GPU 帧时间 UNVERIFIED（无新增 draw/三角）。
