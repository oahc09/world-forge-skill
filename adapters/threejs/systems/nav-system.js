// systems/nav-system @approx 导航/感知/群体纯函数核:距离场/流场/视线抄近路/车道流/刷怪表/波次/听觉/纯追踪/视野外回收/领路者
// 规格 spec/astra-gallery-mechanisms.md §3;本文件只放纯函数核与用法示例。
// 纪律:数值皆起始带(行内注量级理由);零依赖可 node 单测;未实渲验证。
import { mulberry32 } from './swash-audio.js';

const TAU=Math.PI*2,SQRT2=Math.SQRT2;
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const clamp01=v=>clamp(v,0,1);
const DIRS=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]; // 8 邻固定扫描序(确定性)

// ---------- 多源距离场(#20 离墙间隙场 / #1 岸距场) ----------
// 两遍 chamfer(正交 1、对角 √2,前向+反向各比 4 邻)。mask 非 0=源(墙/岸线)距离 0,
// 其余格=到最近源的格距(欧氏近似,对角误差≤8%);一份场既做导航贴墙余量,
// 也做地形岸距(岸高/近岸泡沫),多系统读同一份数据不漂移。
export function distanceField(mask,w,h){
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1)throw new Error('distanceField w/h');
  if(!mask||mask.length!==w*h)throw new Error('distanceField mask size');
  const D=new Float32Array(w*h);
  const rel=(x,y,dx,dy)=>{const nx=x+dx,ny=y+dy;
    return nx<0||ny<0||nx>=w||ny>=h?Infinity:D[ny*w+nx]+((dx&&dy)?SQRT2:1);};
  for(let i=0;i<w*h;i++)D[i]=mask[i]?0:Infinity;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;
    D[i]=Math.min(D[i],rel(x,y,-1,0),rel(x,y,0,-1),rel(x,y,-1,-1),rel(x,y,1,-1)); }
  for(let y=h-1;y>=0;y--)for(let x=w-1;x>=0;x--){const i=y*w+x;
    D[i]=Math.min(D[i],rel(x,y,1,0),rel(x,y,0,1),rel(x,y,1,1),rel(x,y,-1,1)); }
  return D;
}

// ---------- 流场(#20:玩家跨格才重算,均摊近零) ----------
// 小顶堆 Dijkstra O(E log V),元素含距离与格下标两字段
function hPush(H,d,i){H.push({d,i});let c=H.length-1;
  while(c>0){const p=(c-1)>>1;if(H[p].d<=H[c].d)break;const t=H[p];H[p]=H[c];H[c]=t;c=p;} }
function hPop(H){const top=H[0],last=H.pop();
  if(H.length){H[0]=last;let c=0;
    for(;;){const l=2*c+1,r=l+1;let m=c;
      if(l<H.length&&H[l].d<H[m].d)m=l;
      if(r<H.length&&H[r].d<H[m].d)m=r;
      if(m===c)break;const t=H[m];H[m]=H[c];H[c]=t;c=m;} }
  return top; }
