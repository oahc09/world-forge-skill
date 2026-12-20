// nav-system 纯函数核单测: node tests/nav-system.test.mjs
import { distanceField, buildFlowField, flowDir, needsRebuild, losClear, losShortcut,
  laneFlow, polylineAt, cargoVisible, spawnSchedule, activateSchedule, wavePlan,
  noiseLevel, heardBy, occlusionCutoff, purePursuit, curvatureSpeedLimit,
  recycleOutOfView, leadActor } from '../adapters/threejs/systems/nav-system.js';
let pass=0,fail=0; const ok=(n,c)=>{c?pass++:(fail++,console.log('FAIL',n));};
const near=(a,b,e=1e-9)=>Math.abs(a-b)<e;
const SQRT2=Math.SQRT2;

// ---- 距离场:已知解析真值 + 对称性(数学不变量) ----
const d1=distanceField([0,0,1,0,0],5,1);
ok('distance 1D analytic',[...d1].every((v,i)=>near(v,Math.abs(i-2),1e-6)));
const m3=new Uint8Array(9); m3[4]=1;
const d3=distanceField(m3,3,3);
const exp3=[[SQRT2,1,SQRT2],[1,0,1],[SQRT2,1,SQRT2]];
ok('distance 3x3 analytic',exp3.every((row,y)=>row.every((v,x)=>near(d3[y*3+x],v,1e-6))));
const ms=new Uint8Array(36);
[7,8,9,14,15,28,27,26,21,20].forEach(i=>ms[i]=1);
const ds=distanceField(ms,6,6);
let sym=true;
for(let y=0;y<6;y++)for(let x=0;x<6;x++)
  if(Math.abs(ds[y*6+x]-ds[(5-y)*6+(5-x)])>1e-6)sym=false;
ok('distance 180 symmetric',sym);
ok('distance sources zero',d3[4]===0&&d1[2]===0);

// ---- 流场:goal=0 / 不可达 Infinity / 沿 flow 必达不穿墙 / 对称 ----
const g2={w:9,h:7,blocked:new Uint8Array(63)};
for(let y=0;y<7;y++)g2.blocked[y*9+4]=1;
g2.blocked[3*9+4]=0;
const ff=buildFlowField(g2,{x:7,y:3});
ok('flow goal dist0',ff.dist[3*9+7]===0&&ff.goalTile.x===7&&ff.goalTile.y===3);
ok('flow reachable flag',ff.unreachable===false&&isFinite(ff.dist[0]));
let cx=1,cy=5,steps=0,hitWall=false;
while((cx!==7||cy!==3)&&steps<200){
  const d=flowDir(ff,cx,cy);
  cx=Math.round(cx+d.x);cy=Math.round(cy+d.y);
  if(g2.blocked[cy*9+cx])hitWall=true;
  steps++;
}
ok('flow walk reaches goal',cx===7&&cy===3&&steps<200&&!hitWall);
const g3={w:5,h:5,blocked:new Uint8Array(25)};
for(let x=0;x<5;x++){g3.blocked[1*5+x]=1;g3.blocked[2*5+x]=1;}
const f3=buildFlowField(g3,{x:2,y:0});
ok('flow sealed Infinity',f3.dist[3*5+2]===Infinity&&f3.unreachable===true);
const fs=buildFlowField({w:5,h:5,blocked:new Uint8Array(25)},{x:2,y:2});
let fsym=true;
for(let y=0;y<5;y++)for(let x=0;x<5;x++)
  if(Math.abs(fs.dist[y*5+x]-fs.dist[(4-y)*5+(4-x)])>1e-6)fsym=false;
