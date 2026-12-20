// systems/locomotion-system @approx 角色与载具控制纯函数核:跳跃/坡沿起跳/倒立摆/自行车模型/三圆盘车体/轨道制赛车/游泳/行星空中/飞盘进动。
// 规格 spec/astra-gallery-mechanisms.md §2；本文件只放纯函数核与用法示例。
// 纪律:数值皆起始带(tuned,量级理由见行内注释);零依赖可 node 单测;未实渲验证。
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const fin=v=>Number.isFinite(v);
// 未知 cfg 键抛错(2026-12-19 第3轮G组):拼错键名曾全静默忽略、调参不生效且不报错。
// 只查 cfg/profile/overrides 对象,不查 state/input 等数据对象(实体带额外字段合法)。
// 例外白名单:vehicleStep 接受 VEHICLE_PROFILES 的 radius/eyeHeight/camDist/camPitch
// (载具表与操控表合并喂入是既有跨喂用法,这四键由相机/车体读、本件只认不读)。
const noUnknownCfg=(cfg,keys,name)=>{
  for(const k of Object.keys(cfg||{}))
    if(!keys.includes(k))throw new Error(name+' 未知 cfg 键 '+k+'(已知:'+keys.join('/')+')'); };
// dt 纪律(2026-12-19 打磨):dt 须有限≥0——Inf 曾让子步循环挂死/累加器 alpha 变 NaN 永久污染;
// 子步型(pendulum/vehicle/rail/radial)另限 dt≤60s,长卡顿走 accumulator 丢弃,不要硬塞大 dt。

// ---------- §2.1 跳跃输入层(缓冲+土狼+松键截断+空中pop) ----------
// state={buffer,coyote,popLeft,cut,jumpActive} 全为秒计计时器;input={jumpPressed,jumpHeld,grounded,vy}。
// 返回 jumpSpeed=本帧竖直冲量(m/s,上正;跳=jumpSpeed,pop=popSpeed),cutMul=截断系数(仅触发帧≠1),
// events=['jump'|'pop'|'cut']。buffer/coyote 按秒衰减 → 30/120fps 行为一致(单测锁定)。
export function jumperStep(state,input,cfg,dt){
  noUnknownCfg(cfg,['bufferTime','coyoteTime','releaseCut','popMax','jumpSpeed','popSpeed'],'jumperStep');
  if(!fin(cfg.bufferTime)||!(cfg.bufferTime>0)||!fin(cfg.coyoteTime)||!(cfg.coyoteTime>0)
    ||!(cfg.releaseCut>0&&cfg.releaseCut<=1)||!Number.isInteger(cfg.popMax)||cfg.popMax<0
    ||!fin(cfg.jumpSpeed)||!(cfg.jumpSpeed>0)||!fin(cfg.popSpeed)||!(cfg.popSpeed>0)
    ||!fin(dt)||dt<0||!fin(input.vy)
    ||(state.buffer!==undefined&&!fin(state.buffer))
    ||(state.coyote!==undefined&&!fin(state.coyote))
    ||(state.popLeft!==undefined&&!fin(state.popLeft)))
    throw new Error('jumperStep cfg/dt/state 非法');
  const s={...state};
  s.buffer=Math.max(0,(s.buffer??0)-dt);
  if(s.popLeft===undefined)s.popLeft=cfg.popMax; // 空中起步的新状态也带满 pop 次数
  // grounded 滞后守卫(2026-12-19 C线探针):起跳后物理接触常滞后一帧才清,
  // 旧版该帧把 coyote/pop 全额回填,离地后窗内再按=无 pop 的二次起跳。
  // jumpActive 且 vy>0(已在上升)时 grounded 必是滞后读数,按空中处理;
  // vy 须回喂真实竖直速度(脚本式 vy=0 的调用方守卫不激活,口径不变)。
  const grounded=input.grounded&&!(s.jumpActive&&input.vy>0);
  if(grounded){ s.coyote=cfg.coyoteTime; s.popLeft=cfg.popMax; s.cut=false; s.jumpActive=false; }
  else s.coyote=Math.max(0,(s.coyote??0)-dt);
  if(input.jumpPressed)s.buffer=cfg.bufferTime;
  let jumpSpeed=0,cutMul=1; const events=[];
  if(s.buffer>0&&(grounded||s.coyote>0)){
    jumpSpeed=cfg.jumpSpeed; s.buffer=0; s.coyote=0; s.cut=false; s.jumpActive=true; events.push('jump');
  }else if(input.jumpPressed&&!grounded&&s.coyote<=0&&s.popLeft>0){
    // pop 兑现同一次按键:必须清 buffer,否则 buffer 残留会在落地帧再兑现一次 jump(一次按键两次起跳)
    jumpSpeed=cfg.popSpeed; s.popLeft--; s.buffer=0; s.jumpActive=true; events.push('pop');
  }
  // 截断锁存一次:凡本次跳跃/ pop 抬升期间松键且仍在上升,竖直速度乘 releaseCut,不逐帧重复
  if(!input.jumpHeld&&input.vy>0&&s.jumpActive&&!s.cut){
    cutMul=cfg.releaseCut; s.cut=true; events.push('cut');
  }
  return{state:s,jumpSpeed,cutMul,events};
}

