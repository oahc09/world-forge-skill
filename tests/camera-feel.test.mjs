// camera-feel 纯函数核单测: node tests/camera-feel.test.mjs
import { createChaseCam, chaseStep, splineChasePose, heightfieldAntiClip,
  terrainFraming, framingAdjust, shouldReframe, aspectFov,
  freeSpaceCentre, viewOffsetForRects, obbClearance,
  directorWindow, blendHeroToChase, joltGain }
  from '../adapters/threejs/systems/camera-feel.js';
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

// ---- framingAdjust:被挡升/无挡降/不越界/帧率无关 ----
{let p=0,d=0;for(let k=0;k<30;k++){const r=framingAdjust(p,d,true,1/30);p=r.pitch;d=r.dist;}
 ok('framing blocked raises', p>0&&d>0&&p<=.9&&d<=14);
 let q=p2=>p2;let cp=p,cd=d;
 for(let k=0;k<60;k++){const r=framingAdjust(cp,cd,false,1/30);cp=r.pitch;cd=r.dist;}
 ok('framing clear falls', cp<p&&cd<d&&cp>=0&&cd>=0);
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
  &&throws(()=>terrainFraming([0,0,0],[1,0,0],()=>0,{samples:1}))
  &&throws(()=>directorWindow(0,{start:1,end:0})));
ok('guards viewOffset/obb/jolt', throws(()=>freeSpaceCentre([],{w:0,h:100}))
  &&throws(()=>obbClearance([0,0,0],{center:[0,0,0],half:[1,1],axes:[[1,0,0],[0,1,0],[0,0,1]]}))
  &&throws(()=>aspectFov(0,1))&&throws(()=>joltGain(NaN)));

console.log(`camera-feel: ${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
