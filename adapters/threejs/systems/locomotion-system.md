# locomotion-system @approx
状态: PARTIAL（未独立评审，真 GPU/真机 UNVERIFIED；分级见 spec/astra-gallery-mechanisms.md §15）

> 参考实现（可移植）：理论/参数见 spec/astra-gallery-mechanisms.md §2，本文件只留用法与验证记录。
来源: 2026-12-19 Astra Worlds 画廊提炼（世界 #05 #82 #34 #80 #86 #25 #26 #01 #19 #70，见规格 §1）;
单测 tests/locomotion-system.test.mjs（断言数运行取，不存放）,独立评审待定,未实渲验证。

## 机制（纯函数核,零依赖）
- **跳跃输入层**: jumperStep 缓冲（bufferTime 秒内请求落地兑现）+ 土狼时间（离地 coyoteTime 内仍可跳）
  + 松键截断（上升中松键竖直速度×releaseCut,锁存只截一次）+ 空中 pop（次数上限,新状态自带满次数;
  pop 兑现清 buffer,一次按键只起跳一次）。
  计时器按秒衰减,30/120fps 分类一致。失败模式:截断不锁存会逐帧重复衰减到零速度。
  grounded 滞后守卫(C线):jumpActive 且 vy>0 时 grounded 按空中处理——物理接触
  滞后一帧清零曾回填 coyote/pop 造成无 pop 二次起跳;vy 须回喂真实竖直速度。
- **坡沿起跳**: slopeLaunch 上坡沿 + 速度≥minSpeed 才 launch,vy=clamp(speed·sin(atan grade)),
  vh=speed·cos(atan grade)。
- **着陆判分**: landingGrade 俯仰误差三档 clean/good/crash（±11°/±29° 起始带,自定不抄源）。
- **坐标约定**: vehicleStep/discBodyResolve 在 (x,y) 平面、yaw 自 +x 起算（heading 族,
  平面第二轴映射世界 +z）;roadFrame/railStep 采样点 [x,y,z] 以 y 为高、切向航向
  atan2(uz,ux) 同族;对接 camera-feel chaseStep（yaw 自 +z 起算）须过
  headingToCameraYaw(heading)=π/2−heading——带符号翻转不是常数偏移,直喂误差
  π/2−2h（h=0 差 90°、h=π/4 恰 0、转向感反转;第3轮G组,登记 spec §15 第6项）。
- **自动整平**: autoLevelStep 乘 exp(−rate·dt) 指数趋零,无过冲,链式=单步,帧率无关。
- **倒立摆**: pendulumStep α=(g/len−k(v))·sin(tilt)−c·ω+noise;k 随速度升（静止最难站、满速近自稳）,
  1/120 子步。失败模式:低速失稳是特性,噪声驱动摔倒,调用方接 fallSim。
- **自行车模型**: vehicleStep tanh 饱和轮胎（|侧向力|≤grip,单位 m/s² 比力）、舵角随速度收缩
  maxSteer/(1+|v|/steerFalloff)、倒车(v<0)舵效反号、手刹按比例砍后 grip 触发漂移、assist 按 β 符号自动反打
  （左转漂移 β<0→减舵;2026-12-19 修订:旧版符号反了实为助旋,手刹漂移 69° 不回收,翻转后回收到 ~9°）。
  state 多存一项 r（偏航角速率）;r 有上限 rMax（默认 3 rad/s 起始带:深自旋饱和力矩不对称会让 r 线性无界增长,
  封顶为有界甜甜圈,深自旋物理本身仍是模型局限）。|v|≤1.2m/s 时 beta 冻结保持（低速 beta 不是实测滑移角,
  静止打方向曾报 57° 假漂移）。输入契约:throttle/steer∈[-1,1],brake/handbrake∈[0,1]（负刹车曾静默变加速）。
  固定 1/120 子步,30/60/120fps 轨迹逐位一致。dt=0 返回状态原样（不钳 v/不改 beta）。
  终速钳 vTop:显式 topSpeed 优先;否则仅 engineForce>0 且 drag>0 时 √(engineForce/drag),
  无动力（engineForce=0）或无阻力（drag=0）不钳——旧版 √(0/0)=NaN 污染 v、
  √(0/drag)=0 把滑行 v 瞬间钳 0（第4轮I组修;要钳显式给 topSpeed）。
- **三圆盘车体**: discBodyResolve 多圆盘沿 yaw 前向偏置,最小平移推出带动整车;
  偏航冲量=横向推出分量（叉积）×力臂 fwd×yawGain——正对碰撞横向分量为 0 不偏航。
  盘心与圆障碍中心重合（方向无定义）沿车体前向确定推出到相切、normal=前向、
  不附带偏航（旧版 hit=true 却 normal=[0,0] 不推出,第4轮I组修）。
- **固定步进**: createAccumulator/pump 余量携带,maxSteps 钳制防死亡螺旋;达上限的整步积压丢弃
  (只留 <h 相位余量,pump 返回 dropped 秒数),卡顿后不追帧。pump 复验 maxSteps
  整数≥1（第6轮M组:手搭状态 NaN 曾污染 alpha、2.5 曾返 steps=2.5）。