ok('flow symmetric grid symmetric',fsym);
const fh=buildFlowField(g2,{x:7,y:3},{headingPenalty:.3});
ok('flow headingPenalty ok',fh.dist[3*9+7]===0&&flowDir(fh,1,5).x!==0);
// 回归:大网格全开放不得误报 unreachable(Float32 dist stale 误杀);headingPenalty 符号:
// 直指目标射线 dist 不被罚(旧符号 hp=.3 时 30 格罚到 48),沿 flow 方向变化不增
{
  const big=buildFlowField({w:40,h:30,blocked:new Uint8Array(40*30)},{x:32,y:15});
  const bigH=buildFlowField({w:40,h:30,blocked:new Uint8Array(40*30)},{x:32,y:15},{headingPenalty:.3});
  ok('flow large open grid reachable', big.unreachable===false&&[...big.dist].every(Number.isFinite));
  ok('headingPenalty straight ray unpenalized', near(bigH.dist[15*40+2],30,1e-4)
    &&bigH.dist[15*40+2]<=big.dist[15*40+2]+1e-4);
  const changes=f=>{let x=2,y=28,prev=null,ch=0,st=0;
    while(!(x===32&&y===15)&&st<200){const d=flowDir(f,x,y);if(!d.x&&!d.y)break;
      const k=Math.sign(d.x)+','+Math.sign(d.y);if(prev&&k!==prev)ch++;prev=k;
      x+=Math.sign(d.x);y+=Math.sign(d.y);st++;}return{ch,st,end:[x,y]};};
  const c0=changes(big),cH=changes(bigH);
  ok('headingPenalty path no more zigzag', cH.end[0]===32&&cH.end[1]===15&&cH.ch<=c0.ch);
}
ok('flowDir out of grid zero',flowDir(ff,-1,0).x===0&&flowDir(ff,-1,0).y===0);
ok('needsRebuild truth',needsRebuild({x:1,y:1},{x:1,y:1},3,3)===false
  &&needsRebuild({x:1,y:1},{x:2,y:1},3,3)===true
  &&needsRebuild({x:1,y:1},{x:1,y:1},3,4)===true);

// ---- losClear / losShortcut:通视三态 + 端点不变长度不增每腿通视 ----
const gp={w:6,h:4,blocked:new Uint8Array(24)};
gp.blocked[1*6+2]=1;
ok('los blocked straight',losClear(gp,{x:0,y:1},{x:3,y:1})===false);
ok('los corner gap blocked',losClear(gp,{x:1,y:1},{x:2,y:2})===false);
ok('los detour around wall',losClear(gp,{x:1,y:2},{x:2,y:3})===true);
gp.blocked[1*6+2]=0;
ok('los open',losClear(gp,{x:0,y:1},{x:3,y:1})===true);
gp.blocked[1*6+2]=1;gp.blocked[2*6+2]=1;
const raw=[{x:1,y:1},{x:1,y:2},{x:1,y:3},{x:4,y:3},{x:4,y:1}];
const cut=losShortcut(gp,raw);
ok('shortcut endpoints kept',cut[0].x===1&&cut[0].y===1&&cut[cut.length-1].x===4&&cut[cut.length-1].y===1);
const plen=p=>{let L=0;for(let i=1;i<p.length;i++)L+=Math.hypot(p[i].x-p[i-1].x,p[i].y-p[i-1].y);return L;};
ok('shortcut shorter',plen(cut)<=plen(raw)&&cut.length<raw.length);
let legsOk=cut.every((p,i)=>i===0||losClear(gp,cut[i-1],p));
ok('shortcut legs visible',legsOk);

// ---- 车道流:值域/间距恒定/周期回绕/入向 ----
ok('laneFlow range',(()=>{let g=true;
  for(let t=0;t<50;t+=.7)for(let i=0;i<14;i++){const s=laneFlow(i,7,3,t,100);if(s<0||s>=100)g=false;}
  return g;})());
ok('laneFlow spacing const',(()=>{const t=2.3;
  for(let i=0;i<13;i++){const d=(laneFlow(i+1,7,3,t,100)-laneFlow(i,7,3,t,100)+100)%100;
    if(!near(d,7))return false;}
  return true;})());
