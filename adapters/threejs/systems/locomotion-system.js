// systems/locomotion-system @approx 角色与载具控制纯函数核:跳跃/坡沿起跳/倒立摆/自行车模型/三圆盘车体/轨道制赛车/游泳/行星空中/飞盘进动。
// 规格 spec/astra-gallery-mechanisms.md §2；本文件只放纯函数核与用法示例。
// 纪律:数值皆起始带(tuned,量级理由见行内注释);零依赖可 node 单测;未实渲验证。
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));

// ---------- §2.1 跳跃输入层(缓冲+土狼+松键截断+空中pop) ----------
// state={buffer,coyote,popLeft,cut,jumpActive} 全为秒计计时器;input={jumpPressed,jumpHeld,grounded,vy}。
// 返回 jumpSpeed=本帧竖直冲量(m/s,上正;跳=jumpSpeed,pop=popSpeed),cutMul=截断系数(仅触发帧≠1),
// events=['jump'|'pop'|'cut']。buffer/coyote 按秒衰减 → 30/120fps 行为一致(单测锁定)。
export function jumperStep(state,input,cfg,dt){
  if(!(cfg.bufferTime>0)||!(cfg.coyoteTime>0)||!(cfg.releaseCut>0&&cfg.releaseCut<=1)
    ||!(cfg.popMax>=0)||!(cfg.jumpSpeed>0)||!(cfg.popSpeed>0)||!(dt>=0))
    throw new Error('jumperStep cfg/dt 非法');
  const s={...state};
  s.buffer=Math.max(0,(s.buffer??0)-dt);
  if(s.popLeft===undefined)s.popLeft=cfg.popMax; // 空中起步的新状态也带满 pop 次数
  if(input.grounded){ s.coyote=cfg.coyoteTime; s.popLeft=cfg.popMax; s.cut=false; s.jumpActive=false; }
  else s.coyote=Math.max(0,(s.coyote??0)-dt);
  if(input.jumpPressed)s.buffer=cfg.bufferTime;
  let jumpSpeed=0,cutMul=1; const events=[];
  if(s.buffer>0&&(input.grounded||s.coyote>0)){
    jumpSpeed=cfg.jumpSpeed; s.buffer=0; s.coyote=0; s.cut=false; s.jumpActive=true; events.push('jump');
  }else if(input.jumpPressed&&!input.grounded&&s.coyote<=0&&s.popLeft>0){
    jumpSpeed=cfg.popSpeed; s.popLeft--; s.jumpActive=true; events.push('pop');
  }
  // 截断锁存一次:凡本次跳跃/ pop 抬升期间松键且仍在上升,竖直速度乘 releaseCut,不逐帧重复
  if(!input.jumpHeld&&input.vy>0&&s.jumpActive&&!s.cut){
    cutMul=cfg.releaseCut; s.cut=true; events.push('cut');
  }
  return{state:s,jumpSpeed,cutMul,events};
}

// ---------- §2.2 坡沿起跳(上坡沿离地且速度≥阈值) ----------
export function slopeLaunch(grade,speed,cfg={}){
  const{minSpeed=4,vyMax=9}=cfg; // 4m/s≈快跑,再慢像绊一下;9m/s≈g 下 ~4m 腾空上限
  if(!(speed>=0)||!isFinite(grade)||!(vyMax>0))throw new Error('slopeLaunch 入参非法');
  if(!(grade>0)||speed<minSpeed)return{launch:false,vy:0,vh:speed};
  const h=Math.hypot(1,grade); // sin(atan g)=g/h,cos(atan g)=1/h
  return{launch:true,vy:Math.min(vyMax,speed*grade/h),vh:speed/h};
}

// ---------- §2.3 着陆判分(俯仰误差 rad → clean/good/crash) ----------
export function landingGrade(pitchError,cfg={}){
  const{cleanMax=.2,goodMax=.5}=cfg; // ±11° 干净 / ±29° 可救:起始带,自定不抄源
  if(!isFinite(pitchError)||!(cleanMax>0&&goodMax>cleanMax))throw new Error('landingGrade 入参非法');
  const e=Math.abs(pitchError);
  return e<=cleanMax?'clean':e<=goodMax?'good':'crash';
}

// ---------- §2.4 空中自动整平(指数趋零,无过冲,帧率无关) ----------
export function autoLevelStep(pose,dt,rate=8){ // 8/s:~0.3s 衰减 90%,利落不僵
  if(!(rate>0)||!(dt>=0))throw new Error('autoLevelStep rate>0,dt>=0');
  const k=Math.exp(-rate*Math.max(0,dt));
  return{pitch:pose.pitch*k,roll:pose.roll*k};
}

