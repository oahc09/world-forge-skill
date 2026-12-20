// locomotion-system 纯函数核单测: node tests/locomotion-system.test.mjs
import { jumperStep, slopeLaunch, landingGrade, autoLevelStep, pendulumStep,
  vehicleStep, tireLateral, HANDLING_DEFAULTS, discBodyResolve,
  createAccumulator, pump, roadFrame, railStep,
  VEHICLE_PROFILES, vehicleProfile, sagWireY, sagSlope,
  swimStep, radialGravityStep, discTurnRate }
  from '../adapters/threejs/systems/locomotion-system.js';
let pass=0,fail=0; const ok=(n,c)=>{c?pass++:(fail++,console.log('FAIL',n));};
const near=(a,b,e=1e-9)=>Math.abs(a-b)<e;
const TAU=Math.PI*2;
const neg=f=>{let t=false;try{f();}catch{t=true;}return t;};
const ground=(y,vy)=>y<=.001&&vy<=0;
const deg=s=>Math.abs(s.beta)*180/Math.PI;

// ---- 跳跃小跑:起始高度 y0,press 按压时刻(数组=多次),hold 按住时长;返回事件计数与最高点 ----
const JC={jumpSpeed:7.5,popSpeed:2.5,popMax:1,bufferTime:.12,coyoteTime:.1,releaseCut:.45};
function jumpRun(fps,{y0=0,press=.1,hold=.15,popMax=1,frames=2}={}){
  const cfg={...JC,popMax},presses=Array.isArray(press)?press:[press];
  let st={},y=y0,vy=0,apex=y0,jumps=0,pops=0,cuts=0;
  for(let k=0;k<fps*frames;k++){
    const t=k/fps,pressed=presses.some(q=>Math.abs(t-q)<.5/fps);
    const r=jumperStep(st,{jumpPressed:pressed,jumpHeld:t>=presses[0]&&t<presses[0]+hold,
      grounded:ground(y,vy),vy},cfg,1/fps);
    st=r.state;
    jumps+=r.events.includes('jump');pops+=r.events.includes('pop');cuts+=r.events.includes('cut');
    vy=(vy+r.jumpSpeed)*r.cutMul-9.8/fps;
    if(y<=0&&vy<0)vy=0;
    y=Math.max(0,y+vy/fps);apex=Math.max(apex,y);
  }
  return{jumps,pops,cuts,apex};
}
function coyoteRun(fps,delay){
  let st={},ev=[];
  for(let k=0;k<fps;k++){
    const t=k/fps,pressed=Math.abs(t-(.3+delay))<.5/fps;
    const r=jumperStep(st,{jumpPressed:pressed,jumpHeld:pressed,grounded:t<.3,vy:-3},JC,1/fps);
    st=r.state; ev=ev.concat(r.events);
  }
  return ev;
}
const j1=jumpRun(60);
ok('jump fires + cut once + apex', j1.jumps===1&&j1.cuts===1&&j1.pops===0&&j1.apex>1);
ok('jump deterministic', JSON.stringify(j1)===JSON.stringify(jumpRun(60)));
ok('jump buffer 30/120fps', jumpRun(30,{y0:3,press:.68,popMax:0}).jumps===1
  &&jumpRun(120,{y0:3,press:.68,popMax:0}).jumps===1);
ok('no press / early press no jump', jumpRun(30,{y0:3,press:1e9,popMax:0}).jumps===0
  &&jumpRun(120,{y0:3,press:1e9,popMax:0}).jumps===0&&jumpRun(30,{y0:3,press:.55,popMax:0}).jumps===0);
ok('coyote early jump late pop 30/120',
  coyoteRun(30,.04).includes('jump')&&coyoteRun(120,.04).includes('jump')
  &&coyoteRun(30,.2).includes('pop')&&!coyoteRun(30,.2).includes('jump')
  &&coyoteRun(120,.2).includes('pop')&&!coyoteRun(120,.2).includes('jump'));
ok('air pop capped', jumpRun(30,{y0:3,press:[.1,.2,.3]}).pops===1
  &&jumpRun(120,{y0:3,press:[.1,.2,.3]}).pops===1);
// 回归:pop 兑现清 buffer,一次按键不能落地再兑现一次 jump
{
  const p1=jumperStep({buffer:0,coyote:0,popLeft:1,cut:false,jumpActive:false},
    {jumpPressed:true,jumpHeld:true,grounded:false,vy:-2},JC,1/60);
  const p2=jumperStep(p1.state,{jumpPressed:false,jumpHeld:true,grounded:true,vy:-2},JC,1/60);
  ok('pop clears buffer (one press one jump)',
    p1.events.includes('pop')&&p1.state.buffer===0&&p2.events.length===0);
}
ok('guard: jumper cfg/dt',
  neg(()=>jumperStep({},{jumpPressed:0,jumpHeld:0,grounded:1,vy:0},{...JC,bufferTime:0},1/60))
  &&neg(()=>jumperStep({},{jumpPressed:0,jumpHeld:0,grounded:1,vy:0},JC,-1)));

