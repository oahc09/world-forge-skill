// systems/camera-feel @approx 镜头手感与取景纯函数核:弹簧追逐相机三通道姿态/样条机位/高度场防穿地/地形前馈取景/宽高比FOV/UI负空间viewOffset/OBB净空/导演窗口。
// 规格 spec/astra-gallery-mechanisms.md §6；本文件只放纯函数核与用法示例。
// 纪律:数值皆本包起始带(自选,不取自任何作品;无真机标定);零依赖可node单测;未实渲验证。
import { damp, springStep } from './motion-system.js';

const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const clamp01=v=>clamp(v,0,1);
const lerp=(a,b,t)=>a+(b-a)*t;
const D2R=Math.PI/180;
const smooth01=u=>{u=clamp01(u);return u*u*(3-2*u);};
const isV3=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const add3=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const sub3=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const scale3=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
const dot3=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const len3=a=>Math.hypot(a[0],a[1],a[2]);
const wrapAngle=a=>{a=(a+Math.PI)%(2*Math.PI);if(a<0)a+=2*Math.PI;return a-Math.PI;};
// 未知 cfg 键抛错(2026-12-19 第3轮G组):拼错键名曾全静默忽略、调参不生效且不报错。
// 本包入参纪律一律抛错(无 console.warn 先例,纯函数核不留隐藏状态),故不设 warn 通道。
// 只查 cfg/opts 对象,不查 state/target 等数据对象(实体对象带额外字段是合法用法)。
const noUnknownCfg=(cfg,keys,name)=>{
  for(const k of Object.keys(cfg||{}))
    if(!keys.includes(k))throw new Error(name+' 未知 cfg 键 '+k+'(已知:'+keys.join('/')+')'); };

// ---------- yaw 原点换算:heading 族 <-> chase yaw(跨件约定,登记 spec §15 第6项) ----------
// heading 族(自 +x 起算,前向 (cos h, sin h),平面第二轴映射到世界 +z):
//   locomotion vehicleStep/discBodyResolve 的 (x,y) yaw、nav leadActor 的
//   atan2(tz,tx)、nav purePursuit/recycleOutOfView 的 (x,y) yaw、
//   locomotion roadFrame 切向的 atan2(uz,ux)。
// chase yaw(自 +z 起算,前向 hd=[sin yaw,0,cos yaw],绕 +y 正向=左转)。
// 两者不是常数偏移:heading 增大是右转(+x 转向 +z)、chase yaw 增大是左转,
// 换算带符号翻转 yaw=π/2-h。heading 直喂 chase 的朝向误差=π/2-2h(回绕到 [-π,π] 取绝对):
// h=0/π/2 时差 90°,h=π/4 时恰好为 0(拿 45° 测会误判「没问题」),h<0 时可超 90°。
// 不回绕:保持连续性供插值与 yawRate 差分(chaseStep 内部 wrapAngle 处理跳变)。
// 若调用方把平面第二轴映射到 -z(y 向北),公式变 π/2+h 且转向符号随之翻,
// 那是另一套映射,须在调用方显式声明,不能套用本换算。
export function headingToCameraYaw(heading){
  if(!Number.isFinite(heading))throw new Error('headingToCameraYaw heading 须有限');
  return Math.PI/2-heading; }
export function cameraYawToHeading(yaw){
  if(!Number.isFinite(yaw))throw new Error('cameraYawToHeading yaw 须有限');
  return Math.PI/2-yaw; }

// ---------- 追逐相机:弹簧阻尼跟随+姿态三通道低通(surge/drift/bank),前视随速度 ----------
const CHASE_DEF={dist:7,height:2.6,stiffness:10,damping:.8,lambda:8,
  lookAheadBase:5,lookAheadPerSpeed:.25,lookAheadMax:16,lookLambda:10,
  fovBase:55,fovPerSpeed:.5,fovLambda:4,bankGain:.012,surgeGain:.3,driftGain:.5,
  lagFeedforward:0};
