# systems/aim-casting @approx PARTIAL

玩家瞄准指示器件（2026-12-22 吸收 LinearAbiltyCastingThreeJS
机制思想原创实现，MIT 只读未运行未复制；规格
spec/linear-casting-mechanisms.md）。纯核在 detail/linear-casting
（aimResolve/aimTransition/zoneBoundary/snapOvershoot），本件只
绘制。THREE 由调用方注入。

- **makeAimIndicator** line 箭头：单 quad 米制 SDF（杆∪三角，
  物理宽度不随射程缩放）、chevron 箭头纹、reveal sweep 前锋、
  invalid 斜纹非颜色单编码。`update(aim, reveal, t, origin)`，
  aim 来自 `aimResolve`。
- **makeZoneIndicator** zone 落点圈+射程环：边界带外唇=真半径
  向内生长、liner 内唇、等高环、四臂 crosshair 下行臂加长示
  朝向；射程环条带弯圆不用大 quad。`update(aim, reveal, t,
  origin, snapScale)`，snapScale 来自 `snapOvershoot(reveal)`
  纯视觉过冲，判定半径不变。

失败模式：平贴地面（斜坡穿插/悬空，宿主按地形高度摆 y）；
additive 亮地面洗白需换 normal blending 档；未实渲盲评、
真 GPU UNVERIFIED，PARTIAL。
