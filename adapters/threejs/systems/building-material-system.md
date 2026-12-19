# building-material-system @approx

> 参考实现（可移植）：理论/参数见 spec/vegetation-and-forms.md §5，本文件只留 Three.js 用法与验证记录。

建筑材质真换生成件（梦核线 v8），替纯色标量墙面/一格贴图铺满整墙
（v3 教训：换了看不出来=没换）。来源：versus3 梦核 v8（评审分待主线填）。

## 机制
- **九类全盘材质**：墙面三型 siding 横向挂板（板条行列+板下阴影缝+
  板端对接缝+横向木纹）/ plaster 灰泥（麻点凹坑+斑驳+垂流痕）/
  brick 砖（错缝砖行+砂浆下沉+逐砖色差+偶发过火砖）；roofTile 屋顶瓦
  （瓦垄起伏+瓦唇阴影行缝+瓦间沟槽+苔斑，variant `'eave'` 檐口行加深）；
  woodBeam 木构件（纵向木纹沿 +U，variant `'end'` 端纹年轮）；
  stoneBase 石基座（石块错缝砌筑+深缝倒角+粗凿面）；glassWindow 玻璃
  （MeshPhysicalMaterial，低粗糙+envMapIntensity 1.6+微法线+雨痕粗糙
  变化，窗棂靠几何件）；metalTrim 金属件（metalness 0.9+拉丝+锈斑，
  锈处粗糙度直写 0.88）；dustBand 墙根积尘（底部渐变压暗+alpha 渐隐）。
- **同源派生**：每类一个周期场 `sample(u,v,seed,variant)→{h,mul,mixK,
  tint,rough,alpha}`，h 为唯一事实源，baseColor/normal/roughness/AO
  同源生成（复用 pbr-texture.js 的 normalRGBA/aoRGBA/roughRGBA/pnoise/
  fbm 纯函数核，相对 import `./pbr-texture.js`，浏览器与 node 均可跑）。
  金属锈/玻璃雨痕/积尘的粗糙度由场 `rough` 通道直写，其余腔体派生
  （凹处积尘更糙）。材质 `roughness=1`（图已含规格 base，同 pbr-texture
  applyPBR 约定）；map 设 SRGBColorSpace，数据图线性；wrap Repeat，
  anisotropy 4。
- **真实尺度 tile**：`BUILDING_MATERIALS[kind].tileMeters` 标定一格贴图
  覆盖的真实米数，`tileRepeatFor(kind,w,h)` 按墙面米数 round 出 repeat，
  禁止一格铺满整墙。基础贴图组按 kind|seed|color|variant|size 缓存，
  同材质多墙面 clone 改 repeat（共享 image，缓存上限 24 组）。
- **构件**：`makeWindowUnit`（木框+窗棂网格+外挑窗台+退后玻璃面，
  原点窗中心面向 +Z）；`makeDustBand`（贴墙根渐变贴片，原点墙根底部，
  transparent+depthWrite false+polygonOffset，renderOrder 2，调用方放
  墙面外 0.01~0.02m）；`makeRoofTrim`（ridge 半圆盖瓦条 / eave 檐口板 /
  gutter 半管排水槽开口朝上，均沿 +X）；`makeTreeCanopy`（枝干几何+
  叶簇颗粒：~112 个多面体小簇合并几何、顶点色逐簇色差+冠下压暗/冠顶
  提亮、flatShading、castShadow；与 vegetation-system broadleaf 区分：
  那边整株实例化形体，本件单株高颗粒密度材质强化版）。

## tile 标定表
| kind | tileMeters | 格内模数 | rough | metal | normalStr |
|---|---|---|---|---|---|
| siding | 2.4×1.6 | 8 行板露面 0.20m，板段 1.2m 错缝 | 0.68 | 0 | 3.2 |
| plaster | 2.0×2.0 | 麻点/斑驳无模数 | 0.92 | 0 | 2.6 |
| brick | 1.2×1.2 | 6 列×16 层，砖面 0.20×0.075m | 0.88 | 0 | 3.6 |
| roofTile | 1.5×1.5 | 6 列×5 行，瓦宽 0.25 露面长 0.30m | 0.82 | 0 | 3.8 |
| woodBeam | 1.8×0.3 | 纹沿 +U 长 1.8m，面宽 0.3m | 0.74 | 0 | 2.4 |
| stoneBase | 1.8×1.2 | 3×3 石块 0.6×0.4m 错缝 | 0.95 | 0 | 3.4 |
| glassWindow | 1.0×1.0 | 雨痕/微法线 | 0.08 | 0 | 0.7 |
| metalTrim | 0.6×0.6 | 拉丝/锈斑 | 0.38 | 0.9 | 1.6 |
| dustBand | 2.4×0.6 | 纵向渐变，repeat.y 恒 1 | 0.98 | 0 | 1.2 |

例：8×3m 墙 siding repeat=[3,2]、brick=[7,3]；6×4m 屋面 roofTile=[4,3]。