// lagFeedforward (2026-12-20, opt-in 默认 0=关, 兼容旧行为逐位不变):
// 弹簧追逐匀速目标的稳态滞后 ess=2ζv/ω (默认 ζ=.8/ω=10, v=8m/s
// 理论 1.28m/离散实测 1.18m, C 线回放未达自设 ≤1.0m 靶)。开启
// (0<gain≤1) 后把期望机位沿目标速度前移 gain·(2ζ/ω)·vVec、注视点
// 前移 gain·vVec/lookLambda (damp 斜坡滞后 v/λ), 稳态滞后按
// (1-gain) 比例消减 (gain=1 时离散残差约 0.1m@8m/s 前导, 非零
// 是采样离散不是标定错)。前移量封顶 distN 防高速把期望机位推过
// 目标。代价/边界: 目标急停/急转时前移量随速度估计消失, 相机
// 可能短暂前冲/切弯内侧——竞速直线跟随收益大, 频繁急停或强转弯
// 建议 gain≤.5 部分补偿。速度矢量来源: vel 数组直用 / 标量 vel
// 按 yaw 分解 (横向差分估计) / 无 vel 位置差分; 转弯时 want 的
// 旋转分量未计, 是近似前馈不是精确逆模型。首帧不前移 (落位仍
// 在名义机位)。规格 spec/astra-gallery-mechanisms.md §6。

const CHASE_KEYS=Object.keys(CHASE_DEF);
function checkChaseCfg(c){
  // cfg 全字段有限性+量纲守卫:lambda<0 曾让 damp 指数爆炸(fov→-9.5e6,探针实测),
  // dist=NaN 直接污染机位。height/gain 可负(机位在目标下/反向口味),只验有限。
  // 增益量级守卫(第8轮):surge/drift 通道钳 ±15、bank/speed 为普通运动量级,
  // gain=1e308 时乘积溢出 Inf、damp/弹簧再变 NaN 污染 pos/fov/roll(探针实测)。
  // 默认增益 ≤.5,|gain|≤1e6 已是六个数量级余量(钳制通道贡献 ≤1.5e7),
  // 超此必是单位错误而非口味,抛错不静默钳。driftGain 与三增益同类一并守。
  // 弹簧对量级守卫(第8轮续):stiffness=ω 直喂 springStep 子步数
  // n=ceil(8·ω·dt),ω=1e308 时 n 为天文数字挂死(探针 timeout 实测);
  // dt 已钳 ≤10,故钳 ω 即子步有界。默认 ω=10(≈1.6Hz),上限 1e3 是百倍
  // 余量——ω=1e3 rad/s≈159Hz、周期 6ms 已小于一帧,更硬与刚性吸附无别;
  // 此时 n≤ceil(8·1e3·10)=8e4/轴(60fps 时 ≤134/轴),单步毫秒量级。
  // damping=ζ 同弹簧对:ζ=1e308 时阻尼项溢出 NaN 污染 pos(探针实测);
  // 且 springStep 步长 h≤1/(8ω),速度阻尼因子 1-2ζωh≥1-ζ/4,ζ>8 时
  // |因子|>1 显式积分发散(ζ=20 两秒涨到 1e86),ζ=8 临界振荡——积分器
  // 本就表示不了大 ζ,非口味限制。默认 ζ=.8,上限 4(五倍,临界阻尼的
  // 四倍已极过阻尼)保证因子 ∈[0,1] 不翻号。λ 类 cfg 只进 exp 饱和、
  // 无循环,巨大有限值不挂不 NaN(探针实测),不守。
  if(!Object.values(c).every(v=>typeof v!=='number'||Number.isFinite(v))
    ||!(c.dist>0)||!(c.stiffness>0)||c.stiffness>1e3
    ||c.damping<0||c.damping>4||!(c.lambda>0)||!(c.lookLambda>0)
    ||!(c.fovLambda>0)||c.lookAheadBase<0||c.lookAheadPerSpeed<0||c.lookAheadMax<0
    ||!(c.fovBase>0&&c.fovBase<180)
    ||Math.abs(c.surgeGain)>1e6||Math.abs(c.driftGain)>1e6
    ||Math.abs(c.bankGain)>1e6||Math.abs(c.fovPerSpeed)>1e6
    ||!(c.lagFeedforward>=0&&c.lagFeedforward<=1))
    throw new Error('chase cfg 非法');
  return c; }