// 对角边禁切角:两侧正交邻格须均通,否则穿墙角
function passable(blocked,w,h,x,y,dx,dy){
  const nx=x+dx,ny=y+dy;
  if(nx<0||ny<0||nx>=w||ny>=h)return false;
  const s0=blocked[y*w+nx],s1=blocked[ny*w+x];
  return dx&&dy?!(s0||s1):!blocked[ny*w+nx];
}
export function buildFlowField(grid,goal,cfg={}){
  const{w,h,blocked}=grid,{headingPenalty=0}=cfg;
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1)throw new Error('buildFlowField w/h');
  if(!blocked||blocked.length!==w*h)throw new Error('buildFlowField blocked size');
  if(!Number.isInteger(goal.x)||!Number.isInteger(goal.y)||goal.x<0||goal.y<0
    ||goal.x>=w||goal.y>=h)throw new Error('buildFlowField goal tile');
  if(blocked[goal.y*w+goal.x])throw new Error('buildFlowField goal on blocked tile');
  const N=w*h,gx=goal.x,gy=goal.y;
  const dist=new Float32Array(N).fill(Infinity),H=[];
  dist[gy*w+gx]=0;hPush(H,0,gy*w+gx);
  while(H.length){
    const cur=hPop(H);
    if(cur.d>dist[cur.i])continue; // 过期堆条目
    const cx=cur.i%w,cy=(cur.i/w)|0;
    for(const[dx,dy]of DIRS){
      if(!passable(blocked,w,h,cx,cy,dx,dy))continue;
      const ni=(cy+dy)*w+cx+dx;
      let cost=(dx&&dy)?SQRT2:1;
      if(headingPenalty>0){ // 朝向罚:偏「直指目标」的边便宜压锯齿;边权≥0 Dijkstra 仍合法
        const ax=gx-cx-dx,ay=gy-cy-dy,gl=Math.hypot(ax,ay);
        if(gl>0)cost+=headingPenalty*(1-clamp((dx*ax+dy*ay)/(((dx&&dy)?SQRT2:1)*gl),-1,1)); }
      const nd=cur.d+cost;
      if(nd<dist[ni]-1e-12){dist[ni]=nd;hPush(H,nd,ni);} }
  }
  // 方向场:指向 dist 更小的可通 8 邻,单位化;目标/障碍/不可达格流为零向量
  const flow=new Float32Array(N*2);
  let unreachable=false;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x;
    if(blocked[i])continue;
    if(!isFinite(dist[i])){unreachable=true;continue;}
    if(i===gy*w+gx)continue;
    let bd=dist[i],bx=0,by=0;
    for(const[dx,dy]of DIRS){
      if(!passable(blocked,w,h,x,y,dx,dy))continue;
      const nd=dist[(y+dy)*w+x+dx];
      if(nd<bd){bd=nd;bx=dx;by=dy;} }
    if(bx||by){const l=Math.hypot(bx,by);flow[i*2]=bx/l;flow[i*2+1]=by/l;} }
  return{w,h,dist,flow,goalTile:{x:gx,y:gy},unreachable};
}
// flowDir(field,x,y)->{x,y} 单位向量;出界/障碍/不可达=零向量(调用方视为「停」)
export function flowDir(field,x,y){
  const{w,h,flow}=field;
  if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x>=w||y>=h)return{x:0,y:0};
  const i=y*w+x;
  return{x:flow[i*2],y:flow[i*2+1]};
}
// 玩家跨格或障碍版本变号才重建(#20 lastTile 早退思想)
export function needsRebuild(lastGoalTile,goalTile,lastBlockedVersion,blockedVersion){
  return lastGoalTile.x!==goalTile.x||lastGoalTile.y!==goalTile.y
    ||lastBlockedVersion!==blockedVersion;
}

// ---------- 视线抄近路(#14 detour+LOS 剪枝) ----------
// 保守 Bresenham 通视:对角步同时查两侧正交邻格,杜绝从两墙夹缝对角穿行
export function losClear(grid,a,b){
  const{w,h,blocked}=grid;
  if(!Number.isInteger(a.x)||!Number.isInteger(a.y)||!Number.isInteger(b.x)||!Number.isInteger(b.y)
    ||a.x<0||a.y<0||a.x>=w||a.y>=h||b.x<0||b.y<0||b.x>=w||b.y>=h)throw new Error('losClear tile');
  let x0=a.x,y0=a.y;const x1=b.x,y1=b.y;
  const dx=Math.abs(x1-x0),dy=Math.abs(y1-y0),sx=x0<x1?1:-1,sy=y0<y1?1:-1;
  let err=dx-dy;
  for(;;){
    if(blocked[y0*w+x0])return false;
    if(x0===x1&&y0===y1)return true;
    const e2=2*err;let nx=x0,ny=y0;
    if(e2>-dy){err-=dy;nx+=sx;}
    if(e2<dx){err+=dx;ny+=sy;}
    if(nx!==x0&&ny!==y0&&(blocked[y0*w+nx]||blocked[ny*w+x0]))return false;
    x0=nx;y0=ny; }
}
// 贪心直连:每步找最远可视点;端点不变、长度不增;单层平地够用,多层立体须真寻路
export function losShortcut(grid,path){
  if(!Array.isArray(path)||path.length<2)return path.slice();
  const out=[path[0]];let i=0;
  while(i<path.length-1){
    let j=path.length-1;
    while(j>i+1&&!losClear(grid,path[i],path[j]))j--;
    out.push(path[j]);i=j; }
  return out;
}

// ---------- 车道流(#47:s=(i·gap±t·speed) mod length 一行无限队列) ----------
export function laneFlow(i,gap,speed,t,length,inbound=false){
  if(!(length>0)||!(gap>0))throw new Error('laneFlow length/gap>0');
  const raw=(i*gap+(inbound?-1:1)*speed*t)%length;
  return(raw+length)%length;
}
// 闭合折线按弧长取点+单位切向;s 自动回绕;点序 [{x,z}]
export function polylineAt(points,s){
  if(!Array.isArray(points)||points.length<2)throw new Error('polylineAt points>=2');
  const n=points.length,cum=[0];
  for(let k=1;k<=n;k++){const a=points[k-1],b=points[k%n];cum.push(cum[k-1]+Math.hypot(b.x-a.x,b.z-a.z));}
  const total=cum[n];
  if(!(total>0))throw new Error('polylineAt zero length');
  const u=((s%total)+total)%total;let k=1;
  while(k<n&&cum[k]<=u)k++; // 段 k 跨 [cum[k-1],cum[k]);k=n 为收尾闭合段
  const a=points[k-1],b=points[k%n],seg=cum[k]-cum[k-1]||1e-12,f=(u-cum[k-1])/seg;
  return{x:a.x+(b.x-a.x)*f,z:a.z+(b.z-a.z)*f,tx:(b.x-a.x)/seg,tz:(b.z-a.z)/seg,s:u,total};
}
// 环上窗口显隐(#47 入/出向货物按里程亮灭);from>to 视为跨环接缝窗口
export function cargoVisible(s,from,to){
  return from<=to?(s>=from&&s<=to):(s>=from||s<=to);
}