// ---------- §2.5 倒立摆(独轮车/走钢丝) ----------
// α=(g/len−k(v))·sin(tilt)−c·ω+noise;k 随速度升:静止 kLow(远小于 g/len,最难站),
// 满速 kHigh(≥g/len,近自稳)——「速度低更难站」。子步 1/120 防爆且轨迹帧率无关。
export function pendulumStep(state,speed,noise,cfg={},dt){
  const{g=9.8,len=1.0,kLow=2,kHigh=11,vmax=6,c=1.8,p=1.5}=cfg; // len≈轮触点到骑手质心 ~1m
  if(!(len>0)||!(vmax>0)||!(dt>=0))throw new Error('pendulumStep len,vmax>0,dt>=0');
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
// state={x,y,yaw,v,beta,r}:r=偏航角速率(比任务书多存一项,写回式状态,已在返回中说明)。
// 单位约定:grip*/latAccel 为 m/s²(侧向加速度上限,tanh 保证 ≤grip);engineForce/brakeForce 为 N;
// drag 为 N·s²/m²(终速=√(engineForce/drag));舵角随速度收缩;手刹按比例砍后 grip 出漂移;
// assist=true 时按 β 符号反打舵(β>0 → 减舵),抑制甩尾。
export const HANDLING_DEFAULTS={
  mass:1200,wheelbase:2.6,engineForce:7600,brakeForce:13000,drag:2.5,
  gripFront:11.5,gripRear:10.5,maxSteer:.55,steerFalloff:15, // ≈1.1g 加速/1g 侧向/31°满舵,15m/s 舵效减半
  kSlip:6,handbrakeGrip:.35,inertia:0,assist:false,assistGain:1.1,betaAssist:.25 };
export function tireLateral(slip,grip,kSlip=6){ return -grip*Math.tanh(slip*kSlip); }
export function vehicleStep(state,input,profile,dt){
  if(!(dt>=0))throw new Error('vehicleStep dt>=0');
  for(const key of['throttle','steer','brake','handbrake'])
    if(!(-1<=input[key]&&input[key]<=1))throw new Error('vehicleStep '+key+' 超出[-1,1]');
  const p={...HANDLING_DEFAULTS,...profile};
  const L=p.wheelbase,lf=L/2,lr=L/2,Iz=p.inertia>0?p.inertia:p.mass*L*L/4; // 回转半径≈L/2,且保证 1/120 子步下偏航模稳定
  const vTop=p.topSpeed>0?p.topSpeed:Math.sqrt(p.engineForce/p.drag);
  let{x,y,yaw,v,beta,r}=state;
  let vy=v*Math.tan(clamp(beta,-1.2,1.2)),latAccel=0;
  const n=Math.max(1,Math.round(dt/(1/120))),h=dt/n; // 固定子步:30/60/120fps 轨迹逐位一致
  for(let i=0;i<n;i++){
    let delta=input.steer*p.maxSteer/(1+Math.abs(v)/p.steerFalloff);
    if(p.assist)delta-=p.assistGain*p.maxSteer*clamp(beta/p.betaAssist,-1,1);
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
    yaw+=r*h;
    const cy=Math.cos(yaw),sy=Math.sin(yaw);
    x+=(v*cy-vy*sy)*h; y+=(v*sy+vy*cy)*h;
    beta=Math.abs(v)>.05?Math.atan2(vy,Math.abs(v)):0;
    v=clamp(v,-vTop*.4,vTop);
  }
  return{state:{x,y,yaw,v,beta,r},driftDeg:Math.abs(beta)*180/Math.PI,latAccel};
}

// ---------- §2.7 三圆盘车体 vs 障碍(最小平移推出+力臂偏航冲量) ----------
// discs=[{fwd,r}] 沿 yaw 前向偏置(鼻扫掠);推出带动整车位移,
// 偏航冲量=横向推出分量(叉积)×力臂 fwd×yawGain;正对碰撞横向分量为 0 → 不偏航。
export function discBodyResolve(body,discs,obstacles,cfg={}){
  const{yawGain=.9,maxIter=2}=cfg; // 0.9 rad/(m·m):一掌幅的推挤即可见转头,起始带
  if(!Array.isArray(discs)||!discs.length||!Array.isArray(obstacles))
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
        if(pen>0){const dd=Math.max(dist,1e-6);apply(dx/dd,dy/dd,pen,d.fwd);touched=true;}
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
  if(!(h>0)||!(maxSteps>=1))throw new Error('createAccumulator h>0');
  return{h,maxSteps,alpha:0};
}
export function pump(acc,dt){
  if(!(dt>=0))throw new Error('pump dt>=0');
  acc.alpha+=dt;
  const steps=Math.min(acc.maxSteps,Math.floor(acc.alpha/acc.h)); // 上限防死亡螺旋
  acc.alpha-=steps*acc.h;
  return{steps,alpha:acc.alpha};
}

// ---------- §2.9 轨道制赛车(闭合中心线弧长表 + {s,d,v,vd}) ----------
// 约定:采样点=[x,y,z],y 为高;right=f×up(y 上);κ 左转为正;d 沿 right;
// 修正 s+=v·dt·(1−κ·d):左转内侧 d<0 因子>1(内圈 s 推进快),外侧 d>0 因子<1(外侧每单位 s 路程更长)。
const courseCache=new WeakMap(); // 按引用缓存弧长表,纯函数口径不变
function courseTable(course){
  if(!Array.isArray(course)||course.length<3)throw new Error('course 采样点>=3');
  let t=courseCache.get(course); if(t)return t;
  const n=course.length,cum=[0],heads=[],planar=[];
  for(let i=0;i<n;i++){
    const a=course[i],b=course[(i+1)%n];
    cum.push(cum[i]+Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]));
    planar.push(Math.hypot(b[0]-a[0],b[2]-a[2]));
    heads.push(Math.atan2(b[2]-a[2],b[0]-a[0]));
  }
  const segs=[];
  for(let i=0;i<n;i++){
    const prev=(i-1+n)%n,a=course[i],b=course[(i+1)%n],len=cum[i+1]-cum[i];
    let dh=heads[i]-heads[prev];
    while(dh>Math.PI)dh-=2*Math.PI;
    while(dh<-Math.PI)dh+=2*Math.PI;
    segs.push({a,len,ux:(b[0]-a[0])/len,uy:(b[1]-a[1])/len,uz:(b[2]-a[2])/len,
      k:-dh/Math.max(1e-9,(planar[prev]+planar[i])/2)}); // κ 左转为正(atan2(z,x) 角增=右转,故取负)
  }
  t={total:cum[n],cum,segs,n}; courseCache.set(course,t); return t;
}
export function roadFrame(course,s,d=0){
  if(!isFinite(s)||!isFinite(d))throw new Error('roadFrame s,d 须有限');
  const tab=courseTable(course);
  s=((s%tab.total)+tab.total)%tab.total;
  let i=0; while(i<tab.n-1&&s>=tab.cum[i+1])i++;
  const g=tab.segs[i],u=(s-tab.cum[i])/g.len;
  const px=g.a[0]+g.ux*g.len*u,py=g.a[1]+g.uy*g.len*u,pz=g.a[2]+g.uz*g.len*u;
  const pl=Math.hypot(g.ux,g.uz)||1e-9;
  const right=[-g.uz/pl,0,g.ux/pl];
  return{pos:[px+right[0]*d,py,pz+right[2]*d],tangent:[g.ux,g.uy,g.uz],right,
    grade:g.uy,bank:0,curvature:g.k,total:tab.total,s};
}
export function railStep(state,input,cfg,dt){
  const c={accel:6,brakeDecel:12,drag:.06,latSpeed:6,dMax:6,wallBounce:.4,g:9.8,top:60,...cfg};
  if(!(dt>=0)||!c.course)throw new Error('railStep dt>=0 且 cfg 须含 course');
  for(const key of['throttle','brake','steer'])
    if(!isFinite(input[key]))throw new Error('railStep '+key+' 须有限');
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
  const base=VEHICLE_PROFILES[mode];
  if(!base)throw new Error('vehicleProfile 未知模式 '+mode);
  return Object.freeze({...base,...overrides});
}

