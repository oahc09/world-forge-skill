// camera-feel 纯函数核单测: node tests/camera-feel.test.mjs
import { createChaseCam, chaseStep, resetChaseCam, splineChasePose, heightfieldAntiClip,
  terrainFraming, framingAdjust, shouldReframe, aspectFov,
  freeSpaceCentre, viewOffsetForRects, obbClearance,
  directorWindow, blendHeroToChase, joltGain,
  headingToCameraYaw, cameraYawToHeading }
  from '../adapters/threejs/systems/camera-feel.js';
import { vehicleStep, HANDLING_DEFAULTS }
  from '../adapters/threejs/systems/locomotion-system.js';
import { leadActor } from '../adapters/threejs/systems/nav-system.js';
let pass=0,fail=0; const ok=(n,c)=>{c?pass++:(fail++,console.log('FAIL',n));};
const near=(a,b,e=1e-9)=>Math.abs(a-b)<e;
const D2R=Math.PI/180;

// ---- chaseStep:30/120fps 轨迹一致(容差) ----
const runChase=(rate,T=4)=>{const st=createChaseCam();const out=[];
  for(let k=0;k<=rate*T;k++){const t=k/rate;
    out.push(chaseStep(st,{pos:[0,0,1+4*t],yaw:.3*Math.sin(.5*t),vel:4,accel:0},1/rate));}
  return out;};
const A=runChase(30),B=runChase(120);
const tail=a=>a[a.length-1];
ok('chase 30/120 pos', near(tail(A).pos[0],tail(B).pos[0],.15)
  &&near(tail(A).pos[1],tail(B).pos[1],.1)&&near(tail(A).pos[2],tail(B).pos[2],.2));
ok('chase 30/120 fov/roll', near(tail(A).fov,tail(B).fov,.5)&&near(tail(A).roll,tail(B).roll,.02));

// ---- 匀速目标收敛到稳态后方机位(斜坡跟踪稳态误差=2ζv/ω) ----
{const st=createChaseCam({dist:7,height:2.6,stiffness:10,damping:.8});
 let r;for(let k=0;k<=360;k++)r=chaseStep(st,{pos:[0,0,5*k/60],yaw:0,vel:5,accel:0},1/60);
 const ess=2*.8*5/10;
 ok('chase steady behind', near(r.pos[2],30-7-ess,.15)&&near(r.pos[1],2.6,.02)&&near(r.pos[0],0,.05));
}

// ---- roll 符号随横向加速度(speed·yawRate) ----
{const stL=createChaseCam({dist:7,height:2.6});let r;
 for(let k=0;k<=120;k++)r=chaseStep(stL,{pos:[0,0,0],yaw:.5*k/60,vel:10,accel:0},1/60);
 const stR=createChaseCam({dist:7,height:2.6});let r2;
 for(let k=0;k<=120;k++)r2=chaseStep(stR,{pos:[0,0,0],yaw:-.5*k/60,vel:10,accel:0},1/60);
 ok('roll sign follows latAcc', r.roll>.01&&r2.roll<-.01);
}

// ---- fov 随速度单调 + lookAhead 随速度增长 ----
{const settle=v=>{const st=createChaseCam({fovBase:55,fovPerSpeed:.5});let r;
  for(let k=0;k<=300;k++)r=chaseStep(st,{pos:[0,0,v*k/60],yaw:0,vel:v,accel:0},1/60);
  return r;};
 const f5=settle(5),f25=settle(25);
 ok('fov monotonic with speed', f25.fov>f5.fov&&near(f25.fov,55+.5*25,1));
 const lead=r=>r.lookAt[2]-r.pos[2];
 ok('lookAhead grows with speed', lead(f25)>lead(f5));
}

// ---- 回归(2026-12-19):首帧 look/fov 直接置目标值,不从原点/默认扫入 ----
{const st=createChaseCam({fovBase:70});
 const r=chaseStep(st,{pos:[10,2,20],yaw:0,vel:0,accel:0},1/60);
 ok('chase first frame lookAt at target ahead',
   near(r.lookAt[0],10,1e-9)&&near(r.lookAt[1],2,1e-9)&&near(r.lookAt[2],25,1e-9));
 ok('chase first frame pos behind+height',
   near(r.pos[0],10,1e-9)&&near(r.pos[1],4.6,1e-9)&&near(r.pos[2],13,1e-9));
 ok('chase first frame fov = fovBase', near(r.fov,70,1e-9));}

// ---- 确定性:同脚本两次运行逐位一致 ----
{const x=JSON.stringify(runChase(30)),y=JSON.stringify(runChase(30));
 ok('chase deterministic', x===y);}