// ---------- 预定刷怪表(#10:表与渲染分离,确定性可回放) ----------
// 起始带:间隔=1/rate×(1−0.4·进度)×(0.75+0.5·r)——后期线性加密±25% 抖动,
// 密度抖动让队列可读;mulberry32 保证同种子逐位同表。
export function spawnSchedule(spec,seed=1){
  const{duration,lanes,kinds,rate=1}=spec;
  if(!(duration>0)||!Number.isInteger(lanes)||lanes<1)throw new Error('spawnSchedule duration/lanes');
  if(!(rate>0)||!Array.isArray(kinds)||kinds.length<1)throw new Error('spawnSchedule rate/kinds');
  for(const k of kinds)if(typeof k.kind!=='string'||!(k.weight>0))throw new Error('spawnSchedule kind');
  const rng=mulberry32(seed),wsum=kinds.reduce((a,k)=>a+k.weight,0);
  const pick=()=>{let r=rng()*wsum;for(const k of kinds){r-=k.weight;if(r<0)return k.kind;}
    return kinds[kinds.length-1].kind; };
  const table=[];let t=0;
  while(t<duration){
    t+=Math.max(.1,(1/rate)*(1-.4*t/duration)*(.75+.5*rng()));
    if(t>=duration)break;
    table.push({t,lane:Math.floor(rng()*lanes),kind:pick()}); }
  return table;
}
// 只按时刻激活+游标推进:分步与一次激活结果相同(帧率无关),不重不漏
export function activateSchedule(table,elapsed,cursor=0){
  if(!Array.isArray(table)||!(cursor>=0))throw new Error('activateSchedule table/cursor');
  const spawned=[];let c=Math.floor(cursor);
  while(c<table.length&&table[c].t<=elapsed){spawned.push(table[c]);c++;}
  return{spawned,cursor:c};
}

// ---------- 波次(#72:难度=查表×人数,√count 扩半径,错相防齐刷) ----------
// 起始带:每+1 人 count+50%(合作推量)、radius×√(n/base) 密度守恒、
// interval÷(1+0.25·(人-1));wave 每级 count+15%、interval×0.9(封底 0.4×)。
export function wavePlan(base,players=1,wave=1){
  const{count,radius,interval}=base;
  if(!(count>0)||!(radius>0)||!(interval>0))throw new Error('wavePlan base');
  if(!Number.isInteger(players)||players<1||!Number.isInteger(wave)||wave<1)throw new Error('wavePlan players/wave');
  const n=Math.max(1,Math.round(count*(1+.5*(players-1))*(1+.15*(wave-1))));
  const itv=Math.max(interval*.4,interval*Math.pow(.9,wave-1)/(1+.25*(players-1)));
  // 角向 2πk/n(#72)+时间 itv·k/n 错相:齐刷一波全灭是合作 PvE 常见死法
  const phases=Array.from({length:n},(_,k)=>({angle:TAU*k/n,delay:itv*k/n}));
  return{count:n,radius:radius*Math.sqrt(n/count),interval:itv,phases};
}

// ---------- 听觉(#35:玩家声音事件即敌人听觉;音频与 AI 共用) ----------
// 可闻半径起始带(米):sneak<walk<run 每档×2(等响距离翻倍的量级感),
// 枪声比脚步高两个量级(脉冲声压>>脚步),60m 为街区尺度上限。
const NOISE_R={sneak:4,walk:8,run:16,gunshot:60};
export function noiseLevel(mode){
  const r=NOISE_R[mode];
  if(!r)throw new Error('noiseLevel mode walk/run/sneak/gunshot');
  return r;
}
// 声强=1/(1+(d/r)²):近场≈1、远场二次衰减;heard=声强≥threshold
export function heardBy(listener,source,{threshold=.3}={}){
  if(!(threshold>0&&threshold<=1))throw new Error('heardBy threshold∈(0,1]');
  const r=noiseLevel(source.mode??'walk');
  const d=Math.hypot(listener.x-source.x,listener.y-source.y),level=1/(1+(d/r)**2);
  return{heard:level>=threshold,level,d,r};
}
// 遮挡墙数→低通截止 Hz,音频与 AI 听觉共用(#20 一份 AABB 表贯穿)。
// 起始带:敞空 18kHz,每面薄墙≈−18dB→截止×0.12,下限 400Hz(低频衍射穿墙防全闷)。
export function occlusionCutoff(walls){
  if(!(walls>=0)||!Number.isFinite(walls))throw new Error('occlusionCutoff walls>=0');
  return Math.max(400,18000*Math.pow(.12,Math.floor(walls)));
}

