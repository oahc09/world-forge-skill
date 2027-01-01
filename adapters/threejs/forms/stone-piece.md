# forms/stone-piece @approx 石块生命周期件（PARTIAL，未独立盲评）

- 来源：2026-12-17 吸收 maxliebscher/GeoloJS（MIT）原理——只读 README/THIRD_PARTY/LICENSE 文本，未克隆/运行/构建其代码；本件原创实现，数值自定。规格 spec/geology-assets.md §15。
- 分工：forms/rock 管岩壁/巨石/露头场景体量+坡积裙；本件管可搬运单石的过程形态与同源账本（基岩→石板→卵石→碎屑身份连续）。
- 形体：节理面半空间交集（沉积式层面+两组竖节理 / 块状式近正交三组，种子小角度倾斜，面距米制）∩椭球，硬交集给真刻面；磨圆只内收棱边（第二约束面接近时按 transport 内收，刻面中心不动）。kind：slab/boulder/pebble/chip/capstone，各带 age/weathering/transport∈[0,1] 地质先验。
- 同源账本：顶点属性 `aSource`（地质源坐标，层理色按 source+dip 采样，搬运/旋转不漂移）+`aFresh`（新鲜断面标记，泛白随 age 衰减；顶苔随 weathering×age 生长）。
- 匹配破裂 `matchingBreak`：同一 seam 环同源生成墙侧/石板侧，cap 绕序相反，seam 逐点偏差构造为 0；`makeMatchingBreak(THREE,{gap})` gap=0 严丝合缝、拉开看断面。两侧水密、体积为正（单测锁）。
- 接触/散布纯核：`settlePiece`（竖直沉降到地形函数、embed 米制、接触计数）、`twoContactAngle`（盖石两点接触解析倾角）、`talusRunout`（有限动能头滚落：下坡补头/上坡耗头/滚动损耗/转向率受限，上坡碎块滚回）、`classifyFines`+`gravelCoverage`（小于像素阈值碎屑转等面积覆盖网格，面积守恒）、`growthFaces`（朝上生长面三角形清单）、`auditPiece`（体积/水密/薄比）、`angularity`（刻面占比+棱边内收量，transport 单调性验收）。
- LOD：near/mid/far = 二十面体细分 3/2/1（1280/320/80 三角），同种子同节理面，粗层顶点方向为细层子集。
- 参数 `{kind,size[米],seed,age,weathering,transport,source[x,y,z],dip,layerThickness,fresh,lod}`；原点为石心且 bbox=size,摆放 y=`userData.groundOffset`-embed 贴地,或 settlePiece 沉降。
- 单测 tests/stone-piece.test.mjs；实渲拼图与数值 check 在包外 validation/geolo-20261217/（未随包）。
- 边界：径向半径场表达不了悬挑/凹腔/真节理张开缝（走 forms/sdf-form 或 rock cliff）；flatShading 在 transport≥.55 关闭但法线仍为分面近似，近景卵石须叠 pbr-texture；无贴图三图；匹配破裂为单块直 seam 环，非任意标量场雕刻。2026-12-18 盲评新 2.2<旧 rock 2.8 回修:次级斜节理切割(boulder/pebble 12 面,切割随 transport 变浅)+低频负向 dent 凹陷(只挖不凸)+刻面中心糙度降幅保平面+灰褐色板/逐面色差/腔体压暗+bbox 归一到 size+boulder 底面压平+`groundOffset` 贴地摆放;三 seed 配对盲评复验新均分 3.13>旧 2.8、刻面 3.67>3.0,判据过,boulder 默认档保留(单评审自评,PARTIAL 不摘)。
- 2026-12-18 全仓复查增量（GeoloJS v0.4.0 MIT 只读源码、原创实现）：`channelRng` 通道隔离流、kind 扩 menhir/field/talus+toolMarks、`safeEdgeRound` 安全圆化、`visibleIndices` 埋面剔除、`cleavageHull` 质量门控凸包、`openingField` 开运算去薄片、`detachPartition` 三材料脱落分区（母岩交界开边如实审计）、`laminaData`/`poreData` 周期数据。单测 62 pass；扩 seed 盲评 8 seed 新 3.20>旧 2.80、8/8（单评审盲性不完全，PARTIAL 不摘）。

### 可选自适应实体

传入 `surface: {pixelsPerUnit: 150, maxTriangles: 2200, errorPx: 1.5, maxEdgePx: 24}` 启用共享顶点网格与平滑法线。尺寸仍归一到 `size`，保留层理、风化与接地偏移。可叠加 `profile`、`bend`、`twist`，参数见 `spec/structure-generation.md`。石块只生成实心体。生成后检查归一化的 Float32 顶点，失败抛错，读数见 `geometry.userData.surface`。省略 `surface` 仍走原二十面体细分与底部压平。岩石示例用 `?shape=0` 切回原路径。