// ---------- §2.2 坡沿起跳(上坡沿离地且速度≥阈值) ----------
export function slopeLaunch(grade,speed,cfg={}){
  noUnknownCfg(cfg,['minSpeed','vyMax'],'slopeLaunch');
  const{minSpeed=4,vyMax=9}=cfg; // 4m/s≈快跑,再慢像绊一下;9m/s≈g 下 ~4m 腾空上限
  if(!fin(speed)||speed<0||!fin(grade)||!fin(minSpeed)||minSpeed<0||!fin(vyMax)||!(vyMax>0))
    throw new Error('slopeLaunch 入参非法');
  if(!(grade>0)||speed<minSpeed)return{launch:false,vy:0,vh:speed};
  const h=Math.hypot(1,grade); // sin(atan g)=g/h,cos(atan g)=1/h
  return{launch:true,vy:Math.min(vyMax,speed*grade/h),vh:speed/h};
}

// ---------- §2.3 着陆判分(俯仰误差 rad → clean/good/crash) ----------
export function landingGrade(pitchError,cfg={}){
  noUnknownCfg(cfg,['cleanMax','goodMax'],'landingGrade');
  const{cleanMax=.2,goodMax=.5}=cfg; // ±11° 干净 / ±29° 可救:起始带,自定不抄源
  if(!isFinite(pitchError)||!(cleanMax>0&&goodMax>cleanMax))throw new Error('landingGrade 入参非法');
  const e=Math.abs(pitchError);
  return e<=cleanMax?'clean':e<=goodMax?'good':'crash';
}

// ---------- §2.4 空中自动整平(指数趋零,无过冲,帧率无关) ----------
export function autoLevelStep(pose,dt,rate=8){ // 8/s:~0.3s 衰减 90%,利落不僵
  if(!fin(rate)||!(rate>0)||!fin(dt)||dt<0||!fin(pose.pitch)||!fin(pose.roll))
    throw new Error('autoLevelStep rate/dt/pose 非法');
  const k=Math.exp(-rate*Math.max(0,dt));
  return{pitch:pose.pitch*k,roll:pose.roll*k};
}

// ---------- §2.5 倒立摆(独轮车/走钢丝) ----------
// α=(g/len−k(v))·sin(tilt)−c·ω+noise;k 随速度升:静止 kLow(远小于 g/len,最难站),
// 满速 kHigh(≥g/len,近自稳)——「速度低更难站」。子步 1/120 防爆且轨迹帧率无关。
export function pendulumStep(state,speed,noise,cfg={},dt){
  noUnknownCfg(cfg,['g','len','kLow','kHigh','vmax','c','p'],'pendulumStep');
  const{g=9.8,len=1.0,kLow=2,kHigh=11,vmax=6,c=1.8,p=1.5}=cfg; // len≈轮触点到骑手质心 ~1m
  if(![g,len,kLow,kHigh,vmax,c,p,speed,noise,state.tilt,state.omega].every(fin)
    ||!(len>0)||!(vmax>0)||c<0||p<0||!fin(dt)||dt<0||dt>60) // dt=NaN 时 dt<0/dt>60 皆假,旧版静默返原状态(第4轮I组)
    throw new Error('pendulumStep 入参非法(dt∈[0,60])');
  const u=clamp(speed/vmax,0,1);
  const k=kLow+(kHigh-kLow)*(1-Math.pow(1-u,p));
  let{tilt,omega}=state;
  const n=Math.max(1,Math.ceil(dt/(1/120))),h=dt/n;
  for(let i=0;i<n;i++){
    omega+=((g/len-k)*Math.sin(tilt)-c*omega+noise)*h;
    tilt+=omega*h;
  }
  return{tilt,omega,k};
}

