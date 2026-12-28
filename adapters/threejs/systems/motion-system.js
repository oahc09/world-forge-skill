// systems/motion-system @approx 动态表现纯函数核:循环相位/缓动/弹簧/视差/镜头路径/
// 触摸涟漪/共享风场/帧序列指标。规格 spec/motion-system.md。零依赖,可node单测。
// 纪律:一切运动=(种子,时间,事件表)纯函数;循环量整数周期量化;数值皆起始带不定死。
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const clamp01=v=>clamp(v,0,1);
const TAU=Math.PI*2;

// 固定步单自由度通道。位移或角度与对应力或力矩成对，外场每步只取一次。
// loadAt(t) 必须能按时间重放。反向寻址从初值重算，不依赖上一帧刷新率。
export function createMotionSampler(channels, loadAt, { hz = 120, maxSteps = 120000 } = {}) {
  if (!Array.isArray(channels) || !channels.length || typeof loadAt !== 'function'
    || !Number.isSafeInteger(hz) || hz < 1 || !Number.isSafeInteger(maxSteps) || maxSteps < 1)
    throw new TypeError('motion: channels, loadAt, positive integer hz/maxSteps required');
  const ids = new Set();
  const configs = channels.map(({ id, mass = 1, damping = 0, stiffness = 0,
    rest = 0, position = rest, velocity = 0, min = -Infinity, max = Infinity }) => {
    if (typeof id !== 'string' || !id.trim() || ids.has(id)) throw new Error('motion: invalid or duplicate id');
    ids.add(id);
    if (![mass, damping, stiffness, rest, position, velocity].every(Number.isFinite)
      || mass <= 0 || damping < 0 || stiffness < 0 || typeof min !== 'number' || typeof max !== 'number'
      || !(min <= position && position <= max)) throw new RangeError('motion: invalid channel ' + id);
    return { id, mass, damping, stiffness, rest, position, velocity, min, max };
  });
  const dt = 1 / hz;
  let tick = 0, state = configs;
  return function at(seconds) {
    const target = Math.floor(seconds * hz + 1e-9);
    if (!Number.isFinite(seconds) || seconds < 0 || !Number.isSafeInteger(target))
      throw new RangeError('motion: invalid time');
    if (target - (target < tick ? 0 : tick) > maxSteps) throw new RangeError('motion: seek exceeds maxSteps');
    if (target < tick) { tick = 0; state = configs; }
    while (tick < target) {
      const loads = loadAt(tick * dt);
      state = configs.map(({ id, mass, damping, stiffness, rest, min, max }, index) => {
        const force = loads && Object.hasOwn(loads, id) ? loads[id] : undefined;
        const { position: x, velocity: v } = state[index];
        if (!Number.isFinite(force)) throw new TypeError('motion: missing or invalid load ' + id);
        // 隐式 Euler；硬限位消除朝外速度，保留反向脱离能力。
        const velocity = (mass * v + dt * (force - stiffness * (x - rest)))
          / (mass + dt * (damping + dt * stiffness));
        const next = x + velocity * dt;
        if (!Number.isFinite(next)) throw new RangeError('motion: overflow ' + id);
        const stopped = (next <= min && velocity < 0) || (next >= max && velocity > 0);
        return { position: clamp(next, min, max), velocity: stopped ? 0 : velocity };
      });
      tick++;
    }
    return { tick, time: tick * dt, channels: Object.fromEntries(configs.map(({ id }, index) => {
      const { position, velocity } = state[index];
      return [id, { position, velocity }];
    })) };
  };
}

// ---------- 循环相位(§7) ----------
export function loopPhase(t,T){ if(!(T>0))throw new Error('loopPhase T>0'); const u=(t%T)/T; return u<0?u+1:u; }
export function quantizeCycles(freq,T){ // 想要的Hz -> 整数周期数与实际Hz
  const cycles=Math.max(1,Math.round(freq*T)); return{cycles,freq:cycles/T,error:Math.abs(cycles/T-freq)}; }