// ---- 坡沿起跳 / 着陆判分 / 自动整平 ----
const L=slopeLaunch(.5,8),H1=Math.hypot(1,.5);
ok('slope launch vy=sin(atan g)·v + clamp', L.launch&&near(L.vy,8*.5/H1,1e-12)
  &&near(L.vh,8/H1,1e-12)&&!slopeLaunch(.5,2).launch&&!slopeLaunch(-.4,9).launch
  &&near(slopeLaunch(3,10,{vyMax:5}).vy,5)&&near(slopeLaunch(3,10).vh,10/Math.hypot(1,3),1e-12));
ok('landing grades + guard', landingGrade(.2)==='clean'&&landingGrade(-.5)==='good'
  &&landingGrade(.9)==='crash'&&neg(()=>slopeLaunch(.5,-1))
  &&neg(()=>landingGrade(.1,{cleanMax:.5,goodMax:.4})));
const a1=autoLevelStep({pitch:.6,roll:-.3},1/30,8);
const a2=autoLevelStep(autoLevelStep({pitch:.6,roll:-.3},1/60,8),1/60,8);
ok('autolevel framerate exact, decays no flip', near(a1.pitch,a2.pitch,1e-12)
  &&near(a1.roll,a2.roll,1e-12)&&Math.abs(a1.pitch)<.6&&a1.pitch>0&&a1.roll<0);
ok('guard: autolevel', neg(()=>autoLevelStep({pitch:0,roll:0},1/60,0)));

// ---- 倒立摆:低速失稳 / 满速自稳 / 帧率一致 ----
const PC={g:9.8,len:1,kLow:2,kHigh:11,vmax:6,c:1.8};
const pend=(fps,n,sp,ns)=>{let s={tilt:.2,omega:0};
  for(let i=0;i<n;i++)s=pendulumStep(s,sp,ns,PC,1/fps);return s;};
ok('pendulum rest unstable, full speed stable',
  Math.abs(pend(30,1,0,0).tilt)>.2&&Math.abs(pend(60,300,6,0).tilt)<.05
  &&Math.abs(pend(60,300,6,0).omega)<.05);
const p30=pend(30,90,3,.5),p120=pend(120,360,3,.5);
ok('pendulum 30/120 close', near(p30.tilt,p120.tilt,.01)&&near(p30.omega,p120.omega,.02));
ok('guard: pendulum', neg(()=>pendulumStep({tilt:0,omega:0},0,0,{len:0},1/60)));

// ---- 自行车模型 ----
let sl={x:0,y:0,yaw:0,v:5,beta:0,r:0};
const VIN=t=>{const r=vehicleStep(sl,t,HANDLING_DEFAULTS,1/30);sl=r.state;return r;};
for(let i=0;i<180;i++)VIN({throttle:.3,steer:0,brake:0,handbrake:0});
ok('straight: yaw/beta/r stay zero', sl.yaw===0&&sl.beta===0&&sl.r===0);
{
  const cp={...HANDLING_DEFAULTS,drag:0};
  let cs={x:0,y:0,yaw:0,v:3,beta:0,r:0};
  const pts=[];let sx=0,sy=0,yaw0=null;
  for(let i=0;i<2400;i++){
    cs=vehicleStep(cs,{throttle:0,steer:.5,brake:0,handbrake:0},cp,1/30).state;
    if(i>=300&&yaw0===null)yaw0=cs.yaw;
    if(yaw0!==null){
      if(cs.yaw>=yaw0+TAU)break;
      pts.push([cs.x,cs.y]);sx+=cs.x;sy+=cs.y;
    }
  }
  const n=pts.length,cx=sx/n,cy=sy/n;
  let rs=0;for(const q of pts)rs+=Math.hypot(q[0]-cx,q[1]-cy);
  const Rth=HANDLING_DEFAULTS.wheelbase
    /Math.tan(.5*HANDLING_DEFAULTS.maxSteer/(1+3/HANDLING_DEFAULTS.steerFalloff));
  ok('low-speed circle R≈L/tan(delta) 10%', n>300&&Math.abs(rs/n-Rth)/Rth<.1);
}
ok('tanh saturation + latAccel bound', near(tireLateral(1e3,5,3),-5,1e-12)
  &&Math.abs(vehicleStep({x:0,y:0,yaw:0,v:30,beta:0,r:0},
    {throttle:1,steer:1,brake:0,handbrake:0},HANDLING_DEFAULTS,1/30).latAccel)
    <=HANDLING_DEFAULTS.gripFront+HANDLING_DEFAULTS.gripRear+1e-9);
const turn={throttle:0,steer:.6,brake:0,handbrake:0};
const drive=(st,inp,prof,frames,dt=1/30)=>{for(let i=0;i<frames;i++)
  st=vehicleStep(st,inp,prof,dt).state;return st;};
const vd0=drive({x:0,y:0,yaw:0,v:12,beta:0,r:0},turn,HANDLING_DEFAULTS,90);
const vd1=drive({x:0,y:0,yaw:0,v:12,beta:0,r:0},{...turn,handbrake:1},HANDLING_DEFAULTS,90);
const vd2=drive({x:0,y:0,yaw:0,v:12,beta:0,r:0},{...turn,handbrake:1},
  {...HANDLING_DEFAULTS,assist:true},90);