// ---------- §2.6 自行车模型(tanh 饱和轮胎) ----------
// 航向约定:state.yaw 是 heading 族(自 +x 起算,平面 (x,y) 第二轴映射世界 +z),
// 不是 camera-feel chaseStep 的 yaw(自 +z 起算)。喂追逐相机先过
// camera-feel headingToCameraYaw(yaw)=π/2-yaw,直喂朝向误差 π/2-2yaw(回绕取绝对)
// 且转向感反转(登记 spec §15 第6项)。discBodyResolve 同族。
// state={x,y,yaw,v,beta,r}:r=偏航角速率(比任务书多存一项,写回式状态,已在返回中说明)。
// 单位约定:grip*/latAccel 为 m/s²(侧向加速度上限,tanh 保证 ≤grip);engineForce/brakeForce 为 N;
// drag 为 N·s²/m²(终速=√(engineForce/drag));舵角随速度收缩;手刹按比例砍后 grip 出漂移;
// assist=true 时按 β 符号反打舵:左转漂移 β<0→减舵、右转漂移 β>0→加舵(向速度方向反打),抑制甩尾。
// (2026-12-19 修订:旧版符号反了,实为顺 β 加舵助旋,手刹漂移 69° 不回收;翻转后回收到 ~9°。)
export const HANDLING_DEFAULTS={
  mass:1200,wheelbase:2.6,engineForce:7600,brakeForce:13000,drag:2.5,
  gripFront:11.5,gripRear:10.5,maxSteer:.55,steerFalloff:15, // ≈1.1g 加速/1g 侧向/31°满舵,15m/s 舵效减半
  kSlip:6,handbrakeGrip:.35,inertia:0,assist:false,assistGain:1.1,betaAssist:.25,
  rMax:3 }; // rMax:偏航角速率上限 rad/s(起始带;深自旋时饱和力矩不对称会让 r 线性无界增长,封顶为有界甜甜圈)
export function tireLateral(slip,grip,kSlip=6){
  if(!fin(slip)||!fin(grip)||grip<0||!fin(kSlip)||kSlip<0)throw new Error('tireLateral 入参非法');
  return -grip*Math.tanh(slip*kSlip); }
