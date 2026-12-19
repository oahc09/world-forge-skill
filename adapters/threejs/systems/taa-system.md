# taa-system @approx

> 参考实现（可移植）：理论见 spec/graphics-foundations.md §3，本文件只留 Three.js 用法与验证记录。
来源: GAMES202 抗锯齿/时域累积 + detail/render-kernels taaResolve 深学验证
精确度: @approx（resolve 数学与 kernel 一致；alpha/深度拒绝阈值待场景标定，动态物靠钳制有界化）

## 三件套
1. **jitter**：Halton(2,3) 亚像素偏移投影矩阵（每轴 ≤0.5px，帧序号驱动、确定性）。
   无 jitter 纯累积只是模糊不是抗锯齿（bypass 实渲对照 外部研究目录 astra-theory-kb/validation/taa-specular/taa-specular-taa-nojitter-pan.png）。
2. **历史重投影**：深度反投影到世界 + 上一帧 VP 投回历史 UV；历史 alpha 通道存上一帧深度，
   深度差超阈值（depthReject 默认 0.05，非线性深度域）拒绝历史。动态物无 motion vector 时
   历史位置错误（失效区），靠钳制+深度拒绝把鬼影幅度有界化；`setMotionTexture(tex)` 预留
   接口（velocity 以 UV/帧为单位，prevUV = uv − velocity），有真 motion vector 时优先用它。
3. **resolve**：`α·current + (1−α)·clamp(history, 当前帧 3×3 邻域 mean±γσ 方差钳制)`，
   累积数学与 render-kernels taaResolve 同（kernel 为 AABB 钳制版；实渲 AABB 界太松、
   平移方差只降 21%，方差钳制 γ=1.0 待标定，clipGamma 可调）。
   α 默认 0.1（待标定）：小→闪烁低、鬼影按 (1−α)^t 慢衰；
   大→跟手、闪烁回潮。首帧/resize/相机跳变（位移>jumpDist 或转向过大）自动重置 α=1。

## 集成纪律（写死）
- 作为 EffectComposer **首个 Pass 替代 RenderPass**，在 tonemap 前 **HDR 线性域**累积：
  tonemap 非线性，在 LDR 域累积系统性偏色/偏亮。代价：HalfFloat 历史×2+当前帧 RT 显存/带宽。
- 链序：TAAPass → Bloom → ACES Output。**FXAA 必须关**（双重模糊，静帧锯齿 TAA 已治）；
  **MSAA 二选一**（本件当前帧 RT samples=0，jitter 多帧采样替代覆盖多采样）。
- 与 specular-aa 同开是常态（TAA 治时域、specular AA 治单帧着色频率，互补不重叠）。

## 用法
```js
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { createTAAPass } from './taa-system.js';
const hdrRT = new THREE.WebGLRenderTarget(w, h,
  { type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace, samples: 0 });
const composer = new EffectComposer(renderer, hdrRT);
const taa = createTAAPass(THREE, scene, camera, { Pass },
  { width: w, height: h, alpha: 0.1 });   // jitter/clamp 开关供 bypass 对照
composer.addPass(taa);
composer.addPass(bloomPass);
composer.addPass(acesOutputPass);          // post-system 的 ACESOutputShader
// 每帧 composer.render(); resize 时 composer.setSize + taa.setSize(绘制缓冲像素)
// 场景瞬切/传送后 taa.reset()
```
纯函数核：`halton / jitterPixelOffset / jitterNDC / applyJitterToProjection / mat4Multiply /
mat4Invert / reprojectUV / resolvePixel / cameraJumped`。

## 验证
- 单测 tests/taa-system.test.mjs：Halton 已知值、jitter ≤0.5px 且均值≈0、投影位移解析一致、
  恒等相机重投影 UV 不变、resolve 与 kernel 一致/收敛 (1−α)^t/钳制有界、跳变判定。
- 实渲（SwiftShader）：微移差分/平移时域方差/静止 PSNR/bypass 三帧，数值见
  spec/graphics-foundations.md §3，图 外部研究目录 astra-theory-kb/validation/taa-specular/taa-specular-*.png。真机帧时间 UNVERIFIED。
alpha 标定旁证（2026-12-18 perf 云时序，匀速 pan）：alpha0.3 拖影 MAD 0.0019、alpha0.15 为 0.0037，alpha 本身零边际成本、买的是降采样/降步数资格；可作本件 alpha 0.1 默认的量级旁证，非直接标定（云重投影与全帧 TAA 运动场不同，快速转镜未测）。
失败模式: alpha 镂空叶卡边缘爬行（深度拒绝只部分有效）；透明物不写深度、快速运动拖尾；
α 过小运动鬼影、过大闪烁回潮；相机每帧大位移（传送/切镜）未 reset 会一帧拖影（跳变判定兜底）。