## 用法
```js
const B = await import(A + 'building-material-system.js');
// 墙面: 给真实米数, repeat 自动按 tile 标定(也可 repeat:[rx,ry] 直指定, 优先)
wall.material = B.makeBuildingMaterial(THREE, 'siding',
  { color: 0xf3ead8, seed: 3, sizeMeters: [8, 3] });
roof.material = B.makeBuildingMaterial(THREE, 'roofTile',
  { color: 0x9a4f3d, sizeMeters: [6, 4] });
eaveStrip.material = B.makeBuildingMaterial(THREE, 'roofTile',
  { variant: 'eave', sizeMeters: [6, 1.5] });       // 檐口行加深
beamEnd.material = B.makeBuildingMaterial(THREE, 'woodBeam', { variant: 'end' });
// 构件
const win = B.makeWindowUnit(THREE, { w: 1.2, h: 1.5, cols: 2, rows: 3,
  frameColor: 0xf0e7d3, glassColor: 0xbcd6dd });
win.position.set(x, y, wallZ + 0.02); scene.add(win);
const dust = B.makeDustBand(THREE, { width: 8, height: 0.6 });
dust.position.set(x, 0, wallZ + 0.015); scene.add(dust);   // 防墙根飘
scene.add(B.makeRoofTrim(THREE, { length: 6, kind: 'ridge' }));
scene.add(B.makeRoofTrim(THREE, { length: 6, kind: 'gutter', color: 0x8a9298 }));
const tree = B.makeTreeCanopy(THREE, { radius: 1.6, seed: 4, trunkHeight: 1.9 });
scene.add(tree);
```

## 肉眼可辨纪律（强度标定）
- 缝/面实测（seed 0 取样）：挂板缝 h 0.23 vs 面 0.65、baseColor mul
  比 0.58；砖缝 h 0.32 vs 0.84、比 0.73（砂浆灰褐色混入，不靠纯黑描边）；
  瓦缝 h 0.51 vs 0.87、比 0.56；石缝 h 0.24 vs 0.76、比 0.60。
  全部满足缝处压暗 ≥25% + 高度落差 ≥0.34，法线强度 3.2~3.8 撑凹凸；
  但斑驳/苔/锈幅度克制，不脏到破相（mul 下限除缝外 ≥0.85 量级）。
- tile 按真实模数，repeat 由米数算；改墙尺寸必须同步改 sizeMeters，
  否则板宽/砖长随墙拉伸（本件不感知几何尺寸）。
- 玻璃靠 envMap 反射读出：场景无 envMap/IBL 时玻璃只剩半透明色面，
  须配 skybox/lighting 的环境；窗后建议放暗色内衬面，防透视穿帮。
- 512 贴图生成约 0.33s/类（node 实测 siding），九类全开约 2~3s 一次性；
  缓存命中后 clone 约 1ms。启动敏感可传 `size:256` 减半边长。

## 诚实边界
- 程序化贴图非扫描材质：近景 <2m 露馅（木纹/砖面颗粒是噪声合成，
  无真实微观结构）；中远景 + 真实模数下成立。@approx。
- AO 为腔体近似（凹陷压暗），无方向性真遮蔽；玻璃无真折射/透射，
  opacity 0.55 + clearcoat + envMap 近似，`opts.opacity` 可调。
- dustBand 纵向渐变不可平铺（repeat.y 强制 1），woodBeam `'end'`
  端纹非平铺（repeat 强制 [1,1]）；其余七类场周期 1 双向无缝（单测验）。
- aoMap 依赖 three ≥r151 的默认 uv channel 行为（r160 实测）；旧版
  three 需 geometry 备 uv2 或设 aoMap.channel。
- canvas 只在 make* 里用；无 document（node/SSR）退 DataTexture，
  同一份 RGBA 仅行序翻转，单测即走此路。
- 单测 `tests/(宿主引擎适配测试，未随包)` 818/818（规格表九类/
  tileRepeatFor 单调与 8m 墙 ≥3/场周期性/缝面落差与压暗/积尘渐变单调/
  九类材质四图与 repeat/窗/积尘带/屋脊檐口排水槽/树冠簇色差与确定性）。
- 验证：versus3 梦核 v8（评审分待主线填）；真实 GPU 帧时间 UNVERIFIED
  （SwiftShader 未验，本件未做场景截图核图，待主线集成后亲眼核）。
- hash 修复(2026-12-17):hashCell 有符号 `>>` 清最高位使逐格色差恒 <0.5(过火砖 hash<0.08 实测 16.3% 而非设计 8%、siding 错缝 hash>0.5 永假),改无符号 `>>>`+`Math.imul` 后过火砖实测 8.0%。连带 pbr-texture fbm 修复使 plaster 麻点/roofTile 苔斑/metalTrim 锈斑/woodBeam 干裂等阈值场由永不触发变为稀疏触发(mixK 均值 .006-.06)。**同种子逐格色差与纹理形态会变**,上文缝/面实测为修复前口径,旧截图不可直接对照;分布锁在 tests/material-router.test.mjs。
