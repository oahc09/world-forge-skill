# post-system @bound

> 参考实现（可移植）：理论/参数见 spec/particles-and-post.md §2，本文件只留 Three.js 用法与验证记录。
来源: Filament gap-analysis 可补项 + 环境内容项; fresh3 v5 验证(绿洲/雪山); SSAO/DOF/暗角/颗粒 versus3 梦核 v7
精确度: @bound 参数有界已验证(独立评审待定)

## 五件
1. **sceneCubemapIBL** CubeCamera 在场景内一点渲染(HDR 线性,临时关 tonemap/旧 env 防反馈)→PMREM→scene.environment。反射有真实场景内容,治程序化渐变 env 反射为空。静态场景首帧前一次;单点无视差,捕获点选主体附近。
2. **bakeContactAO** 逐物件 bbox 底部 band 压暗烘进 vertexColors。轻量接触 AO,不是 SSAO,不解决物件间遮蔽。跳过透明/天空大盒/扁平地面。
3. **makePostChain** Render→AO→SSGI→SSR→DOF→Lens(可选)→UnrealBloom(阈值标定)→ACES(+暗角/颗粒)→Impact(可选)→FXAA。`ssr`/`ssgi` 默认关 opt-in（systems/ssr-system、systems/ssgi-system，tonemap 前线性域、复用深度预通道；ssgi 对象可带 onProbeScale 探针分账回调）。AO 选项 `ao:'gtao'`(方向性, systems/gtao-system) | `'ssao'`(旧各向同性, bypass 对照) | false; 旧 `ssao:true` 等价 `'ssao'`。
   HDR RT 显式 HalfFloat + `samples: msaa`(选项 msaa 默认 4、传 0 关闭): WebGL2 下默认帧缓冲的
   MSAA 不作用于渲染目标, RT 未设 samples 时 composer 链使 MSAA 静默失效只剩 FXAA。
   分工: MSAA 治几何边缘、FXAA 治静帧残余锯齿、着色/时域闪烁靠 specular AA/TAA
   (spec/graphics-foundations.md §3), 三者不可互相冒充。
   bloom 预设 night/dusk/day/snow,阈值作用于 tonemap 前 HDR,>1 只溢光 emissive;
   bloomThresholdFor({mean,p99}) 按场景 HDR 统计自动标定(只溢 top~1%)。
   暗角 vignette .25-.45 / 颗粒 grain .01-.03(display 空间,颗粒暗部多防 banding)。
   `lens`/`impact` 默认关 opt-in（2026-12-22 闭合 vfx-gameplay 两 PARTIAL）：
   不传不建 pass、旧链不变，量为 0 时 shader 恒等。lens:true|{center,horizon|radius,
   strength} 黑洞透镜扭曲（DOF 后 Bloom 前 HDR 域，弯折全部光再溢光；公式 import
   vfx-gameplay 的 BLACK_HOLE_LENS_GLSL/lensDeflection 单一来源，CPU 镜像 lensUvFor）；
   impact:true|{invert,chroma,center} 冲击帧反相/径向色差（ACES 后显示域，喂
   impactFrameState 包络）。运行时 `post.setLens({center,horizon,strength})` /
   `post.setImpact(state)`，pass 未建返回 false。纯映射 lensUniformsFor/
   impactUniformsFor 钳制非有限值不产 NaN；单测 tests/particle-post。
   2026-12-22 深挖：aspect<=0 回 1（旧钳 1e-4 使透镜静默失效）、
   center 接受 {x,y}、CPU 镜像 lensUvFor 与 shader 同钳 [0,1]、
   色差上限在画面角部达到（因子 √2）、setLens/setImpact 部分
   更新 undefined 字段不重置现值。
4. **SSAO** 深度-only(法线由深度导数重建,16 样本半球+逐像素旋转),radius 世界单位按场景尺度标定
   (梦核 1.8/intensity .8)。天空跳过;薄片双面几何可能漏光。
5. **DOF** 深度 CoC 黄金角 16-tap gather,focus/range 世界单位,blur ≤7px 克制
   (梦核 focus28/range36/blur5:主体锐、前景背景柔)。gather 无前景扩散,大 blur 边缘渗色。
   SSAO/DOF 任一开启建深度预通道(override MeshDepthMaterial,隐藏 userData.noDepth),
   depthTexture 暴露给软粒子;注意 BasicDepthPacking 存 1-z,采样须反转(已在 shader 内处理)。

## 用法
```js
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
// 场景建完后:
sceneCubemapIBL(THREE, renderer, scene, {position:[0,3,6]});
bakeContactAO(THREE, scene, {strength:.45});
const post = makePostChain(THREE, renderer, scene, camera,
  {EffectComposer,RenderPass,ShaderPass,UnrealBloomPass},
  {bloom:'night', exposure: renderer.toneMappingExposure,
  ssao:{radius:1.8,intensity:.8}, dof:{focus:28,range:36,blur:5}, vignette:.32, grain:.018});
// renderAt 内 renderer.render -> post.render(); resize -> post.setSize(w,h)
```
注意: makePostChain 后 renderer.toneMapping=NoToneMapping,曝光走 Output pass 的 uExposure(传 EV 标定原值)。
失败模式: cubemap 捕获含前景大物体会污染环境(用 hide);vertexColors 与已有 color 属性乘入不覆盖;bloom 阈值过低整片发光(雪景用 snow 预设)。