export function createChaseCam(cfg={}){
  noUnknownCfg(cfg,CHASE_KEYS,'createChaseCam');
  const c=checkChaseCfg({...CHASE_DEF,...(cfg||{})});
  return{cfg:c,init:false,pos:[0,0,0],vel3:[0,0,0],
    look:[0,0,0],roll:0,fov:c.fovBase,
    surge:0,drift:0,bank:0,speed:0,prevYaw:null,prevPos:null,prevFwd:null}; }
// 传送/切场景/对象池复用前重置:只翻 init=false 不够——surge/drift/bank/speed/prev*
// 残留会让首帧 fov/roll 带旧场景速度(探针:speed 残留 10.5→fov 60.3)。cfg 保留。
export function resetChaseCam(state){
  if(!state||!state.cfg)throw new Error('resetChaseCam state');
  Object.assign(state,{init:false,pos:[0,0,0],vel3:[0,0,0],look:[0,0,0],roll:0,
    fov:state.cfg.fovBase,surge:0,drift:0,bank:0,speed:0,
    prevYaw:null,prevPos:null,prevFwd:null});
  return state; }

export function chaseStep(state,target,dt,cfg={}){
  if(!state||!state.cfg)throw new Error('chaseStep state');
  if(!isV3(target.pos))throw new Error('chaseStep target.pos');
  // dt 须有限且 ≤10:Inf 曾让 springStep 子步数=Inf 挂死(探针实测);长卡顿钳 dt 或 reset。
  if(!Number.isFinite(target.yaw)||!Number.isFinite(dt)||dt<0||dt>10)
    throw new Error('chaseStep yaw/dt(dt∈[0,10])');
  if(Array.isArray(target.vel)&&!isV3(target.vel))
    throw new Error('chaseStep target.vel 数组须 [vx,vy,vz] 有限');
  if(target.accel!==undefined&&!Number.isFinite(target.accel))
    throw new Error('chaseStep target.accel 须有限(缺省才差分估计)');
  noUnknownCfg(cfg,CHASE_KEYS,'chaseStep');
  const c=checkChaseCfg({...state.cfg,...cfg});
  // dt=0 且已初始化:纯快照不消费输入——旧版照常更新 prevYaw/prevPos,
  // 暂停帧里的转角/位移被吞,恢复帧 yawRate/差分速度漏报。
  if(dt===0&&state.init)
    return{pos:state.pos.slice(),lookAt:state.look.slice(),roll:state.roll,fov:state.fov,state};
  const yaw=target.yaw,hd=[Math.sin(yaw),0,Math.cos(yaw)],rt=[Math.cos(yaw),0,-Math.sin(yaw)];
  // vel:数组给全矢量(分解前向/横向),标量给前向速度;缺省由位置差分估计
  let fwd=NaN,lat=NaN;
  if(Array.isArray(target.vel)&&target.vel.every(Number.isFinite)){
    fwd=dot3(target.vel,hd);lat=dot3(target.vel,rt); }
  else if(Number.isFinite(target.vel))fwd=target.vel;
  const dtS=Math.max(dt,1e-6);
  if(state.prevPos&&dt>0&&(!Number.isFinite(fwd)||!Number.isFinite(lat))){
    const v=scale3(sub3(target.pos,state.prevPos),1/dtS);
    if(!Number.isFinite(fwd))fwd=dot3(v,hd);
    if(!Number.isFinite(lat))lat=dot3(v,rt); }
  if(!Number.isFinite(fwd))fwd=0;
  if(!Number.isFinite(lat))lat=0;
  let acc=target.accel;
  if(!Number.isFinite(acc))acc=(state.prevFwd!=null&&dt>0)?(fwd-state.prevFwd)/dtS:0;
  // 姿态三通道低通:surge=纵向加速度→拉距,drift=侧滑→机位侧偏,bank=横向加速度→roll
  state.surge=damp(state.surge,clamp(acc,-15,15),c.lambda,dt);
  state.drift=damp(state.drift,clamp(lat,-15,15),c.lambda,dt);
  let yawRate=0;
  if(state.prevYaw!=null)yawRate=clamp(wrapAngle(yaw-state.prevYaw)/dtS,-4,4);
  state.bank=damp(state.bank,fwd*yawRate,c.lambda,dt);
  state.speed=damp(state.speed,Math.abs(fwd),c.lambda,dt);
  // surge 拉距下限(第6轮M组):surge 钳 ±15、surgeGain 默认 .3 时急刹收缩
  // 4.5m——dist=2 的近机位旧版 distN=-2.5,期望机位翻到目标前方(camZ=+2.50)。
  // 地板=min(dist, max(0.5, 0.3·dist)):保留名义距离 30% 的站距(构图不塌到
  // 目标身上),绝对下限 0.5m 约角色半径+近裁面量级;dist<0.5 的特写机位地板
  // 封顶为 dist 本身,急刹不反把相机推远。默认 dist=7 地板 2.1<7-4.5=2.5,
  // 默认口味逐位不变。此为期望机位(want)下限,弹簧瞬态过冲仍可能短暂越界。
  const distFloor=Math.min(c.dist,Math.max(.5,c.dist*.3));
  const distN=Math.max(distFloor,c.dist+c.surgeGain*state.surge);
  const side=c.driftGain*state.drift;
  const wantBase=add3(add3(sub3(target.pos,scale3(hd,distN)),[0,c.height,0]),scale3(rt,side));
  const first=!state.init;
  // 前馈前移 (gain=0 或首帧时 want===wantBase, 默认行为逐位不变)
  let velVec=null,ffShift=[0,0,0],lookShift=[0,0,0];
  if(c.lagFeedforward>0&&!first){
    if(Array.isArray(target.vel)&&target.vel.every(Number.isFinite))
      velVec=target.vel.slice();
    else if(state.prevPos&&dt>0&&!Number.isFinite(target.vel))
      velVec=scale3(sub3(target.pos,state.prevPos),1/dtS);
    else velVec=add3(scale3(hd,fwd),scale3(rt,lat));
    const capShift=v=>{const l=len3(v);
      return l>distN?scale3(v,distN/l):v;};
    ffShift=capShift(scale3(velVec,c.lagFeedforward*2*c.damping/c.stiffness));
    lookShift=capShift(scale3(velVec,c.lagFeedforward/c.lookLambda)); }
  const want=add3(wantBase,ffShift);
  if(first){state.pos=want.slice();state.vel3=scale3(hd,fwd);state.init=true;}
  else{
    for(let i=0;i<3;i++){
      const s=springStep({x:state.pos[i],v:state.vel3[i]},want[i],{omega:c.stiffness,zeta:c.damping},dt);
      state.pos[i]=s.x;state.vel3[i]=s.v; } }
  const la=Math.min(c.lookAheadMax,c.lookAheadBase+c.lookAheadPerSpeed*state.speed);
  const lookWant=add3(add3(add3(target.pos,scale3(hd,la)),scale3(rt,side*.5)),lookShift);
  // 首帧 look 直接置 lookWant(2026-12-19 修订:旧版 look 从 [0,0,0] damp,
  // 开场约半秒注视点从原点扫向目标);fov 同理首帧置目标值,不从默认 55 爬。
  if(first){state.look=lookWant.slice();
    state.fov=c.fovBase+c.fovPerSpeed*state.speed;}
  else{
    for(let i=0;i<3;i++)state.look[i]=damp(state.look[i],lookWant[i],c.lookLambda,dt);
    state.fov=damp(state.fov,c.fovBase+c.fovPerSpeed*state.speed,c.fovLambda,dt); }
  state.roll=damp(state.roll,c.bankGain*state.bank,c.lambda,dt);
  state.prevYaw=yaw;state.prevPos=target.pos.slice();state.prevFwd=fwd;
  return{pos:state.pos.slice(),lookAt:state.look.slice(),roll:state.roll,fov:state.fov,state}; }