export function loopSin(t,T,cycles=1,phase=0){ return Math.sin(TAU*cycles*loopPhase(t,T)+phase); }
export function loopCos(t,T,cycles=1,phase=0){ return Math.cos(TAU*cycles*loopPhase(t,T)+phase); }
// 周期值噪声:格点哈希按 periodCells 取模,noise(x+P)=noise(x) 逐位成立
// 哈希纪律:无符号 >>>+Math.imul,有符号 >> 清最高位使输出恒 <0.5
// (逐实例相位只占半圈、频率微扰恒 ≤ 基频、风场 gust 均值 0.26)。
// 2026-12-17 修复后同种子相位/噪声形态会变,旧标定不可直接对照。
function hash1(i,seed){ let h=(Math.imul(i|0,374761393)+Math.imul(seed|0,668265263))|0; h=Math.imul(h^(h>>>13),1274126177); return ((h^(h>>>16))>>>0)/4294967296; }
export function periodicNoise1(x,periodCells=8,seed=1){
  const P=Math.max(1,Math.round(periodCells));
  x=Math.round((((x%P)+P)%P)*1e9)/1e9; // 先折回周期内,浮点下周期性近逐位成立
  const i=Math.floor(x), f=x-i, u=f*f*(3-2*f);
  const a=hash1(((i%P)+P)%P,seed), b=hash1((((i+1)%P)+P)%P,seed);
  return a+(b-a)*u; } // [0,1)
export function periodicFbm1(x,periodCells=4,seed=1,octaves=3){
  let s=0,amp=.5,norm=0,P=Math.max(1,Math.round(periodCells));
  for(let o=0;o<octaves;o++){ s+=amp*periodicNoise1(x*(2**o),P*(2**o),seed+o*101); norm+=amp; amp*=.5; }
  return s/norm; }

// ---------- 缓动(编排用;物理响应用弹簧,§2) ----------
export const EASING={
  linear:t=>t,
  smooth:t=>t*t*(3-2*t),
  easeOut:t=>1-(1-t)**3,
  easeIn:t=>t**3,
  easeInOut:t=>t<.5?4*t*t*t:1-((-2*t+2)**3)/2,
  easeOutBack:t=>{const c=1.70158;return 1+(c+1)*((t-1)**3)+c*((t-1)**2);}, // 过冲~10%
  anticipate:t=>t<.25?-.08*Math.sin(t/.25*Math.PI/2)
    :-.08+1.08*((t-.25)/.75)**2*(3-2*(t-.25)/.75),
};
export function ease(name,u){ const f=EASING[name]; if(!f)throw new Error('unknown easing '+name); return f(clamp01(u)); }
// cubic-bezier(x1,y1,x2,y2) 求值(Newton+二分兜底),CSS 同口径
export function cubicBezier(x1,y1,x2,y2){
  const bx=t=>3*(1-t)**2*t*x1+3*(1-t)*t*t*x2+t**3;
  const by=t=>3*(1-t)**2*t*y1+3*(1-t)*t*t*y2+t**3;
  const dbx=t=>3*(1-t)**2*x1+6*(1-t)*t*(x2-x1)+3*t*t*(1-x2);
  return x=>{ x=clamp01(x); let t=x;
    for(let i=0;i<8;i++){ const e=bx(t)-x; if(Math.abs(e)<1e-7)break;
      const d=dbx(t); if(Math.abs(d)<1e-7)break; t=clamp01(t-e/d); }
    if(Math.abs(bx(t)-x)>1e-5){ let lo=0,hi=1;
      for(let i=0;i<32;i++){ t=(lo+hi)/2; bx(t)<x?lo=t:hi=t; } }
    return by(t); }; }

// ---------- 阻尼与弹簧(§2,帧率无关) ----------
export function damp(x,target,lambda,dt){ return target+(x-target)*Math.exp(-lambda*Math.max(0,dt)); }
// 二阶弹簧半隐式积分+自动子步(步长<=1/(8*omega)量级防爆);state={x,v} 返回新state
export function springStep(state,target,{omega=12,zeta=.6}={},dt){
  if(!(omega>0)||dt<0)throw new Error('springStep omega>0,dt>=0');
  const n=Math.max(1,Math.ceil(dt/(1/(8*omega)))), h=dt/n;
  let{x,v}=state;
  for(let i=0;i<n;i++){ const a=-omega*omega*(x-target)-2*zeta*omega*v; v+=a*h; x+=v*h; }
  return{x,v}; }