export function vehicleStep(state,input,profile,dt){
  noUnknownCfg(profile,[...Object.keys(HANDLING_DEFAULTS),'topSpeed',
    'radius','eyeHeight','camDist','camPitch'],'vehicleStep');
  if(!fin(dt)||dt<0||dt>60)throw new Error('vehicleStep dt∈[0,60]');
  for(const key of['throttle','steer'])
    if(!(-1<=input[key]&&input[key]<=1))throw new Error('vehicleStep '+key+' 超出[-1,1]');
  for(const key of['brake','handbrake']) // 负刹车曾静默变加速,负手刹无语义:只收 [0,1]
    if(!(0<=input[key]&&input[key]<=1))throw new Error('vehicleStep '+key+' 超出[0,1]');
  if(![state.x,state.y,state.yaw,state.v,state.beta,state.r].every(fin))
    throw new Error('vehicleStep state 非法');
  const p={...HANDLING_DEFAULTS,...profile};
  if(![p.mass,p.wheelbase,p.engineForce,p.brakeForce,p.drag,p.gripFront,p.gripRear,
      p.maxSteer,p.steerFalloff,p.kSlip,p.handbrakeGrip,p.inertia,p.assistGain,
      p.betaAssist,p.rMax].every(fin)
    ||!(p.mass>0)||!(p.wheelbase>0)||!(p.steerFalloff>0)||!(p.rMax>0)||!(p.betaAssist>0)
    ||p.engineForce<0||p.brakeForce<0||p.drag<0||p.gripFront<0||p.gripRear<0
    ||p.maxSteer<0||p.kSlip<0||p.inertia<0||!(p.handbrakeGrip>=0&&p.handbrakeGrip<=1)
    ||(p.topSpeed!==undefined&&!(fin(p.topSpeed)&&p.topSpeed>0)))
    // drag=0 合法(无阻力滑行/稳态圆周标定):此时无 topSpeed 则终速不钳,油门下 v 无界是物理不是 bug;
    // engineForce=0 同合法(无动力滑行),见下方 vTop 退化处理。
    throw new Error('vehicleStep profile 非法');
  if(dt===0)return{state:{...state},driftDeg:Math.abs(state.beta)*180/Math.PI,latAccel:0};
  const L=p.wheelbase,lf=L/2,lr=L/2,Iz=p.inertia>0?p.inertia:p.mass*L*L/4; // 回转半径≈L/2,且保证 1/120 子步下偏航模稳定
  // vTop 退化(第4轮I组):engineForce=0 且 drag=0 时 √(0/0)=NaN 污染 v;
  // engineForce=0、drag>0 时 √(0/drag)=0 把滑行 v 瞬间钳到 0。两者都不是
  // 「终速」——无动力/无阻力时没有由动力平衡决定的终速,不钳(要钳显式
  // 给 topSpeed)。仅 engineForce>0 且 drag>0 才用 √(engineForce/drag)。
  const vTop=p.topSpeed>0?p.topSpeed
    :(p.engineForce>0&&p.drag>0)?Math.sqrt(p.engineForce/p.drag):Infinity;
  let{x,y,yaw,v,beta,r}=state;
  let vy=v*Math.tan(clamp(beta,-1.2,1.2)),latAccel=0;
  const n=Math.max(1,Math.round(dt/(1/120))),h=dt/n; // 固定子步:30/60/120fps 轨迹逐位一致
  for(let i=0;i<n;i++){
    let delta=input.steer*p.maxSteer/(1+Math.abs(v)/p.steerFalloff);
    if(v<0)delta=-delta; // 倒车转向反号:运动学 yawRate≈v/L·tan(delta),v<0 时同舵角偏航方向相反(assist 反打不随之翻,见下)
    if(p.assist)delta+=p.assistGain*p.maxSteer*clamp(beta/p.betaAssist,-1,1); // 反打:β<0(左漂)减舵
    const spd=Math.max(Math.abs(v),1.2); // 低速冻结滑移角,防除零与原地抖动
    const slipF=Math.atan2(vy+r*lf,spd)-delta,slipR=Math.atan2(vy-r*lr,spd);
    const gRear=p.gripRear*(1-(1-p.handbrakeGrip)*clamp(input.handbrake,0,1));
    const Fyf=tireLateral(slipF,p.gripFront,p.kSlip),Fyr=tireLateral(slipR,gRear,p.kSlip);
    latAccel=Fyf*Math.cos(delta)+Fyr; // tanh 饱和:|latAccel|≤gripFront+gripRear
    const sgn=v===0?0:Math.sign(v);
    v+=(input.throttle*p.engineForce-input.brake*p.brakeForce*sgn-p.drag*v*Math.abs(v))/p.mass*h;
    if(sgn!==0&&input.throttle===0&&Math.sign(v)!==sgn)v=0; // 制动/滑行不自行倒退
    vy+=latAccel*h-r*v*h;
    r+=p.mass*(lf*Fyf*Math.cos(delta)-lr*Fyr)/Iz*h; // Fy* 是比力,回牛顿要乘 mass
    r=clamp(r,-p.rMax,p.rMax);
    yaw+=r*h;
    const cy=Math.cos(yaw),sy=Math.sin(yaw);
    x+=(v*cy-vy*sy)*h; y+=(v*sy+vy*cy)*h;
    // 低速冻结 beta(与滑移角 1.2m/s 参考速度同口径):静止打方向曾报 57° 假漂移角;
    // 冻结保留旧值不归零,减速入爬行不跳变。beta 在 |v|≤1.2 时是保持量不是实测滑移角。
    if(Math.abs(v)>1.2)beta=Math.atan2(vy,Math.abs(v));
    v=clamp(v,-vTop*.4,vTop);
  }
  return{state:{x,y,yaw,v,beta,r},driftDeg:Math.abs(beta)*180/Math.PI,latAccel};
}

