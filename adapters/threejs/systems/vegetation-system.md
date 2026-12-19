# vegetation-system @approx

> 参考实现（可移植）：理论/参数见 spec/vegetation-and-forms.md §2-3，本文件只留 Three.js 用法与验证记录。

植被渲染生成件，替团块树冠/花头小球/尖刺阵列（只有草叶没有完整植物）。

## 机制
- **形体件七类**：花（daisy 平展瓣+花心 / tulip 杯瓣 / spike 薰衣草穗，
  茎+茎叶齐全）、灌木（暗核+叶簇壳层颗粒质感+花点）、阔叶树（干+枝+
  多团位移树冠下暗上亮）、针叶树（锯齿裙边层叠）、垂柳（斜干+冠团+
  96 条垂枝缎带上深下亮）、睡莲（缺口圆盘叶边缘上卷+可选莲花）、
  芦苇（高弯叶束+香蒲棕穗）。每类一具合并几何，顶点色烘色差/明暗梯度，
  flatShading 绘本低多边形风。
- **实例化**：同 kind+variant 一 InstancedMesh，instanceColor 逐株微色差，
  标准材质真投影（睡莲除外）。`makeVegetation(THREE, placements)`，
  placements 每项 `{kind, variant, x,y,z, scale, rotY, tint}`。
- **密度梯度散布**：`scatterPlacements({count, area, seed, minDist,
  densityFn, maskFn, scaleRange})` 拒绝采样，`densityAt(d, near, far, floor)`
  距焦点近密远疏（smoothstep 衰减到 floor），最小间距网格哈希防重叠，
  maskFn 挖路/屋/水面。确定性种子，同种子同散布。

## 用法
```js
const { makeVegetation, scatterPlacements, densityAt }
  = await import(A + 'vegetation-system.js');
const placements = [];
scatterPlacements({ count: 110, seed: 101, minDist: .55,
  area: { minX: -16, maxX: 26, minZ: -16, maxZ: 16 },
  densityFn: (x, z) => densityAt(Math.hypot(x - 6, z + 1), 7, 32, .07),
  maskFn: vegMask, scaleRange: [1.15, 1.95] })
  .forEach(p => placements.push({ kind: 'flower', x: p.x, y: hillH(p.x, p.z),
    z: p.z, scale: p.scale, rotY: p.rotY, tint: p.tint,
    variant: { type: 'daisy', petal: 0xf6f2dc, center: 0xf2c94c, seed: 3 } }));
scene.add(makeVegetation(THREE, placements));
```

## 标定要点（肉眼可辨纪律）
- 花瓣须风格化放大（雏菊瓣长 0.2、实例 scale 1.15–1.95），真实尺寸读不出；
  首版瓣长 0.13 在 800px 帧里只是小芽。
- 垂柳缎带宽 ≥0.065、长 ≥2.0、冠团压小，否则读成棒棒糖树。
- 睡莲/芦苇需调用方水面；低机位水面压成薄带，靠芦苇环岸+莲叶点读出池塘，
  水色须压粗糙度防 IBL 染绿（roughness .38 + 深蓝 + 微自发光）。
- 远景只放剪影类（针叶/阔叶大株），细节件（花/灌木）密度梯度收在焦点附近。

## 诚实边界
- 静态形体无风动（风在 grass-system）；叶簇是低多边形团块非叶卡 alpha，
  近景（<3m）露馅，中远景成立。
- 单测 `tests/(宿主引擎适配测试，未随包)` 143/143（rng/密度单调/散布
  间距遮罩梯度/七类几何健全/分桶实例）。
- 验证：versus3 梦核 v6（花境三型 305 株+灌木行/散布+阔叶 8+针叶 7+
  垂柳 2+池塘睡莲 15/芦苇环岸），亲眼核图三轮迭代；独立评审待主线，
  真实 GPU 帧时间 UNVERIFIED（SwiftShader 单帧约 64s，含草系统）。

- `bambooGeo(THREE)`:竹节凸环几何,2026-12-17 自已退役 materials/presets/vegetation 迁入保留导出(叶材质走 material-router leaf 类)。

- `tint` 是 0–1 亮度因子（起始档 0.35–0.65）不是颜色：传 0xffffff 会使 instanceColor 爆白、整批读白色剪影（2026-12-18 canopy 泛化实证）。variant.seed 逐株不同会逐株建几何桶，取模复用。