// 阶跃响应审计:过冲%/settle时间(衰减至<2%幅值);解析采样纯函数
export function springAudit({omega=12,zeta=.6}={},dur=3,dt=1/240){
  let s={x:0,v:0},peak=0,settle=dur;
  for(let t=0;t<=dur;t+=dt){ s=springStep(s,1,{omega,zeta},dt);
    peak=Math.max(peak,s.x); if(Math.abs(s.x-1)<.02&&settle===dur&&t>.05)settle=t;
    if(Math.abs(s.x-1)>=.02&&t>.05)settle=dur; }
  return{overshoot:+(Math.max(0,peak-1)).toFixed(4),settle:+settle.toFixed(3),
    final:+s.x.toFixed(4)}; }
// 按压回弹解析式(§6):scale=1-s*e^{-zeta*omega*age}*cos(omega_d*age)
export function pressScale(age,{amount=.06,omega=22,zeta=.35}={}){
  if(age<=0)return 1-amount;
  const wd=omega*Math.sqrt(Math.max(0,1-zeta*zeta));
  return 1-amount*Math.exp(-zeta*omega*age)*Math.cos(wd*age); }

// ---------- 自然运动(§1) ----------
// 摆动:循环场景传 loopT 则频率整数周期量化;否则自由频率
export function sway(t,{amp=1,freq=.6,phase=0,loopT=0}={}){
  if(loopT>0){ const{cycles}=quantizeCycles(freq,loopT); return amp*loopSin(t,loopT,cycles,phase); }
  return amp*Math.sin(TAU*freq*t+phase); }
// 逐实例去同步相位/频率微扰(确定性hash)
export function instancePhase(seed,i){ return TAU*hash1(i,seed); }
export function instanceFreq(seed,i,base,spread=.15){ return base*(1+(hash1(i,seed^0x9e37)*2-1)*spread); }
// 次级运动解析滞后
export function lagged(fn,t,tau=.08){ return fn(t-tau); }

// ---------- 共享风场(§5) ----------
// windField(x,z,t,opts)->{x,z,gust};gust为沿风向行进的周期噪声波带[0,1]
// loopT>0 时行进波整数周期、噪声周期化,风场本身无缝循环
export function windField(x,z,t,{dir=[1,.25],baseSpeed=2.2,gustAmp=1.6,wavelength=18,
  gustSpeed=4.5,seed=7,loopT=0}={}){
  const dl=Math.hypot(dir[0],dir[1])||1, dx=dir[0]/dl, dz=dir[1]/dl;
  const along=(x*dx+z*dz)/wavelength;
  let gust;
  if(loopT>0){ const{cycles}=quantizeCycles(gustSpeed/wavelength,loopT);
    gust=periodicFbm1(along-cycles*loopPhase(t,loopT),4,seed,3); }
  else gust=periodicFbm1(along-t*gustSpeed/wavelength,4,seed,3);
  const speed=baseSpeed+gustAmp*(gust*2-1);
  return{x:dx*speed,z:dz*speed,gust}; }
// 单端固定的二次弯曲:load 是单位刚度时自由端的有符号位移。
export function flexBend(s,load,stiffness=1){
  if(!Number.isFinite(s)||!Number.isFinite(load)||!Number.isFinite(stiffness)||stiffness<=0)
    throw new RangeError('flexBend: finite s/load and positive stiffness required');
  const u=clamp01(s);
  return load*u*u/stiffness; }
// 草/布将阵风转为无符号载荷,保留原有刚度下限。
export function windBend(h01,gust,stiffness=1){
  return flexBend(h01,gust*gust,Math.max(.05,stiffness)); }
// 粒子速度=自身速度+风x耦合x龄包络(两端趋零防突跳)
export function particleWindVelocity(own,wind,{coupling=.8,age01=.5}={}){
  const env=Math.sin(Math.PI*clamp01(age01));
  return[own[0]+wind.x*coupling*env,own[1],own[2]+wind.z*coupling*env]; }
// 环境调制:gust->亮度/透明度乘子,深度封顶防闪烁
export function gustModulation(gust,depth=.18){ return 1+(gust-.5)*2*clamp(depth,0,.35); }

// ---------- 景深视差(§3) ----------
export function parallaxFactor(depth,focusDepth,{maxFactor=1.6}={}){
  if(!(depth>0)||!(focusDepth>0))throw new Error('parallaxFactor depth>0');
  return clamp(focusDepth/depth-1,-1,maxFactor); }