// ---------- §2.7 三圆盘车体 vs 障碍(最小平移推出+力臂偏航冲量) ----------
// discs=[{fwd,r}] 沿 yaw 前向偏置(鼻扫掠);推出带动整车位移,
// 偏航冲量=横向推出分量(叉积)×力臂 fwd×yawGain;正对碰撞横向分量为 0 → 不偏航。
export function discBodyResolve(body,discs,obstacles,cfg={}){
  noUnknownCfg(cfg,['yawGain','maxIter'],'discBodyResolve');
  const{yawGain=.9,maxIter=2}=cfg; // 0.9 rad/(m·m):一掌幅的推挤即可见转头,起始带
  if(!Array.isArray(discs)||!discs.length||!Array.isArray(obstacles)
    ||!fin(yawGain)||!Number.isInteger(maxIter)||maxIter<1||maxIter>64
    ||![body.x,body.y,body.yaw].every(fin)
    ||discs.some(d=>!fin(d.fwd)||!fin(d.r)||d.r<0)
    ||obstacles.some(o=>o.type==='circle'?(![o.x,o.y,o.r].every(fin)||o.r<0)
      :o.type==='aabb'?(![o.x0,o.x1,o.y0,o.y1].every(fin)||o.x0>o.x1||o.y0>o.y1):false))
    throw new Error('discBodyResolve 入参非法');
  const b={...body}; let hit=false,normal=[0,0];
  const apply=(nx,ny,depth,fwd)=>{
    hit=true; b.x+=nx*depth; b.y+=ny*depth;
    const lat=Math.cos(b.yaw)*ny-Math.sin(b.yaw)*nx;
    b.yaw+=lat*fwd*yawGain; normal=[nx,ny];
  };
  for(let it=0;it<maxIter;it++){
    let touched=false;
    for(const d of discs)for(const o of obstacles){
      const cx=b.x+Math.cos(b.yaw)*d.fwd,cy=b.y+Math.sin(b.yaw)*d.fwd;
      if(o.type==='circle'){
        const dx=cx-o.x,dy=cy-o.y,dist=Math.hypot(dx,dy),pen=d.r+o.r-dist;
        if(pen>0){
          if(dist>1e-12)apply(dx/dist,dy/dist,pen,d.fwd);
          else apply(Math.cos(b.yaw),Math.sin(b.yaw),pen,d.fwd);
          // 盘心与圆心重合(第4轮I组):方向无定义,旧版 normal=[0,0] hit 却
          // 不推出。沿车体前向确定推出 pen(恰分离到相切);该方向横向分量
          // 为 0,不附带偏航冲量。dist 极小非零时同走此支,残余穿透 ≤2e-12。
          touched=true;}
      }else if(o.type==='aabb'){
        const qx=clamp(cx,o.x0,o.x1),qy=clamp(cy,o.y0,o.y1);
        const dx=cx-qx,dy=cy-qy,dist=Math.hypot(dx,dy);
        if(dist>1e-12){ if(dist<d.r){apply(dx/dist,dy/dist,d.r-dist,d.fwd);touched=true;} }
        else{
          // 盘心入盒:沿最浅面推出
          const faces=[[-1,0,d.r+(cx-o.x0)],[1,0,d.r+(o.x1-cx)],[0,-1,d.r+(cy-o.y0)],[0,1,d.r+(o.y1-cy)]];
          let best=faces[0]; for(const f of faces)if(f[2]<best[2])best=f;
          apply(best[0],best[1],best[2],d.fwd); touched=true;
        }
      }else throw new Error('discBodyResolve 未知障碍类型 '+o.type);
    }
    if(!touched)break;
  }
  return{body:b,hit,normal};
}

// ---------- §2.8 固定步进累加器(帧率无关) ----------
export function createAccumulator(h,maxSteps=4){
  if(!fin(h)||!(h>0)||!Number.isInteger(maxSteps)||maxSteps<1)
    throw new Error('createAccumulator h>0,maxSteps 整数>=1');
  return{h,maxSteps,alpha:0};
}
export function pump(acc,dt){
  // maxSteps 同 createAccumulator 口径复验(第6轮M组):手搭状态 maxSteps=NaN
  // 曾让 steps/alpha 全 NaN 永久污染,2.5 曾返 steps=2.5(步数非整数)。
  if(!acc||!fin(dt)||dt<0||!fin(acc.alpha)||!fin(acc.h)||!(acc.h>0)
    ||!Number.isInteger(acc.maxSteps)||acc.maxSteps<1)
    throw new Error('pump dt/alpha/h/maxSteps 非法(maxSteps 整数>=1)');
  acc.alpha+=dt;
  const steps=Math.min(acc.maxSteps,Math.floor(acc.alpha/acc.h)); // 上限防死亡螺旋
  acc.alpha-=steps*acc.h;
  // 达上限仍有整步积压:丢弃整步部分只留 <h 的相位余量,否则卡顿后每帧满步追帧(死亡螺旋换个形态);
  // dropped=本次丢弃的秒数(新增字段,向后兼容),调用方可据此知道模拟时间被跳过
  let dropped=0;
  if(steps===acc.maxSteps&&acc.alpha>=acc.h){
    dropped=Math.floor(acc.alpha/acc.h)*acc.h;
    acc.alpha-=dropped;
  }
  return{steps,alpha:acc.alpha,dropped};
}

