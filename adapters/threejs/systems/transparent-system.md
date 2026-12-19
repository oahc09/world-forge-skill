# transparent-system @approx

> 参考实现（可移植）：理论/参数见 spec/transparent-media.md，本文件只留 Three.js 用法与验证记录。
来源: 2026-12-16 透明介质深挖; 此前玻璃只有 materials/glass opacity 冒充(无折射/厚度/色散)
精确度: @approx 屏幕空间单次透射+解析光谱扇, 参数有界

## 机制落地
1. **makeTransparentMaterial** 真透射(transmission=1, 非 opacity):
   IOR 导出 F0、σa 体积吸收(attenuationPair 换算衰减色/距离,
   unitMeters 声明场景单位)、RGB 三射线色散(dispersion≈20/Abbe
   derived)。预设 MEDIA_PRESETS 15 种(水/冰/石英/亚克力/冕牌/
   钠钙/绿/琥珀/红宝石/钴蓝玻璃/水晶/火石/蓝宝石/钻石/琥珀/玉)。
2. **makeGlassVessel** 真实壁厚 lathe(外壁→杯口环→内壁→厚底,
   tumbler/bottle/vase/wine 四型) + **makeLiquidFill** 贴内壁
   液体(弯月面爬壁) + **makeLiquidMaterial/layerTransparent**
   多层纪律: 内层 alpha 混合, 防透射 pass 剔除互相消失(spec 8)。
3. **makePrism + prismFanPaths + makeBeamRibbons** 解析光谱扇:
   逐波长(默认 8)两次 Snell 求交, 偏向/扇张角由 Cauchy 导出,
   红少弯紫多弯; 水平入射等边火石第二面 TIR 是经典陷阱(单测锁)。
4. **makeCausticPatch** 焦散光池 C1(亮环+光池+光谱彩边通道错位,
   additive; 调用方按光源方向偏移到对侧)。
5. **makeStudioEnv** 影棚条光 PMREM(竖条+顶暖条+背景亮带+暗底,
   透明形体靠环境结构读出, spec 7)。
纯函数核: f0FromIOR/fresnelExact/fresnelSchlick/criticalAngleDeg/
brewsterAngleDeg/refractDir(TIR→null)/plateShift/pathLength/
iorAt/abbeFromCauchy/prismDeviation/prismMinDeviation/thinFilmRGB/
wavelengthToRGB/beerTransmittance/attenuationPair,
单测 tests/transparent.test.mjs 50/50。

## 用法
```js
import {makeTransparentMaterial, makeGlassVessel, makeLiquidFill,
  makeLiquidMaterial, layerTransparent, makeStudioEnv}
  from '.../systems/transparent-system.js';
scene.environment = makeStudioEnv(THREE, renderer, {});
const cup = makeGlassVessel(THREE, {kind:'tumbler',
  material: makeTransparentMaterial(THREE, {preset:'crownGlass', thickness:0.3})});
const drink = makeLiquidFill(THREE, cup, {level:0.6,
  material: makeLiquidMaterial(THREE, {color:0xa84e0e})});
scene.add(cup.mesh, drink.mesh); layerTransparent(cup.mesh, drink.mesh);
```

失败模式: 背景纯色时折射无从读出(先给背景结构, spec 7);
杯+酒+冰全 transmission 内层消失(内层改 alpha, spec 8);
色散 dispersionScale>2 器皿整面彩虹(棱镜量级误用);
thickness 与 unitMeters 单位不一致吸收全错(先声明单位);
束带在棱镜内被前表面深度遮挡(makeBeamRibbons depthTest:false);
焦散光池不随光源偏移=贴纸。
诚实边界: 透射屏幕空间单次折射, 无多重内反射, TIR 区回退
环境反射非镜面; 焦散 C1 解析光池非光子映射; 材质内色散
RGB 三射线, 真光谱只在解析扇; 液体颜色 alpha 等效非逐像素
路径吸收; 真实 GPU 帧时间 UNVERIFIED(SwiftShader)。

## 验证记录(2026-12-16)
双场景截图 validation/transparent-media/{vessel,prism}.png（未随包）
(知识库侧, scene.html+shoot.mjs 可复跑): 器皿组(清玻璃杯+
琥珀液体+透射冰块/绿瓶体积吸收/水晶葡萄酒杯+红酒/焦散光池)
边缘高光、杯口环、液体分层、背景条纹折射位移可读;
棱镜组(火石棱镜+支架+狭缝光源)入射束→棱镜内近水平
(最小偏向对称)→光谱扇红上紫下出射角 −30.8°→−37.1°
(8 波长解析值与图一致)→投影屏。亲眼核图三轮修正:
焦散 atan 螺旋风车→不规则 web、液面白盘→liquid env/
clearcoat 降、棱镜黑体→棱镜棱线+微光背景+束带 depthTest 关。
未达: 瓶身空部仍偏淡(吸收靠 thickness 常数非真路径),
冰块形体偏方块; 独立评审待定。