// ---- splineChasePose:闭合回绕/注视=s+lookAhead/端点 ----
{const pts=Array.from({length:8},(_,k)=>[10*Math.cos(k/8*Math.PI*2),0,10*Math.sin(k/8*Math.PI*2)]);
 const p0=splineChasePose(pts,0,5,{closed:true});
 ok('spline closed hits knot', near(p0.pos[0],10)&&near(p0.pos[2],0));
 const L=p0.total;
 const p1=splineChasePose(pts,1,5,{closed:true}),pw=splineChasePose(pts,1+L,5,{closed:true});
 ok('spline closed wraps', JSON.stringify(p1.pos)===JSON.stringify(pw.pos));
 const q=splineChasePose(pts,2,7,{closed:true}),q2=splineChasePose(pts,9,0,{closed:true});
 ok('spline lookAt = sample(s+la)', JSON.stringify(q.lookAt)===JSON.stringify(q2.pos));
 ok('spline total ~circle', L>55&&L<70);
 const line=[[0,0,0],[5,0,0],[10,0,0],[15,0,0]];
 const end=splineChasePose(line,1e9,0);
 ok('spline open clamps', near(end.pos[0],15));
}

// ---- heightfieldAntiClip:入山体拉近/无遮挡不变/二分误差上界 ----
const cliff=(x)=>x<2?0:10;
{const r=heightfieldAntiClip([0,5,0],[4,5,0],cliff,{margin:.5,iter:8});
 ok('antiClip pulls to safe', r.clipped===true&&r.pos[1]>=cliff(r.pos[0])+.5
   &&r.pos[2]===0&&r.pos[0]>0&&r.pos[0]<4);
 ok('antiClip bisect bound segLen/256', Math.abs(r.pos[0]-2)<=4/256+1e-9);
 const clear=heightfieldAntiClip([0,5,0],[1.5,5,0],cliff,{margin:.5});
 ok('antiClip no clip unchanged', clear.clipped===false&&clear.pos[0]===1.5&&clear.pos[1]===5);
 const buried=heightfieldAntiClip([3,2,0],[4,5,0],cliff,{margin:.5});
 ok('antiClip target underground flags', buried.clipped===true
   &&buried.pos[0]===3&&buried.pos[1]===2);
}

// ---- terrainFraming:有墙遮挡/平地不挡 ----
const wall=(x)=>(x>=4&&x<=6)?8:0;
{const hit=terrainFraming([0,4,0],[10,4,0],wall,{margin:.5,samples:12});
 ok('framing wall occluded', hit.occluded===true&&hit.tHit>.3&&hit.tHit<.6);
 const flat=terrainFraming([0,4,0],[10,4,0],()=>0,{margin:.5,samples:12});
 ok('framing flat clear', flat.occluded===false&&flat.tHit===1);
}

// ---- framingAdjust:被挡升/clear 回基准/不越界/帧率无关 ----
// 回归(2026-12-19):clear 回 basePitch/baseDist,dist 不再趋 0 塌陷
{const base={basePitch:.2,baseDist:7};
 let p=base.basePitch,d=base.baseDist;
 for(let k=0;k<30;k++){const r=framingAdjust(p,d,true,1/30,base);p=r.pitch;d=r.dist;}
 ok('framing blocked raises above base', p>base.basePitch&&d>base.baseDist&&p<=.9&&d<=14);
 let cp=p,cd=d;
 for(let k=0;k<60;k++){const r=framingAdjust(cp,cd,false,1/30,base);cp=r.pitch;cd=r.dist;}
 ok('framing clear falls toward base', cp<p&&cd<d&&cp>=base.basePitch&&cd>=base.baseDist);
 for(let k=0;k<30*20;k++){const r=framingAdjust(cp,cd,false,1/30,base);cp=r.pitch;cd=r.dist;}
 ok('framing clear settles at base', near(cp,base.basePitch,.01)&&near(cd,base.baseDist,.05));
 // 默认基准 basePitch=0/baseDist=7:长时间 clear dist 停在 7 不塌陷
 let dp=.5,dd=9;
 for(let k=0;k<60*20;k++){const r=framingAdjust(dp,dd,false,1/60);dp=r.pitch;dd=r.dist;}
 ok('framing default clear dist not collapse', near(dd,7,.01)&&near(dp,0,.01));
 // 偏移量语义调用方显式传 base 0/0 即旧行为
 let op=.5,od=3;
 for(let k=0;k<60*20;k++){const r=framingAdjust(op,od,false,1/60,{basePitch:0,baseDist:0});
   op=r.pitch;od=r.dist;}
 ok('framing explicit base 0 legacy offset', near(op,0,.01)&&near(od,0,.01));
 const one=framingAdjust(1.5,3,false,1);
 let mp=1.5,md=3;for(let k=0;k<30;k++){const r=framingAdjust(mp,md,false,1/30);mp=r.pitch;md=r.dist;}
 ok('framing damp rate indep', near(one.pitch,mp,1e-9)&&near(one.dist,md,1e-9));
 const cap=framingAdjust(.89,0,true,1,{maxPitch:.9});
 ok('framing capped', cap.pitch<=.9&&near(cap.pitch,.9));
}