// ---------- §2.9 轨道制赛车(闭合中心线弧长表 + {s,d,v,vd}) ----------
// 约定:采样点=[x,y,z],y 为高;right=f×up(y 上);κ 左转为正;d 沿 right;
// 修正 s+=v·dt·(1−κ·d):左转内侧 d<0 因子>1(内圈 s 推进快),外侧 d>0 因子<1(外侧每单位 s 路程更长)。
const courseCache=new WeakMap(); // 按引用缓存弧长表,纯函数口径不变
function courseTable(course){
  if(!Array.isArray(course)||course.length<3)throw new Error('course 采样点>=3');
  const orig=course;
  let t=courseCache.get(orig); if(t)return t;
  if(course.some(pt=>!Array.isArray(pt)||pt.length!==3||!pt.every(fin)))
    throw new Error('course 采样点须有限 [x,y,z]');
  // 连续重复点先滤掉:零长段航向 atan2(0,0)=0 会给相邻段造假转角(探针:曲率翻倍)。
  // 闭合回路常把首点抄到末尾——末点与前一点不重复、只与首点重复,连续去重
  // 滤不掉它,回绕段(末点→首点)零长、航向 0 把首段曲率归零(第6轮M组探针:
  // 方形回路 s=5 处 κ=-0.1571,加闭合首点变 -0)。故再剥掉与首点重合的末点
  // (可多层)。course 按引用缓存,视为不可变,改点须换新数组。
  course=course.filter((pt,i)=>{const q=course[(i+course.length-1)%course.length];
    return i===0||pt[0]!==q[0]||pt[1]!==q[1]||pt[2]!==q[2];});
  while(course.length>1){const a=course[0],b=course[course.length-1];
    if(a[0]===b[0]&&a[1]===b[1]&&a[2]===b[2])course.pop();else break;}
  if(course.length<3)throw new Error('course 去重后采样点>=3');
  const n=course.length,cum=[0],heads=[],planar=[];
  for(let i=0;i<n;i++){
    const a=course[i],b=course[(i+1)%n];
    cum.push(cum[i]+Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]));
    planar.push(Math.hypot(b[0]-a[0],b[2]-a[2]));
    heads.push(Math.atan2(b[2]-a[2],b[0]-a[0]));
  }
  // 量级守卫(第8轮):坐标 1e308 时段长有限但总长累加溢出 Inf,s%Inf 与
  // 插值全变 NaN 且 total:Inf 静默返回。真总长超 double 上限无有限值可
  // 保语义,抛错;段长本身溢出(异号极值坐标)同由此处 cum 非有限抓住。
  if(!fin(cum[n]))throw new Error('course 总长溢出(坐标量级过大)');
  if(!(cum[n]>0))throw new Error('course 总长须>0');
  const segs=[];
  for(let i=0;i<n;i++){
    const prev=(i-1+n)%n,a=course[i],b=course[(i+1)%n],len=cum[i+1]-cum[i];
    let dh=heads[i]-heads[prev];
    while(dh>Math.PI)dh-=2*Math.PI;
    while(dh<-Math.PI)dh+=2*Math.PI;
    const ux=(b[0]-a[0])/len,uy=(b[1]-a[1])/len,uz=(b[2]-a[2])/len;
    const pl=Math.hypot(ux,uz);
    segs.push({a,len,ux,uy,uz,
      // 竖直段 right 回退(第8轮):pl=0 时 f×up 退化,旧版 right=[0,0,0],
      // d 偏移被静默吞掉且 right 非单位。先置 null,下方回退上一非竖直段
      // 的 right(进入竖直段的帧连续性);全竖直回路无航向可承,兜底 +x。
      right:pl>0?[-uz/pl,0,ux/pl]:null,
      k:-dh/Math.max(1e-9,(planar[prev]+planar[i])/2)}); // κ 左转为正(atan2(z,x) 角增=右转,故取负)
  }
  for(let i=0;i<n;i++)if(!segs[i].right){
    let r=[1,0,0];
    for(let j=1;j<=n;j++){const q=segs[(i-j+n)%n].right;if(q){r=q;break;}}
    segs[i].right=r; }
  t={total:cum[n],cum,segs,n}; courseCache.set(orig,t); return t;
}
export function roadFrame(course,s,d=0){
  if(!isFinite(s)||!isFinite(d))throw new Error('roadFrame s,d 须有限');
  const tab=courseTable(course);
  s=((s%tab.total)+tab.total)%tab.total;
  let i=0; while(i<tab.n-1&&s>=tab.cum[i+1])i++;
  const g=tab.segs[i],u=(s-tab.cum[i])/g.len;
  const px=g.a[0]+g.ux*g.len*u,py=g.a[1]+g.uy*g.len*u,pz=g.a[2]+g.uz*g.len*u;
  const right=g.right;
  return{pos:[px+right[0]*d,py,pz+right[2]*d],tangent:[g.ux,g.uy,g.uz],right:right.slice(),
    grade:g.uy,bank:0,curvature:g.k,total:tab.total,s};
}
export function railStep(state,input,cfg,dt){
  noUnknownCfg(cfg,['course','accel','brakeDecel','drag','latSpeed','dMax','wallBounce','g','top'],'railStep');
  const c={accel:6,brakeDecel:12,drag:.06,latSpeed:6,dMax:6,wallBounce:.4,g:9.8,top:60,...cfg};
  if(!fin(dt)||dt<0||dt>60||!c.course)throw new Error('railStep dt∈[0,60] 且 cfg 须含 course');
  if(![c.accel,c.brakeDecel,c.drag,c.latSpeed,c.dMax,c.wallBounce,c.g,c.top,
      state.s,state.d,state.v,state.vd].every(fin)
    ||c.latSpeed<0||c.dMax<0||c.wallBounce<0||c.top<0)
    throw new Error('railStep cfg/state 非法');
  for(const key of['throttle','steer']) // 与 vehicleStep 同输入契约:模拟量 ∈[-1,1],超界抛错不静默放大
    if(!(-1<=input[key]&&input[key]<=1))throw new Error('railStep '+key+' 超出[-1,1]');
  if(!(0<=input.brake&&input.brake<=1))throw new Error('railStep brake 超出[0,1]');
  if(dt===0)return{state:{...state},frame:roadFrame(c.course,state.s,state.d)};
  let{s,d,v,vd}=state;
  const n=Math.max(1,Math.round(dt/(1/120))),h=dt/n;
  for(let i=0;i<n;i++){
    const f=roadFrame(c.course,s,0);
    v+=(input.throttle*c.accel-input.brake*c.brakeDecel-c.drag*v-f.grade*c.g)*h; // 坡度直接进加速度
    v=clamp(v,0,c.top);
    vd=input.steer*c.latSpeed;
    d+=vd*h;
    if(Math.abs(d)>c.dMax){ d=clamp(d,-c.dMax,c.dMax); vd=-vd*c.wallBounce; } // 撞墙反弹
    s=f.s+v*(1-f.curvature*d)*h;
  }
  return{state:{s,d,v,vd},frame:roadFrame(c.course,s,d)};
}

