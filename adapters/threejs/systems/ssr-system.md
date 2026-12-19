# ssr-system @approx

> 参考实现（可移植）：理论/分账见 spec/graphics-foundations.md §8，本文件只留 Three.js 用法与验证记录。

## API（一句话）
post 链 `makePostChain(..., {ssr:true})`（对象形 `{strength,steps,thickness,maxDistance,
roughThreshold,fallback,edgeFade,f0}`，默认关 opt-in）；独立用
`makeSSRPass(THREE,{width,height,scene,camera,...})` 返回 pass-like 对象，
深度绑定接口与 GTAO 同（bindDepth），`setFallback(false)` 作 bypass 对照。

## 机制
- view 空间反射射线在深度缓冲步进求交（步长几何增长+逐像素 jitter 打散条带，
  命中后二分细化 5 次）；颜色源先拷入 mip RT，粗糙度调 mip bias 模糊。
- **回退链是本体**：miss/屏边缘/反射朝相机/超距时权重归零，原色（含 IBL 反射）
  平滑接管（边缘淡出带 `edgeFade` 参数化）；`fallback:false` 时边缘钳制采样
  拉伸条纹可见，证明回退必要（实渲边缘梯度能量对照见下）。
- 粗糙度来源二选一：传 `scene` 走 GBuffer-lite 预通道（`prepareSSRRoughness`
  把 material.roughness 烘进 aRoughness 属性，多一次几何提交；共享 geometry
  不同粗糙度后写覆盖、蒙皮/实例化/顶点位移不进预通道，声明）；不传 scene
  用 `uniformRoughness` 全场掩码（只适合单一反射面，声明边界）。
  roughness ≥ `roughThreshold`（默认 0.4 起始带）严格零贡献。
- 合成权重 = Fresnel(Schlick) × 粗糙度掩码 × 边缘淡出 × 距离/朝向淡出，
  `mix(原色, 命中色, w·strength)`；原色已含 IBL，故回退不是另加一层光。
- 链序：Render→AO→SSGI→**SSR**→DOF→Bloom→ACES（tonemap 前线性域，
  复用深度预通道 RGBADepthPacking）；反射采样含 SSGI 近场反弹的颜色。

## 纯函数核（单测 25）
`marchRayDepth` 步进求交参考实现（合成深度图命中距离解析对照）、
`edgeFadeWeight` 单调/边缘零、`roughnessMask` 高粗糙严格零、
`fresnelSchlick` 已知值、`ssrWeight` miss 回退权重严格 0。

## 实渲验证（SwiftShader 640×480 湿地面+彩色建筑诊断，包外研究目录 astra-theory-kb/validation/worldforge-systems/ssr-ssgi-*.png）
- 数值见 spec/graphics-foundations.md §8 落地实测。
- 边界：屏外/背面无倒影回退 IBL；透明物不参与；厚度内薄物漏/误命中；
  步进条带靠 jitter+mip 缓解非消除；真机帧时间 UNVERIFIED（步进填充成本须真机量）。
