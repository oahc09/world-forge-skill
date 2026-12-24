// detail/watercraft @approx — 水上摩托滑行/喷射转向/腾空特技/模式账纯核
// (spec/blue-velocity-mechanisms; bluevelocity.vercel.app 原站 JS 空壳,
//  公开介绍文只读提炼, 原创实现, 未运行未复制; 海洋/浮力采样见
//  spec/water-rendering, 陆地车辆见 systems/locomotion-system)
const fin=(v,n)=>{if(!Number.isFinite(v))throw new RangeError(n+' 非有限');return v};
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));

// 1) 滑行艇步进: 状态 {x,z,heading(rad,yaw自+z),v(前向m/s),vy,y}
//    喷射转向: 转向力矩 ∝ 喷流(油门)+滑行速度, 无油门低速几乎不转向
//    (水上摩托与陆地车根本区别); 倒车弱; 阻力二次; 吃水随滑行抬升
export function craftStep(s,{throttle=0,steer=0,boost=false}={},dt,
  {thrust=9,reverseThrust=3,drag=0.012,boostThrust=6,turnRate=1.1,
   planeSpeed=8,draft0=0.32,gravity=9.81}={}){
  fin(dt,'dt'); if(!(dt>0&&dt<=0.1))throw new RangeError('dt 域(固定步)');
  throttle=clamp(fin(throttle,'throttle'),-1,1);
  steer=clamp(fin(steer,'steer'),-1,1);
  const jet=Math.max(0,throttle)+(boost?0.7:0);
  const authority=clamp(jet*0.75+Math.abs(s.v)/planeSpeed*0.45,0,1.15);
  const heading=s.heading+steer*turnRate*authority*dt*(s.v<-0.5?-1:1);
  const a=(throttle>=0?throttle*thrust:throttle*reverseThrust)
    +(boost?boostThrust:0)-drag*s.v*Math.abs(s.v);
  const v=s.v+a*dt;
  const draft=draft0/(1+(Math.max(0,v)/planeSpeed)**2); // 滑行抬升: 高速吃水浅
  return {...s,heading,v,draft,authority,
    x:s.x+Math.sin(heading)*v*dt, z:s.z+Math.cos(heading)*v*dt};
}
export const topSpeed=({thrust=9,drag=0.012,boostThrust=6}={},boost=false)=>
  Math.sqrt((thrust+(boost?boostThrust:0))/drag);

// 2) 波面腾空: 沿航向波面斜率 slope=dh/ds, 速度沿坡分量给 vy;
//    波面下落快于艇体跟随( vy 保持)即离水。waveH 由宿主同源采样传入
export function waveLaunch({v,slope,waveH,y}){
  fin(v,'v');fin(slope,'slope');fin(waveH,'waveH');fin(y,'y');
  const vy=v*slope/Math.sqrt(1+slope*slope); // 沿坡面速度的竖直分量
  return {vy,airborne:y>waveH+0.05&&vy>0.5,clearance:y-waveH};
}
export function airStep(s,dt,{gravity=9.81}={}){ // 腾空弹道, 水平速度守恒
  fin(dt,'dt'); if(!(dt>0&&dt<=0.1))throw new RangeError('dt 域');
  const vy=s.vy-gravity*dt;
  return {...s,vy,y:s.y+vy*dt,
    x:s.x+Math.sin(s.heading)*s.v*dt,z:s.z+Math.cos(s.heading)*s.v*dt};
}

// 3) 特技账: 腾空期间累积旋转(deg), 落水判分; 未对齐落水=摔, 分数清零
//    spin=偏航360, backflip=俯仰360, barrel=横滚360; 松手自动整平衰减残角
export function makeTrick(){return {spin:0,flip:0,roll:0,airTime:0}}
export function trickStep(t,{spin=0,flip=0,roll=0}={},dt,{rate=260,levelRate=3}={}){
  fin(dt,'dt'); if(!(dt>0))throw new RangeError('dt');
  const any=spin||flip||roll, k=any?1:Math.exp(-levelRate*dt);
  return {spin:(t.spin+clamp(spin,-1,1)*rate*dt)*k,
    flip:(t.flip+clamp(flip,-1,1)*rate*dt)*k,
    roll:(t.roll+clamp(roll,-1,1)*rate*dt)*k, airTime:t.airTime+dt};
}
export function trickLanding(t,{tolDeg=40}={}){
  const resid=a=>{const r=((a%360)+360)%360;return Math.min(r,360-r)};
  const turns=a=>Math.floor(Math.abs(a)/360);
  const parts=[['spin',t.spin],['backflip',t.flip],['barrelRoll',t.roll]]
    .filter(([,a])=>turns(a)>=1);
  const worst=Math.max(resid(t.spin),resid(t.flip),resid(t.roll));
  const clean=worst<=tolDeg;
  const score=clean?parts.reduce((sum,[,a])=>sum+turns(a)*100,0)
    +Math.round(t.airTime*10):0;
  return {clean,crash:!clean&&parts.length>0,score,
    tricks:parts.map(([n,a])=>`${n}x${turns(a)}`),residualDeg:worst};
}