// ---------- §2.10 载具模式表(一行一形态;第三人称追尾构图典型量级) ----------
export const VEHICLE_PROFILES={
  walk:{radius:.3,eyeHeight:1.55,camDist:4.2,camPitch:.18,topSpeed:3},
  bike:{radius:.45,eyeHeight:1.5,camDist:5.2,camPitch:.22,topSpeed:13},
  car:{radius:1.1,eyeHeight:1.15,camDist:7.5,camPitch:.30,topSpeed:55},
  boat:{radius:1.4,eyeHeight:1.35,camDist:9.0,camPitch:.28,topSpeed:22},
};
Object.freeze(VEHICLE_PROFILES); // 表只读:vehicleProfile 每次合并出新对象
export function vehicleProfile(mode,overrides){
  // hasOwn 防 'constructor'/'__proto__' 命中原型链静默返回 {}(探针实测)
  if(!Object.hasOwn(VEHICLE_PROFILES,mode))throw new Error('vehicleProfile 未知模式 '+mode);
  noUnknownCfg(overrides,['radius','eyeHeight','camDist','camPitch','topSpeed'],'vehicleProfile');
  const base=VEHICLE_PROFILES[mode];
  for(const k of['radius','eyeHeight','camDist','topSpeed'])
    if(overrides&&overrides[k]!==undefined&&!(fin(overrides[k])&&overrides[k]>0))
      throw new Error('vehicleProfile '+k+'>0');
  if(overrides&&overrides.camPitch!==undefined&&!fin(overrides.camPitch))
    throw new Error('vehicleProfile camPitch 须有限');
  return Object.freeze({...base,...overrides});
}

