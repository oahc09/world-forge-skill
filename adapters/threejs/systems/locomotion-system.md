# locomotion-system @approx

> 参考实现（可移植）：理论/参数见 spec/astra-gallery-mechanisms.md §2，本文件只留用法与验证记录。
来源: 2026-12-19 Astra Worlds 画廊提炼（世界 #05 #82 #34 #80 #86 #25 #26 #01 #19 #70，见规格 §1）;
单测 tests/locomotion-system.test.mjs（断言数运行取，不存放）,独立评审待定,未实渲验证。

## 机制（纯函数核,零依赖）
- **跳跃输入层**: jumperStep 缓冲（bufferTime 秒内请求落地兑现）+ 土狼时间（离地 coyoteTime 内仍可跳）
  + 松键截断（上升中松键竖直速度×releaseCut,锁存只截一次）+ 空中 pop（次数上限,新状态自带满次数）。
  计时器按秒衰减,30/120fps 分类一致。失败模式:截断不锁存会逐帧重复衰减到零速度。
- **坡沿起跳**: slopeLaunch 上坡沿 + 速度≥minSpeed 才 launch,vy=clamp(speed·sin(atan grade)),
  vh=speed·cos(atan grade)。
- **着陆判分**: landingGrade 俯仰误差三档 clean/good/crash（±11°/±29° 起始带,自定不抄源）。
- **坐标约定**: vehicleStep/discBodyResolve 在 (x,y) 平面、yaw 自 +x 起算;roadFrame/railStep 采样点
  [x,y,z] 以 y 为高、切向航向自 +x 起算;对接 camera-feel（yaw 自 +z 起算）须换算 yaw_cam=π/2−heading。
- **自动整平**: autoLevelStep 乘 exp(−rate·dt) 指数趋零,无过冲,链式=单步,帧率无关。
- **倒立摆**: pendulumStep α=(g/len−k(v))·sin(tilt)−c·ω+noise;k 随速度升（静止最难站、满速近自稳）,
  1/120 子步。失败模式:低速失稳是特性,噪声驱动摔倒,调用方接 fallSim。
- **自行车模型**: vehicleStep tanh 饱和轮胎（|侧向力|≤grip,单位 m/s² 比力）、舵角随速度收缩
  maxSteer/(1+v/steerFalloff)、手刹按比例砍后 grip 触发漂移、assist 按 β 符号自动反打。
  state 多存一项 r（偏航角速率）。固定 1/120 子步,30/60/120fps 轨迹逐位一致。
- **三圆盘车体**: discBodyResolve 多圆盘沿 yaw 前向偏置,最小平移推出带动整车;
  偏航冲量=横向推出分量（叉积）×力臂 fwd×yawGain——正对碰撞横向分量为 0 不偏航。
- **固定步进**: createAccumulator/pump 余量携带,maxSteps 钳制防死亡螺旋。
- **轨道制赛车**: roadFrame 闭合中心线弧长表（WeakMap 按引用缓存）→{pos,tangent,right,grade,
  curvature,total,s};railStep 状态 {s,d,v,vd},s+=v·dt·(1−κ·d) 弯道内外侧路程修正,
  坡度直接进加速度,d 有界撞墙反弹。**κ/d 符号契约:κ 左转为正、d 沿 right=f×up(y 上);
  右转外侧 d<0 因子>1,每单位 s 外侧路程更长。**
- **载具模式表**: VEHICLE_PROFILES 四行 walk/bike/car/boat（radius/eyeHeight/camDist/camPitch/
  topSpeed,只读）+ vehicleProfile(mode,overrides) 合并冻结;未知模式抛错。
- **钢丝垂度**: sagWireY/sagSlope 杆间抛物线 y=线性插值−sagPerM·span·4u(1−u),斜率解析式
  （喂前进重力）,x 须有限、杆 x 严格递增。
- **半惯性游泳**: swimStep 速度按 exp(−rate·dt) 趋近期望——exp 形式链式=单步,帧率无关。
- **行星空中**: radialGravityStep a=vt²/r−mu/r²（外正）;圆轨道 vt²=mu/r 时 a=0,r 不变;
  角动量 vt·r 守恒（中心力无切向力）。