ok('handbrake drift much bigger, assist reduces', deg(vd1)>deg(vd0)*2&&deg(vd2)<deg(vd1));
let vt={x:0,y:0,yaw:0,v:0,beta:0,r:0};
vt=drive(vt,{throttle:1,steer:0,brake:0,handbrake:0},HANDLING_DEFAULTS,1800);
const vTop=Math.sqrt(HANDLING_DEFAULTS.engineForce/HANDLING_DEFAULTS.drag);
ok('drag terminal speed', Math.abs(vt.v-vTop)<.02*vTop);
const runV=fps=>drive({x:0,y:0,yaw:0,v:9,beta:0,r:0},
  {throttle:.6,steer:.4,brake:0,handbrake:0},HANDLING_DEFAULTS,6*fps,1/fps);
const v30=runV(30),v120=runV(120);
ok('vehicle 30/120 consistent + determinism', near(v30.x,v120.x,1e-9)
  &&near(v30.yaw,v120.yaw,1e-9)&&near(v30.v,v120.v,1e-9)
  &&JSON.stringify(v30)===JSON.stringify(runV(30)));
// 回归:倒车同舵角偏航反号(yawRate≈v/L·tan(delta),v<0 反向)
{
  const fwd=drive({x:0,y:0,yaw:0,v:8,beta:0,r:0},turn,HANDLING_DEFAULTS,30);
  const rev=drive({x:0,y:0,yaw:0,v:-8,beta:0,r:0},turn,HANDLING_DEFAULTS,30);
  ok('reverse steer yaw sign flips', fwd.yaw>0.1&&rev.yaw<-0.1
    &&near(Math.abs(fwd.yaw),Math.abs(rev.yaw),.05));
}
ok('guard: vehicle input/dt',
  neg(()=>vehicleStep({x:0,y:0,yaw:0,v:0,beta:0,r:0},
    {throttle:0,steer:2,brake:0,handbrake:0},HANDLING_DEFAULTS,1/60))
  &&neg(()=>vehicleStep({x:0,y:0,yaw:0,v:0,beta:0,r:0},
    {throttle:0,steer:0,brake:0,handbrake:0},HANDLING_DEFAULTS,-1)));

// ---- 固定步进累加器 ----
const acc=createAccumulator(1/120);let tot=0;
for(let i=0;i<60;i++)tot+=pump(acc,1/30).steps;
const acc2=createAccumulator(1/120);let tot2=0;
for(let i=0;i<240;i++)tot2+=pump(acc2,1/120).steps;
const p3=pump(createAccumulator(1/120,2),1/15);
ok('accum 30/120 same steps, remainder<h, clamp',
  tot>=239&&tot<=240&&Math.abs(tot-tot2)<=1&&acc.alpha<1/120
  &&p3.steps===2&&p3.alpha<1/120&&p3.dropped>0);
// 回归:长卡顿积压整步丢弃,只留 <h 相位,下一帧不追帧
{
  const a3=createAccumulator(1/60,4);
  const q1=pump(a3,1),q2=pump(a3,0);
  ok('pump backlog dropped no catch-up', q1.steps===4&&q1.alpha<1/60
    &&near(q1.dropped,1-4/60,1e-9)&&q2.steps===0&&q2.dropped===0);
}
ok('guard: accum', neg(()=>createAccumulator(0))&&neg(()=>pump(createAccumulator(1/60),-1)));

// ---- 轨道制:roadFrame + railStep ----
const course=[];const NC=64,RC=10;
for(let k=0;k<NC;k++){const phi=k/NC*TAU;
  course.push([RC*Math.cos(phi),phi/Math.PI,RC*Math.sin(phi)]);}
const f0=roadFrame(course,0,0),fT=roadFrame(course,f0.total,0);
const gA=roadFrame(course,10,0),gB=roadFrame(course,14,0);
const o1=roadFrame(course,5,-3),o2=roadFrame(course,6,-3);
const i1=roadFrame(course,5,3),i2=roadFrame(course,6,3);
const outL=Math.hypot(o2.pos[0]-o1.pos[0],o2.pos[2]-o1.pos[2]);
const inL=Math.hypot(i2.pos[0]-i1.pos[0],i2.pos[2]-i1.pos[2]);
ok('road closed loop + unit tangent ⊥ right', near(f0.pos[0],fT.pos[0],1e-9)
  &&near(f0.pos[2],fT.pos[2],1e-9)
  &&near(Math.hypot(f0.tangent[0],f0.tangent[1],f0.tangent[2]),1,1e-9)
  &&near(f0.tangent[0]*f0.right[0]+f0.tangent[2]*f0.right[2],0,1e-9));
ok('grade=dy/ds + curvature sign locked', near((gB.pos[1]-gA.pos[1])/4,gA.grade,1e-9)
  &&f0.curvature<0);
