# camera-feel @approx
状态: PARTIAL（未独立评审，真 GPU/真机 UNVERIFIED；分级见 spec/astra-gallery-mechanisms.md §15）

> 参考实现（可移植）：理论/参数见 spec/astra-gallery-mechanisms.md §6，本文件只留用法与验证记录。
来源: 2026-12-19 Astra Worlds 画廊提炼（机制证据世界见规格 §1；增益全部为本包自选起始带，不取自任何作品）;
单测 tests/camera-feel.test.mjs（断言数运行取，不存放）,独立评审待定,未实渲验证。

## 机制（纯函数核,零依赖）
- **追逐相机 chaseStep**: 期望机位=目标后方 dist 处抬 height,弹簧阻尼跟随
  (motion-system springStep,ω=stiffness/ζ=damping);姿态三通道低通(damp λ=8):
  surge=纵向加速度→机位拉距、drift=侧滑速度→机位侧偏+注视横移、
  bank=横向加速度(fwd·yawRate)→镜头 roll;lookAhead=base+perSpeed·speed(封顶)、
  fov=base+perSpeed·speed。首帧 pos/look/fov 直接置目标值（2026-12-19 修订:
  旧版 look 从 [0,0,0] damp,开场约半秒注视点从原点扫向目标）。
  vel 给数组（须 [vx,vy,vz] 有限三元组）则分解前向/横向,给标量则横向由位置差分估计。
  dt∈[0,10] 须有限（Inf 曾让 spring 子步挂死）;dt=0 且已初始化时纯快照返回,不消费
  prevYaw/prevPos（暂停帧的转角不被吞）。cfg 全字段验有限与量纲（lambda<0 曾让 fov 指数爆炸）;
  弹簧对另有量级上限（第8轮续）:stiffness=ω≤1e3（默认 10 百倍余量;子步数
  n=ceil(8·ω·dt),ω=1e308 曾天文子步挂死,dt≤10 故 n≤8e4/轴有界）、
  damping=ζ≤4（默认 .8 五倍;ζ=1e308 溢出 NaN、ζ>8 显式阻尼因子
  |1−ζ/4|>1 发散,积分器本就表示不了）,超限抛错不静默钳。
  传送/切场景/对象池复用前调 resetChaseCam(st)（只翻 init=false 不够:speed/bank 等通道残留
  会让首帧 fov 带旧场景速度）。
  surge 拉距有下限（第6轮M组）:期望距离=max(min(dist,max(0.5,0.3·dist)),
  dist+surgeGain·surge)——dist=2 急刹旧版期望机位翻到目标前方（camZ=+2.50）,
  现地板 0.6m;默认 dist=7 地板 2.1<7−4.5 口味不变;dist<0.5 特写地板=dist
  不反推远。下限只管期望机位,弹簧瞬态过冲仍可能短暂越界。
  失败模式:目标瞬移被差分误判为高速;把 damp/spring 换成逐帧 lerp 会帧率相关。
  **稳态滞后前馈 lagFeedforward（2026-12-20，opt-in 默认 0 关）**：
  匀速稳态滞后 ess=2ζv/ω（默认 8m/s 实测 1.18m、实距 8.18 vs 名义 7，
  C 线回放未达自设 ≤1.0m）。gain∈(0,1] 时期望机位沿目标速度前移
  gain·(2ζ/ω)·vVec、注视前移 gain·vVec/lookLambda（封顶 distN，
  首帧不前移）；gain=1 残差约 −0.10m（离散前导）、gain=.5 约 0.54m。
  默认关时轨迹与旧版逐位一致。急停/急转可能短暂前冲/切弯内侧，
  频繁急停建议 gain≤.5；转弯旋转分量未计为近似前馈。规格
  spec/astra-gallery-mechanisms.md §6，未实渲 A/B。
- **样条机位 splineChasePose**: 相机在路样条弧长 s、注视 s+lookAhead(过弯自然看进弯心);
  均匀参数 Catmull-Rom+累计弧长表(16 采样/段)反查;closed 时邻居索引取模、
  s 与 lookAhead 均回绕。
  不复用 cameraPathAt:其端点邻居夹紧会污染闭合段首尾。失败模式:控制点稀疏时
  弧长表近似变粗。
- **防穿地 heightfieldAntiClip**: camDesired 低于 heightAt+margin 时沿
  target→camDesired 线段二分 iter 次(默认 8)找最远「高于地面」点拉近相机;
  误差上界=段长/2^iter(单测锚定)。失败模式:target 本身在地下(返回 target、
  clipped=true 交上层);margin 过大视距贴地抖。
- **地形前馈取景 terrainFraming/framingAdjust/shouldReframe**: 沿视线步进采样
  heightAt(margin 兜余量)+侧向双探针防贴脊误判;
  被挡 pitch/dist 线性抬升封顶,clear 用 damp(λ≈0.5)缓慢回落到基准
  basePitch/baseDist（默认 0/7,调用方应传自己的常态取景;2026-12-19 修订:
  旧版 clear 向 0 damp,dist 趋 0 相机塌陷到焦点。pitch/dist 若是相对偏移量,
  显式传 basePitch:0,baseDist:0 即旧语义）;焦点位移超阈值
  才重取景(防抖)。前馈(先 march 后抬)比反馈(被挡再拉)少突兀。