ok('laneFlow period',near(laneFlow(2,7,3,1+100/3,100),laneFlow(2,7,3,1,100),1e-6));
ok('laneFlow inbound',near(laneFlow(2,7,3,1,100,true),((2*7-3*1)%100+100)%100,1e-9));
const sq=[{x:0,z:0},{x:10,z:0},{x:10,z:10},{x:0,z:10}];
const p0=polylineAt(sq,0),p5=polylineAt(sq,5),p45=polylineAt(sq,45);
ok('polyline start',near(p0.x,0)&&near(p0.z,0));
ok('polyline wrap',near(p45.x,p5.x,1e-9)&&near(p45.z,p5.z,1e-9));
ok('polyline tangent unit',near(Math.hypot(p5.tx,p5.tz),1)&&near(p5.tx,1)&&near(p5.tz,0));
ok('polyline closed seg',near(polylineAt(sq,40-1e-9).x,0,1e-6));
ok('cargoVisible window',cargoVisible(5,2,8)&&!cargoVisible(9,2,8)
  &&cargoVisible(99,90,5)&&!cargoVisible(50,90,5));

// ---- 刷怪表:确定性 + 权重近似比例(确定性/步长无关) ----
const spec={duration:300,lanes:3,kinds:[{kind:'ice',weight:1},{kind:'parcel',weight:3}],rate:1.2};
const tb1=spawnSchedule(spec,48807),tb2=spawnSchedule(spec,48807),tb3=spawnSchedule(spec,99);
ok('spawn deterministic',JSON.stringify(tb1)===JSON.stringify(tb2)
  &&JSON.stringify(tb1)!==JSON.stringify(tb3)&&tb1.length>100);
ok('spawn sorted bounded',tb1.every((e,i)=>e.t>0&&e.t<300&&e.lane>=0&&e.lane<3
  &&(i===0||e.t>=tb1[i-1].t)));
let ni=0;for(const e of tb1)if(e.kind==='ice')ni++;
const fr=ni/tb1.length;
ok('spawn weight ratio',Math.abs(fr-.25)<.08);
let cur=0,cnt=0;
for(let t=0;t<=300.0001;t+=.3){const r=activateSchedule(tb1,t,cur);cnt+=r.spawned.length;cur=r.cursor;}
const one=activateSchedule(tb1,300,0);
ok('activate stepped equals oneshot',cnt===one.spawned.length&&cur===one.cursor);
ok('activate no dup',one.spawned.every((e,i)=>i===0||e.t>=one.spawned[i-1].t)
  &&activateSchedule(tb1,300,one.cursor).spawned.length===0);

// ---- 波次:人数/难度单调 + √count 半径 ----
const w1=wavePlan({count:8,radius:6,interval:2},1,1);
const w4=wavePlan({count:8,radius:6,interval:2},4,1);
const w4v3=wavePlan({count:8,radius:6,interval:2},4,3);
ok('wave players monotone',w4.count>=w1.count&&w4.radius>w1.radius&&w4.interval<w1.interval);
ok('wave difficulty monotone',w4v3.count>w4.count&&w4v3.interval<w4.interval);
ok('wave radius sqrt analytic',near(w4.radius,6*Math.sqrt(w4.count/8),1e-9));
ok('wave phase split',w1.phases.length===w1.count
  &&near(w1.phases[1].angle-w1.phases[0].angle,2*Math.PI/w1.count,1e-9)
  &&near(w1.phases[0].delay,0));

// ---- 听觉:档序 / 距离单调 / 阈值 / 遮挡 ----
ok('noise tier order',noiseLevel('sneak')<noiseLevel('walk')
  &&noiseLevel('walk')<noiseLevel('run')&&noiseLevel('run')<noiseLevel('gunshot'));
ok('heard at source',(()=>{const h=heardBy({x:0,y:0},{x:0,y:0,mode:'walk'});
  return h.heard===true&&h.level===1;})());
ok('heard far silent',heardBy({x:100,y:0},{x:0,y:0,mode:'walk'}).heard===false);
ok('heard distance monotone',heardBy({x:7,y:0},{x:0,y:0,mode:'walk'}).level
  >heardBy({x:9,y:0},{x:0,y:0,mode:'walk'}).level);
