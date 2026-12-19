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
  &&p3.steps===2&&near(p3.alpha,1/15-2/120,1e-12));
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

console.log(`locomotion-system: ${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