- **宽高比 FOV aspectFov**: aspect<ref 时竖直 fov=2·atan(tan(fovBase/2)·ref/aspect),
  半角 tan 缩放使水平 FOV 守恒,宽屏原值返回。
- **UI 负空间构图 freeSpaceCentre/viewOffsetForRects**: viewport 减去 UI 矩形
  得真最大空白矩形（第4轮I组决策:换算法不降 claim——旧版逐矩形切块贪心保
  32 块,随机布局 66% 次优。现枚举候选 x 边区间{0,W}∪矩形左右边,O(m^3),
  m=矩形数;区间内合并被占 y 段取最大间隙。最优空矩形四边必贴视口边或
  矩形边,故候选完备;与 UI 贴边相切算空白,并列取枚举序首个确定性。
  m 上千时先合并/筛小面板再喂）;全覆盖无空白时退回全幅仅作落位兜底
  （中心=视口中心,不代表该处空白）。viewOffsetForRects 给出
  setViewOffset 需的 {x,y,w,h,fullWidth,fullHeight}——世界中心落在空白区中心、
  不改机位姿;另带 centre/shift(空白中心及其偏移,shift.x 为
  「主体应移向」的有符号量)。失败模式:面板动画中每帧重测,O(m^3) 随面板数涨。
- **OBB 净空 obbClearance**: 点变到 OBB 局部系,per 轴 clamp 后余量取范数,
  内部恰 0(chase 相机对大型跟随物的推拉避让用)。axes 须单位向量（缩放轴曾把净空 2 报成 5、
  零轴报 0,现抛错;正交性仍由调用方保证,非正交时净空是近似）。
- **yaw 原点换算 headingToCameraYaw/cameraYawToHeading**（2026-12-19 第3轮G组）:
  chase yaw 自 +z 起算（前向 [sin yaw,0,cos yaw]，增大=左转）；locomotion
  vehicle/disc、nav leadActor/purePursuit/recycleOutOfView、roadFrame 切向的
  yaw 是 heading 族（自 +x 起算，平面第二轴→世界 +z，增大=右转）。换算
  yaw=π/2−heading，带符号翻转、不是常数偏移；heading 直喂 chase 的朝向误差
  =π/2−2h（回绕取绝对）：h=0/π/2 差 90°、h=π/4 恰为 0（拿 45° 验收会误判）、
  转向感反转。不回绕保连续性。平面第二轴若映射到 −z（y 向北）公式变 π/2+h，
  须调用方显式声明，不能套用本换算。约定表登记 spec §15 第6项。
- **未知 cfg 键抛错**（第3轮G组）:本件全部 cfg/opts 拼错键名抛错并列已知键
  （旧版静默忽略、调参不生效）；state/target 数据对象带额外字段不受影响。
- **导演窗口 directorWindow**: smoothstep 进出的 0..1 窗(地标触发的运镜表用);
  blendHeroToChase(u)=smoothstep,标题镜头→追逐镜头同一插值路径的 chase 权重,
  heroWeight=1-返回值(无剪切);joltGain(zoom01)=1/(1+slope·zoom01),
  晃动幅度随缩放等级衰减、越远越小。

## 用法
```js
import { createChaseCam, chaseStep, resetChaseCam, splineChasePose, heightfieldAntiClip,
  terrainFraming, framingAdjust, shouldReframe, aspectFov,
  freeSpaceCentre, viewOffsetForRects, obbClearance,
  directorWindow, blendHeroToChase, joltGain,
  headingToCameraYaw } from './camera-feel.js';
// 载具/nav 的 heading 喂 chase 前必须换算（直喂差 90° 且转向反转）:
//   chaseStep(st, { pos: [car.x, 0, car.y], yaw: headingToCameraYaw(car.yaw),
//                   vel: car.v }, dt); // car 为 locomotion vehicleStep 状态

// 追逐相机:每帧一步,输入目标{pos,yaw,vel,accel}
const st = createChaseCam({ dist: 7, height: 2.6, fovBase: 55 });
// 直线跟随想消稳态滞后时 opt-in: createChaseCam({ lagFeedforward: 1 })
// (默认 0 关; 频繁急停/强转弯用 .5 部分补偿)
// 传送/切场景时:resetChaseCam(st); // 清通道残留,下帧首帧语义重新吸附
function frame(target, dt, w, h) {
  let r = chaseStep(st, target, dt);
  // 落地防穿:机位可能进地形时先收线段
  const clip = heightfieldAntiClip(target.pos, r.pos, heightAt, { margin: .5 });
  r = { ...r, pos: clip.pos };
  camera.position.set(...r.pos);
  camera.lookAt(...r.lookAt);
  camera.rotateZ(r.roll);
  camera.fov = aspectFov(r.fov, w / h);
  camera.updateProjectionMatrix();
}
// 相机挂路样条(轨道制):pos 在 s、注视 s+lookAhead
const rail = splineChasePose(points, s, 5 + .25 * speed, { closed: true });
// 跟随相机防山体遮挡:前馈抬 pitch/拉远,焦点大位移才重算
const f = terrainFraming(eye, focus, heightAt);
const adj = framingAdjust(pitch, dist, f.occluded, dt,
  { basePitch: normalPitch, baseDist: normalDist }); // clear 回常态取景,不塌陷
if (shouldReframe(focus, lastFocus, 1.5)) lastFocus = focus;
// DOM 负空间:主体摆进 UI 面板之外
const o = viewOffsetForRects(panels, { w: innerWidth, h: innerHeight });
camera.setViewOffset(o.fullWidth, o.fullHeight, o.x, o.y, o.w, o.h);
// 跟随物净空与导演镜头
if (obbClearance(chasePos, dragonOBB(t)) < .8) pullCloser();
const wgt = directorWindow(s, { start: 40, end: 70, fadeIn: 3, fadeOut: 4 });
const pose = mixPose(heroPose, chasePose, blendHeroToChase(u));
shakeAmp = joltGain(zoom01) * impulse;
```

