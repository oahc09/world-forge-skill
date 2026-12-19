# camera-feel @approx

> 参考实现（可移植）：理论/参数见 spec/astra-gallery-mechanisms.md §6，本文件只留用法与验证记录。
来源: 2026-12-19 Astra Worlds 画廊提炼（机制证据世界见规格 §1；增益全部为本包自选起始带，不取自任何作品）;
单测 tests/camera-feel.test.mjs（断言数运行取，不存放）,独立评审待定,未实渲验证。

## 机制（纯函数核,零依赖）
- **追逐相机 chaseStep**: 期望机位=目标后方 dist 处抬 height,弹簧阻尼跟随
  (motion-system springStep,ω=stiffness/ζ=damping);姿态三通道低通(damp λ=8):
  surge=纵向加速度→机位拉距、drift=侧滑速度→机位侧偏+注视横移、
  bank=横向加速度(fwd·yawRate)→镜头 roll;lookAhead=base+perSpeed·speed(封顶)、
  fov=base+perSpeed·speed。vel 给数组则分解前向/横向,给标量则横向由位置差分估计。
  失败模式:目标瞬移被差分误判为高速;把 damp/spring 换成逐帧 lerp 会帧率相关。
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
  被挡 pitch/dist 线性抬升封顶,clear 用 damp(λ≈0.5)缓慢回落;焦点位移超阈值
  才重取景(防抖)。前馈(先 march 后抬)比反馈(被挡再拉)少突兀。
- **宽高比 FOV aspectFov**: aspect<ref 时竖直 fov=2·atan(tan(fovBase/2)·ref/aspect),
  半角 tan 缩放使水平 FOV 守恒,宽屏原值返回。
- **UI 负空间构图 freeSpaceCentre/viewOffsetForRects**: viewport 减去 UI 矩形
  (逐矩形切成至多 4 块,贪心保最大 32 块)得最大空白矩形;viewOffsetForRects 给出
  setViewOffset 需的 {x,y,w,h,fullWidth,fullHeight}——世界中心落在空白区中心、
  不改机位姿;另带 centre/shift(空白中心及其偏移,shift.x 为
  「主体应移向」的有符号量)。失败模式:多面板复杂布局贪心不保证全局最大空矩形;
  面板动画中每帧重测。
- **OBB 净空 obbClearance**: 点变到 OBB 局部系,per 轴 clamp 后余量取范数,
  内部恰 0(chase 相机对大型跟随物的推拉避让用)。
- **导演窗口 directorWindow**: smoothstep 进出的 0..1 窗(地标触发的运镜表用);
  blendHeroToChase(u)=smoothstep,标题镜头→追逐镜头同一插值路径的 chase 权重,
  heroWeight=1-返回值(无剪切);joltGain(zoom01)=1/(1+slope·zoom01),
  晃动幅度随缩放等级衰减、越远越小。

## 用法
```js
import { createChaseCam, chaseStep, splineChasePose, heightfieldAntiClip,
  terrainFraming, framingAdjust, shouldReframe, aspectFov,
  freeSpaceCentre, viewOffsetForRects, obbClearance,
  directorWindow, blendHeroToChase, joltGain } from './camera-feel.js';

// 追逐相机:每帧一步,输入目标{pos,yaw,vel,accel}
const st = createChaseCam({ dist: 7, height: 2.6, fovBase: 55 });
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
const adj = framingAdjust(pitch, dist, f.occluded, dt);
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
  单调/确定性(两次运行逐位同);spline 闭合回绕(s 与 s+total 同位)、注视点
  =s+lookAhead 处采样、开路径端点钳制;antiClip 机位入山体→结果高于地面+在线段上
  +二分 8 次误差≤段长/256、无遮挡不变、target 在地下返回失败标志;
  terrainFraming 有墙遮挡 tHit∈(0,1)/平地不挡;framingAdjust 被挡 pitch 升、
  clear 降且不越 max;shouldReframe 忽略小位移;aspectFov 等比=base、窄屏更大、
  tan 半角水平 FOV 守恒;viewOffset 无 UI 居中、UI 在左→空白中心在右
  (shift>0、x=−shift,主体落于空白中心);obbClearance 内部 0、沿轴=点到面距离、
  旋转轴解析对照;directorWindow 区间外 0/中间 1/对称;blendHeroToChase 单调、
  joltGain 单调递减;守卫(非法输入抛错)。
- 失败模式:标签 vel 给标量但目标实际横移时 drift 靠差分,采样稀疏会低估;
  贪心空白矩形在多面板交叠布局不保证全局最优;splineChase 弧长表 16 采样/段,
  控制点间距悬殊时 lookAhead 落点有表级误差。
- UNVERIFIED: 全部增益为本包自选起始带,无真机数据——bankGain .012 rad/(m/s²)、
  surgeGain .3、driftGain .5、三通道低通 λ=8、lookAhead 5+0.25v(封顶 16)、
  fovPerSpeed .5、framingAdjust 的 pitchStep/distStep/λ、joltGain slope=3、
  terrainFraming sideProbes=0.02、antiClip margin=0.5;
  稳态后方 2ζv/ω 是二阶系统解析值,实际机位观感未实渲验证;
  drift 侧偏符号取「随滑移方向」为口味选择,未 A/B。