// ---------- 样条机位:相机在路样条 s、注视 s+lookAhead;闭合须回绕 ----------
export function splineChasePose(points,s,lookAhead,opts={}){
  noUnknownCfg(opts,['closed'],'splineChasePose');
  const {closed=false}=opts;
  if(!Array.isArray(points)||points.length<2||!points.every(isV3))
    throw new Error('splineChasePose points>=2 v3');
  if(!Number.isFinite(s)||!Number.isFinite(lookAhead))
    throw new Error('splineChasePose s/lookAhead 须有限');
  const n=points.length,SEG=16,N=(closed?n:n-1)*SEG;
  // 均匀参数 Catmull-Rom;闭合邻居取模(motion-system 的 cameraPathAt 端点夹紧会污染闭合段,故本地实现)
  const idx=k=>closed?((k%n)+n)%n:clamp(k,0,n-1);
  const at=u=>{ u=clamp(u,0,closed?n:n-1);
    const i=Math.min(Math.floor(u),closed?n-1:n-2),f=u-i,out=[0,0,0];
    for(let d=0;d<3;d++){
      const p0=points[idx(i-1)][d],p1=points[idx(i)][d],p2=points[idx(i+1)][d],p3=points[idx(i+2)][d];
      const f2=f*f,f3=f2*f;
      out[d]=.5*((2*p1)+(-p0+p2)*f+(2*p0-5*p1+4*p2-p3)*f2+(-p0+3*p1-3*p2+p3)*f3); }
    return out; };
  const cum=[0];
  for(let k=1;k<=N;k++)cum.push(cum[k-1]+len3(sub3(at(k/SEG),at((k-1)/SEG))));
  const total=cum[N];
  if(!(total>0))throw new Error('splineChasePose 控制点全重合,总长 0');
  const arc=sv=>{ const v=closed?((sv%total)+total)%total:clamp(sv,0,total);
    if(v>=total)return at(closed?0:n-1);
    let lo=0,hi=N;
    while(hi-lo>1){const m=(lo+hi)>>1;cum[m]<=v?lo=m:hi=m;}
    return at((lo+(v-cum[lo])/Math.max(cum[lo+1]-cum[lo],1e-12))/SEG); };
  return{pos:arc(s),lookAt:arc(s+lookAhead),total}; }