ok('heard threshold gate',(()=>{const a=heardBy({x:8,y:0},{x:0,y:0,mode:'walk'});
  const b=heardBy({x:8,y:0},{x:0,y:0,mode:'walk'},{threshold:.01});
  return a.level>=.5&&a.heard===true&&b.heard===true;})());
ok('occlusion monotone floored',occlusionCutoff(0)===18000&&occlusionCutoff(1)<occlusionCutoff(0)
  &&occlusionCutoff(3)===400&&occlusionCutoff(2)<occlusionCutoff(1));
// r=半响距离口径:audiibleRadius=r*sqrt(1/threshold-1),threshold=.3 时≈1.53r 且边界上恰 heard
{
  const h=heardBy({x:0,y:0},{x:0,y:0,mode:'walk'});
  const edge=heardBy({x:h.audibleRadius,y:0},{x:0,y:0,mode:'walk'});
  ok('heard audibleRadius semantics', near(h.audibleRadius,8*Math.sqrt(1/.3-1),1e-9)
    &&near(edge.level,.3,1e-9)&&edge.heard===true
    &&heardBy({x:h.audibleRadius*1.01,y:0},{x:0,y:0,mode:'walk'}).heard===false);
}

// ---- 纯追踪:直路 κ→0 / 弯路解析 / 摩擦圆限速 ----
const pp=purePursuit({x:0,y:0,yaw:0},[{x:0,y:0},{x:10,y:0}],2);
ok('pursuit straight zero',near(pp.curvature,0,1e-9)&&near(pp.steer,0,1e-9)
  &&near(pp.target.x,2)&&near(pp.target.y,0));
const pt=purePursuit({x:3,y:0,yaw:0},[{x:0,y:0},{x:0,y:10}],5);
ok('pursuit turn analytic',pt.curvature>0&&pt.target.x===0&&near(pt.target.y,4,1e-6)
  &&near(pt.curvature,2*.8/5,1e-6));
ok('speed limit friction circle',near(curvatureSpeedLimit(.02,{grip:.8}),Math.sqrt(.8*9.81/.02),1e-9));
ok('speed limit straight inf',curvatureSpeedLimit(0)===Infinity
  &&curvatureSpeedLimit(.02,{vLatMax:5})<curvatureSpeedLimit(.02,{vLatMax:8}));

// ---- 视野外回收 / 领路者 ----
const cam={x:0,y:0,yaw:0,fovDeg:90,range:10};
const ents=[{id:'a',x:5,y:0},{id:'b',x:5,y:6},{id:'c',x:20,y:0},{id:'d',x:-5,y:0},{id:'e',x:4,y:2}];
ok('recycle cone',JSON.stringify(recycleOutOfView(ents,cam))===JSON.stringify(['b','c','d']));
const camB={x:0,y:0,yaw:Math.PI,fovDeg:90,range:10};
ok('recycle yaw wrap',JSON.stringify(recycleOutOfView(ents,camB))===JSON.stringify(['a','b','c','e']));
const la=leadActor(sq,0,5);
ok('leadActor ahead',near(la.x,5)&&near(la.z,0)&&near(la.yaw,0,1e-9)&&near(la.s,5));

// ---- 守卫负对照(非法输入应抛错) ----
let th=false;
try{distanceField([0,0],3,3);}catch{th=true;}
ok('guard distance size',th);
th=false;try{buildFlowField(g2,{x:4,y:0});}catch{th=true;}
ok('guard goal on wall',th);
th=false;try{buildFlowField(g2,{x:99,y:0});}catch{th=true;}
ok('guard goal out of grid',th);
th=false;try{noiseLevel('fly');}catch{th=true;}
ok('guard noise mode',th);
th=false;try{polylineAt([{x:0,z:0}],1);}catch{th=true;}
ok('guard polyline points',th);
th=false;try{spawnSchedule({duration:-1,lanes:1,kinds:[{kind:'a',weight:1}]},1);}catch{th=true;}
ok('guard spawn spec',th);
th=false;try{heardBy({x:0,y:0},{x:1,y:0,mode:'walk'},{threshold:2});}catch{th=true;}
ok('guard heard threshold',th);
th=false;try{losClear(gp,{x:0.5,y:1},{x:3,y:1});}catch{th=true;}
ok('guard los noninteger',th);


