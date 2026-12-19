# lighting2d @bound 2D 光照与程序化法线 CPU oracle

> 参考实现（可移植）：理论/参数/选型见 spec/lighting-2d.md，
> 本文件只留 API 与验证记录。纯 JS、零依赖、无 THREE 注入——
> 它是数学 oracle 不是渲染器：不做排序合成、不分配 RT、不承诺
> 帧率。移植到引擎/GPU 时保留语义，把逐像素循环换 shader。

病灶：2D 光照被当一个 shader 做，法线生成/受光/可见性/面积
半影/辐射传输五账混在一起，固定 blur 冒充半影、未归一化导数
核差 8/32 倍、边框零法线、只翻 UV 不翻法线。`lighting2d.js`
把五账拆成可单测的纯函数，全部对解析真值断言。
精确度 @bound：公式为解析式，profile 正则化/衰减模型/PCF/SDF
软影 k 值为 tuned/artistic 参数须场景标定；RC CPU 传输/一跳
bounce/wedge/DAG/deferred 模拟已落（第二轮），GPU 传输与
真机成本 PARTIAL/BLOCKED（spec §7/§11）。

## API

法线生成：
- `heightGradient(field,w,h,{kernel,dx,dy,boundary,rowDirection})`
  三核 central/Sobel/Scharr 单位坡增益恒 1；dx/dy 物理步长；
  boundary clamp/wrap/flat 均不产零法线。
- `heightToNormals(field,w,h,{...,strength,heightScale})`
  N=normalize(-hx,-hy,1)。
- `alphaProfileNormals(alpha,w,h,{radius,depth,profile,...})`
  EDT 距离剖面法线，profile linear/smoothstep/round/concave，
  圆剖面导数正则化（regularization/maxDerivative）。
- `profileHeight/profileDerivative(t,profile,opts)` 剖面族。
- `rnmCombine(base,detail,strength)` detail 平坦时恒等于 base。
- `transformNormal2D(n,[a00,a01,a10,a11])` 逆转置变换；
  `mirrorNormalX/Y`、`rotateNormalZ`、`atlasQuarterTurnNormal`。
- `encodeNormalRGB/decodeNormalRGB`、`encodeNormalRG/decodeNormalRG`
  （RG 仅正半球）、`srgbToLinear/linearToSrgb`、`premultiply`。

距离场：
- `edtToSeeds(seedMask,w,h,{dx,dy})` 精确 EDT，无种子 Infinity。
- `signedDistanceField(mask,w,h,opts)` 内正外负。
- `jfaDistanceToBackground(mask,w,h,{extraPass})` JFA 近似，
  返回距离+种子索引+步序，供误差对照，不当保守距离。

直接光与可见性：
- `evaluateDirectLight({point,normal,albedo,emission,ambient,
  viewDir,specular,lights})` 线性 HDR；衰减与 N·L 分离
  （attenuationDistance xy/3d 显式）；spot 锥、cookie、RGB
  visibility 透射；高光 blinn 经验档 / ggx 镜面瓣档（不称
  完整 PBR）。返回 rgb/diffuse/specular/perLight 分账。
- `segmentLightVisibility({a,b,h,c,y})` 面积光解析可见率；
  `sampledSegmentVisibility` 采样对照；`penumbraWidth(a,b,c)`；
  `circleSegmentBlockedFraction(t)` 圆段面积比例。
- `raycastFan(origin,segments,rayCount,range)` Tier 0 射线扇；
  `radialShadowVisibility(atlas,angle,dist,{pcfTaps,bias})`
  Tier 1 径向 atlas+PCF；`sdfSoftShadow(origin,dir,sdfFn,opts)`
  Tier 3 经验软影（非面积积分）。

传输与调度：
- `makeFluence/emptyFluence/opaqueFluence/fluenceOver/
  chainFluence/fluenceBlend` (C,T) 合并代数，结合律成立、
  交换律不成立、不透明墙后零泄漏。
- `rcLayout({width,height,spacing0,directions0,interval0,levels})`
  RC 区间布局表；`hrcMemoryEstimate(displaySize)` HRC 参考
  布局内存下界（derived，量产警告见 spec §7.3）。
- `selectLightsForItem(item,lights,{maxLights})` mask/range
  筛选+影响度截断，dropped 计数上报；
  `groupAdjacentByLightSet(items)` layer 分批边界。
- `normalRecipeCacheKey(recipe)` / `visibilityCacheKey(input)`
  稳定 cache key，灯参数不进 normal key。

第二轮深入实现：
- `marchFluence(scene,origin,dir,t0,t1,opts)` DDA 精确 cell
  遍历区间 fluence；`bruteForceIrradiance(scene,{directions})`
  高采样方向积分 oracle；`rcTransportCPU(scene,opts)` cascade
  传输（mergeMode bilinear/nearest/occlusion/
  remarch-occlusion，默认后者）；`rcBounceCPU(scene,opts)`
  一跳 diffuse bounce 分账（direct/indirect/total）。