ok('outer path longer per Δs', outL>inL*1.5);
const rFlat={course,accel:0,brakeDecel:0,drag:0,g:0,latSpeed:0,dMax:8,top:99};
const zi={throttle:0,brake:0,steer:0};
let ro={s:5,d:-3,v:10,vd:0},ri={s:5,d:3,v:10,vd:0},rw={s:0,d:0,v:10,vd:0},bounced=false;
for(let i=0;i<60;i++){
  ro=railStep(ro,zi,rFlat,1/30).state;ri=railStep(ri,zi,rFlat,1/30).state;
  rw=railStep(rw,{throttle:0,brake:0,steer:1},{...rFlat,latSpeed:4,dMax:6},1/30).state;
  if(rw.vd<0)bounced=true;
}
ok('rail correction sign + wall bounce',
  ro.s-5<18&&ri.s-5>22&&Math.abs(rw.d)<=6+1e-9&&bounced);
const runR=fps=>{let st={s:1,d:.5,v:8,vd:0};
  for(let i=0;i<2*fps;i++)
    st=railStep(st,{throttle:.5,brake:0,steer:.3},{course},1/fps).state;return st;};
const r30=runR(30),r120=runR(120);
ok('rail 30/120 consistent', near(r30.s,r120.s,1e-9)&&near(r30.d,r120.d,1e-9)
  &&near(r30.v,r120.v,1e-9));
ok('guard: course/rail', neg(()=>roadFrame([[0,0,0],[1,0,0]],0,0))
  &&neg(()=>roadFrame(course,NaN,0))
  &&neg(()=>railStep({s:0,d:0,v:1,vd:0},{throttle:0,brake:0,steer:0},{course},-1)));

// ---- 三圆盘车体 ----
const discs=[{fwd:0,r:.5},{fwd:1.4,r:.5},{fwd:-1.2,r:.45}];
const sep=(b,obs)=>{let clean=true;
  for(const d of discs){
    const cx=b.x+Math.cos(b.yaw)*d.fwd,cy=b.y+Math.sin(b.yaw)*d.fwd;
    for(const o of obs){
      if(o.type==='circle'){if(Math.hypot(cx-o.x,cy-o.y)<d.r+o.r-1e-9)clean=false;}
      else{const qx=Math.min(Math.max(cx,o.x0),o.x1),qy=Math.min(Math.max(cy,o.y0),o.y1);
        if(Math.hypot(cx-qx,cy-qy)<d.r-1e-9)clean=false;}
    }
  }
  return clean;};
const obs1=[{type:'circle',x:2.2,y:0,r:.6}];
const r1=discBodyResolve({x:0,y:0,yaw:0},discs,obs1,{});
const rE=discBodyResolve({x:0,y:0,yaw:0},discs,[{type:'circle',x:2.2,y:.55,r:.6}],{});
const rM=discBodyResolve({x:0,y:0,yaw:0},discs,[{type:'circle',x:2.2,y:-.55,r:.6}],{});
const box=[{type:'aabb',x0:3,y0:-2,x1:5,y1:2}];
const bAb=discBodyResolve({x:2.2,y:0,yaw:0},discs,box,{}).body;
const orig={x:5,y:6,yaw:.7};
discBodyResolve(orig,discs,obs1,{});
ok('head-on push no yaw, no overlap after', r1.hit&&near(r1.body.x,-.3)
  &&Math.abs(r1.body.yaw)<1e-12&&sep(r1.body,obs1));
ok('eccentric yaw signs + aabb shallow face', rE.body.yaw<0&&rM.body.yaw>0
  &&near(bAb.x,1.1)&&sep(bAb,box));
ok('guard: bad obstacle, body not mutated',
  neg(()=>discBodyResolve({x:0,y:0,yaw:0},discs,[{type:'wall'}],{}))
  &&orig.x===5&&orig.y===6&&orig.yaw===.7);

// ---- 垂度 / 游泳 / 行星空中 / 飞盘 / 模式表 ----
const posts=[{x:0,y:5},{x:8,y:5},{x:16,y:5}],wire2=[{x:0,y:5},{x:16,y:5}];
const grad=[{x:0,y:10},{x:12,y:14}];
ok('sag ends/mid/slope', sagWireY(posts,0)===5&&sagWireY(posts,16)===5
  &&sagWireY(wire2,8)<5&&near(sagWireY(wire2,8),5-.02*16,1e-9)
  &&sagWireY(wire2,4)===sagWireY(wire2,12)&&Math.abs(sagSlope(wire2,8))<1e-12
  &&sagSlope(wire2,2)<0&&sagSlope(wire2,14)>0
  &&near(sagSlope(grad,6),1/3,1e-12)&&near(sagWireY(grad,6),12-.02*12,1e-9));
ok('guard: sag', neg(()=>sagWireY([{x:0,y:1},{x:0,y:2}],0))&&neg(()=>sagWireY(posts,NaN)));
let sw={x:0,y:0,z:0,vx:0,vy:0,vz:0};
for(let i=0;i<120;i++)sw=swimStep(sw,[2,0,-1],1/60,{rate:5});
const s1=swimStep({vx:1,vy:2,vz:3},[0,0,0],.1,{rate:5});
const s2=swimStep(swimStep({vx:1,vy:2,vz:3},[0,0,0],.05,{rate:5}),[0,0,0],.05,{rate:5});
ok('swim converges + framerate exact', near(sw.vx,2,.01)&&near(sw.vz,-1,.01)&&sw.vy===0
  &&near(s1.vx,s2.vx,1e-12)&&near(s1.vz,s2.vz,1e-12));
