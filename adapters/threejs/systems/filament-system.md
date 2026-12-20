# filament-system @bound Filament 系统层迁移

> 参考实现（可移植）：理论/参数见 spec/render-systems.md §2，本文件只留 Three.js 用法与验证记录。

来源 `Filament 官方文档理论笔记`+实战笔记(Filament.md 全文+shaders/src 只读)。
`filament-system.js`,纯函数核单测未随包（包内无对应 tests）,THREE 注入。

## 先说清:Three 已有什么(不重复造)
r160 源码对照:多重散射能量补偿 `computeMultiscattering` 已内含(白炉实测六档粗糙度
球/背景亮度比=1.000,见 validation/fresh3/filament-furnace/，未随包);Lagarde specAO
`computeSpecularOcclusion` 已内含但**仅 aoMap+envMap 同时存在时生效**。
BRDF 本体(GGX+Smith 高度相关+Schlick+Lambert)与 Filament 同族。
所以精致感差距不在公式,在:IBL 是否全场景接入、参数纪律、曝光标定、漏光治理。

## 本资产补的
- `METAL_F0` 金属 f0 谱表(银#f7f4e8 铝#e8eaea 钛#c1baaf 铁#c4c6c6 铂#d3cec6
  金#ffd891 黄铜#f9e596 铜#f7bc9e)+`metalParams(name,rough)`;金属不用纯色不用假 emissive。
- `REFLECTANCE` 电介质预设+`f0FromReflectance/ior`;`clampRoughness` 下限 .089。
- `injectFilamentAO(mat,{ao})`:onBeforeCompile 在 aomap_fragment 后注入
  horizon occlusion `min(1+dot(r,n),1)²`(Three 无此项,治法线贴图 IBL 漏光);
  无 aoMap 时再补 specAO(ao 为声明式腔体代理,非烘焙 AO,勿冒充)。
  有 aoMap 只补 horizon 防双重压暗。customProgramCacheKey 分两变体。
- `applyFilamentSystem(scene,{aoProxy})`:遍历 standard/physical 材质 clamp roughness
  (有 roughnessMap 不动)+注入+dithering(防色带)。
- EV 曝光:`ev100(N,t,ISO)`/`exposureForEV(ev,ec,luxPerUnit)`/`applyEV`。
  曝光= luxPerUnit/(1.2·2^(EV-EC));光强按 lux 写 luxPerUnit=1,归一化光强
  (太阳 3.4≈90000lx)luxPerUnit≈26470。锚点可复算,替代随手 1.0/1.14。
- 白炉自测:`whiteFurnaceScene(THREE,renderer,roughnesses,level=128)` 中灰炉避 sRGB
  裁切(255 纯白截图全裁切不可测)+`furnaceVerdict(samples,tol=.06)`。
  验收门:新材质系统/Three 升级后跑一遍,粗糙金属 ratio 偏离 1 即能量不守恒。

## fresh3 v4 验证(2026-12-15)
- 绿洲 v4(基线 v3 独立 3.30/材质 3.0):原场景**无 scene.environment**,
  envMapIntensity 全是摆设、间接镜面为零——补夜空 IBL(深蓝天顶/暖地平带/月亮点/
  篝火暖斑 PMREM,envMapIntensity×.45)+金 f0 查表去假 emissive+EV2/EC.15 标定
  (曝光 1.155≈旧 1.14)+系统层注入。pixel-assert --night PASS,
  darkShare .184→.131(暗部被 IBL 抬起),dominant .095→.054。
- 雪山 v4(基线 v2 独立 3.60/材质 3.5):env 原只喂金属/玻璃→全场景 IBL
  (非 envMap 材质 envMapIntensity×.32)+金属 f0 查表(chrome→银 roughness .06→clamp .089,
  青铜不在表用黄铜近似已标注)+EV15/EC.6 雪景补偿(曝光 1.02≈旧 1.04)。
  pixel-assert PASS whiteShare=0(雪不过曝),darkShare .064→.035。
- 独立评审待主线安排;自评不宣称材质维突破。真实 GPU 帧时间 UNVERIFIED(SwiftShader)。

## 失败模式/边界
- aoProxy 是均匀代理,不是空间 AO;真遮蔽仍靠 aoMap(pbr-texture)/烘焙/SSAO。
- horizon 只压间接镜面;无 environment 的场景注入了也无效果(先接 IBL)。
- EV 标定的 luxPerUnit 是声明锚点:风格化夜景数值不等于物理夜景,只保证可复算与相对关系。
- onBeforeCompile 与其它注入叠加时靠 prev 链;改材质 aoMap 后须重新注入(变体在注入时定)。
