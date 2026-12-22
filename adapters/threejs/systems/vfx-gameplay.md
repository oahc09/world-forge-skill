# systems/vfx-gameplay @approx PARTIAL

玩法向特效九族（2026-12-22 吸收 00GameDevs 特效库的机制分类与
生命周期思想后原创实现，未复制其代码/资产/文案；规格
spec/particles-and-post.md §1.11）。状态是 t 的纯函数，scrub/倒带
与连续播放一致；THREE 由调用方注入。

## 前四族

- **makeTelegraph** 预警指示器（circle/sector/rect）：外框=完整危险
  范围恒显，填色面积比例=倒数进度（circle 半径 sqrt(fill) 保证面积
  口径诚实），末段边缘脉冲加速，fire 期闪烁后消失。平贴 XZ，
  斜面由调用方旋转 group。玩法判定用纯核 `telegraphContains`
  （与视觉外框同一几何真值，禁"圈外被打中"）。
- **makeBeam** 定向光束（沿 +X）：蓄力源点聚光→发射宽度过冲
  1.35→持续呼吸→消散；白热芯+彩色晕双柱+命中扩散盘。
- **makeSlashArc** 斩击弧：环带扇区 shader，扫掠头先快后慢，
  尾迹 alpha 沿角衰减、刃口亮线；朝向由调用方摆。
- **makeProjectile** 投射物全生命周期：`posFn(u)` 解析轨迹
  （调用方给，保持 scrub 纯函数）→飞行头+拖尾条带→命中闪光环
  扩张→地面残留痕渐暗。

## 候选五族（同日第二批）

- **makeImpactFrame** 冲击帧：hit-stop 时钟缩放+闪白/速度线/
  压暗包络；`impactTimeWarp` 多事件解析时间弯折。反相/色差
  由 post-system ImpactFrameShader 实渲（2026-12-22 闭合）：
  `makePostChain(...,{impact:true})` 后每帧
  `post.setImpact(impact.update(t))`，ACES 后显示域反相+径向
  色差，包络量 0 时恒等。本件仍只画速度线/闪白/压暗。
- **makeGroundFog** 互动贴地雾：`posFn(t)` 解析轨迹采样尾迹
  （`wakeSamples`），密度凹陷+推离位移（`fogFieldAt` 纯核）；
  `update(t,{disturbance:0})` bypass 对照。
- **makeBlackHole** 黑洞：视界/光子环/吸积盘（多普勒亮侧）/
  螺旋吸入粒子；判定=视觉同几何（`blackHoleRadii/Contains`），
  透镜偏折纯核 `lensDeflection`+`BLACK_HOLE_LENS_GLSL` 已由
  post-system BlackHoleLensShader import 复用实渲（2026-12-22
  闭合，公式单一来源在本件）：`makePostChain(...,{lens:
  {center,horizon,strength}})`，center=黑洞屏幕 uv、horizon=
  视界屏幕半径（屏幕高单位，世界点投影换算），DOF 后 Bloom 前
  HDR 域扭曲；视界内恒等采样（前景盘不被吃、黑影由几何给出）。
  无 post 链时仍只有盘面/粒子。
- **makeRuneEruption** 法阵喷发：蓄力预警填色（复用 telegraph）
  →光柱过冲→残留痕，符文环转速随蓄力上升。
- **makeVolley** 齐射调度：`volleySchedule` fan/ring/wave/homing
  四模式确定性发射表，每发复用投射物全生命周期。

2026-12-22 深挖细化（规格 §1.11.1 逐族原理/边界/失败模式）：
参数卫生契约（时长 0 跳相位、负钳 0、非有限回默认、未知
shape/mode 抛错）；spin 驱动量用解析积分 `spinPhase`（勿
t*spin，坍缩期疯转/符文反转）；包络相位边界连续（刻意 snap
清单见规格）；雾 shader push 真位移采样；光束宽度 scale 落
本地 X/Z。

纯核：`telegraphState/telegraphContains/telegraphFillScale/
beamState/slashState/projectileState/impactFrameState/
impactTimeWarp/wakeSamples/fogFieldAt/blackHoleRadii/
blackHoleContains/lensDeflection/spiralInfall/blackHoleState/
runeEruptionState/volleySchedule/volleyState`，单测
tests/vfx-gameplay.test.mjs（生命周期真值/判定-视觉同几何/
scrub 深相等）。

## 失败模式

- 光束晕柱 opacity 过高读成塑料管（实渲已调 0.2）；无 bloom 时
  芯柱硬边明显，宣传图级需配 post-system bloom + 粒子火花层。
- 拖尾条带面朝 +Z 近似，相机绕到侧面会变薄；精确 billboard
  用 particle-fx 拖尾件。
- 预警线框 1px 在远距离/低分辨率下可读性弱，需按距离加粗
  （双环几何）或配地面贴花；本件未做距离分档。
- 黑洞透镜是屏幕空间近似：无深度感知，前景物与背景同弯；
  多黑洞需多 pass 或 uniform 数组（现单中心）。强度起始带
  0.32，演示剂量 0.55 才弯折醒目，按场景标定。
- 吸积盘俯角下易读成飞碟椭圆，靠多普勒亮侧+光子环+粒子流区分。
- 真 GPU/移动端帧时间 UNVERIFIED（本地 SwiftShader 实渲）。
- 齐射/法阵每发/每符文独立 Mesh，大批量 draw call 线性涨；
  雾单扰动体、透镜单中心，均为已知边界（规格 §1.11.1）。
