# tech-detail-system @approx

> 参考实现（可移植）：理论/参数见 spec/tech-detail.md，本文件只留 Three.js 用法与验证记录。
来源: 高密度科技细节深挖（2026-12-16）；此前科技题材无生成件，走线/刻字靠题内手写贴图
精确度: @approx 视觉级八方向A*布线（拓扑可信非EDA）、线宽按像素下限夸张（artistic 声明）

## 五链落地
1. **makePCB** 布局数据唯一事实源：Macro骨架（主控BGA/QFP/SOIC/QFN+电容群+
   电感/晶振+接口/排针）→ 八方向A*布线（keepout障碍+占用保间距，角度全
   0/45/90°，端点肘弯落焊盘）→ 电源粗线/总线束/扇出过孔环 → 丝印位号。
   同一份折线表生成板面贴图（绘制命令表→canvas真字/光栅点阵字双渲染）
   与审计；引脚/贴片/排针/螺丝实例化（各单draw call）；芯片顶面激光刻字。
2. **makePanel** 刻字对齐网格（三级字高、标签与控件共享中心线）+旋钮
   刻度弧/滚花+拨动开关+LED（语义色）+通风槽+螺丝阵列，贴图同命令表。
3. **makeHeatsink** 基板+实例化鳍片+铜热管；鳍效率 η=tanh(mL)/(mL)、
   节距热下限、高厚比上限由 heatsinkLayout 审计。
4. **makeCable** 悬链垂度曲线管+两端插头/应力释放锥；minBendRadius
   逐点曲率审计 R≥k·D。
5. **makeTechUnit** 开盖机箱复合：底盘+PCB+后立面板+电源鳍片+六根
   语义色线束，场景组装入口。密度计划 densityPlan（机位→档位/贴图/
   线宽夸张倍数）与 densityAudit（覆盖率/梯度/像素下限/纹素比/
   drawcall，缺指标PARTIAL）为纯函数核。

## 用法
```js
import {makeTechUnit, makePCB, densityPlan} from '.../systems/tech-detail-system.js';
const unit = makeTechUnit(THREE, {seed: 7});
scene.add(unit);
console.log(unit.userData.pcbAudit, unit.userData.plan); // 布线审计+密度计划
```
纯函数核: pxPerMeter/featurePx/densityPlan/densityAudit/chipPins/
pcbLayout/auditTraces/finEfficiency/heatsinkLayout/cableCurve/
minBendRadius/panelLayout/auditPanel/rasterizeCmds，
单测 tests/tech-detail.test.mjs。

失败模式: dist 给太小线宽夸张不足→走线<2px闪烁（先算 densityPlan）；
texSize<计划值→丝印糊（纹素密度纪律 spec §2.2）；netCount 过大→
Micro覆盖率>35%读作壁纸；鳍片 pitch 小于热下限→塑料栅栏；
线缆 sagRatio 过大→晾衣绳。黑板配色未预设（四级明度步进须另标定）。

诚实边界: 布线无网表（连通拓扑可信、电气不正确）；线宽夸张约5倍
（0.55m机位，plan.exaggeration 显式返回）；刻字内容为通用词；
真实 GPU 帧时间 UNVERIFIED（SwiftShader 截图核图）。