// ---- shouldReframe 防抖 ----
ok('reframe threshold', shouldReframe([0,0,0],[1,0,0],1.5)===false
  &&shouldReframe([0,0,0],[3,0,0],1.5)===true);

// ---- aspectFov:等比=base/窄屏更大/宽屏=base/水平 FOV 守恒 ----
{const REF=16/9;
 ok('aspect equal', aspectFov(60,REF)===60&&aspectFov(60,2)===60);
 const narrow=aspectFov(60,.5);
 ok('aspect narrow bigger', narrow>60);
 const hBase=Math.tan(60*D2R/2)*REF,hNarrow=Math.tan(narrow*D2R/2)*.5;
 ok('aspect horizontal conserved', near(hNarrow,hBase,1e-9));
}

// ---- viewOffset:无 UI 居中/UI 在左→空白中心在右 ----
{const vp={w:1000,h:500};
 const none=viewOffsetForRects([],vp);
 ok('viewOffset no UI centred', none.x===0&&none.y===0&&none.centre.x===500&&none.centre.y===250
   &&none.w===1000&&none.fullWidth===1000&&none.fullHeight===500);
 const left=viewOffsetForRects([{x:0,y:0,w:300,h:500}],vp);
 ok('viewOffset UI left subject right', left.shift.x>0&&left.centre.x===650
   &&left.x===500-650&&near(500-left.x,650));
 ok('viewOffset lands subject at free centre', 500-left.x===left.centre.x);
}

// ---- obbClearance:内部 0/沿轴=点到面距离/旋转轴解析 ----
{const box={center:[1,2,3],half:[1,1,1],axes:[[1,0,0],[0,1,0],[0,0,1]]};
 ok('obb inside zero', obbClearance([1,2,3],box)===0);
 ok('obb along axis', near(obbClearance([1,4.5,3],box),1.5)
   &&near(obbClearance([3.5,2,3],box),1.5));
 const c=Math.SQRT1_2;
 const rot={center:[0,0,0],half:[2,1,2],axes:[[c,0,-c],[0,1,0],[c,0,c]]};
 const q=[rot.axes[0][0]*3,0,rot.axes[0][2]*3];
 ok('obb rotated analytic', near(obbClearance(q,rot),1,1e-12));
}

// ---- directorWindow:区间外 0/中间 1/对称 ----
{const w=(s)=>directorWindow(s,{start:2,end:8,fadeIn:.5,fadeOut:.5});
 ok('window outside zero', w(1)===0&&w(9)===0);
 ok('window middle one', w(5)===1);
 ok('window symmetric', near(w(2.25),w(7.75),1e-12));
 let inRange=true;for(let s=0;s<=10;s+=.13){const v=w(s);if(v<0||v>1)inRange=false;}
 ok('window bounded', inRange);
}

// ---- blendHeroToChase 单调 / joltGain 单调递减 ----
{let mono=true,dec=true,prev=0,pg=Infinity;
 for(let u=0;u<=1.001;u+=.05){const b=blendHeroToChase(u);if(b<prev-1e-12)mono=false;prev=b;
   const g=joltGain(u);if(g>=pg)dec=false;pg=g;}
 ok('hero blend monotonic ends', mono&&blendHeroToChase(0)===0&&blendHeroToChase(1)===1);
 ok('jolt gain decreasing', dec&&joltGain(0)===1);
}

// ---- 守卫:非法输入抛错 ----
const throws=f=>{let t=false;try{f();}catch{t=true;}return t;};
ok('guards chase', throws(()=>chaseStep(null,{pos:[0,0,0],yaw:0},1/60))
  &&throws(()=>chaseStep(createChaseCam(),{pos:[0,0],yaw:0},1/60))
  &&throws(()=>chaseStep(createChaseCam(),{pos:[0,0,0],yaw:0},-1)));
ok('guards spline/antiClip', throws(()=>splineChasePose([[0,0,0]],0,1))
  &&throws(()=>heightfieldAntiClip([0,0,0],[1,1,1],null)));
ok('guards framing/window', throws(()=>framingAdjust(0,0,false,-1))
  &&throws(()=>framingAdjust(0,0,false,1,{baseDist:NaN}))
  &&throws(()=>terrainFraming([0,0,0],[1,0,0],()=>0,{samples:1}))
  &&throws(()=>directorWindow(0,{start:1,end:0})));
ok('guards viewOffset/obb/jolt', throws(()=>freeSpaceCentre([],{w:0,h:100}))
  &&throws(()=>obbClearance([0,0,0],{center:[0,0,0],half:[1,1],axes:[[1,0,0],[0,1,0],[0,0,1]]}))
  &&throws(()=>aspectFov(0,1))&&throws(()=>joltGain(NaN)));