// ---- 打磨回归(2026-12-19 第1轮A组) ----
const neg=f=>{let t=false;try{f();}catch{t=true;}return t;};
ok('regress headingPenalty finite>=0',
  neg(()=>buildFlowField({w:5,h:5,blocked:new Uint8Array(25)},{x:4,y:4},{headingPenalty:Infinity}))
  &&neg(()=>buildFlowField({w:5,h:5,blocked:new Uint8Array(25)},{x:4,y:4},{headingPenalty:-1})));
ok('regress NaN/Inf scalar guards',
  neg(()=>laneFlow(0,1.4,2.6,Infinity,100))&&neg(()=>laneFlow(0,1.4,NaN,1,100))
  &&neg(()=>polylineAt([{x:0,z:0},{x:10,z:0}],NaN))
  &&neg(()=>cargoVisible(NaN,0,1))&&neg(()=>leadActor([{x:0,z:0},{x:10,z:0}],NaN))
  &&neg(()=>heardBy({x:NaN,y:0},{x:0,y:0,mode:'run'}))
  &&neg(()=>purePursuit({x:NaN,y:0,yaw:0},[{x:0,y:0},{x:10,y:0}],5))
  &&neg(()=>losShortcut({w:3,h:3,blocked:new Uint8Array(9)},null))
  &&neg(()=>needsRebuild(null,{x:1,y:1},0,0)));
ok('regress spawn/wave/activate bounds',
  neg(()=>spawnSchedule({duration:Infinity,lanes:1,kinds:[{kind:'a',weight:1}]},1))
  &&neg(()=>spawnSchedule({duration:10,lanes:1,kinds:[{kind:'a',weight:Infinity}]},1))
  &&neg(()=>wavePlan({count:.5,radius:6,interval:2}))
  &&neg(()=>activateSchedule([{t:1}],10,Infinity))
  &&neg(()=>activateSchedule([{t:1}],NaN,0)));
{const gone=recycleOutOfView([{id:'behind',x:-5,y:0},{id:'front',x:5,y:0}],
   {x:0,y:0,yaw:1e6,range:10,fovDeg:90});
 // yaw=1e6 mod 2π ≈ 1e6-159154*2π≈... 朝向由取模决定;断言恰回收一个且与等价小 yaw 一致
 const yawEq=1e6%(2*Math.PI);
 const gone2=recycleOutOfView([{id:'behind',x:-5,y:0},{id:'front',x:5,y:0}],
   {x:0,y:0,yaw:yawEq,range:10,fovDeg:90});
 ok('regress recycle huge yaw wraps like equivalent yaw',
   JSON.stringify(gone)===JSON.stringify(gone2)
   &&neg(()=>recycleOutOfView([],{x:0,y:0,yaw:NaN,range:10,fovDeg:90}))
   &&neg(()=>recycleOutOfView([],{x:0,y:0,yaw:0,range:10,fovDeg:720})));}
{const pp=purePursuit({x:0,y:0,yaw:1e6},[{x:0,y:0},{x:20,y:0}],5);
 const pp2=purePursuit({x:0,y:0,yaw:1e6%(2*Math.PI)},[{x:0,y:0},{x:20,y:0}],5);
 ok('regress purePursuit huge yaw wraps, no hang', near(pp.alpha,pp2.alpha,1e-9));}
ok('regress curvature limit validates grip even on straight',
  neg(()=>curvatureSpeedLimit(0,{grip:-1}))&&curvatureSpeedLimit(0,{grip:.8})===Infinity);