- **飞盘进动**: discTurnRate 高速 turn/低速 fade 按 w=speed/speedMax 线性混合×gyroGain。

## 用法
```js
const L = await import(A + 'locomotion-system.js');
// 角色:跳跃层只管冲量,重力与落地判定在调用方,grounded/vy 每帧回喂
let j = {};
function stepPlayer(dt, inp, grounded, vy) {
  const r = L.jumperStep(j, { jumpPressed: inp.pressed, jumpHeld: inp.held, grounded, vy },
    { jumpSpeed: 7.5, popSpeed: 2.5, popMax: 1, bufferTime: .14, coyoteTime: .1, releaseCut: .45 }, dt);
  j = r.state; vy = (vy + r.jumpSpeed) * r.cutMul - 9.8 * dt;
  return vy;
}
// 载具:车体=三圆盘,碰撞推出带偏航;姿态/相机读 profile 表
const car = { x: 0, y: 0, yaw: 0, v: 0, beta: 0, r: 0 };
const res = L.vehicleStep(car, { throttle: .6, steer: .3, brake: 0, handbrake: 0 },
  L.HANDLING_DEFAULTS, 1 / 60);
const hit = L.discBodyResolve(res.state, [{ fwd: 1.4, r: .5 }, { fwd: -1.2, r: .45 }], obstacles);
// 轨道制:车道 {s,d} 推进,镜头/AI/对手全在同一 roadFrame 参数域
const fr = L.roadFrame(course, st.s, st.d);
const rr = L.railStep(st, { throttle: .5, brake: 0, steer: 0 }, { course }, dt);
```

## 验证记录
- 单测覆盖点:缓冲/土狼在 30 与 120fps 下事件分类一致,提前松手（窗口外）按不得跳（负对照证缓冲真实生效）;
  截断恰一次;pop 次数上限;直线不偏航（yaw/beta/r 恒零）;低速定舵稳态圆周 R≈L/tan(δ)（实测偏差
  <1%,容差 10%）;tanh 饱和（|latAccel|≤gripF+gripR,极端滑移下直接断言）;手刹漂移角远大于无手刹
  （约 72° vs 1°）;drag 终速收敛 √(engineForce/drag);固定子步 30/120fps 轨迹一致（容差 1e-9）;
  累加器 30/120fps 步数相等、余量<h、maxSteps 钳制;roadFrame 闭合回路、grade=dY/ds 解析相等、
  曲率符号锁、外侧每单位 s 路程更长（>1.5×）;railStep 修正符号（外侧 Δs<20<内侧）、撞墙反弹、
  30/120fps 一致;圆盘推出后无重叠、正对碰撞零偏航、偏心碰撞偏航符号随侧向翻转、入参 body 不被改写、
  未知障碍类型抛错;垂度端点=杆高、中点最低、中点斜率为零且左右符号翻转、斜坡上解析斜率对照;
  游泳收敛+帧率精确;圆轨道 r 恒定、欠速轨道 r 下降且 vt·r 守恒;飞盘端点=turn/fade、中点线性混合;
  各函数守卫（非法 cfg/输入/course/posts/mode）抛错。
- 失败模式:κ/d 符号契约必须与公式 s+=v·dt·(1−κ·d) 绑定（本实现 κ=−Δatan2(dz,dx)/ds,左转为正）,
  换右手系或换 d 的正方向都要同步翻转符号,单测的「曲率符号锁」就是防漂移锚点;
  自行车模型轮胎力是比力（m/s²）,偏航力矩方程须乘回 mass——漏乘时偏航响应慢约三个数量级,
  表现为「车辆不转弯、漂移角死在个位数」（实测踩过）;v≈0 时滑移角冻结在 1.2m/s 参考速度防除零。
- UNVERIFIED: 全部手感参数（跳跃速度/轮胎 grip/kSlip/垂度系数/摆参数/mu）皆起始带,未实渲标定;
  bank 恒 0（采样点格式不带横坡数据,留接口）;railStep 的 v 不做轮胎/漂移耦合（轨道制不需要）;
  飞盘只做进动偏航混合近似,升力/阻力弹道不在本件范围。