// ---------- 纯追踪(#34:前视随速度、曲率刹车点) ----------
// 前视点=路径上距车 lookahead 的点(最近点起向后扫+圆交取远);
// 曲率=2sinα/ld(教科书纯追踪),steer=atan(wheelbase·κ);直路 κ→0。
// lookahead=6+0.3v 的「前视随速度」是调用方策略(#34 量级)。
export function purePursuit(pose,path,lookahead,{wheelbase=2.6}={}){
  if(!Array.isArray(path)||path.length<2)throw new Error('purePursuit path>=2');
  if(!(lookahead>0)||!(wheelbase>0))throw new Error('purePursuit lookahead/wheelbase');
  let k=0,bd=Infinity;
  for(let i=0;i<path.length;i++){const d=Math.hypot(path[i].x-pose.x,path[i].y-pose.y);
    if(d<bd){bd=d;k=i;} }
  let j=k;
  while(j<path.length-1&&Math.hypot(path[j].x-pose.x,path[j].y-pose.y)<lookahead)j++;
  let tx;
  if(j===k)tx={x:path[k].x,y:path[k].y}; // 车离路径比 lookahead 远:盯最近点
  else{
    const a=path[j-1],b=path[j],dx=b.x-a.x,dy=b.y-a.y,fx=a.x-pose.x,fy=a.y-pose.y;
    const A=dx*dx+dy*dy||1e-12,B=2*(fx*dx+fy*dy),C=fx*fx+fy*fy-lookahead*lookahead;
    const disc=B*B-4*A*C,u=disc<0?1:clamp((-B+Math.sqrt(disc))/(2*A),0,1);
    tx={x:a.x+dx*u,y:a.y+dy*u}; }
  const ld=Math.hypot(tx.x-pose.x,tx.y-pose.y)||1e-9;
  let alpha=Math.atan2(tx.y-pose.y,tx.x-pose.x)-pose.yaw;
  while(alpha>Math.PI)alpha-=TAU;
  while(alpha<-Math.PI)alpha+=TAU;
  const curvature=2*Math.sin(alpha)/ld;
  return{target:tx,curvature,steer:Math.atan(wheelbase*curvature),alpha,ld};
}
// 弯道极限速度:向心 a=v²κ≤a_max 反解 v=√(a_max/κ);a_max=grip·g(轮胎摩擦圆,
// 教科书),给 vLatMax(m/s²)则优先;直道 κ=0 → Infinity。
export function curvatureSpeedLimit(curvature,{grip=.8,vLatMax}={}){
  const k=Math.abs(curvature);
  if(!Number.isFinite(k))throw new Error('curvatureSpeedLimit curvature');
  if(k<1e-9)return Infinity;
  const a=vLatMax??grip*9.81;
  if(!(a>0))throw new Error('curvatureSpeedLimit a>0');
  return Math.sqrt(a/k);
}

// ---------- 视野外回收(#20:只在玩家看不见时传送/回收,防当面消失) ----------
export function recycleOutOfView(entities,cam){
  if(!(cam.range>0)||!(cam.fovDeg>0))throw new Error('recycleOutOfView range/fovDeg');
  const half=cam.fovDeg*Math.PI/360,ids=[];
  for(const e of entities){const dx=e.x-cam.x,dy=e.y-cam.y;
    let ang=Math.abs(Math.atan2(dy,dx)-cam.yaw);
    if(ang>Math.PI)ang=TAU-ang;
    if(!(Math.hypot(dx,dy)<=cam.range&&ang<=half))ids.push(e.id); }
  return ids;
}

// ---------- 领路者:把导航角色化,前方一只同类领路(规格 §3) ----------
export function leadActor(path,sPlayer,distanceAhead=4){
  if(!(distanceAhead>0))throw new Error('leadActor distanceAhead>0');
  const p=polylineAt(path,sPlayer+distanceAhead);
  return{x:p.x,z:p.z,yaw:Math.atan2(p.tz,p.tx),s:p.s};
}