- `blockedIntervalOnSegment(P,A,B,poly)` 凸 caster 被挡解析
  区间；`segmentLightVisibilityPolygons(P,A,B,casters)` 多
  caster 并集可见率；`diskLightVisibilityPolygons(P,center,
  radius,casters,{chords})` 圆盘光弦积分。
- `RecipeGraph(nodes)` 节点 DAG：`evaluate(id)` 拓扑+cache，
  `setParam(id,key,value)` dirty 只传下游，
  `executionCounts()` 计数证明；环/未知节点报错。
- `renderForwardCPU/renderDeferredCPU({width,height,sprites,
  lights,ambient,...})` forward 与 deferred MRT CPU 对照，
  后者返回三 buffer+stats（discarded/layerLoss 计数）。

- 精致化通用件（第三轮）：`valueNoise2D/fbm2D/cellular2D`
  确定性微细节原料、`boxBlurField` 可分离盒模糊、
  `contactShadowField(alpha,w,h,{radius,offset,strength})`
  接触影场（只落物体外侧）、`downsampleBox` 超采样合成；
  `blockedIntervalsOnSegment` 被挡集精确版（候选切点+中点
  判定，修复近径向光段影缝漏判，见 spec §14.5）。

## 验证记录

- 单测 `tests/lighting2d.test.mjs`：斜平面三核角误差、球冠
  对照、单位坡增益+未归一化负对照、1x1/2x2 边界+零法线负
  对照、镜像/旋转/非均匀/atlas 分量、RNM 单位元、EDT vs
  brute-force 全等、JFA 误差计数、线段可见率 vs 4000 样本、
  fluence 结合律 10000 组+墙后零泄漏、RC/HRC 表复现、
  调度与 cache key。运行得数，不在此存放断言计数。
- 视觉帧（包外证据 `research/mage-2d-lighting/`）：原创砖墙/
  玻璃卡/金币/按钮+面光源双遮挡板，半影过渡宽近光板 42px
  vs 近墙板 9px（measured，CPU 软件渲染）；平法线与无影两帧
  bypass 同机位。包内 0 图纪律不变。
- 第二轮单测（同文件新增）：RC vs 720 方向 oracle MAE/相对
  误差、薄墙漏光 bilinear vs remarch 对照、均匀背景解析、
  红墙 bounce 泛红/分账/能量、wedge 解析 vs 4000 采样+
  antumbra+并集不变量+退化、圆盘弦积分 vs MC、DAG dirty/
  cache/环、deferred 不透明等价+透明丢层量化。held-out
  场景（皮革/纸/木/宝石/叶片移动光三帧+bypass）与 CPU
  性能表在包外 `research/mage-2d-lighting/round2/`。

- 第三轮：wedge 近径向回归（旧投影 clamp 法负对照+整行
  brute 对照）、精致化件单测（噪声确定性/cellular 序/模糊
  保均值/接触影外侧性/降采样覆盖率）；三候选+三轮迭代
  视觉帧与 before/after、bypass 网格在包外
  `research/mage-2d-lighting/round3/`，机制沉淀 spec §14。

- 第五轮庭院泛化：clusterCoverage（树冠簇空隙）/
  scallopTile（瓦片行错位）/ furEdgeCoverage（绒毛边缘）/
  radialGlowFalloff（艺术光晕核）+单测；宠物/树/房/装饰
  白天+夜晚+平光 bypass 与特写裁切在包外
  `research/mage-2d-lighting/round5/`，机制沉淀 spec §14.7。

## 失败模式 / 边界

- CPU oracle 逐像素循环只作真值基准与 bake，不作实时渲染路径；
  实时走 GPU shader/compute，语义对齐本文件后用同组单测对照。
- alpha 剖面法线假设轮廓即形体：带孔/细线/双层边缘需 profile
  组合或 SDF 构造，单剖面不万能。
- GGX 档缺多重散射补偿与漫反射耦合，不称完整 PBR；金属/介质
  F0 分开给。
- RC 薄墙漏光峰值不归零（插值固有伪影，measured）；凹 caster
  须凸分解（未实现）；HRC 传输、GPU 实现、真机性能 PARTIAL/
  BLOCKED，见 spec §11 Gate 表；不因 oracle 通过宣称引擎达标。
- 第六轮绘画感重做：aerialPerspectiveMix（空气透视）/
  perspectiveScaleAtY（透视地面尺度）/ dabLightFactor
  （叶簇 dab 受光选色）+单测（lighting2d 共 41 项）；
  庭院重做证据在包外 `research/mage-2d-lighting/round6/`，
  图标风反模式与双锚评分沉淀 spec §14.8。