ok('guard: swim', neg(()=>swimStep({vx:0,vy:0,vz:0},[0,0,0],1/60,{rate:0})));
const MU=980;
let orb={r:10,vt:Math.sqrt(MU/10),vr:0};
for(let i=0;i<600;i++)orb=radialGravityStep(orb,{mu:MU},1/60);
let sub={r:10,vt:8,vr:0};
for(let i=0;i<600;i++)sub=radialGravityStep(sub,{mu:MU},1/60);
ok('circular orbit r const, slow falls, L conserved', near(orb.r,10,1e-6)
  &&near(orb.vr,0,1e-6)&&sub.r<10&&sub.vt>8&&near(sub.vt*sub.r,80,1e-6));
ok('guard: radial', neg(()=>radialGravityStep({r:1,vt:0,vr:0},{mu:0},1/60)));
const D={speedMax:18,turn:-.8,fade:1.5,gyroGain:.9};
ok('disc turn/fade ends + linear mid', near(discTurnRate(18,D),-.72,1e-12)
  &&near(discTurnRate(30,D),-.72,1e-12)&&near(discTurnRate(0,D),1.35,1e-12)
  &&near(discTurnRate(9,D),.315,1e-12));
ok('guard: discTurn', neg(()=>discTurnRate(5,{speedMax:0})));
const pv=vehicleProfile('car',{camDist:12});
ok('profiles four modes + override frozen', ['walk','bike','car','boat']
  .every(m=>vehicleProfile(m).radius>0)&&pv.camDist===12
  &&pv.eyeHeight===VEHICLE_PROFILES.car.eyeHeight&&Object.isFrozen(pv)
  &&Object.isFrozen(VEHICLE_PROFILES));
ok('guard: profile unknown', neg(()=>vehicleProfile('sub')));


// ---- 打磨回归(2026-12-19 第1轮A组):dt/NaN/极端参数/长时漂移 ----
ok('regress dt Inf/huge throws, no hang', neg(()=>jumperStep({},{jumpPressed:true,jumpHeld:true,grounded:true,vy:0},JC,Infinity))
  &&neg(()=>pendulumStep({tilt:.1,omega:0},3,0,{},Infinity))
  &&neg(()=>vehicleStep({x:0,y:0,yaw:0,v:0,beta:0,r:0},{throttle:0,steer:0,brake:0,handbrake:0},{},61))
  &&neg(()=>railStep({s:0,d:0,v:0,vd:0},{throttle:0,brake:0,steer:0},{course:[[0,0,0],[10,0,0],[10,0,10]]},Infinity))
  &&neg(()=>radialGravityStep({r:10,vt:9,vr:0},{mu:980},Infinity)));
{const a=createAccumulator(1/60,4);
 ok('regress pump Inf throws, accumulator reusable after',
   neg(()=>pump(a,Infinity))&&pump(a,1/60).steps===1&&near(a.alpha,0,1e-12)
   &&neg(()=>createAccumulator(Infinity))&&neg(()=>createAccumulator(.1,2.5)));}
ok('regress NaN inputs throw not pollute',
  neg(()=>pendulumStep({tilt:.1,omega:0},NaN,0,{},1/60))
  &&neg(()=>pendulumStep({tilt:.1,omega:0},3,NaN,{},1/60))
  &&neg(()=>vehicleStep({x:NaN,y:0,yaw:0,v:0,beta:0,r:0},{throttle:0,steer:0,brake:0,handbrake:0},{},1/60))
  &&neg(()=>vehicleStep({x:0,y:0,yaw:0,v:0,beta:0,r:0},{throttle:0,steer:0,brake:0,handbrake:0},{mass:0},1/60))
  &&neg(()=>vehicleStep({x:0,y:0,yaw:0,v:0,beta:0,r:0},{throttle:0,steer:1,brake:0,handbrake:0},{steerFalloff:0},1/60))
  &&neg(()=>slopeLaunch(.5,0,{minSpeed:NaN}))&&neg(()=>slopeLaunch(.5,Infinity))
  &&neg(()=>autoLevelStep({pitch:1,roll:1},0,Infinity))
  &&neg(()=>swimStep({vx:1,vy:0,vz:0},[0],.1))
  &&neg(()=>discTurnRate(NaN))&&neg(()=>tireLateral(NaN,10)));
ok('regress jumper popMax integer, state finite',
  neg(()=>jumperStep({},{jumpPressed:true,jumpHeld:true,grounded:false,vy:0},{...JC,popMax:1.5},1/60))
  &&neg(()=>jumperStep({buffer:NaN},{jumpPressed:false,jumpHeld:true,grounded:true,vy:0},JC,1/60)));
