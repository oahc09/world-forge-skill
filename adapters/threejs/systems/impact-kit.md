# impact-kit @approx PARTIAL

> 参考实现（可移植）：理论/参数见 spec/particles-and-post.md §1.12，
> 本文件只留 Three.js 用法与验证记录。
来源: 2026-12-22 冲击力深度打磨（用户判定冲击力不足）；参考量化自
游戏 VFX/game-feel breakdown（五拍时序/hit-stop/trauma 震屏/三值色板/
选择性 bloom，只学机制数值作起始带，未复制资产/代码）。
精确度: @approx 机制成立、参数经验标定；真 GPU 帧时间 UNVERIFIED。

## 机制
- **纯核** impactEnvelope（蓄力内吸→峰值过冲 1.12–1.25→沉降回摆→
  余韵地板）、sustainEnvelope（开场过冲+呼吸）、cameraImpact
  （trauma² 震屏沿力线+FOV punch ≤7° 指数衰减，纯函数）、
  impactPalette（暗 rim/饱和 body/近白带色偏 core 三值）、
  bloomDiscipline（threshold≥1 只溢热芯）、framingTarget（占幅靶）。
- **次级层** makeImpactKit：暗背衬光晕盘（billboard 给剪影对比）、
  地面光池+噪声裂纹（判定半径同几何）、地面/空中双冲击环、
  实例化碎屑解析弹道（大小变体、落地停住作焦痕层）、前景火花、
  峰值速度线。mode=burst/sustain/column/ring/beam/orbit；
  update(t, camera) 纯函数 scrub 一致，随机只来自种子哈希。

## 用法
```js
const { makeImpactKit, cameraImpact } = await import(A + 'impact-kit.js');
const kit = makeImpactKit(THREE, { color: [1, .5, .18], radius: 2.2,
  height: 2.6, mode: 'burst', peakAt: 0.42, intensity: 1 });
scene.add(kit.group);
// 帧循环: const env = kit.update(t, camera);
// 主体 scale *= env.scale; 相机叠加 cameraImpact(t, [{at: peakAt, trauma: .55}])
```
失败模式：intensity 与主体 glow 同增必洗白（近白像素靶 ≤2.5%）；
背衬盘太亮读作贴纸圆盘（rim 必须暗饱和）；碎屑均匀大小读作假；
速度线常开读作装饰（只许峰值窗）；震屏 trauma>0.7 晕且遮判定。
验证：tests/impact-kit.test.mjs；实渲与盲评见研究 impact1 与
spec/evidence-ledger.md（证据图未随包）。


## impact2 三轮差异实验 (2026-12-22)

groundDose/noiseDose 选项 (默认1) 双盲证伪: 剂量类呈现改动盲评不可见。
makeSubjectCore(THREE,{color,radius,height,dose}) 主体凝聚核心成立:
10胜11平0负、地板均值+0.27 (research/unity-vfx/impact2/PLAN.md)。
核心剂量带 coreR<=0.2*radius*dose、emissive<=0.55, 过高白球吞形态。

## impact3 细节打磨 (2026-12-22)

makeSubjectCore variant 语义变体 (CORE_VARIANTS 19 种: ember/eye/
node/crystal/flame/frost/rune-ring/hex/vortex/star/sun/soul/warn/
lens/blade/shatter/wisp/blackdisc/orb) + 三值色小热芯 + 碎片形状族
分化 + 光柱收窄; contact 接触层 (暗盘+过渡环)。未知 variant 抛错。
逐道审计与盲评见 research/unity-vfx/impact3/PLAN.md。