// ---------- 高度场相机防穿地:target→camDesired 线段二分找最远的可见点 ----------
export function heightfieldAntiClip(target,camDesired,heightAt,opts={}){
  noUnknownCfg(opts,['margin','iter'],'heightfieldAntiClip');
  const {margin=.5,iter=8}=opts;
  if(!isV3(target)||!isV3(camDesired))throw new Error('antiClip v3');
  if(typeof heightAt!=='function')throw new Error('antiClip heightAt');
  if(!Number.isFinite(margin)||!Number.isInteger(iter)||iter<1||iter>64)
    throw new Error('antiClip margin 有限,iter∈[1,64] 整数');
  const pAt=t=>[lerp(target[0],camDesired[0],t),lerp(target[1],camDesired[1],t),
    lerp(target[2],camDesired[2],t)];
  // heightAt 返 NaN 时 safe 恒假→退回 target+clipped=true(fail-safe,不把相机放进未知地形)
  const safe=t=>pAt(t)[1]>=heightAt(pAt(t)[0],pAt(t)[2])+margin;
  if(safe(1))return{pos:camDesired.slice(),clipped:false};
  if(!safe(0))return{pos:target.slice(),clipped:true};
  let lo=0,hi=1;
  for(let k=0;k<iter;k++){const m=(lo+hi)/2;safe(m)?lo=m:hi=m;}
  return{pos:pAt(lo),clipped:true}; }