ok('regress vehicle brake/handbrake negative throws',
  neg(()=>vehicleStep({x:0,y:0,yaw:0,v:10,beta:0,r:0},{throttle:0,steer:0,brake:-1,handbrake:0},{},1/60)));
{const st0={x:1,y:2,yaw:.3,v:100,beta:.2,r:.1};
 const r0=vehicleStep(st0,{throttle:1,steer:1,brake:0,handbrake:0},{},0);
 ok('regress vehicle dt=0 identity', r0.state.v===100&&r0.state.beta===.2&&r0.latAccel===0);}
{let s={x:0,y:0,yaw:0,v:0,beta:0,r:0};
 const r1=vehicleStep(s,{throttle:.6,steer:.3,brake:0,handbrake:0},HANDLING_DEFAULTS,1/60);
 ok('regress crawl beta frozen (no fake 57deg drift)', r1.state.beta===0);}
{let s={x:0,y:0,yaw:0,v:10,beta:0,r:0};
 for(let i=0;i<3600;i++)s=vehicleStep(s,{throttle:.2,steer:.3,brake:0,handbrake:0},{},1/60).state;
 ok('regress deep spin r bounded by rMax', Math.abs(s.r)<=HANDLING_DEFAULTS.rMax&&Number.isFinite(s.x));}
{let s={x:0,y:0,yaw:0,v:12,beta:0,r:0};
 for(let i=0;i<90;i++)s=vehicleStep(s,{throttle:0,steer:.6,brake:0,handbrake:1},
   {...HANDLING_DEFAULTS,assist:true},1/30).state;
 ok('regress assist countersteer recovers handbrake drift', deg(s)<20);}
ok('regress disc guards', neg(()=>discBodyResolve({x:0,y:0,yaw:0},[{fwd:0,r:-1}],[]))
  &&neg(()=>discBodyResolve({x:0,y:0,yaw:0},[{fwd:0,r:.5}],[{type:'aabb',x0:1,x1:-1,y0:-1,y1:1}]))
  &&neg(()=>discBodyResolve({x:0,y:0,yaw:0},[{fwd:NaN,r:.5}],[]))
  &&neg(()=>discBodyResolve({x:0,y:0,yaw:0},[{fwd:0,r:.5}],[],{maxIter:0})));
{const clean=[[0,0,0],[10,0,0],[10,0,10],[0,0,10]];
 const dup=[[0,0,0],[10,0,0],[10,0,0],[10,0,10],[0,0,10],[0,0,0]];
 ok('regress course dup points curvature/total same as clean',
   near(roadFrame(dup,15).curvature,roadFrame(clean,15).curvature,1e-12)
   &&near(roadFrame(dup,15).total,40,1e-12)
   &&neg(()=>roadFrame([[0,0,0],[NaN,0,0],[10,0,10]],5))
   &&neg(()=>roadFrame([[1,1,1],[1,1,1],[1,1,1]],0)));}
{const course=[[0,0,0],[10,0,0],[10,0,10],[0,0,10]];
 const r0=railStep({s:5,d:99,v:999,vd:3},{throttle:0,brake:0,steer:1},{course},0);
 ok('regress rail dt=0 identity + input range',
   r0.state.d===99&&r0.state.v===999
   &&neg(()=>railStep({s:5,d:0,v:10,vd:0},{throttle:0,brake:0,steer:1e9},{course},1/60))
   &&neg(()=>railStep({s:5,d:0,v:10,vd:0},{throttle:0,brake:0,steer:1},{course,dMax:-1},1/60)));}
ok('regress profile prototype keys + override range',
  neg(()=>vehicleProfile('constructor'))&&neg(()=>vehicleProfile('__proto__'))
  &&neg(()=>vehicleProfile('car',{radius:-1})));
{let s={r:10,vt:7,vr:0};for(let i=0;i<600;i++)s=radialGravityStep(s,{mu:980},1);
 ok('regress radial dt=1 substepped bounded', s.r>2&&s.r<20&&near(s.vt*s.r,70,1e-6));}

