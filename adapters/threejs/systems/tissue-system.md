# tissue-system @approx

> 参考实现（可移植）：理论/参数见 spec/biological-assets.md §13（组织光学总纲 +
> SSS/血色/毛流/结构色/鳞片五子系统），本文件只留 Three.js 用法与验证记录。

生物组织生成件，治四类病灶：皮肤同参塑料（耳不透光、界线硬、无血色分区）、
毛发钢丝刷（方向随机/单层/单高光圆点）、羽毛贴纸（无羽序、结构色烘死）、
鳞片等大平铺（轮廓光滑、叠向可逆）。

## 机制
- **组织光学纯核**：Burley 归一化扩散剖面 `diffusionProfile`（逐通道半径
  R>G>B，预设 `TISSUE_PRESETS` skin/ear/lip/palm/wax/leaf）、Beer–Lambert
  `beerLambert`/`sigmaFromAttenuation`、`wrapDiffuse`（能量归一）、
  `terminatorBand`（界线暖色带）、`backlightTransmission`（背光透射×厚度衰减）。
- **皮肤血色双参数**：`skinColorFromPigments({melanin, hemoglobin, oxygenation})`
  吸收谱指数衰减（黑色素偏暖压蓝、氧合血红蛋白压绿→红、脱氧压红→暗紫青）；
  分区表 `SKIN_ZONES`（cheek/forehead/noseWing/ear/fingertip/lip/palm/jointIn/
  back/vein 的血供/油脂/厚度/粗糙度），全表同参 = 塑料。
- **makeSkinMaterial**：MeshPhysicalMaterial（sheen 毳毛掠射）+ onBeforeCompile
  注入界线暖色带 + 背光透射；厚度走 uniform 或逐顶点 `aThickness`
  （`thicknessAttr:true`，烘焙厚度图等价物）；光向/光色走 uniform，
  须与场景主光一致，运行时改 `mat.userData.tissueUniforms.uTisLightDir`。
- **毛发**：`flowFieldAt` 毛流场（基向投影切平面 + 毛旋奇点环流 + 重力下垂）
  驱动 `makeFurEllipsoid` 双层成簇毛束（针毛定轮廓/绒毛定体积，簇间暗根体）；
  `makeFurMaterial` Kajiya–Kay 双高光带（主带偏尖/次带带色偏根）+ 根部 AO +
  背光 TT；`auditFlowAlignment` 方向一致率审计（≥0.7，随机≈0）。
- **羽毛**：`featherGeometry` 非对称羽片（外侧窄）+ 羽轴隆起 + 羽枝人字脊几何；
  `makeFeatherFan` 初级飞羽逐枚扇开 + 两排覆羽压基部；结构色走
  iridescence 薄膜干涉（视角蓝移，纯核 `thinFilmPeak`/`wavelengthToRGB` 标定）。
- **鳞片**：`scaleLayout` 叠瓦布局纯核（后行压前行 z 序、半错位、大小梯度）+
  `auditScaleOverlap`（重叠率 0.3–0.65）；`makeScalePatch` 曲面实例化穹顶鳞片
  + clearcoat 黏液镜面 + iridescence 鸟嘌呤结构色 + 缝下暗铰链皮。

## 用法
```js
const T = await import(A + 'tissue-system.js');
const lightDir = [0.5, 0.7, 0.6];
// 皮肤: 分区材质(面颊血色 / 耳薄透光), 基色由双参数生成
const cheek = new THREE.Mesh(headGeo, T.makeSkinMaterial(THREE,
  { zone: 'cheek', melanin: 0.35, lightDir }));
const ear = new THREE.Mesh(earGeo, T.makeSkinMaterial(THREE,
  { zone: 'ear', preset: 'ear', lightDir, thicknessAttr: true })); // 几何带 aThickness
// 毛发: 双层成簇椭球(兽体/头), 毛流向后 + 头顶毛旋
const fur = T.makeFurEllipsoid(THREE, { radii: [1, 0.8, 0.75], lightDir,
  whorl: { center: [0, 0.8, 0.2], strength: 0.8, radius: 0.4 } });
scene.add(fur.group); // fur.stats.strands / fur.roots 供审计
// 羽毛扇 / 鳞片阵
scene.add(T.makeFeatherFan(THREE, { primaries: 10 }).group);
scene.add(T.makeScalePatch(THREE, { rows: 11, cols: 15 }).group);
```

## 标定要点（肉眼可辨纪律）
- SSS 只在薄处与界线带可读：耳/鼻翼/指尖厚度 ≤0.25、躯干 ≥0.6，
  全表同厚度必发光塑料；背光机位才验透射，顺光只验界线带。
- melanin/hemoglobin 独立调：改肤色深浅动 melanin，改血色动 hemoglobin×分区血供；
  深肤色血色是被表皮压制不是关闭（面颊/唇/掌仍须读出）。
- 毛束卡宽 ≈ 毛长 1/6–1/9（一卡一簇、卡内分股 alpha，spec §13.7）；
  旧窄带宽 0.012–0.02 是针刺壳层根因，已弃。针毛长 ≈ 体半径 0.25–0.35；
  双高光带须在侧光下可见，正面平光验不出。
- 成簇分工：绒毛均匀打底（underClumpMix≈0.3）防簇间空洞，针毛成簇
  向簇尖汇聚（guardClumpMix≈0.7、converge 0.5–0.7）定绺；基体毛影色
  （根色×0.62），亮基体=破洞斑块。agouti 三段色带 midRGB + rootAO≥0.55。
- 内耳用 makeEarShell（凹面杯形+厚度场+放射血管+背光透射），粉面须被
  内耳绒簇与耳缘毛部分遮挡；血管过密过直读作肌纤维。
- 结构色须有环境光/方向光才出彩（iridescence 无光源 = 灰）；两视角色相差验蓝移。
- 鳞片 size 梯度与重叠率先跑 `auditScaleOverlap`，轮廓锯齿在侧面机位验。

## 诚实边界
- SSS 是经验近似（wrap + 界线带 + 背光透射），非真 BSSRDF/屏幕空间扩散模糊；
  点光斑不晕开，大面积柔光渗透须影视档或 SSS blur pass（spec §13.1 分级）。
- 毛发是带状毛束非单根圆柱，近景单根不可读；自定义 ShaderMaterial 不接收阴影。
- 结构色是 three iridescence 薄膜近似，非羽小枝光子晶体光谱渲染。
- 吸收向量/扩散半径为 tuned 起始量级，不是医学/肤色鉴定依据；真实 GPU
  帧时间须实测，SwiftShader 截图耗时不代表真机。

## 验证记录
- 单测 tests/tissue.test.mjs 66/66（扩散/Beer/wrap/界线带/透射/双参数血色/
  分区表/双高光带/毛流场与毛旋/成簇/方向审计/薄膜蓝移/羽片非对称/叠瓦审计）。
- five-finished/tissue-v2（逆光赤狐）四轮亲眼核图：针刺壳层→毛束卡分股/
  成簇收拢/均匀绒毛打底/毛影基体后去针刺；内耳平坦粉面→凹面耳壳+
  血管/厚度透射+绒簇遮挡。残留：耳缘粉面仍偏光滑、鼻梁团块边界可辨。
- 验证场景截图（皮肤背光透红+界线带 / 双层毛流 / 羽扇结构色 / 鳞片叠瓦
  四联 + SSS bypass 对照）~/workspace/research/worldforge-tissue-validation/tissue-validation.png（scene.html 同目录，亲眼核图四轮标定：耳透射过曝→降 transmit、羽轴带过宽→cols 12、鳞铰链弧错位修复）；独立评审待定。