// ---- 打磨回归(2026-12-19 第1轮A组) ----
{const throws2=f=>{let t=false;try{f();}catch{t=true;}return t;};
 ok('regress chase dt Inf/huge throws, cfg guards',
   throws2(()=>chaseStep(createChaseCam(),{pos:[0,0,0],yaw:0},Infinity))
   &&throws2(()=>chaseStep(createChaseCam(),{pos:[0,0,0],yaw:0},11))
   &&throws2(()=>createChaseCam({dist:NaN}))
   &&throws2(()=>createChaseCam({lambda:-8}))
   &&throws2(()=>chaseStep(createChaseCam(),{pos:[0,0,0],yaw:0,vel:[1,2]},1/60))
   &&throws2(()=>chaseStep(createChaseCam(),{pos:[0,0,0],yaw:0,accel:NaN},1/60)));}
{const st=createChaseCam();
 chaseStep(st,{pos:[0,0,0],yaw:0,vel:10},1/60);
 const snap=chaseStep(st,{pos:[50,0,50],yaw:1,vel:10},0);
 const after=chaseStep(st,{pos:[0,0,.17],yaw:.1,vel:10},1/60);
 ok('regress chase dt=0 snapshot does not consume prev*',
   snap.pos[2]<-6&&Number.isFinite(after.roll)&&st.bank>1);}
{const st=createChaseCam();
 for(let i=0;i<120;i++)chaseStep(st,{pos:[0,0,i*.2],yaw:.5,vel:12},1/60);
 resetChaseCam(st);
 const r=chaseStep(st,{pos:[100,0,100],yaw:-2,vel:0},1/60);
 ok('regress resetChaseCam clears speed/fov residue',
   near(r.fov,55,1e-9)&&st.speed<1&&near(Math.hypot(r.pos[0]-100,r.pos[2]-100),7,.5));}
{const throws2=f=>{let t=false;try{f();}catch{t=true;}return t;};
 ok('regress spline/antiClip/terrain guards',
   throws2(()=>splineChasePose([[0,0,0],[10,0,0]],5,NaN))
   &&throws2(()=>splineChasePose([[1,1,1],[1,1,1],[1,1,1]],0,5,{closed:true}))
   &&throws2(()=>heightfieldAntiClip([0,1,0],[0,1,10],()=>0,{margin:NaN}))
   &&throws2(()=>heightfieldAntiClip([0,10,0],[0,0,10],()=>0,{iter:0}))
   &&throws2(()=>terrainFraming([0,1,0],[0,1,10],()=>5,{margin:NaN}))
   &&throws2(()=>terrainFraming([0,1,0],[0,1,10],()=>0,{samples:2.5}))
   &&throws2(()=>framingAdjust(.2,7,false,1,{lambda:NaN}))
   &&throws2(()=>shouldReframe([1,0,0],[0,0,0],NaN)));}
{const throws2=f=>{let t=false;try{f();}catch{t=true;}return t;};
 ok('regress aspectFov/obb/director/blend/jolt/viewOffset guards',
   throws2(()=>aspectFov(200,.5))&&throws2(()=>aspectFov(90,Infinity))
   &&throws2(()=>obbClearance([10,0,0],{center:[0,0,0],half:[1,1,1],
     axes:[[0,0,0],[0,1,0],[0,0,1]]}))
   &&throws2(()=>obbClearance([3,0,0],{center:[0,0,0],half:[1,1,1],
     axes:[[2,0,0],[0,1,0],[0,0,1]]}))
   &&throws2(()=>directorWindow(NaN))&&throws2(()=>blendHeroToChase(NaN))
   &&throws2(()=>joltGain(0,{slope:Infinity}))
   &&throws2(()=>viewOffsetForRects([],null)));}

// ---- 变异审计补强(2026-12-19 第2轮E组:漏检变异→解析值钉住) ----
// C1 bankGain .012→.02 曾漏检(只查 roll 符号):稳态 bank=speed·yawRate=5,
// roll→bankGain×bank=.012×5=.06 解析钉住。
{const st=createChaseCam();let r;
 for(let k=0;k<=240;k++)r=chaseStep(st,{pos:[0,0,0],yaw:.5*k/60,vel:10,accel:0},1/60);
 ok('mut bankGain steady roll exact', near(r.roll,.06,.002));}
// C2 surge 拉距翻符号曾漏检(accel 恒 0 从未激活):恒加速度稳态
// 机位后距差 = surgeGain×accel=.3×10=3,正加速拉远、负加速贴近。
{const behind=acc=>{const st=createChaseCam();let r;
   for(let k=0;k<=300;k++)r=chaseStep(st,{pos:[0,0,10*k/60],yaw:0,vel:10,accel:acc},1/60);
   return 50-r.pos[2];};
 ok('mut surge sign pulls back under accel',
   near(behind(10)-behind(0),3,.05)&&near(behind(0)-behind(-10),3,.05));}