// ---------- 地形感知前馈取景:沿视线步进+侧向双探针;被挡抬 pitch 拉远,clear 缓回落 ----------
export function terrainFraming(eye,focus,heightAt,opts={}){
  noUnknownCfg(opts,['margin','samples','sideProbes'],'terrainFraming');
  const {margin=.5,samples=12,sideProbes=.02}=opts;
  if(!isV3(eye)||!isV3(focus))throw new Error('terrainFraming v3');
  // samples 须整数:2.5 时采样 t 最大 0.8,焦点端遮挡漏检(探针实测);Inf 会挂死
  if(typeof heightAt!=='function'||!Number.isInteger(samples)||samples<2||samples>4096
    ||!Number.isFinite(margin)||!Number.isFinite(sideProbes)||sideProbes<0)
    throw new Error('terrainFraming args');
  const dir=sub3(focus,eye),len=len3(dir);
  if(len<1e-9)return{occluded:false,tHit:1};
  const dxz=Math.hypot(dir[0],dir[2]);
  const perp=sideProbes>0&&dxz>1e-9?scale3([-dir[2]/dxz,0,dir[0]/dxz],sideProbes*len):null;
  const blocked=p=>p[1]<heightAt(p[0],p[2])+margin;
  for(let k=1;k<=samples;k++){const t=k/samples,p=add3(eye,scale3(dir,t));
    if(blocked(p))return{occluded:true,tHit:t};
    if(perp&&(blocked(add3(p,perp))||blocked(sub3(p,perp))))return{occluded:true,tHit:t}; }
  return{occluded:false,tHit:1}; }

// pitch/dist 是绝对取景量:被挡抬升封顶,clear 回落到基准 basePitch/baseDist。
// 默认 basePitch=0/baseDist=7(与 chase 默认 dist 同量级;2026-12-19 修订:旧版
// clear 向 0 damp,dist 趋 0 相机塌陷到焦点)。调用方应传自己的常态取景作基准;
// 若 pitch/dist 本就是「相对基准的偏移量」,显式传 basePitch:0,baseDist:0
// 即旧语义。基准应 ≤ maxPitch/maxDist,否则 clear 会回落到封顶之外。
export function framingAdjust(pitch,dist,occluded,dt,opts={}){
  noUnknownCfg(opts,['pitchStep','distStep','lambda','maxPitch','maxDist',
    'basePitch','baseDist'],'framingAdjust');
  const {pitchStep=.35,distStep=1.2,lambda=.5,maxPitch=.9,maxDist=14,
   basePitch=0,baseDist=7}=opts;
  if(![pitch,dist,dt,basePitch,baseDist,pitchStep,distStep,lambda,maxPitch,maxDist]
      .every(Number.isFinite)||dt<0||!(lambda>0)||pitchStep<0||distStep<0)
    throw new Error('framingAdjust num');
  if(occluded)return{pitch:Math.min(pitch+pitchStep*dt,maxPitch),
    dist:Math.min(dist+distStep*dt,maxDist)};
  return{pitch:damp(pitch,basePitch,lambda,dt),dist:damp(dist,baseDist,lambda,dt)}; }