// ---- 变异审计补强(2026-12-19 第2轮E组:漏检变异→解析值钉住) ----
// N1 occlusion 每墙因子 .12→.2 曾漏检(只查单调+下限):钉解析值
// 18000×.12=2160、18000×.12²=259.2→下限 400。
ok('mut occlusion exact per-wall factor',
  occlusionCutoff(1)===2160&&occlusionCutoff(2)===400
  &&occlusionCutoff(5)===400);
// N3 spawnSchedule duration 上限守卫删除曾漏检:86400 上限本身合法界内
// 不跑全表(表长~8.6万),只验越界抛错。
ok('mut spawn duration cap guard',
  neg(()=>spawnSchedule({duration:86401,lanes:1,
    kinds:[{kind:'a',weight:1}]},1)));

// ---- 第3轮G组:未知 cfg 键抛错 ----
{const th=f=>{try{f();return false;}catch{return true;}};
 ok('unknown cfg keys throw (nav)',
   th(()=>buildFlowField({w:3,h:3,blocked:new Uint8Array(9)},{x:2,y:2},{headingPenalt:1}))
   &&th(()=>spawnSchedule({duration:2,lanes:1,kinds:[{kind:'a',weight:1}],ratee:9}))
   &&th(()=>wavePlan({count:8,radius:6,interval:2,counts:9}))
   &&th(()=>heardBy({x:0,y:0},{x:8,y:0,mode:'walk'},{threshol:.9}))
   &&th(()=>purePursuit({x:0,y:0,yaw:0},[{x:0,y:1},{x:10,y:1}],5,{wheelbas:99}))
   &&th(()=>curvatureSpeedLimit(.1,{gripp:.8}))
   &&!th(()=>buildFlowField({w:3,h:3,blocked:new Uint8Array(9)},{x:2,y:2},{headingPenalty:.25})));}



// ---- 第4轮I组:模糊探针真 bug 回归 ----
// (1) 对角边须查目标格:3x3 中心墙 dist[4]=Infinity(旧 √2),flow 不指墙心。
{const blocked=new Uint8Array(9);blocked[4]=1;
 const f=buildFlowField({w:3,h:3,blocked},{x:2,y:2});
 const d=flowDir(f,0,0);
 ok('I1 flow diagonal into wall blocked',
   f.dist[4]===Infinity&&!(Math.sign(d.x)===1&&Math.sign(d.y)===1)
   &&f.unreachable===false);}
// (1) 随机图不变量:每个可达格沿 flow 逐格必达目标、不踩墙、dist 严格降
// (含 headingPenalty 交替;旧版 2000 图 24.7% 可达格到不了)。
{let seed=20261219;const rnd=()=>{seed=(seed*1103515245+12345)%2147483648;
   return seed/2147483648;};
 let cells=0,bad=0;
 for(let t=0;t<300;t++){
   const w=3+Math.floor(rnd()*12),h=3+Math.floor(rnd()*9);
   const blocked=new Uint8Array(w*h),pWall=.1+rnd()*.35;
   for(let i=0;i<w*h;i++)blocked[i]=rnd()<pWall?1:0;
   const gx=Math.floor(rnd()*w),gy=Math.floor(rnd()*h);blocked[gy*w+gx]=0;
   const f=buildFlowField({w,h,blocked},{x:gx,y:gy},
     t%2?{headingPenalty:.3}:{});
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){
     if(blocked[y*w+x]||!isFinite(f.dist[y*w+x]))continue;
     cells++;let cx=x,cy=y,steps=0;
     while(!(cx===gx&&cy===gy)&&steps<=w*h){
       const d=flowDir(f,cx,cy);
       if(!d.x&&!d.y){bad++;break;}
       const nx=cx+Math.sign(d.x),ny=cy+Math.sign(d.y);
       if(nx<0||ny<0||nx>=w||ny>=h||blocked[ny*w+nx]
         ||!(f.dist[ny*w+nx]<f.dist[cy*w+cx])){bad++;break;}
       cx=nx;cy=ny;steps++; }
     if(!(cx===gx&&cy===gy))bad++; } }
 ok('I1 flow follow reaches goal, no wall, dist drops (300 random grids)',
   bad===0&&cells>5000);}