// C3 fovBase<180 守卫删除曾漏检:fovBase>=180 抛错。
{const th2=f=>{try{f();return false;}catch{return true;}};
 ok('mut fovBase upper guard',
   th2(()=>createChaseCam({fovBase:180}))
   &&th2(()=>createChaseCam({fovBase:200})));}

// ---- 第3轮G组:yaw 原点换算 heading 族 <-> chase yaw ----
// 锚点:heading 0(+x)->chase π/2;π/2(+z)->0;π(-x)->-π/2;对合;不回绕保连续。
ok('headingToCameraYaw anchors+involution',
  near(headingToCameraYaw(0),Math.PI/2,1e-15)&&near(headingToCameraYaw(Math.PI/2),0,1e-15)
  &&near(headingToCameraYaw(Math.PI),-Math.PI/2,1e-15)
  &&near(cameraYawToHeading(headingToCameraYaw(2.7)),2.7,1e-15)
  &&near(headingToCameraYaw(4*Math.PI),Math.PI/2-4*Math.PI,1e-12));
// 直喂误差公式 |π/2-2h|:h=0 差 90°,h=π/4 恰 0(陷阱:45° 测不出),h=-1 差 >90°。
{const err=h=>{const vf=[Math.cos(h),Math.sin(h)],hd=[Math.sin(h),Math.cos(h)];
   return Math.acos(Math.min(1,vf[0]*hd[0]+vf[1]*hd[1]));};
 ok('direct-feed yaw error |pi/2-2h| incl 45deg trap',
   near(err(0),Math.PI/2,1e-12)&&near(err(Math.PI/4),0,1e-12)
   &&near(err(-1),2*Math.PI-(Math.PI/2+2),1e-9));}
// vehicle heading->chase 朝向一致:转弯后机位在车后、注视在车前(首帧吸附)。
// 直喂同一 heading 在 h≈0 时机位落在车侧(负对照,证明换算在起作用)。
{let car={x:0,y:0,yaw:0,v:10,beta:0,r:0};
 for(let i=0;i<60;i++)car=vehicleStep(car,
   {throttle:.3,steer:.5,brake:0,handbrake:0},HANDLING_DEFAULTS,1/60).state;
 const fwd=[Math.cos(car.yaw),Math.sin(car.yaw)]; // 平面第二轴->世界 +z
 const mk=yaw=>{const st=createChaseCam();
   return chaseStep(st,{pos:[car.x,0,car.y],yaw,vel:car.v,accel:0},1/60);};
 const good=mk(headingToCameraYaw(car.yaw));
 const behind=r=>(r.pos[0]-car.x)*fwd[0]+(r.pos[2]-car.y)*fwd[1];
 const ahead=r=>(r.lookAt[0]-car.x)*fwd[0]+(r.lookAt[2]-car.y)*fwd[1];
 // 负对照取 h=0(直行):直喂机位落在车侧 behind≈0,换算后 behind=-7。
 const st0=createChaseCam(),bad0=chaseStep(st0,{pos:[0,0,0],yaw:0,vel:10,accel:0},1/60);
 const st1=createChaseCam(),good0=chaseStep(st1,
   {pos:[0,0,0],yaw:headingToCameraYaw(0),vel:10,accel:0},1/60);
 ok('vehicle heading->chase behind/ahead, direct feed sideways at h=0',
   car.yaw>.5&&behind(good)<-6&&ahead(good)>4
   &&Math.abs(bad0.pos[0])<1e-9&&near(good0.pos[0],-7,1e-9));}
// leadActor(+z 腿 heading=π/2)->chase yaw=0,机位在 -z 后方注视 +z。
{const lead=leadActor([{x:0,z:0},{x:10,z:0},{x:10,z:10},{x:0,z:10}],12,2);
 const st=createChaseCam();
 const r=chaseStep(st,{pos:[lead.x,0,lead.z],yaw:headingToCameraYaw(lead.yaw),vel:0,accel:0},1/60);
 ok('leadActor heading->chase aligned +z',
   near(lead.yaw,Math.PI/2,1e-12)&&near(r.pos[2],lead.z-7,1e-9)&&r.lookAt[2]>lead.z);}
// 未知 cfg 键抛错(拼错不静默);已知键照常。
{const th=f=>{try{f();return false;}catch{return true;}};
 ok('unknown cfg keys throw (camera-feel)',
   th(()=>createChaseCam({distt:99}))
   &&th(()=>chaseStep(createChaseCam(),{pos:[0,0,0],yaw:0},1/60,{distt:99}))
   &&th(()=>splineChasePose([[0,0,0],[10,0,0]],0,1,{close:true}))
   &&th(()=>heightfieldAntiClip([0,0,0],[1,1,1],()=>0,{margn:1}))
   &&th(()=>terrainFraming([0,1,0],[1,1,0],()=>0,{sample:4}))
   &&th(()=>framingAdjust(0,7,false,1,{baseDis:7}))
   &&th(()=>directorWindow(.5,{strt:0}))
   &&th(()=>joltGain(0,{sloope:3}))
   &&th(()=>headingToCameraYaw(NaN))&&th(()=>cameraYawToHeading(Infinity))
   &&!th(()=>createChaseCam({dist:7}))&&!th(()=>joltGain(0,{slope:3})));}