// pointer[-.5,.5]^2 -> 层位移(px或世界单位,由amp口径定);近层移多/焦点零/远层反向封顶
export function parallaxOffset(pointer,depth,focusDepth,{amp=16,maxFactor=1.6}={}){
  const f=parallaxFactor(depth,focusDepth,{maxFactor});
  return{x:-pointer[0]*amp*f,y:pointer[1]*amp*f,factor:f}; }
// CoC归一化[0,1]:焦点±range内锐,外线性至1(与post DOF三数同口径)
export function coc01(depth,focusDepth,range){ if(!(range>0))throw new Error('coc01 range>0');
  return clamp01((Math.abs(depth-focusDepth)-range)/range); }

// ---------- 镜头运动(§4) ----------
// idle漂移:Lissajous整数周期双轴,返回{x,y,angle} angle为转向弧度小量
export function cameraDrift(t,loopT,{ampX=.4,ampY=.18,ampAngle=.012,cyclesX=1,cyclesY=2,phase=.7}={}){
  return{x:ampX*loopSin(t,loopT,cyclesX),y:ampY*loopSin(t,loopT,cyclesY,phase),
    angle:ampAngle*loopSin(t,loopT,cyclesX+1,phase*1.7)}; }
// 手持微晃:周期噪声小幅旋转(弧度),循环无缝
export function handheldShake(t,loopT,{amp=.003,seed=3}={}){
  const u=loopPhase(t,loopT);
  return{yaw:(periodicFbm1(u*4,4,seed,3)-.5)*2*amp,
    pitch:(periodicFbm1(u*4,4,seed+57,3)-.5)*2*amp*.7}; }
// Catmull-Rom路径:keys=[{t,pos:[x,y,z],look:[x,y,z],fov?}],loop=true首尾相接
// 弧长重参数化在调用方需要时用 pathArcLengths;此处时间参数+段内smooth
export function cameraPathAt(keys,t,{loop=false,loopT=0}={}){
  if(!keys||keys.length<2)throw new Error('cameraPathAt keys>=2');
  let tt=t; const t0=keys[0].t,t1=keys[keys.length-1].t;
  if(loop&&loopT>0)tt=t0+loopPhase(t-t0,loopT)*loopT;
  tt=clamp(tt,t0,t1);
  let i=0; while(i<keys.length-2&&tt>keys[i+1].t)i++;
  const a=keys[i],b=keys[i+1],u=clamp01((tt-a.t)/Math.max(1e-9,b.t-a.t));
  const cr=(p0,p1,p2,p3)=>{const u2=u*u,u3=u2*u;
    return .5*((2*p1)+(-p0+p2)*u+(2*p0-5*p1+4*p2-p3)*u2+(-p0+3*p1-3*p2+p3)*u3);};
  const pick=(idx,field)=>{ const g=j=>keys[clamp(j,0,keys.length-1)][field][idx];
    return cr(g(i-1),g(i),g(i+1),g(i+2)); };
  const e=u*u*(3-2*u);
  return{pos:[pick(0,'pos'),pick(1,'pos'),pick(2,'pos')],
    look:[pick(0,'look'),pick(1,'look'),pick(2,'look')],
    fov:(a.fov??50)+((b.fov??50)-(a.fov??50))*e,u,seg:i}; }
export function pathArcLengths(keys,samplesPerSeg=16){
  const pts=[]; const t0=keys[0].t,t1=keys[keys.length-1].t;
  const N=(keys.length-1)*samplesPerSeg;
  for(let k=0;k<=N;k++){ const p=cameraPathAt(keys,t0+(t1-t0)*k/N).pos; pts.push(p); }
  const cum=[0]; for(let k=1;k<pts.length;k++)
    cum.push(cum[k-1]+Math.hypot(pts[k][0]-pts[k-1][0],pts[k][1]-pts[k-1][1],pts[k][2]-pts[k-1][2]));
  return{total:cum[cum.length-1],cum,samples:N}; }

// ---------- 触摸反馈(§6) ----------
// 涟漪振幅:波前r=v*age,环带高斯x时间衰减;dist为到触点距离(与v同单位制)
export function rippleAmplitude(age,dist,{speed=.8,tau=.9,width=.18,amp=1}={}){
  if(age<0)return 0; const r=speed*age,w=width*(1+age*.6);
  const d=(dist-r)/Math.max(1e-6,w);
  return amp*Math.exp(-age/tau)*Math.exp(-d*d); }