- **轨道制赛车**: roadFrame 闭合中心线弧长表（WeakMap 按引用缓存,course 视为不可变、改点须换新数组;
  连续重复点先滤掉、末尾抄的首点（闭合重复）亦剥掉——旧版回绕零长段航向 0
  把首段曲率归零,第6轮M组修;零长段航向曾让相邻段曲率翻倍）→{pos,tangent,right,grade,
  curvature,total,s};railStep 状态 {s,d,v,vd},s+=v·dt·(1−κ·d) 弯道内外侧路程修正,
  坡度直接进加速度,d 有界撞墙反弹。**κ/d 符号契约:κ 左转为正、d 沿 right=f×up(y 上);
  右转外侧 d<0 因子>1,每单位 s 外侧路程更长。**
- **载具模式表**: VEHICLE_PROFILES 四行 walk/bike/car/boat（radius/eyeHeight/camDist/camPitch/
  topSpeed,只读）+ vehicleProfile(mode,overrides) 合并冻结;未知模式抛错。
- **钢丝垂度**: sagWireY/sagSlope 杆间抛物线 y=线性插值−sagPerM·span·4u(1−u),斜率解析式
  （喂前进重力）,x 须有限、杆 x 严格递增。
- **半惯性游泳**: swimStep 速度按 exp(−rate·dt) 趋近期望——exp 形式链式=单步,帧率无关。
- **行星空中**: radialGravityStep a=vt²/r−mu/r²（外正）,1/120 子步（单步 Euler 在 dt=1 时近心钳制后
  vt 爆炸、r 飞到 1e18,2026-12-19 修订）;圆轨道 vt²=mu/r 时 a=0,r 不变;角动量 vt·r 守恒（中心力无切向力）。
- **飞盘进动**: discTurnRate 高速 turn/低速 fade 按 w=speed/speedMax 线性混合×gyroGain。
- **未知 cfg 键抛错**（2026-12-19 第3轮G组）:本件全部 cfg/profile/overrides
  拼错键名抛错并列已知键（旧版静默忽略）;state/input 数据对象不受影响。
  例外:vehicleStep 接受 VEHICLE_PROFILES 的 radius/eyeHeight/camDist/camPitch
  （载具表与操控表合并跨喂是既有用法,四键由相机/车体读、本件只认不读）,
  topSpeed 两表共用。posterize 式共享 cfg 同理见 stylize-system。
- **dt/入参纪律（2026-12-19 打磨）**: 全部 step 函数 dt 须有限≥0（Inf 曾让子步循环挂死、累加器 alpha 变 NaN
  永久污染）;子步型（pendulum/vehicle/rail/radial）dt≤60s,长卡顿走 accumulator 丢弃。cfg/state/坐标中的
  NaN/Inf 与量纲非法（负半径/负质量/倒置 AABB/popMax 非整数等）一律抛错,不静默污染状态。railStep 输入
  与 vehicleStep 同契约（throttle/steer∈[-1,1],brake∈[0,1]）,dt=0 状态原样返回。vehicleProfile 对
  'constructor'/'__proto__' 等原型链键抛错（旧版静默返 {}）。sagWireY 的 x 超出杆范围时钳到端段（不外推）。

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
// 喂追逐相机:car.yaw 是 heading,先换算（camera-feel 件）再喂 chaseStep
//   yaw: headingToCameraYaw(hit.body.yaw), pos: [hit.body.x, 0, hit.body.y]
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
  各函数守卫（非法 cfg/输入/course/posts/mode）抛错。打磨回归（2026-12-19）:dt=Inf/超大抛错不挂死、
  pump Inf 后累加器可复用、NaN 入参不污染、dt=0 恒等、低速 beta 冻结、深自旋 r 有界、assist 反打回收漂移、
  course 重复点曲率与干净表一致、radial dt=1 有界。
- 第3轮G组回归:本件全部 cfg 未知键抛错、vehicleProfile('car') 直喂与
  {...HANDLING_DEFAULTS, ...vehicleProfile('car')} 合并喂 vehicleStep 照常。
- 第4轮I组回归（模糊探针真 bug）:engineForce=0/drag=0 滑行 v 保持有限不变、
  engineForce=0/drag>0 滑行缓降不归零、显式 topSpeed 仍钳、倒车滑行保持;
  pendulumStep dt=NaN/undefined 抛错（旧静默返原状态）、dt=0 恒等;
  盘心与圆心重合沿前向推出到相切（fwd=0 与 fwd≠0 两形）。
- 失败模式:κ/d 符号契约必须与公式 s+=v·dt·(1−κ·d) 绑定（本实现 κ=−Δatan2(dz,dx)/ds,左转为正）,
  换右手系或换 d 的正方向都要同步翻转符号,单测的「曲率符号锁」就是防漂移锚点;
  自行车模型轮胎力是比力（m/s²）,偏航力矩方程须乘回 mass——漏乘时偏航响应慢约三个数量级,
  表现为「车辆不转弯、漂移角死在个位数」（实测踩过）;v≈0 时滑移角冻结在 1.2m/s 参考速度防除零。
- UNVERIFIED: 全部手感参数（跳跃速度/轮胎 grip/kSlip/垂度系数/摆参数/mu）皆起始带,未实渲标定;
  bank 恒 0（采样点格式不带横坡数据,留接口）;railStep 的 v 不做轮胎/漂移耦合（轨道制不需要）;
  飞盘只做进动偏航混合近似,升力/阻力弹道不在本件范围。