export function shouldReframe(focus,lastFocus,threshold=1.5){
  if(!isV3(focus)||!isV3(lastFocus))throw new Error('shouldReframe v3');
  if(!Number.isFinite(threshold)||threshold<0)throw new Error('shouldReframe threshold>=0 有限');
  return len3(sub3(focus,lastFocus))>threshold; }

// ---------- 宽高比 FOV:窄屏按半角 tan 放大竖直 FOV 保水平视野 ----------
export function aspectFov(fovBaseDeg,aspect,refAspect=16/9){
  // fov∈(0,180):≥180 时 tan 半角变号,旧版返负 fov(探针:fov=200→-174)。
  // aspect 极窄时结果逼近 180 是水平视野守恒的数学结果,调用方自行钳制。
  if(!Number.isFinite(fovBaseDeg)||!(fovBaseDeg>0&&fovBaseDeg<180)
    ||!Number.isFinite(aspect)||!(aspect>0)||!Number.isFinite(refAspect)||!(refAspect>0))
    throw new Error('aspectFov fov∈(0,180),aspect/ref>0 有限');
  if(aspect>=refAspect)return fovBaseDeg;
  return 2*Math.atan(Math.tan(fovBaseDeg*D2R/2)*refAspect/aspect)/D2R; }

// ---------- UI 负空间构图:量测 UI 矩形→主体摆进空白区,setViewOffset 不改机位 ----------
export function freeSpaceCentre(uiRects,viewport){
  const W=viewport&&viewport.w,H=viewport&&viewport.h;
  if(!(W>0)||!(H>0)||!Number.isFinite(W*H))throw new Error('freeSpaceCentre viewport');
  const rects=(Array.isArray(uiRects)?uiRects:[]).map(r=>r&&{
      x0:clamp(+r.x||0,0,W),x1:clamp((+r.x||0)+(+r.w||0),0,W),
      y0:clamp(+r.y||0,0,H),y1:clamp((+r.y||0)+(+r.h||0),0,H)})
    .filter(r=>r&&r.x1-r.x0>0&&r.y1-r.y0>0);
  const full={x:0,y:0,w:W,h:H,cx:W/2,cy:H/2};
  if(!rects.length)return full;
  // 真最大空白矩形(2026-12-19 第4轮I组决策:换算法,不降 claim)。旧版逐矩形
  // 切块贪心保 32 块,随机布局 66% 次优。最优空矩形总可扩到四边各贴视口边
  // 或某 UI 矩形边,故 x 边只须取 {0,W}∪{r.x0,r.x1} 候选:枚举 x 区间
  // (O(m^2) 对,m=矩形数),区间内被 UI 占的 y 段合并后取最大 y 间隙,
  // 全程 O(m^3)(每对区间扫一遍活跃 y 段;左界右移时活跃集只增)。
  // UI 面板量级(m≲几十)可忽略;m 上千时先合并/筛掉小面板再喂。
  // 并列最大取枚举序首个(左界小、再右界小、再 y 小),确定性。
  // 与 UI 矩形贴边相切算空白(只禁内部重叠)。
  const xs=[...new Set([0,W,...rects.flatMap(r=>[r.x0,r.x1])])].sort((a,b)=>a-b);
  let best=null,bestArea=0;
  const byX0=[...rects].sort((a,b)=>a.x0-b.x0); // filter 保序,免每左界重排
  for(let i=0;i<xs.length;i++){
    if((W-xs[i])*H<=bestArea)break; // 左界再右移,理论上限只会更小
    const cand=byX0.filter(r=>r.x1>xs[i]);
    const active=[]; // 与当前 x 区间内部重叠的矩形的 y 段,按 y0 升序
    let ptr=0;
    for(let j=i+1;j<xs.length;j++){
      while(ptr<cand.length&&cand[ptr].x0<xs[j]){
        const iv=cand[ptr++];let k=active.length;
        while(k>0&&active[k-1].y0>iv.y0)k--;
        active.splice(k,0,iv); }
      const width=xs[j]-xs[i];
      if(width*H<=bestArea)continue;
      let curY=0;
      const gap=y1=>{const area=width*(y1-curY);
        if(area>bestArea){bestArea=area;
          best={x:xs[i],y:curY,w:width,h:y1-curY};} };
      for(const iv of active){
        if(iv.y0>curY)gap(iv.y0);
        if(iv.y1>curY)curY=iv.y1;
        if(curY>=H)break; }
      if(curY<H)gap(H);
    }
  }
  // 全覆盖无空白:退回全幅仅作落位兜底(中心=视口中心),不代表该处空白。
  if(!best)return full;
  return{...best,cx:best.x+best.w/2,cy:best.y+best.h/2}; }