// ---------- §2.11 钢丝垂度(杆间抛物线 y=线性插值−sag·4u(1−u)) ----------
function sagSeg(posts,x,cfg){
  const{sagPerM=.02}=cfg; // 10m 跨垂 ~0.2m:目测钢缆量级
  if(!Array.isArray(posts)||posts.length<2)throw new Error('sagWireY 杆>=2');
  if(!isFinite(x))throw new Error('sagWireY x 须有限');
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
  const{rate=5}=cfg; // 5/s:0.46s 达期望 90%,水感半惯性
  if(!(rate>0)||!(dt>=0))throw new Error('swimStep rate>0,dt>=0');
  const k=Math.exp(-rate*dt); // exp 形式:链式=单步解析,天然帧率无关
  const m=(v,i)=>desiredVel[i]+(v-desiredVel[i])*k;
  return{x:state.x,y:state.y,z:state.z,vx:m(state.vx,0),vy:m(state.vy,1),vz:m(state.vz,2)};
}

// ---------- §2.13 行星空中方程(径向一维) ----------
// a=vt²/r−mu/r²(向外正);圆轨道 vt²=mu/r ⇒ a=0,r 不变;中心力无切向力 ⇒ 角动量 vt·r 守恒。
export function radialGravityStep(state,cfg,dt){
  const{mu=980}=cfg; // mu=980:小行星 r=10 表面 g≈9.8 地表量级
  if(!(state.r>0)||!(mu>0)||!(dt>=0))throw new Error('radialGravityStep r,mu>0,dt>=0');
  const a=state.vt*state.vt/state.r-mu/(state.r*state.r);
  const vr=state.vr+a*dt;
  const r=Math.max(1e-4,state.r+vr*dt);
  const vt=state.vt*state.r/r;
  return{r,vt,vr};
}

// ---------- §2.14 飞盘陀螺进动(turn/fade 线性混合近似) ----------
export function discTurnRate(speed,cfg={}){
  const{speedMax=18,turn=-.8,fade=1.5,gyroGain=.9}=cfg;
  // speedMax≈力量投参考速度;turn 负=高速右转,fade 正=低速左飘;gyroGain rad/s 每单位系数
  if(!(speedMax>0))throw new Error('discTurnRate speedMax>0');
  const w=clamp(speed/speedMax,0,1);
  return(turn*w+fade*(1-w))*gyroGain;
}
