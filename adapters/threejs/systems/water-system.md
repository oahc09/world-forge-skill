# water-system @approx

> 参考实现（可移植）：理论/参数见 spec/water-rendering.md，本文件只留 Three.js 用法与验证记录。
来源: 用户判定"水体渲染进一步提升"(2026-12-16); showcase20 abyss/bell-pond 水面为题内手写 shader, 无复用生成件
精确度: @approx 解析掩码泡沫/解析床折射, 参数有界
定位（2026-12-17 P1）:一般水面主推件;真平面倒影是主体时改 helpers/reflector(本件反射为天空梯度 R1,无近景倒影);materials/presets/water 已降开箱双层近似档。

## 四场落地
1. **makeWaterSurface** 高度场 Gerstner 三分量(ω 色散导出, ΣQkA≤1, 陡度≤0.44)
   + 三尺度法线(沿风向平流) + Fresnel F0=0.020 能量分配 L=F·Lref+(1-F)·Ltrans
   + Beer 逐通道吸收(路径 L=d/cosθt) + 内散射体积色 + 太阳闪光
   + 泡沫三源(岸线 swash 同相位/波峰陡度/冲击涟漪环 impacts[])噪声破碎
   + 岸线软边 alpha 随水深。shape disc=径向深度剖面(池塘)/plane=常深。
2. **makePondBed** 卵石床色(与折射采样同源 wBedColor) + 焦散 C1 clamp
   随深度衰减(只在水底, 水面不双份) + 湿润带压暗。
3. **makeUnderwaterBackdrop** 逐通道吸收垂直梯度(红先消失) + Snell 窗
   (顶部亮锥+焦散闪烁) + god ray 扇形×噪声遮挡调制。
4. **applyVolumeFog + makeVolumeFogUniforms** 逐通道消光 σt=σa+σs 替均匀
   蓝雾(spec 6.4); 共享 uniforms, 材质须 fog:true 且场景有 fog。

## 用法
```js
import {makeWaterSurface, makePondBed, SIGMA_PRESETS} from '.../systems/water-system.js';
const bed = makePondBed(THREE, {radius:9.6, maxDepth:2.6});
const water = makeWaterSurface(THREE, {radius:9.4, maxDepth:2.6,
  sigma: SIGMA_PRESETS.pond, impacts:[[0,0,0.9],[-7.6,0,0.6]]});
scene.add(bed.mesh, water.mesh);
// 每帧 water.update(t); bed.update(t);
```
纯函数核: fresnelSchlick/beerTransmittance/dispersionOmega/waveComponent/
gerstnerSumQKA/pathLength/foamStep, 单测 tests/water-lighting.test.mjs 25/25。

失败模式: sigma 过大水成墨绿不透(先调"透"再调"亮"); alphaDeep 过高
焦散被盖; impacts 强度>1 泡沫成白盘; 俯视机位 Fresnel≈F0 反射不可见
是物理正确不是 bug(掠射才反射)。
诚实边界: 泡沫解析掩码无历史缓冲(无输运历史, spec 7.4 分级声明);
折射解析床色偏移非屏幕空间(床上真实物体不扭曲); 反射 R1 天空梯度
无近景倒影; 真实 GPU 帧时间 UNVERIFIED(SwiftShader)。

## 亮度/饱和补偿（2026-12-16 v3 轮，spec §17）
三 shader 已补 tonemapping+colorspace 输出块——缺失时水面绕过 EV
曝光必偏暗（v2 光色两题各 -0.5 的根因层一）。补齐后 volume/bed
色按线性口径重标（压深、向青蓝移、σR 加大、泡沫/焦散面积压小
防发奶），EV 只微调 ±0.2。实测：bell meanLum 0.345→0.462、
bright>0.6 8.5%→17.7%、饱和 0.493→0.448（未完全回收，已声明）；
abyss meanLum 0.330→0.422、dark<0.15 18.1%→1.0%、
bright>0.6 4.8%→17.8%。盲评同评审配对：bell 3.2→3.8
（光色 2.5→4.5）、abyss 3.5→3.9（光色 3.5→4.5），材质各 +0.5
未回退。验证日志 validation/water-light/log.md（知识库侧）。

## 光学深挖（2026-12-16，spec §18）
1. **焦散** makePondBed 新增 sunDir/sigma/dispersion 参数（须与水面同口径）：
   太阳投影位移 depth·tanθt + 沿方位拉长 + RGB 色散分裂 + Beer 逐通道衰减
   + 能量守恒暗区 + 低太阳 sunGate。仍 C1（与波浪法线未同步），
   gerstnerJacobian/causticIrradiance 纯函数核备 C2。
2. **体积散射** makeWaterSurface 新增 sigmaS/scatterG/crestSSS/dispersion：
   σt=σa+σs 逐通道消光、HG 前向相位逆光增亮、波峰透光（波高×陡度×逆光²，
   只进透射侧）。volumeColor 为含 σs/σt 的渐近源函数（保 §17 标定）。
3. **Snell 窗** 新增 makeUnderwaterSurface（天花板平面，逐片元精确 Fresnel
   n→1，窗内逐通道 refract 采天空+压缩太阳盘，窗外全内反射深水镜面）；
   makeUnderwaterBackdrop 改真临界角映射替代高斯亮斑。
4. **色散** Cauchy n(λ) 三锚点 measured；dispersion=夸张倍率（1=物理，
   默认 6，0=bypass），水面折射/焦散/窗缘三处同源。
5. **水下光场** underwaterLightField(depth) 给 down/up/horizontal 逐通道量。
纯函数核新增：iorAtWavelength/WATER_N_RGB/CRITICAL_ANGLE/fresnelExact/
snellWindow/hgPhase/inScatterFactor/causticIrradiance/gerstnerJacobian/
underwaterLightField/dispersionFactors，单测 tests/water-optics.test.mjs 40/40。
验证：validation/water-optics/（未随包，pond/under + bypass 对照，亲眼核图：
Snell 窗亮锥+窗外暗镜面成立；池塘 dispersion/crest 为细微增量，
bypass 差异像素 2.4%，不夸大）。真实 GPU 帧时间 UNVERIFIED。