export function viewOffsetForRects(uiRects,viewport){
  const c=freeSpaceCentre(uiRects,viewport); // 先走守卫:viewport=null 旧版先解引用抛 TypeError
  const W=viewport.w,H=viewport.h;
  // setViewOffset 语义:世界中心落在 fullWidth/2 - x → 欲落位 c.cx 取 x=W/2-c.cx(shift 为其相反数)
  return{x:W/2-c.cx,y:H/2-c.cy,w:W,h:H,fullWidth:W,fullHeight:H,
    centre:{x:c.cx,y:c.cy},shift:{x:c.cx-W/2,y:c.cy-H/2}}; }

// ---------- OBB 镜头净空:相机到大型动态物体 OBB 的最短距离 ----------
export function obbClearance(point,obb){
  if(!isV3(point))throw new Error('obbClearance point');
  if(!obb||!isV3(obb.center)||!Array.isArray(obb.half)||obb.half.length!==3
    ||!obb.half.every(h=>Number.isFinite(h)&&h>=0))throw new Error('obbClearance obb');
  if(!Array.isArray(obb.axes)||obb.axes.length!==3||!obb.axes.every(a=>isV3(a)))
    throw new Error('obbClearance axes');
  // axes 须单位向量:缩放 2 倍的轴曾把净空 2 报成 5、零轴报 0(探针实测)。
  // 只验模长不验正交——非正交轴的净空是近似,调用方保证正交归一基。
  if(obb.axes.some(a=>Math.abs(len3(a)-1)>1e-3))
    throw new Error('obbClearance axes 须单位向量');
  const d=sub3(point,obb.center);let s2=0;
  for(let i=0;i<3;i++){
    const l=dot3(d,obb.axes[i]),cl=clamp(l,-obb.half[i],obb.half[i]);
    s2+=(l-cl)*(l-cl); }
  return Math.sqrt(s2); }

// ---------- 导演窗口与混合:平滑窗进出;标题镜头→追逐镜头同路径混合 ----------
export function directorWindow(s,opts={}){
  noUnknownCfg(opts,['start','end','fadeIn','fadeOut'],'directorWindow');
  const {start=0,end=1,fadeIn=.2,fadeOut=.2}=opts;
  if(![s,start,end,fadeIn,fadeOut].every(Number.isFinite)||!(end>start))
    throw new Error('directorWindow 入参非法');
  const ramp=(x,f)=>f<=0?(x>=0?1:0):smooth01(x/f);
  return clamp01(ramp(s-start,fadeIn)*ramp(end-s,fadeOut)); }

export function blendHeroToChase(u){
  if(!Number.isFinite(u))throw new Error('blendHeroToChase u 须有限');
  return smooth01(clamp01(u));}

// ---------- 镜头 jolt 增益:幅度随缩放等级衰减,越远越小 ----------
export function joltGain(zoom01,opts={}){
  noUnknownCfg(opts,['slope'],'joltGain');
  const {slope=3}=opts;
  if(!Number.isFinite(zoom01)||!Number.isFinite(slope)||slope<0)throw new Error('joltGain args');
  return 1/(1+slope*clamp01(zoom01)); }