// ---- 第3轮G组:未知 cfg 键抛错;载具表跨喂 vehicleStep 照常 ----
{const th=f=>{try{f();return false;}catch{return true;}};
 const car0={x:0,y:0,yaw:0,v:10,beta:0,r:0};
 const inp={throttle:.5,steer:.2,brake:0,handbrake:0};
 const course=[[0,0,0],[10,0,0],[10,0,10],[0,0,10]];
 ok('unknown cfg keys throw (locomotion)',
   th(()=>jumperStep({},{jumpPressed:1,jumpHeld:1,grounded:1,vy:0},
     {jumpSpeed:7,popSpeed:2,popMax:1,bufferTime:.1,coyoteTime:.1,releaseCut:.5,bufferTim:.1},1/60))
   &&th(()=>slopeLaunch(.5,8,{minSped:4}))
   &&th(()=>landingGrade(.1,{cleanMx:.2}))
   &&th(()=>pendulumStep({tilt:0,omega:0},0,0,{kLo:2},1/60))
   &&th(()=>vehicleStep(car0,inp,{gripFron:0},1/60))
   &&th(()=>discBodyResolve({x:0,y:0,yaw:0},[{fwd:1,r:.5}],[],{yawGai:1}))
   &&th(()=>railStep({s:0,d:0,v:1,vd:0},{throttle:0,brake:0,steer:0},{course,latSped:9},1/60))
   &&th(()=>vehicleProfile('car',{camDis:99}))
   &&th(()=>sagWireY([{x:0,y:5},{x:16,y:5}],8,{sagPer:1}))
   &&th(()=>swimStep({vx:0,vy:0,vz:0},[1,0,0],1/60,{rat:5}))
   &&th(()=>radialGravityStep({r:10,vt:7,vr:0},{muu:980},1/60))
   &&th(()=>discTurnRate(10,{gyroGai:1})));
 ok('vehicleProfile cross-feed into vehicleStep still works',
   !th(()=>vehicleStep(car0,inp,vehicleProfile('car'),1/60))
   &&!th(()=>vehicleStep(car0,inp,{...HANDLING_DEFAULTS,...vehicleProfile('car')},1/60))
   &&vehicleStep(car0,inp,vehicleProfile('car'),1/60).state.v>10);}



// ---- 第4轮I组:模糊探针真 bug 回归 ----
// (4) engineForce=0/drag=0(合法)旧 vTop=√(0/0)=NaN 污染 v;
// engineForce=0/drag>0 旧 vTop=0 把滑行 v 瞬间钳 0。无动力/无阻力不钳,
// 显式 topSpeed 仍钳。
{const st={x:0,y:0,yaw:0,v:10,beta:0,r:0};
 const inp={throttle:0,steer:0,brake:0,handbrake:0};
 const coast=vehicleStep(st,inp,{engineForce:0,drag:0},1/120).state;
 const dragCoast=vehicleStep(st,inp,{engineForce:0,drag:2.5},1/120).state;
 const powered=vehicleStep(st,{...inp,throttle:1},
   {engineForce:7600,drag:0},1/120).state;
 const capped=vehicleStep(st,inp,{engineForce:0,drag:0,topSpeed:5},1/120).state;
 const rev=vehicleStep({...st,v:-10},inp,{engineForce:0,drag:0},1/120).state;
 ok('I4 vehicle degenerate engine/drag no NaN, coast preserved',
   Number.isFinite(coast.v)&&near(coast.v,10,1e-12)
   &&dragCoast.v<10&&dragCoast.v>9.9
   &&Number.isFinite(powered.v)&&powered.v>10
   &&near(capped.v,5,1e-12)&&near(rev.v,-10,1e-12));}
// (5a) pendulumStep dt=NaN 旧静默返原状态,现抛错;dt=0 仍合法恒等。
{const th=f=>{try{f();return false;}catch{return true;}};
 const r0=pendulumStep({tilt:.2,omega:.1},3,0,{},0);
 ok('I5 pendulum dt finite guard',
   th(()=>pendulumStep({tilt:.2,omega:0},3,0,{},NaN))
   &&th(()=>pendulumStep({tilt:.2,omega:0},3,0,{},undefined))
   &&near(r0.tilt,.2,1e-12)&&near(r0.omega,.1,1e-12));}
// (5b) 盘心与圆障碍中心重合:沿车体前向确定推出到相切,normal=前向,不偏航。
{const yaw=.7;
 const r=discBodyResolve({x:0,y:0,yaw},[{fwd:0,r:.5}],
   [{type:'circle',x:0,y:0,r:1}]);
 const r2=discBodyResolve({x:-1,y:0,yaw:0},[{fwd:1,r:.5}],
   [{type:'circle',x:0,y:0,r:1}]);
 ok('I5 disc coincident centre pushed out along heading',
   r.hit&&near(Math.hypot(r.body.x,r.body.y),1.5,1e-12)
   &&near(r.normal[0],Math.cos(yaw),1e-12)
   &&near(r.normal[1],Math.sin(yaw),1e-12)
   &&near(r.body.yaw,yaw,1e-12)
   &&r2.hit&&near(r2.body.x,.5,1e-12)&&near(r2.normal[0],1,1e-12));}

// ---- 第6轮M组:闭合重复首点 / pump maxSteps 复验 ----
// (A) 闭合回路末尾抄首点:旧版回绕零长段航向 0 把首段曲率归零(-0.1571→-0)
{const sq=[[0,0,0],[10,0,0],[10,0,10],[0,0,10]];
 const closed=[...sq,[0,0,0]],closed2=[...sq,[0,0,0],[0,0,0]];
 let same=true;
 for(const s of [0,5,10,15,25,35,39.9]){
   const a=roadFrame(sq,s),b=roadFrame(closed,s),c=roadFrame(closed2,s);
   if(!(near(a.curvature,b.curvature,1e-12)&&near(a.curvature,c.curvature,1e-12)
     &&near(a.total,b.total,1e-12)&&a.pos.every((v,i)=>near(v,b.pos[i],1e-12))
     &&a.tangent.every((v,i)=>near(v,b.tangent[i],1e-12))))same=false; }
 ok('M roadFrame closing duplicate first point stripped',
   same&&near(roadFrame(closed,5).curvature,-Math.PI/20,1e-12));}
