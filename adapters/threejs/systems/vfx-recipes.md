# vfx-recipes @approx PARTIAL

> 参考实现（可移植）：理论/参数见 spec/particles-and-post.md §1.10，本文件只留 Three.js 用法与验证记录。
来源: 2026-12-18 Unity VFX Graph 17.x / Unity 6 官方文档机制学习后原创配方（未复制样例资产/纹理/预设，纹理程序化生成）
精确度: @approx 机制成立、参数经验标定；逐粒子事件生子/pivot/texIndex 等 PARTIAL 见规格；真 GPU 帧时间 UNVERIFIED

## 机制
- **十二道配方** explosion/portal/lightning/heal + expand1 八道 flame-jet/frost-nova/arcane-missiles/shield-bubble/tornado/fireworks/holy-beam/soul-dissolve（2026-12-21，机制族:定向锥/环爆/弹道拖尾/壳体/锥柱涡旋/高空多爆/柱降临/消散上升；flame-jet 需调用方旋转 group 倾斜喷射，holy-beam 配 makeLightColumn 金色，shield-bubble 配 makeShieldBubble fresnel 半球）：layer 栈（particle-fx）+ 地面反馈 + 点光节拍 + shotTime + beat/failure 元数据。分层纪律：烟壳层序在火焰后段（二次爆/茎/芯之前，留火光窗口；太前只露顶盖、太后成黑球）；爆炸外焰/烟壳用 normal 混合 nova 球壳给剪影、内芯 additive，纯 additive 火球只会洗成黄白光斑；治愈双螺旋 bandCount=2+column 剖面+柔边光柱（双端淡出，硬边截顶读成灯罩）；能量预算中心重叠 30+ 时单粒子 glow ≤0.35 量级防白爆。
- **expand2 形态语言**（2026-12-21）：八道换新形状库（tongue/crystal/mote/wisp/floc）+拖尾 streak≤0.15/segments≥20/headTaper 尖头；成形体 makeFlameNozzle 喷口实体/makeFrostSpikes 冰刺高度层/makeShieldCore 护盾内芯填充。check/bypass 同配方旧形状对照见研究 expand2。
- **成形体层** makeVortexDisc（暗 normal 内盘打底+additive 螺旋滚动+rim 环管+符文刻度）、makeLightColumn（中心亮柔边柱+纵向双端淡出），Unity mesh/quad output 等价物。round5 起主体实体形态在 systems/vfx-forms（侵蚀壳/隧道/芯晕管/花芽），本件配方为粒子层+地面+点光节拍，配套隐藏主体粒子层。
- **点光节拍** vfxLightIntensity：peak 时刻+指数衰减，或 breathe 呼吸；peak 按物理 candela 标定（爆炸 10/闪电 27/传送门 11/治愈 8.5，tuned；环境闪光须同步抬半球光）。
- portal 层局部 XZ 平面为门面，调用方旋转 group 到竖直并压缩 height/offset 为法向厚度（演示页做法）。

## 用法
```js
const { vfxRecipe, vfxLightIntensity, makeVortexDisc } = await import(A + 'vfx-recipes.js');
const { makeFxEffect, makeGroundFeedback } = await import(A + 'particle-fx.js');
const recipe = vfxRecipe('explosion');
const fx = makeFxEffect(THREE, recipe.layers, { seed: 42 });
const ground = makeGroundFeedback(THREE, recipe.ground);
scene.add(fx.group, ground.group);
// 帧循环: fx.update(t, camera); ground.update(t);
// fxLight.intensity = vfxLightIntensity(recipe.light, t);
// 软粒子: 深度预通道后 fx.setSoftDepth(depthTex, {near, far, width, height})
```
失败模式：glow/count 同增不降 alpha 必白爆（白爆占比机械代理）；烟 ramp 用显示域数值（0.3）读作浅灰，线性域须 0.02–0.08；拉伸+trail 双拉满读作烟花线；地面环太亮读作霓虹贴纸。各配方 failure 字段逐道登记。
验证：tests/particle-fx.test.mjs 配方审计/分层/点光节拍段；实渲与盲评见 spec/evidence-ledger.md Unity VFX 条（证据图未随包）。