// ---- 第4轮I组:freeSpaceCentre 真最大空白矩形(决策:换算法不降 claim) ----
// 暴力对照:候选边坐标全枚举 x/y 区间对,独立实现;随机布局面积须逐例相等,
// 返回矩形在视口内且与 UI 内部不重叠(全覆盖时按文档退回全幅兜底)。
{const bruteArea=(rects,W,H)=>{
   const clip=rects.map(r=>({x0:Math.max(0,Math.min(W,r.x)),
     x1:Math.max(0,Math.min(W,r.x+r.w)),y0:Math.max(0,Math.min(H,r.y)),
     y1:Math.max(0,Math.min(H,r.y+r.h))})).filter(r=>r.x1>r.x0&&r.y1>r.y0);
   const xs=[...new Set([0,W,...clip.flatMap(r=>[r.x0,r.x1])])];
   const ys=[...new Set([0,H,...clip.flatMap(r=>[r.y0,r.y1])])];
   let best=0;
   for(const x0 of xs)for(const x1 of xs)if(x1>x0)
     for(const y0 of ys)for(const y1 of ys)if(y1>y0){
       if(clip.some(r=>r.x0<x1&&r.x1>x0&&r.y0<y1&&r.y1>y0))continue;
       best=Math.max(best,(x1-x0)*(y1-y0)); }
   return best; };
 let seed=424242;const rnd=()=>{seed=(seed*1103515245+12345)%2147483648;
   return seed/2147483648;};
 let cases=0,sub=0,overlap=0;
 for(let t=0;t<250;t++){
   const W=100,H=80,n=Math.floor(rnd()*7),rects=[];
   for(let i=0;i<n;i++)rects.push({x:rnd()*110-5,y:rnd()*90-5,
     w:rnd()*50,h:rnd()*40});
   const c=freeSpaceCentre(rects,{w:W,h:H});
   const b=bruteArea(rects,W,H);cases++;
   if(b>0&&Math.abs(c.w*c.h-b)>1e-9)sub++;
   if(b>0&&rects.some(r=>{const x0=Math.max(0,r.x),x1=Math.min(W,r.x+r.w),
       y0=Math.max(0,r.y),y1=Math.min(H,r.y+r.h);
     return x1>x0&&y1>y0&&x0<c.x+c.w&&x1>c.x&&y0<c.y+c.h&&y1>c.y;}))
     overlap++;
   if(!(c.x>=0&&c.y>=0&&c.x+c.w<=W+1e-9&&c.y+c.h<=H+1e-9
     &&near(c.cx,c.x+c.w/2,1e-9)&&near(c.cy,c.y+c.h/2,1e-9)))overlap++; }
 const half=freeSpaceCentre([{x:0,y:0,w:50,h:100}],{w:100,h:100});
 const full=freeSpaceCentre([{x:0,y:0,w:100,h:100}],{w:100,h:100});
 ok('I6 freeSpaceCentre maximal vs brute force (250 random layouts)',
   sub===0&&overlap===0&&cases===250
   &&half.x===50&&half.w===50&&half.h===100&&half.cx===75
   &&full.w===100&&full.h===100&&full.cx===50&&full.cy===50);}

// ---- 第6轮M组:surge 拉距下限 ----
// dist=2 急刹(surge→-15)旧版 distN=-2.5 相机翻到目标前方 camZ=+2.50;
// 地板 max(0.5,0.3·dist)=0.6。默认 dist=7 地板 2.1<2.5 口味不变;
// dist=0.3 特写地板封顶 dist 本身,不反推远。
{const brake=dist=>{const cam=createChaseCam({dist});let r;
   for(let i=0;i<240;i++)r=chaseStep(cam,{pos:[0,0,0],yaw:0,vel:0,accel:-15},1/60);
   return r.pos[2];};
 ok('M chase surge dist floor (no flip in front of target)',
   near(brake(2),-.6,1e-6)&&near(brake(7),-2.5,1e-6)&&near(brake(.3),-.3,1e-6)
   &&brake(1)<0&&near(brake(1),-.5,1e-6));}