// (C) 手搭 accumulator maxSteps 非法:旧版 NaN 污染 alpha、2.5 返 steps=2.5
{const th=f=>{try{f();return false;}catch{return true;}};
 ok('M pump maxSteps revalidated',
   th(()=>pump({h:.1,maxSteps:NaN,alpha:0},1))
   &&th(()=>pump({h:.1,maxSteps:2.5,alpha:0},1))
   &&th(()=>pump({h:.1,maxSteps:0,alpha:0},1))
   &&th(()=>pump(null,1))
   &&pump(createAccumulator(.1,3),.35).steps===3);}

// ---- 第8轮量级守卫:roadFrame 总长溢出 + 竖直段 right ----
// 坐标 1e308 旧版 total:Inf、pos 全 NaN 静默返回;现总长溢出抛错,
// 大而有限(边 1e307,总长 4e307)仍可求帧。竖直段旧版 right=[0,0,0]
// 把 d 偏移静默吞掉;现回退上一非竖直段 right(帧连续),全竖直兜底 +x。
{const bigSq=[[0,0,0],[1e308,0,0],[1e308,0,1e308],[0,0,1e308]];
 ok('R8 roadFrame total overflow throws',neg(()=>roadFrame(bigSq,0,0)));
 const okSq=[[0,0,0],[1e307,0,0],[1e307,0,1e307],[0,0,1e307]];
 const bf=roadFrame(okSq,0,0);
 ok('R8 roadFrame huge finite total ok',
   Number.isFinite(bf.total)&&bf.pos.every(Number.isFinite));
 const vert=[[0,0,0],[0,10,0],[10,10,0],[10,0,0]];
 const v0=roadFrame(vert,5,0),v3=roadFrame(vert,5,3);
 ok('R8 roadFrame vertical right unit + d not swallowed',
   near(Math.hypot(...v3.right),1,1e-12)
   &&near(v3.tangent[0]*v3.right[0]+v3.tangent[1]*v3.right[1]
     +v3.tangent[2]*v3.right[2],0,1e-12)
   &&near(Math.hypot(v3.pos[0]-v0.pos[0],v3.pos[1]-v0.pos[1],
     v3.pos[2]-v0.pos[2]),3,1e-12)
   &&near(v3.pos[2],-3,1e-12)); // 上一非竖直段(末段 -x 向)right=[0,0,-1]
 const allVert=[[0,0,0],[0,10,0],[0,20,0]];
 const av=roadFrame(allVert,5,2);
 ok('R8 roadFrame all-vertical right fallback +x',
   av.right[0]===1&&av.right[1]===0&&av.right[2]===0
   &&near(av.pos[0],2,1e-12)&&near(av.pos[1],5,1e-12));}

// ---- C线回归:grounded 滞后一帧不回填 coyote/pop(无 pop 二次起跳) ----
{ const cfg={jumpSpeed:7.5,popSpeed:2.5,popMax:0,bufferTime:.12,coyoteTime:.1,releaseCut:.45};
  let st={},ev=[];
  for(const [g,p,vy] of [[true,true,0],[true,false,7],[false,false,6],[false,true,5]]){
    const r=jumperStep(st,{jumpPressed:p,jumpHeld:p,grounded:g,vy},cfg,1/60);
    st=r.state;ev.push(r.events); }
  ok('C jumper grounded-lag no double jump',
    ev[0].includes('jump')&&!ev.flat().slice(1).includes('jump'));
  // 真落地(vy<=0)仍正常回填:落地后可再跳
  let st2={},ev2=[];
  for(const [g,p,vy] of [[true,true,0],[false,false,7],[true,false,-3],[true,true,0]]){
    const r=jumperStep(st2,{jumpPressed:p,jumpHeld:p,grounded:g,vy},cfg,1/60);
    st2=r.state;ev2.push(r.events); }
  ok('C jumper real landing refills',ev2[3].includes('jump')); }

// ---- C线变异补测:L-M3 截断系数精确值(原 apex 区间断言杀不死 cutMul=1) ----
{ const cfg={jumpSpeed:7.5,popSpeed:2.5,popMax:1,bufferTime:.12,coyoteTime:.1,releaseCut:.45};
  let r=jumperStep({},{jumpPressed:true,jumpHeld:true,grounded:true,vy:0},cfg,1/60);
  r=jumperStep(r.state,{jumpPressed:false,jumpHeld:false,grounded:false,vy:7},cfg,1/60);
  ok('C cutMul exact releaseCut',r.cutMul===0.45&&r.events.includes('cut')); }

// ---- C线变异补测:L-M8 累加器小 dt 不偷步(ceil 变异) ----
{ const acc=createAccumulator(1/60,4);
  const r1=pump(acc,0.001),r2=pump(acc,1/120),r3=pump(acc,1/120);
  ok('C accumulator sub-step dt accumulates',
    r1.steps===0&&r2.steps===0&&r3.steps===1); }

console.log(`locomotion-system: ${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