// 4) 点按/长按消歧: tap=跳, hold=加速, shift=只加速不跳
//    状态机纯函数: 事件 {down,shift} + dt -> {jump(边沿),boost(电平)}
export function makeTapHold(){return {held:0,fired:false,boosting:false}}
export function tapHoldStep(st,{down=false,shift=false}={},dt,{tapMax=0.22}={}){
  fin(dt,'dt'); if(!(dt>0))throw new RangeError('dt');
  if(shift&&down)return {state:{held:st.held+dt,fired:true,boosting:true},
    jump:false,boost:true};
  if(down){
    const held=st.held+dt, boosting=held>tapMax;
    return {state:{held,fired:st.fired||boosting,boosting},
      jump:false,boost:boosting};
  }
  const jump=st.held>0&&st.held<=tapMax&&!st.fired;
  return {state:makeTapHold(),jump,boost:false};
}

// 5) 尾迹/水花发射账: 速率随速度与转向, 腾空为零, 落水溅射单发
export function sprayRate({v,steer=0,airborne=false,boost=false}={}){
  fin(v,'v'); if(airborne||v<=1)return 0;
  return Math.round((v-1)*14*(1+Math.abs(clamp(steer,-1,1))*0.9)*(boost?1.5:1));
}
export const landingSplash=vy=>{fin(vy,'vy');
  return vy>=-1?0:Math.round(Math.min(400,(-vy-1)*60))};

// 6) 模式账: free 无钟 / trial 顺序检查点计圈 / challenge 风浪+漂浮物
export const MODES=Object.freeze({
  free:{clock:false,laps:0,swell:1,debris:0},
  trial:{clock:true,laps:2,swell:1,debris:0},
  challenge:{clock:true,laps:0,swell:2.2,debris:24}});
export function makeRace(mode,gates){
  if(!MODES[mode])throw new RangeError('mode');
  if(mode==='trial'&&(!gates||gates.length<2))throw new RangeError('gates>=2');
  return {mode,gates:gates||[],next:0,lap:0,time:0,done:false,splits:[]};
}
export function raceStep(r,pos,dt,{gateRadius=14}={}){
  fin(dt,'dt'); if(r.done)return r;
  const time=r.time+dt;
  if(r.mode!=='trial')return {...r,time};
  const g=r.gates[r.next];
  if(Math.hypot(pos[0]-g[0],pos[1]-g[1])>gateRadius)return {...r,time};
  const next=r.next+1, lapDone=next>=r.gates.length;
  const lap=r.lap+(lapDone?1:0);
  return {...r,time,next:lapDone?0:next,lap,
    splits:lapDone?[...r.splits,time]:r.splits,
    done:lap>=MODES.trial.laps};
}
// 漂浮物确定性散布(种子哈希, 避开检查点半径), 同种子同场
export function debrisField(seed,count,extent,gates=[],keepOut=20){
  if(!Number.isInteger(seed)||!Number.isInteger(count)||count<0)
    throw new RangeError('seed/count');
  fin(extent,'extent'); if(!(extent>0))throw new RangeError('extent');
  let h=seed>>>0; const rnd=()=>{h=(h*1664525+1013904223)>>>0;return h/2**32};
  const out=[]; let guard=count*40;
  while(out.length<count&&guard-->0){
    const p=[(rnd()*2-1)*extent,(rnd()*2-1)*extent];
    if(gates.some(g=>Math.hypot(p[0]-g[0],p[1]-g[1])<keepOut))continue;
    out.push(p);
  }
  return out;
}