// ---- 第8轮量级守卫:chase 增益 1e308 ----
// 旧版 surgeGain/fovPerSpeed/bankGain=1e308 乘积溢出 Inf→damp/弹簧变 NaN
// 污染 pos/fov/roll;现 |gain|>1e6 在 cfg 校验抛错(create 与 step 覆盖同路),
// driftGain 同类一并守。边界 1e6 仍合法且普通运动下输出有限。
{const th=f=>{try{f();return false;}catch{return true;}};
 ok('R8 chase absurd gains throw',
   ['surgeGain','fovPerSpeed','bankGain','driftGain'].every(k=>
     th(()=>createChaseCam({[k]:1e308}))&&th(()=>createChaseCam({[k]:-1e308})))
   &&th(()=>chaseStep(createChaseCam(),{pos:[0,0,0],yaw:0},1/60,{surgeGain:1e308})));
 const run=cfg=>{const st=createChaseCam(cfg);let r;
   chaseStep(st,{pos:[0,0,0],yaw:0,vel:10,accel:10},1/60);
   r=chaseStep(st,{pos:[0,0,1],yaw:.1,vel:10,accel:10},1/60);return r;};
 ok('R8 chase gain boundary 1e6 finite',
   ['surgeGain','fovPerSpeed','bankGain','driftGain'].every(k=>{
     const r=run({[k]:1e6});
     return r.pos.every(Number.isFinite)&&r.lookAt.every(Number.isFinite)
       &&Number.isFinite(r.roll)&&Number.isFinite(r.fov);}));}

// ---- 第8轮续:弹簧对量级守卫 stiffness/damping ----
// 旧版 stiffness=1e308 让 springStep 子步数 n=ceil(8·ω·dt) 成天文数字
// 挂死(timeout 隔离复现);damping=1e308 阻尼项溢出 NaN 污染 pos,
// ζ>8 显式阻尼因子 |1-ζ/4|>1 发散。现 ω≤1e3(默认 10 百倍余量,
// dt≤10 故 n≤8e4/轴)、ζ≤4(默认 .8 五倍,阻尼因子不翻号)抛错守卫;
// 边界值合法且最坏 dt=10 单步有限完成(不挂)。
{const th=f=>{try{f();return false;}catch{return true;}};
 ok('R8b chase absurd stiffness/damping throw',
   th(()=>createChaseCam({stiffness:1e308}))
   &&th(()=>createChaseCam({stiffness:1001}))
   &&th(()=>chaseStep(createChaseCam(),{pos:[0,0,0],yaw:0},1/60,{stiffness:1e308}))
   &&th(()=>createChaseCam({damping:1e308}))
   &&th(()=>createChaseCam({damping:20}))
   &&th(()=>chaseStep(createChaseCam(),{pos:[0,0,0],yaw:0},1/60,{damping:4.5})));
 const run=(cfg,dt,steps)=>{const st=createChaseCam(cfg);let r;
   for(let i=0;i<steps;i++)
     r=chaseStep(st,{pos:[0,0,i*dt*6],yaw:0,vel:6},dt);
   return r;};
 const finite=r=>r.pos.every(Number.isFinite)&&r.lookAt.every(Number.isFinite)
   &&Number.isFinite(r.roll)&&Number.isFinite(r.fov);
 ok('R8b chase spring boundary omega=1e3/zeta=4 finite incl dt=10',
   finite(run({stiffness:1e3},1/60,120))
   &&finite(run({stiffness:1e3,damping:4},10,3))
   &&finite(run({damping:4},1/60,240)));}

// ---- C线变异补测:C-M5 fov 随速符号 / C-M6 surge 钳制 / C-M10 闭合样条回绕 / C-M9 yawRate 钳制 ----
{ let cam=createChaseCam();
  let out=chaseStep(cam,{pos:[0,0,0],yaw:0,vel:[0,0,10],accel:0},1/60);
  ok('C fov widens with speed first frame',out.fov>55);
  for(let i=0;i<180;i++)
    out=chaseStep(cam,{pos:[0,0,i*10/60],yaw:0,vel:[0,0,10],accel:0},1/60);
  ok('C fov steady = base+perSpeed*v',Math.abs(out.fov-60)<0.01);
  cam=createChaseCam();
  for(let i=0;i<240;i++)
    out=chaseStep(cam,{pos:[0,0,0],yaw:0,vel:0,accel:1000},1/60);
  ok('C surge clamp bounds pullback',
    Math.hypot(out.pos[0],out.pos[2])<20&&cam.surge<=15);
  const pts=[[0,0,0],[10,0,0],[10,0,10],[0,0,10]];
  const tot=splineChasePose(pts,0,2,{closed:true}).total;
  const nearEnd=splineChasePose(pts,tot-1,2,{closed:true});
  ok('C spline closed look wraps seam',
    nearEnd.lookAt[0]>0.5&&nearEnd.lookAt[2]<0);
  cam=createChaseCam();
  chaseStep(cam,{pos:[0,0,0],yaw:0,vel:[0,0,8],accel:0},1/60);
  chaseStep(cam,{pos:[0,0,0.13],yaw:Math.PI,vel:[0,0,-8],accel:0},1/60);
  ok('C yawRate clamp bounds bank',Math.abs(cam.bank)<10); }

