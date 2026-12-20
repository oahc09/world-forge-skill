# swash-foam-sea @approx PARTIAL

> 参考实现（可移植）：理论/参数见 spec/swash-system.md §11，本文件只留用法与验证记录。
来源: 2026-12-18 swash 深入轮，机制提炼自 Zicore/swash（MIT）公开原理，原创重写（f64 零依赖）；单测 tests/swash-foam-sea.test.mjs 72/72
精确度: @approx PARTIAL 泡沫 lace 气泡光学+缓坡远海场成立，实渲 validation/swash-deep-20261218/foam-sea（未随包），512m 全域未实测（离线预计算定位），未独立盲评 PARTIAL 不摘

## 机制
- 泡沫 createFoamLaceField/generateLaceTexture/foamOptics：双相位物质坐标重置（周期 2.4s）防抽丝、Worley 气泡壁 lace 可平铺、KM 两通量气泡光学 R+T+A=1、Monahan 白浪帽覆盖率标定。
- 远海 createSeaField/makeSeaDriver/blendDrivers：Berkhoff 缓坡逐分量稳态复振幅、Robin+弱海绵、复 BiCGSTAB+移位 ILU(0)，单向嵌套喂近岸松弛带（同函数/时钟/增益）。
- 淘汰：强海绵（自反射）、amp/phase 插值、Jacobian 阈值泡沫、f16 状态累积/迭代（存快照可，GPU 须 RGBA32F）。
- 白帽着色 whitecapWeight(alphaBreak,{gain=80,cap=0.92}) 软饱和 cap*(1-exp(-gain*a))（2026-12-19 PARTIAL 迭代：线性 min(14a,.92) 与 gain3/6 盲评同分 2.5，gain80/120 平台 2.75，取 80 防洗白；alphaBreak p90/p99=0.011/0.042）。
