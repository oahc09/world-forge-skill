# stylize-system @approx

> 参考实现（可移植）：理论/参数见 spec/astra-gallery-mechanisms.md §7，本文件只留用法与验证记录。
来源: 2026-12-19 Astra Worlds 画廊提炼（世界 #31 #48 #26 #13 #05 #01 #32，见规格 §1）;
单测 tests/stylize-system.test.mjs（断言数运行取，不存放）,独立评审待定,未实渲验证。

## 机制（纯函数核,零依赖）
- **Oklab**: 线性sRGB→LMS→立方根→Lab 两个矩阵（Ottosson 公开定义=公共数学,白点 D65 锚定）。
  与 detail/color-kernels 的 CIE Lab 并列不重复:那边供验收 ΔE2000,这边供实时量化
  （感知均匀,L/C 天然分离）。失败模式:把 sRGB 编码值当线性光喂进来,量化色板整体偏亮。
- **分离量化+有序抖动**: posterizeOklab 在 Oklab 空间对明度 L 与色度幅值 C 分别量化
  （lSteps/cSteps 非对称）,色相不动;bayer 阈值在量化前加到 L/C 上,幅度明度略大于色度
  （ditherAmpL/ditherAmpC 非对称,防色块发灰）。ditherPhase 由调用方按像素给
  （如 ((x&3)+((y&3)<<2))/16）,经标量保住 bayer 的 2D 有序结构。失败模式:抖动幅度过大
  时亮/暗端被钳,统计均值略偏——幅度取 0.2~0.6 量级。
- **高度色带**: heightBand 按 stops 硬分档,抖动抖「边界高度」而非颜色插值——版画感来自硬边。
  无抖动时边界归下档。
- **toon 光带**: toonRamp 阶梯系数;keyFillBands 固定 key/fill 双方向光带（key 三档阶梯,
  fill 侧平滑带,gain 起始带 .35）;双面法线翻转由调用方在算 ndl 前做（n·eye<0 则翻）。
  styleBlend 同一材质卡通↔写实连续混合,k 钳 [0,1],标量或逐通道皆可。
- **阴影=色相偏移**: shadowHueShift 深影偏 cool（天光）浅影偏 warm（反弹光）,输出按原 luma
  重标定——阴影不破坏画面明度结构。失败模式:阴影色本身 luma=0（纯黑）会抛错,是守卫不是 bug。
- **深度描边**: depthEdgeMask 右/下邻域深度差 > 阈值×(1+depth·depthScale):深度越大阈值越大,
  同样相对阶跃在任何距离都检出→距离无关线宽。neighboursDepth 传该像素的右/下邻域深度。
- **厚涂笔触**: paintShade 一张笔触图三通道语义 R=明度扰动、G/B=冷暖偏移;全场共享同一张
  笔触图是风格一致性的来源。中性笔刷 (.5,.5,.5) 恒等;输出可能越 [0,1],裁剪由调用方显式做。
- **菲涅尔边光**: rimLight = color·strength·(1-|n·v|)^power。
- **链序**: outlineThenPosterize 先描边后量化——量化放描边之后,墨线不被抖动/色阶吃掉。

## 用法
```js
const S = await import(A + 'stylize-system.js');
const cfg = { lSteps: 12, cSteps: 18, ditherAmpL: .4, ditherAmpC: .25 }; // 起始带
function shadePixel(rgb, depth, nb, px, py) {
  const phase = ((px & 3) + ((py & 3) << 2)) / 16;  // bayer 相位,保 2D 有序结构
  return S.outlineThenPosterize(rgb, depth, nb,
    { ...cfg, edgeThreshold: .01, depthScale: 1, ditherPhase: phase });
}
const lit = S.keyFillBands(ndlKey, ndlFill);
const out = S.styleBlend(lit * albedo, pbrColor, uToon); // 卡通↔写实连续混合
const shadow = S.shadowHueShift(c, warmShadow, coolShadow, visibility);
const band = S.heightBand(worldY, [[0, seaRGB], [6, shoreRGB], [24, rockRGB]], { ditherAmp: 1.5, ditherPhase: phase });
```

## 验证记录
- 单测覆盖: Oklab 白点(L≈1,a≈0,b≈0)/往返 1e-9/红a>0 蓝b<0 黄b>0/线性红公开样例锚定;
  bayer 2×2 已知矩阵+各档 n² 互异值域 [0,1);posterize 渐变 distinct≤lSteps、无抖动均值误差
  <半级、有抖动(16 相位平均)更接近、色相保持、幂等; heightBand 边界 16 相位混合比例恰 1/2;
  toonRamp 单调+取值个数=values 长度; shadowHueShift 全 visibility luma 保持 1e-6、vis=1 恒等;
  depthEdgeMask 平坦零/阶梯检出/2 倍深度同相对阶跃仍检出; paintShade 中性恒等+方向单调;
  rimLight 正对≈0 掠射 1; 链序=手工两步组合;守卫负对照（非法 n/档数/阈值序/掩码尺寸/零 luma）。
- 失败模式: 量化链在 sRGB 编码域做会整体偏亮(必须线性光);描边若放量化之后会被抖动糊掉;
  深度描边用固定阈值时远处线变粗——必须 depthScale。
- UNVERIFIED: 未实渲验证（全部纯函数,无 GPU 环节）;Oklab 正向常数按公开定义手写
  （白点/往返/原色方向/公开样例四重锚定）,逆矩阵不抄 10 位舍入表、由正向矩阵载入时求精确逆
  （舍入表对合误差实测 ~2.6e-7,精确逆后往返达 float64 舍入级）;白点映射 (1±4e-8,0,0),
  由公开常数自身的 10 位舍入决定。lSteps/cSteps/抖动幅度/keyValues/fillGain/edgeThreshold/
  paintShade 冷暖半量因子 皆起始带(tuned),不是真理值。