// ---- C线变异补测:C-M10 闭合样条接缝位置连续(邻居钳制变异在接缝跳变) ----
{ const pts=[[0,0,0],[10,0,0],[10,0,10],[0,0,10]];
  const tot=splineChasePose(pts,0,2,{closed:true}).total;
  const a=splineChasePose(pts,tot-0.25,2,{closed:true}).pos;
  const b=splineChasePose(pts,0.25,2,{closed:true}).pos;
  ok('C spline closed seam continuous',
    Math.hypot(a[0]-b[0],a[2]-b[2])<1); }

// ---- lagFeedforward (2026-12-20): opt-in 前馈消稳态滞后, 默认关逐位不变 ----
// C 线回放: 默认 8m/s 直线稳态滞后 1.18m (名义 dist7 实距 8.18)
// 未达自设 ≤1.0m; gain=1 前移期望机位 2ζv/ω 后残差 ~0.1m 前导。
{const replay=(cfg,v=8,T=10)=>{const st=createChaseCam(cfg);let r;
   for(let k=0;k<=60*T;k++)
     r=chaseStep(st,{pos:[0,0,v*k/60],yaw:0,vel:v,accel:0},1/60);
   return{lag:(v*T-7)-r.pos[2],lookLag:(v*T+7)-r.lookAt[2],r};};
 const base=replay({}),half=replay({lagFeedforward:.5}),
   full=replay({lagFeedforward:1});
 ok('FF default lag reproduces 1.18m@8m/s', near(base.lag,1.18,.03));
 ok('FF gain=1 lag |residual|<=0.2m (meets <=1.0 target)',
   Math.abs(full.lag)<=.2&&Math.abs(full.lag)<Math.abs(base.lag)/4);
 ok('FF gain=.5 lag roughly half', half.lag>.35&&half.lag<.75
   &&half.lag<base.lag&&half.lag>full.lag);
 ok('FF look lag also reduced', Math.abs(full.lookLag)<.2
   &&full.lookLag<base.lookLag);
 // 默认行为不变: 省略 vs 显式 0, 转弯+加速度剧本输出逐位一致
 const run=cfg=>{const st=createChaseCam(cfg);const out=[];
   for(let k=0;k<=300;k++){const t=k/60;
     const r=chaseStep(st,{pos:[3*Math.sin(t),0,6*t],
       yaw:.4*Math.sin(.7*t),vel:[3*Math.cos(t),0,6],
       accel:Math.sin(t)},1/60);
     out.push([r.pos,r.lookAt,r.roll,r.fov]);}
   return JSON.stringify(out);};
 ok('FF default off bitwise unchanged', run({})===run({lagFeedforward:0}));
 // 首帧不前移: gain=1 首帧仍落名义机位
 const st1=createChaseCam({lagFeedforward:1});
 const f1=chaseStep(st1,{pos:[0,0,0],yaw:0,vel:8,accel:0},1/60);
 ok('FF first frame nominal pos', near(f1.pos[2],-7,1e-9));
 // 急停: 稳态后目标停住, 相机收敛回名义距不翻到目标前方
 const st2=createChaseCam({lagFeedforward:1});let r2;
 for(let k=0;k<=360;k++)
   r2=chaseStep(st2,{pos:[0,0,8*k/60],yaw:0,vel:8,accel:0},1/60);
 for(let k=0;k<=360;k++)
   r2=chaseStep(st2,{pos:[0,0,48],yaw:0,vel:0,accel:0},1/60);
 ok('FF sudden stop settles behind, no flip',
   r2.pos[2]<48&&near(48-r2.pos[2],7,.1));
 // 转弯开启不发散: 距离有界、输出有限
 const st3=createChaseCam({lagFeedforward:1});let bounded=true;
 for(let k=0;k<=600;k++){const t=k/60;
   const r=chaseStep(st3,{pos:[20*Math.sin(.4*t),0,20*(1-Math.cos(.4*t))],
     yaw:.4*t,vel:8,accel:0},1/60);
   const d=Math.hypot(r.pos[0]-20*Math.sin(.4*t),
     r.pos[2]-20*(1-Math.cos(.4*t)));
   if(!r.pos.every(Number.isFinite)||d>15)bounded=false;}
 ok('FF turning bounded finite', bounded);
 const th=f=>{try{f();return false;}catch{return true;}};
 ok('FF gain guards [0,1]',
   th(()=>createChaseCam({lagFeedforward:-.1}))
   &&th(()=>createChaseCam({lagFeedforward:1.1}))
   &&th(()=>createChaseCam({lagFeedforward:NaN}))
   &&th(()=>chaseStep(createChaseCam(),{pos:[0,0,0],yaw:0},1/60,
     {lagFeedforward:2})));}

console.log(`camera-feel: ${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
