# gtao-system @approx

> 参考实现（可移植）：理论/分账见 spec/graphics-foundations.md §7、spec/lighting-theory.md §7，
> 本文件只留 Three.js 用法与验证记录。

## API（一句话）
post 链 `makePostChain(..., {ao:'gtao'})`（对象形 `{type:'gtao',radius,intensity,
directions,steps,halfRes,bentStrength,multiBounce,bounceTint}`）；旧
`ao:'ssao'`/`ssao:true` 保留作 bypass 对照。独立用 `makeGTAOPass(THREE,{width,height,...})`
返回 pass-like 对象（EffectComposer 兼容），深度绑定接口与 SSAO 同（bindDepth）。

## 机制
- 多方向切片步进求地平线角，`vis=1−0.5sin²hPos−0.5sin²hNeg`（解析式，单测锁死
  半空间 vis=0.5）；输出 visibility + bent normal（RGBA HalfFloat，rgb 编码 bent）。
- 半分辨率计算 + joint bilateral 上采样（深度引导）；`halfRes:false` 全分辨率。
- bent normal 在 **pass 域**以环境主方向近似调制间接光（有界防造光），
  非材质域重光照：只调强弱不改颜色分布，代价声明。
- 多反弹：`multiBounce>0` 时压暗量按 `bounceTint` 染色回补（近场反弹近似，
  tint 须按邻近大面颜色声明；纯函数 `multiBounceAO/Tint` 为 Jimenez 多项式，
  strength=0 严格 bypass）。与探针 GI 同开总压暗封顶，防双计。
- 深度预通道已升级 RGBADepthPacking 全通道解包（Basic 8bit 使深度导数法线/
  地平线角出量化横纹，2026-12-17 实渲查获，SSAO/DOF 同受益）；
  法线翻转判据改朝相机 `dot(N,-P)`（旧 `N.z<0` 对地板必错，同轮查获，SSAO 同修）。

## 纯函数核（单测 25）
地平线解析值、bent 偏转符号（正侧挡朝负偏）、多反弹不变量
（vis=1⇒≈1、黑 albedo 无反弹、关时染色比恒 1）。

## 实渲验证（SwiftShader 640×480 室内诊断，包外研究目录 astra-theory-kb/validation/worldforge-systems/ltc-gtao-*.png）
- (iv) 方向性：AO-only 场景墙角 vis **0.57** vs 墙面中心 1.0、开阔地板 1.0
  （AO RT 读回）；整图 meanLum GTAO 108.4 / SSAO 111.1 / 无 AO 112.5。
  诚实标注：地板墙根 vis 0.94 偏弱（切片平均+半径内步进稀释），
  墙角/接触处方向性成立，地板墙根不如预期强，半径/强度须场景标定。
- (v) 多反弹：红墙旁白地面 R/B 1.037→1.038（开/关）——此 ROI vis≈1，
  染色几乎不触发，**场景内未证明**；机制与纯函数已验，收益待 vis 低且邻红墙
  的场景复验，不冒充。
- (vi) 与 IBL 探针同开：meanLum 109.1→105.1（**−3.7%**，靶 ≤10% 达成，
  重分配非双计）。
- 边界：屏外遮挡缺席；薄片法线翻转；真机帧时间 UNVERIFIED（半分辨率省填充，
  填充成本须真机量）。