## 验证记录
- 单测覆盖点:chase 30/120fps 轨迹一致(容差)/匀速目标收敛到解析稳态
  (后方 dist+2ζv/ω,二阶系统斜坡跟踪误差)/roll 符号随横向加速度/fov 随速度
  单调/确定性(两次运行逐位同)/首帧 lookAt 恰在目标前方、fov=fovBase
  （2026-12-19 回归）;spline 闭合回绕(s 与 s+total 同位)、注视点
  =s+lookAhead 处采样、开路径端点钳制;antiClip 机位入山体→结果高于地面+在线段上
  +二分 8 次误差≤段长/256、无遮挡不变、target 在地下返回失败标志;
  terrainFraming 有墙遮挡 tHit∈(0,1)/平地不挡;framingAdjust 被挡升过基准、
  clear 回落并停在 basePitch/baseDist、默认基准 dist 停 7 不塌陷、显式 base 0
  旧偏移语义;shouldReframe 忽略小位移;aspectFov 等比=base、窄屏更大、
  tan 半角水平 FOV 守恒;viewOffset 无 UI 居中、UI 在左→空白中心在右
  (shift>0、x=−shift,主体落于空白中心);obbClearance 内部 0、沿轴=点到面距离、
  旋转轴解析对照;directorWindow 区间外 0/中间 1/对称;blendHeroToChase 单调、
  joltGain 单调递减;守卫(非法输入抛错)。打磨回归（2026-12-19）:chase dt=Inf/超大与 cfg
  NaN/lambda 负抛错、dt=0 快照不吞转角、resetChaseCam 清残留、spline lookAhead NaN/全重合点、
  antiClip margin NaN/iter 0、terrain margin NaN/samples 非整数（2.5 曾漏检焦点端遮挡）、
  aspectFov fov≥180（旧版返负 fov）、obb 非单位轴、director/blend/jolt NaN 均抛错。
  第8轮量级回归:增益 |gain|>1e6、stiffness>1e3/damping>4 抛错（1e308 曾分别
  NaN 污染/子步挂死,timeout 隔离复现）,边界值普通运动与 dt=10 最坏单步输出有限。
- 第4轮I组回归（模糊探针真 bug）:freeSpaceCentre 250 随机布局与独立暴力枚举
  （候选边全区间对）面积逐例相等、返回矩形不与 UI 内部重叠;半幅覆盖/全覆盖
  兜底解析值。
- 第3轮G组回归:headingToCameraYaw 锚点/对合/不回绕、直喂误差公式（含 45° 陷阱）、
  vehicleStep 转弯后机位在车后注视在车前（直喂 h=0 机位落车侧负对照）、
  leadActor +z 腿对齐、本件全部 cfg 未知键抛错。
- 失败模式:标签 vel 给标量但目标实际横移时 drift 靠差分,采样稀疏会低估;
  freeSpaceCentre O(m^3),面板数上千时须先合并/筛;splineChase 弧长表 16 采样/段,
  控制点间距悬殊时 lookAhead 落点有表级误差。
- lagFeedforward 回放（2026-12-20，单测锁定）：8m/s 直线 10s，
  gain 0/.5/1 稳态滞后 1.18/0.54/−0.10m，注视滞后 0.74→−0.07m；
  默认省略 vs 显式 0 转弯剧本输出逐位一致；急停收敛名义距、
  转弯有界、gain 越界抛错。模型内回放非实渲/真机。
- UNVERIFIED: 全部增益为本包自选起始带,无真机数据——bankGain .012 rad/(m/s²)、
  surgeGain .3、driftGain .5、三通道低通 λ=8、lookAhead 5+0.25v(封顶 16)、
  fovPerSpeed .5、framingAdjust 的 pitchStep/distStep/λ、joltGain slope=3、
  terrainFraming sideProbes=0.02、antiClip margin=0.5;
  稳态后方 2ζv/ω 是二阶系统解析值,实际机位观感未实渲验证;
  drift 侧偏符号取「随滑移方向」为口味选择,未 A/B。