// (2) losClear 方向无关(决策:双向取与):最小例 + 随机图全格对对称。
{const blocked=new Uint8Array(9);blocked[2]=1;
 const g={w:3,h:3,blocked};
 ok('I2 losClear symmetric minimal case',
   losClear(g,{x:2,y:2},{x:1,y:0})===false
   &&losClear(g,{x:1,y:0},{x:2,y:2})===false);
 let seed=777;const rnd=()=>{seed=(seed*1103515245+12345)%2147483648;
   return seed/2147483648;};
 let pairs=0,asym=0;
 for(let t=0;t<60;t++){
   const w=6,h=5,b=new Uint8Array(w*h);
   for(let i=0;i<w*h;i++)b[i]=rnd()<.25?1:0;
   const gg={w,h,blocked:b};
   for(let y0=0;y0<h;y0++)for(let x0=0;x0<w;x0++)
     for(let y1=0;y1<h;y1++)for(let x1=0;x1<w;x1++){pairs++;
       if(losClear(gg,{x:x0,y:y0},{x:x1,y:y1})
         !==losClear(gg,{x:x1,y:y1},{x:x0,y:y0}))asym++;} }
 ok('I2 losClear symmetric all pairs (60 random grids)',asym===0&&pairs>50000);}
// (3) noiseLevel 原型链键抛错,heardBy 不再 NaN。
{const th=f=>{try{f();return false;}catch{return true;}};
 ok('I3 noiseLevel prototype keys throw',
   th(()=>noiseLevel('constructor'))&&th(()=>noiseLevel('__proto__'))
   &&th(()=>noiseLevel('toString'))
   &&th(()=>heardBy({x:0,y:0},{x:1,y:0,mode:'constructor'}))
   &&noiseLevel('walk')===8);}

// ---- 第6轮M组:极端量级(headingPenalty 上限 / spawn 权重溢出) ----
// hp=1e308 旧版 dist 转 Float32 成 Inf 而 unreachable=false;上限 1e6 抛错,
// 边界值 dist 全有限。weight=1e308×2 旧版 wsum=Inf 整表全落最后一类。
{const th=f=>{try{f();return false;}catch{return true;}};
 const g={w:5,h:5,blocked:new Uint8Array(25)};
 const fMax=buildFlowField(g,{x:0,y:0},{headingPenalty:1e6});
 ok('M headingPenalty magnitude guard',
   th(()=>buildFlowField(g,{x:0,y:0},{headingPenalty:1e308}))
   &&th(()=>buildFlowField(g,{x:0,y:0},{headingPenalty:1e6+1}))
   &&[...fMax.dist].every(Number.isFinite)&&fMax.unreachable===false);
 const tab=spawnSchedule({duration:20,lanes:1,rate:2,
   kinds:[{kind:'a',weight:1e308},{kind:'b',weight:1e308}]},1);
 const kinds=new Set(tab.map(e=>e.kind));
 ok('M spawnSchedule huge weights normalized on overflow',
   tab.length>10&&kinds.has('a')&&kinds.has('b'));}

// ---- C线变异补测:N-M5 刷怪后期加密趋势 / N-M1 对角禁切角孤格 ----
{ const tab=spawnSchedule({duration:60,lanes:2,rate:1,
    kinds:[{kind:'a',weight:1}]},7);
  const iv=tab.map((e,i)=>e.t-(i?tab[i-1].t:0));
  const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
  ok('C spawn interval densifies late',
    mean(iv.slice(-10))<mean(iv.slice(0,10))*0.85);
  const blocked=new Uint8Array(9);blocked[1]=1;blocked[3]=1;
  const f=buildFlowField({w:3,h:3,blocked},{x:2,y:2});
  ok('C flow diagonal corner-cut forbidden',
    !Number.isFinite(f.dist[0])&&f.unreachable); }

console.log(`nav-system: ${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
