# systems/ground-contact @approx PARTIAL 地面与接触四机制

- 病灶:地面单色平面/树岩插地无落地/水岸硬切/散布均匀撒。
  规格 spec/ground-contact-system.md;环境数据只采
  systems/environment-field,不自带生态判断。
- 机制:B 多尺度地表材质(groundSurfaceAt 纯核+makeGroundMesh
  顶点混色/fragment 微颗粒注入断言,同分段三角不变);
  C 接触落地(contactPlan 板根鳍+根盘/土裙环,方向接触影
  复用 systems/contact-patch);D 水位湿润带(wetBandGeometry
  双岸渐隐带+泡沫碎边);E 环境散布(scatterPlan 按势拒绝
  采样,每类一 InstancedMesh)。
- 表达面(2026-12-19 跨题复测缺口 1-4/6 修复,旧 API 兼容,
  不传新参逐件等价单测钉住):
  - 地面默认按 field.heightFn 位移(displace:false 回平网),
    与散布/接触/湿带 y 同一事实源;talus/雪漂/路径凹陷写
    进 heightFn。dose=0 只回 base 色,位移保留。
  - B:palette 换色+weights 逐层剂量(湿度暗带减半=
    {moss:.5,wetMud:.5})+microAmp/microDetail 振幅(雪面
    0.1-0.2 防脏)+maskFn 分区/路径图案通道。
  - E:kinds 种类表注入——potential(通道名|势函数,风场/
    墙脚/路径势见 environment-field 工厂)/floor 保底
    (花 0.45+0.55 甜点)/tints(金叶/红碎石/冰色)/scale/
    count/geometry(leaf/leafFlat/mound/rock/flower/tuft,自定义名
    默认 rock)/minDistWater;内置新增 flower(茎+头 2 draw)
    与 tuft。注意形制几何半径:rock/mound 为 0.5,scale 是
    直径量级,与场景自备半径 1 几何等件数替换时 scale ×2。
  - C:kind 'collar' 正名(普通干/建筑裙环)、anchor.
    collarScale、patchOpacity(雪面减淡;贴片 color 0x14200f
    深绿影色偏 2026-12-19 修后生效,见 contact-patch.md)、
    plan.y 逐锚贴地。矩形 footprint/背风裙剖面仍缺。
  - D:pathBandGeometry/makePathBand 路径压实带(无泡沫、
    贴地形 y、颜色/粗糙可配),与湿带同几何核语义独立。
- 用法:
```js
const { makeGroundMesh, contactPlan, makeContactGroup,
  makeWetBand, makePathBand, scatterPlan, makeScatterGroup }
  = await import(A + 'systems/ground-contact.js');
scene.add(makeGroundMesh(THREE, field, { width: 80, depth: 90 }));
scene.add(makeContactGroup(THREE, contactPlan(anchors, field, {}),
  { sunDir }));
scene.add(makeWetBand(THREE, streamPts, field,
  { inner: 1.75, outer: 3.4 }));
scene.add(makeScatterGroup(THREE, scatterPlan(field, {
  kinds: { pebble: { potential: 'wallFoot',
    tints: [0x8d8471, 0xb8b0a0] },
    flower: { count: 900, floor: 0.45 } } })));
```
  每机制 dose=0 即 bypass(地面回 base 色/其余空),单变量
  实验与负对照共用。纯核 groundSurfaceAt/contactPlan/
  wetBandGeometry/pathBandGeometry/scatterPlan/
  auditGroundContact 不依赖 THREE。
### 约束布局

需要逐类核对数量时用 `scatterLayout`。可直接传原场，或让地面与散布都用
`environmentGridField(grid)`。下面只放花和草丛，`counts: {}` 关闭默认三类。

```js
const { scatterLayout } = await import(A + 'systems/ground-contact.js');
const { items, diagnostics } = scatterLayout(field, {
  seed: 17, counts: {}, minDistance: 0.35, exclude: [{ x: 0, z: 0, radius: 1 }],
  kinds: {
    flower: { count: 24, distribution: { mode: 'path', path: [[-6, 0], [6, 0]], width: 0.8 } },
    tuft: { count: 20, distribution: { mode: 'cluster', centers: [[-3, 3], [3, 3]], radius: 2 } },
  },
});
scene.add(makeScatterGroup(THREE, items));
console.table(diagnostics.filter(d => d.shortfall > 0));
```

全域分层用 `distribution: { mode: 'stratified' }`。禁区和间距约束实例中心，
几何外缘留白需计入半径。低势、可用面积不足或互斥会导致缺量，查看
`rejected` 再调整参数。只要数组可沿用 `scatterPlan`，见规格 §3。

- 成本:B 零几何增长;C 鳍每树约 24 三角+环 60 三角/锚+接触
  影贴片合并全组一 draw(mergePatches:false 回逐锚一 draw
  负对照;stats.patchDraws 可审计);D 条带约 12 三角/路径点;
  E 每类一 draw(flower 两层),三角随 counts(moss 半球
  110 tri/个是三角大头,降段/贴地圆片待办;litter 大面积
  用 geometry:'leafFlat' 2 tri/片,折 V leaf 6 tri 且小尺度
  读三角碎片,2026-12-19 银杏复测)。
- 验证:单测 tests/ground-contact.test.mjs 78 断言含负对照;
  视觉定数见规格 §6(主实验/跨题复测/表达面修复后废墟+
  极地复渲,均 PARTIAL 自盲)。真实 GPU 帧时间
  UNVERIFIED(SwiftShader)。