export function rippleRadius(age,speed=.8){ return Math.max(0,age)*speed; }
// 多涟漪叠加(池化上限由调用方声明;此处纯求和)
export function rippleField(events,x,z,t,opts={}){
  let s=0; for(const e of events)
    s+=rippleAmplitude(t-e.t,Math.hypot(x-e.x,z-e.z),{...opts,...(e.opts||{})});
  return s; }

// ---------- 帧序列指标(§9;输入亮度数组/序列,纯函数) ----------
export function meanAbsDiff(a,b){ if(a.length!==b.length||!a.length)throw new Error('meanAbsDiff same length');
  let s=0; for(let i=0;i<a.length;i++)s+=Math.abs(a[i]-b[i]); return s/a.length; }
const median=v=>{const s=[...v].sort((a,b)=>a-b);if(!s.length)return 0;const m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;};
// frames:亮度数组数组(等长);seamIndex:接缝帧对下标(默认末->首,须实拍下一循环首帧时
// 传 frames 含该帧并指定 seamIndex=末帧下标-1)。返回帧间差统计+接缝比
export function frameSequenceStats(frames,{seamPair=null}={}){
  if(!frames||frames.length<3)throw new Error('frameSequenceStats frames>=3');
  const diffs=[]; for(let k=0;k<frames.length-1;k++)diffs.push(meanAbsDiff(frames[k],frames[k+1]));
  const med=median(diffs),mx=Math.max(...diffs);
  const seam=seamPair?meanAbsDiff(frames[seamPair[0]],frames[seamPair[1]]):null;
  const adj=seamPair?(seamPair[0]>0?diffs[seamPair[0]-1]:med):med; // 分母用接缝前一步局部帧差:运动速度随相位变时中位分母误判(正弦无缝实测1.63)
  return{diffs:diffs.map(d=>+d.toFixed(6)),median:+med.toFixed(6),max:+mx.toFixed(6),
    maxOverMedian:+(mx/Math.max(med,1e-9)).toFixed(3),
    seamDiff:seam===null?null:+seam.toFixed(6),
    seamRatio:seam===null?null:+(seam/Math.max(adj,1e-9)).toFixed(3)}; }
// 闪烁:均亮序列变异系数+去趋势高频(相邻差std/均值)
export function flickerIndex(meanLums){
  if(!meanLums||meanLums.length<3)throw new Error('flickerIndex >=3');
  const m=meanLums.reduce((a,b)=>a+b,0)/meanLums.length;
  const sd=Math.sqrt(meanLums.reduce((a,v)=>a+(v-m)**2,0)/meanLums.length);
  const d=[]; for(let k=1;k<meanLums.length;k++)d.push(meanLums[k]-meanLums[k-1]);
  const dm=d.reduce((a,b)=>a+b,0)/d.length;
  const dsd=Math.sqrt(d.reduce((a,v)=>a+(v-dm)**2,0)/d.length);
  return{cv:+(sd/Math.max(m,1e-9)).toFixed(5),highFreq:+(dsd/Math.max(m,1e-9)).toFixed(5),
    mean:+m.toFixed(5)}; }
// 轨迹平滑:jerk比=mean|二阶差|/mean|一阶差|;匀速直线=0,匀速圆周~2pi/N
export function motionSmoothness(points){
  if(!points||points.length<3)throw new Error('motionSmoothness >=3');
  let v=0,j=0; const dist=(a,b)=>Math.hypot(...a.map((c,i)=>c-b[i]));
  for(let k=1;k<points.length;k++)v+=dist(points[k],points[k-1]);
  for(let k=1;k<points.length-1;k++){
    const d2=points[k].map((c,i)=>points[k+1][i]-2*c+points[k-1][i]);
    j+=Math.hypot(...d2); }
  const mv=v/(points.length-1),mj=j/(points.length-2);
  return{meanStep:+mv.toFixed(6),meanJerk:+mj.toFixed(6),
    jerkRatio:+(mj/Math.max(mv,1e-9)).toFixed(4)}; }
// 接缝速度连续:|v+ - v-|/max|v|(位置同速度异的顿挫)
export function seamVelocityJump(vBefore,vAfter,vMax){
  const d=Math.hypot(...vBefore.map((c,i)=>vAfter[i]-c));
  return +(d/Math.max(vMax,1e-9)).toFixed(4); }
