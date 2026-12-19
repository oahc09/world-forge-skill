# specular-aa @approx

> 参考实现（可移植）：理论见 spec/graphics-foundations.md §3，本文件只留 Three.js 用法与验证记录。
来源: GAMES202 外观/抗锯齿 + detail/render-kernels 深学验证（D 积分 1.0001 不造能）
精确度: @approx（σ² 为屏幕导数代理、k 待场景标定；公式本身与 kernel 逐值一致）

## 是什么
法线方差→粗糙度增量，治**着色闪烁**（低粗糙+高频法线细节的高光逐帧跳、远处发平）。
`alpha' = sqrt(alpha² + min(k·σ², cap))`，alpha=roughness²，σ²=|dFdx(normal)|²+|dFdy(normal)|²
（normal_fragment_maps 之后的扰动法线）。D 归一化对任意 alpha 成立，加宽只摊能量不造/丢能量。

与 three 内置 `geometryRoughness` 分工：内置用几何法线（nonPerturbedNormal）导数、线性相加，
治曲面/几何别名；本件用法线图扰动后的法线、方差相加，治法线细节别名。叠加时几何分量
有少量重复计入，k 默认 0.5 已留折扣，仍须按场景标定（闪烁残留→加大 k；发糊/毛玻璃→减小）。

不治：几何锯齿（MSAA/TAA）、纹理闪烁（mip/aniso，spec §2）、alpha 镂空边缘、快速运动
（TAA，systems/taa-system）。

## 用法
```js
import { applySpecularAA, applySpecularAAToScene } from './specular-aa.js';
// 单材质（串联已有 onBeforeCompile/customProgramCacheKey，不覆盖）:
const h = applySpecularAA(material, { k: 0.5, cap: 0.25 });
h.setEnabled(false);            // bypass 对照（恢复旧回调）
h.setParams({ k: 0.8 });        // 改参数（触发重编译）
// 整场景（去重 Standard/Physical，skip 排除专用材质）:
const handles = applySpecularAAToScene(scene, { k: 0.5, skip: m => m.userData.noSpecAA });
```
纯函数核：`specularAAAlpha / specularAARoughness / normalVarianceFromGradients / injectSpecularAA`
（注入锚点 normal_fragment_maps 之后、lights_physical 之前；无锚点如实返回 injected=false）。

## 验证
- 单测 tests/specular-aa.test.mjs：与 render-kernels 公式逐值一致、σ²=0/k=0 恒等、单调≤1、
  注入位置/重复注入拒绝/串联/bypass 不注入。
- 实渲（SwiftShader 诊断场景，高频法线低粗糙金属+几何边缘）：见 spec/graphics-foundations.md §3
  实测表与 外部研究目录 astra-theory-kb/validation/taa-specular/taa-specular-*.png。真机帧时间 UNVERIFIED。
失败模式: k 过大近景高光发糊（毛玻璃）；法线图 repeat 过高时 σ² 全场饱和 cap，修正退化为
粗糙度下限——先降 repeat/开 aniso 再调 k；自定义 shader 材质无 normal_fragment_maps 锚点不注入。