// ---------- §2.11 钢丝垂度(杆间抛物线 y=线性插值−sag·4u(1−u)) ----------
function sagSeg(posts,x,cfg){
  noUnknownCfg(cfg,['sagPerM'],'sagWireY/sagSlope');
  const{sagPerM=.02}=cfg; // 10m 跨垂 ~0.2m:目测钢缆量级
  if(!Array.isArray(posts)||posts.length<2)throw new Error('sagWireY 杆>=2');
  if(!fin(x)||!fin(sagPerM)||posts.some(pt=>!fin(pt.x)||!fin(pt.y)))
    throw new Error('sagWireY x/sagPerM/杆坐标须有限');
  let i=0;
  while(i<posts.length-1){
    if(!(posts[i+1].x>posts[i].x))throw new Error('sagWireY 杆 x 须严格递增');
    if(x<posts[i+1].x)break;
    i++;
  }
  if(i===posts.length-1)i--; // 右端点归末段
  const a=posts[i],b=posts[i+1],span=b.x-a.x;
  return{a,b,span,u:clamp((x-a.x)/span,0,1),sagPerM};
}
export function sagWireY(posts,x,cfg={}){
  const q=sagSeg(posts,x,cfg);
  return q.a.y+(q.b.y-q.a.y)*q.u-q.sagPerM*q.span*4*q.u*(1-q.u);
}
export function sagSlope(posts,x,cfg={}){
  const q=sagSeg(posts,x,cfg);
  return (q.b.y-q.a.y)/q.span-q.sagPerM*4*(1-2*q.u); // 解析斜率,喂前进重力
}

// ---------- §2.12 半惯性游泳(速度指数趋近期望) ----------
export function swimStep(state,desiredVel,dt,cfg={}){
  noUnknownCfg(cfg,['rate'],'swimStep');
  const{rate=5}=cfg; // 5/s:0.46s 达期望 90%,水感半惯性
  if(!fin(rate)||!(rate>0)||!fin(dt)||dt<0
    ||![state.vx,state.vy,state.vz].every(fin)
    ||['x','y','z'].some(k=>state[k]!==undefined&&!fin(state[k]))
    ||!Array.isArray(desiredVel)||desiredVel.length!==3||!desiredVel.every(fin))
    throw new Error('swimStep rate/dt/state/desiredVel 非法');
  const k=Math.exp(-rate*dt); // exp 形式:链式=单步解析,天然帧率无关
  const m=(v,i)=>desiredVel[i]+(v-desiredVel[i])*k;
  return{x:state.x,y:state.y,z:state.z,vx:m(state.vx,0),vy:m(state.vy,1),vz:m(state.vz,2)};
}

// ---------- §2.13 行星空中方程(径向一维) ----------
// a=vt²/r−mu/r²(向外正);圆轨道 vt²=mu/r ⇒ a=0,r 不变;中心力无切向力 ⇒ 角动量 vt·r 守恒。
export function radialGravityStep(state,cfg,dt){
  noUnknownCfg(cfg,['mu'],'radialGravityStep');
  const{mu=980}=cfg; // mu=980:小行星 r=10 表面 g≈9.8 地表量级
  if(!fin(state.r)||!(state.r>0)||!fin(state.vt)||!fin(state.vr)
    ||!fin(mu)||!(mu>0)||!fin(dt)||dt<0||dt>60)
    throw new Error('radialGravityStep r,mu>0,dt∈[0,60]');
  // 1/120 子步(与 pendulum 同口径):单步 Euler 在 dt=1 时近心点被钳到 1e-4 后
  // vt 爆炸、r 飞到 1e18(探针实测);子步后 dt=1 与 dt=1/60 轨迹同量级。
  let{r,vt,vr}=state;
  const n=Math.max(1,Math.ceil(dt/(1/120))),h=dt/n;
  for(let i=0;i<n;i++){
    vr+=(vt*vt/r-mu/(r*r))*h;
    const rNext=Math.max(1e-4,r+vr*h);
    vt=vt*r/rNext; r=rNext;
  }
  return{r,vt,vr};
}

// ---------- §2.14 飞盘陀螺进动(turn/fade 线性混合近似) ----------
export function discTurnRate(speed,cfg={}){
  noUnknownCfg(cfg,['speedMax','turn','fade','gyroGain'],'discTurnRate');
  const{speedMax=18,turn=-.8,fade=1.5,gyroGain=.9}=cfg;
  // speedMax≈力量投参考速度;turn 负=高速右转,fade 正=低速左飘;gyroGain rad/s 每单位系数
  if(!fin(speed)||!fin(speedMax)||!(speedMax>0)||!fin(turn)||!fin(fade)||!fin(gyroGain))
    throw new Error('discTurnRate 入参非法');
  const w=clamp(speed/speedMax,0,1);
  return(turn*w+fade*(1-w))*gyroGain;
}
