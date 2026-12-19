// systems/camera-feel @approx 镜头手感与取景纯函数核:弹簧追逐相机三通道姿态/样条机位/高度场防穿地/地形前馈取景/宽高比FOV/UI负空间viewOffset/OBB净空/导演窗口。
// 规格 spec/astra-gallery-mechanisms.md §6；本文件只放纯函数核与用法示例。
// 纪律:数值皆本包起始带(自选,不取自任何作品;无真机标定);零依赖可node单测;未实渲验证。
import { damp, springStep } from './motion-system.js';

const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const clamp01=v=>clamp(v,0,1);
const lerp=(a,b,t)=>a+(b-a)*t;
const D2R=Math.PI/180;
const smooth01=u=>{u=clamp01(u);return u*u*(3-2*u);};
const isV3=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const add3=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const sub3=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const scale3=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
const dot3=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const len3=a=>Math.hypot(a[0],a[1],a[2]);
const wrapAngle=a=>{a=(a+Math.PI)%(2*Math.PI);if(a<0)a+=2*Math.PI;return a-Math.PI;};

// ---------- 追逐相机:弹簧阻尼跟随+姿态三通道低通(surge/drift/bank),前视随速度 ----------
const CHASE_DEF={dist:7,height:2.6,stiffness:10,damping:.8,lambda:8,
  lookAheadBase:5,lookAheadPerSpeed:.25,lookAheadMax:16,lookLambda:10,
  fovBase:55,fovPerSpeed:.5,fovLambda:4,bankGain:.012,surgeGain:.3,driftGain:.5};

export function createChaseCam(cfg={}){
  return{cfg:{...CHASE_DEF,...(cfg||{})},init:false,pos:[0,0,0],vel3:[0,0,0],
    look:[0,0,0],roll:0,fov:CHASE_DEF.fovBase,
    surge:0,drift:0,bank:0,speed:0,prevYaw:null,prevPos:null,prevFwd:null}; }

export function chaseStep(state,target,dt,cfg={}){
  if(!state||!state.cfg)throw new Error('chaseStep state');
  if(!isV3(target.pos))throw new Error('chaseStep target.pos');
  if(!Number.isFinite(target.yaw)||!(dt>=0))throw new Error('chaseStep yaw/dt');
  const c={...state.cfg,...cfg};
  const yaw=target.yaw,hd=[Math.sin(yaw),0,Math.cos(yaw)],rt=[Math.cos(yaw),0,-Math.sin(yaw)];
  // vel:数组给全矢量(分解前向/横向),标量给前向速度;缺省由位置差分估计
  let fwd=NaN,lat=NaN;
  if(Array.isArray(target.vel)&&target.vel.every(Number.isFinite)){
    fwd=dot3(target.vel,hd);lat=dot3(target.vel,rt); }
  else if(Number.isFinite(target.vel))fwd=target.vel;
  const dtS=Math.max(dt,1e-6);
  if(state.prevPos&&dt>0&&(!Number.isFinite(fwd)||!Number.isFinite(lat))){
    const v=scale3(sub3(target.pos,state.prevPos),1/dtS);
    if(!Number.isFinite(fwd))fwd=dot3(v,hd);
    if(!Number.isFinite(lat))lat=dot3(v,rt); }
  if(!Number.isFinite(fwd))fwd=0;
  if(!Number.isFinite(lat))lat=0;
  let acc=target.accel;
  if(!Number.isFinite(acc))acc=(state.prevFwd!=null&&dt>0)?(fwd-state.prevFwd)/dtS:0;
  // 姿态三通道低通:surge=纵向加速度→拉距,drift=侧滑→机位侧偏,bank=横向加速度→roll
  state.surge=damp(state.surge,clamp(acc,-15,15),c.lambda,dt);
  state.drift=damp(state.drift,clamp(lat,-15,15),c.lambda,dt);
  let yawRate=0;
  if(state.prevYaw!=null)yawRate=clamp(wrapAngle(yaw-state.prevYaw)/dtS,-4,4);
  state.bank=damp(state.bank,fwd*yawRate,c.lambda,dt);
  state.speed=damp(state.speed,Math.abs(fwd),c.lambda,dt);
  const distN=c.dist+c.surgeGain*state.surge;
  const side=c.driftGain*state.drift;
  const want=add3(add3(sub3(target.pos,scale3(hd,distN)),[0,c.height,0]),scale3(rt,side));
  if(!state.init){state.pos=want.slice();state.vel3=scale3(hd,fwd);state.init=true;}
  else{
    for(let i=0;i<3;i++){
      const s=springStep({x:state.pos[i],v:state.vel3[i]},want[i],{omega:c.stiffness,zeta:c.damping},dt);
      state.pos[i]=s.x;state.vel3[i]=s.v; } }
  const la=Math.min(c.lookAheadMax,c.lookAheadBase+c.lookAheadPerSpeed*state.speed);
  const lookWant=add3(add3(target.pos,scale3(hd,la)),scale3(rt,side*.5));
  for(let i=0;i<3;i++)state.look[i]=damp(state.look[i],lookWant[i],c.lookLambda,dt);
  state.roll=damp(state.roll,c.bankGain*state.bank,c.lambda,dt);
  state.fov=damp(state.fov,c.fovBase+c.fovPerSpeed*state.speed,c.fovLambda,dt);
  state.prevYaw=yaw;state.prevPos=target.pos.slice();state.prevFwd=fwd;
  return{pos:state.pos.slice(),lookAt:state.look.slice(),roll:state.roll,fov:state.fov,state}; }

// ---------- 样条机位:相机在路样条 s、注视 s+lookAhead;闭合须回绕 ----------
export function splineChasePose(points,s,lookAhead,{closed=false}={}){
  if(!Array.isArray(points)||points.length<2||!points.every(isV3))
    throw new Error('splineChasePose points>=2 v3');
  if(!Number.isFinite(s))throw new Error('splineChasePose s');
  const n=points.length,SEG=16,N=(closed?n:n-1)*SEG;
  // 均匀参数 Catmull-Rom;闭合邻居取模(motion-system 的 cameraPathAt 端点夹紧会污染闭合段,故本地实现)
  const idx=k=>closed?((k%n)+n)%n:clamp(k,0,n-1);
  const at=u=>{ u=clamp(u,0,closed?n:n-1);
    const i=Math.min(Math.floor(u),closed?n-1:n-2),f=u-i,out=[0,0,0];
    for(let d=0;d<3;d++){
      const p0=points[idx(i-1)][d],p1=points[idx(i)][d],p2=points[idx(i+1)][d],p3=points[idx(i+2)][d];
      const f2=f*f,f3=f2*f;
      out[d]=.5*((2*p1)+(-p0+p2)*f+(2*p0-5*p1+4*p2-p3)*f2+(-p0+3*p1-3*p2+p3)*f3); }
    return out; };
  const cum=[0];
  for(let k=1;k<=N;k++)cum.push(cum[k-1]+len3(sub3(at(k/SEG),at((k-1)/SEG))));
  const total=cum[N];
  const arc=sv=>{ const v=closed?((sv%total)+total)%total:clamp(sv,0,total);
    if(v>=total)return at(closed?0:n-1);
    let lo=0,hi=N;
    while(hi-lo>1){const m=(lo+hi)>>1;cum[m]<=v?lo=m:hi=m;}
    return at((lo+(v-cum[lo])/Math.max(cum[lo+1]-cum[lo],1e-12))/SEG); };
  return{pos:arc(s),lookAt:arc(s+lookAhead),total}; }

// ---------- 高度场相机防穿地:target→camDesired 线段二分找最远的可见点 ----------
export function heightfieldAntiClip(target,camDesired,heightAt,{margin=.5,iter=8}={}){
  if(!isV3(target)||!isV3(camDesired))throw new Error('antiClip v3');
  if(typeof heightAt!=='function')throw new Error('antiClip heightAt');
  const pAt=t=>[lerp(target[0],camDesired[0],t),lerp(target[1],camDesired[1],t),
    lerp(target[2],camDesired[2],t)];
  const safe=t=>pAt(t)[1]>=heightAt(pAt(t)[0],pAt(t)[2])+margin;
  if(safe(1))return{pos:camDesired.slice(),clipped:false};
  if(!safe(0))return{pos:target.slice(),clipped:true};
  let lo=0,hi=1;
  for(let k=0;k<iter;k++){const m=(lo+hi)/2;safe(m)?lo=m:hi=m;}
  return{pos:pAt(lo),clipped:true}; }

// ---------- 地形感知前馈取景:沿视线步进+侧向双探针;被挡抬 pitch 拉远,clear 缓回落 ----------
export function terrainFraming(eye,focus,heightAt,{margin=.5,samples=12,sideProbes=.02}={}){
  if(!isV3(eye)||!isV3(focus))throw new Error('terrainFraming v3');
  if(typeof heightAt!=='function'||!(samples>=2))throw new Error('terrainFraming args');
  const dir=sub3(focus,eye),len=len3(dir);
  if(len<1e-9)return{occluded:false,tHit:1};
  const dxz=Math.hypot(dir[0],dir[2]);
  const perp=sideProbes>0&&dxz>1e-9?scale3([-dir[2]/dxz,0,dir[0]/dxz],sideProbes*len):null;
  const blocked=p=>p[1]<heightAt(p[0],p[2])+margin;
  for(let k=1;k<=samples;k++){const t=k/samples,p=add3(eye,scale3(dir,t));
    if(blocked(p))return{occluded:true,tHit:t};
    if(perp&&(blocked(add3(p,perp))||blocked(sub3(p,perp))))return{occluded:true,tHit:t}; }
  return{occluded:false,tHit:1}; }

export function framingAdjust(pitch,dist,occluded,dt,
  {pitchStep=.35,distStep=1.2,lambda=.5,maxPitch=.9,maxDist=14}={}){
  if(![pitch,dist,dt].every(Number.isFinite)||dt<0)throw new Error('framingAdjust num');
  if(occluded)return{pitch:Math.min(pitch+pitchStep*dt,maxPitch),
    dist:Math.min(dist+distStep*dt,maxDist)};
  return{pitch:damp(pitch,0,lambda,dt),dist:damp(dist,0,lambda,dt)}; }

export function shouldReframe(focus,lastFocus,threshold=1.5){
  if(!isV3(focus)||!isV3(lastFocus))throw new Error('shouldReframe v3');
  return len3(sub3(focus,lastFocus))>threshold; }

// ---------- 宽高比 FOV:窄屏按半角 tan 放大竖直 FOV 保水平视野 ----------
export function aspectFov(fovBaseDeg,aspect,refAspect=16/9){
  if(!(fovBaseDeg>0)||!(aspect>0)||!(refAspect>0))throw new Error('aspectFov positive');
  if(aspect>=refAspect)return fovBaseDeg;
  return 2*Math.atan(Math.tan(fovBaseDeg*D2R/2)*refAspect/aspect)/D2R; }

// ---------- UI 负空间构图:量测 UI 矩形→主体摆进空白区,setViewOffset 不改机位 ----------
export function freeSpaceCentre(uiRects,viewport){
  const W=viewport&&viewport.w,H=viewport&&viewport.h;
  if(!(W>0)||!(H>0)||!Number.isFinite(W*H))throw new Error('freeSpaceCentre viewport');
  const rects=(Array.isArray(uiRects)?uiRects:[]).map(r=>r&&{
      x0:clamp(+r.x||0,0,W),x1:clamp((+r.x||0)+(+r.w||0),0,W),
      y0:clamp(+r.y||0,0,H),y1:clamp((+r.y||0)+(+r.h||0),0,H)})
    .filter(r=>r&&r.x1-r.x0>0&&r.y1-r.y0>0);
  let free=[{x:0,y:0,w:W,h:H}];
  for(const r of rects){
    const next=[];
    for(const f of free){
      if(r.x0>=f.x+f.w||r.x1<=f.x||r.y0>=f.y+f.h||r.y1<=f.y){next.push(f);continue;}
      if(r.x0>f.x)next.push({x:f.x,y:f.y,w:r.x0-f.x,h:f.h});
      if(r.x1<f.x+f.w)next.push({x:r.x1,y:f.y,w:f.x+f.w-r.x1,h:f.h});
      const mx=Math.max(f.x,r.x0),mxx=Math.min(f.x+f.w,r.x1);
      if(r.y0>f.y)next.push({x:mx,y:f.y,w:mxx-mx,h:r.y0-f.y});
      if(r.y1<f.y+f.h)next.push({x:mx,y:r.y1,w:mxx-mx,h:f.y+f.h-r.y1}); }
    free=next.sort((a,b)=>b.w*b.h-a.w*a.h).slice(0,32);
    if(!free.length)break; }
  const c=free.length?free[0]:{x:0,y:0,w:W,h:H};
  return{x:c.x,y:c.y,w:c.w,h:c.h,cx:c.x+c.w/2,cy:c.y+c.h/2}; }

export function viewOffsetForRects(uiRects,viewport){
  const W=viewport.w,H=viewport.h;
  const c=freeSpaceCentre(uiRects,viewport);
  // setViewOffset 语义:世界中心落在 fullWidth/2 - x → 欲落位 c.cx 取 x=W/2-c.cx(shift 为其相反数)
  return{x:W/2-c.cx,y:H/2-c.cy,w:W,h:H,fullWidth:W,fullHeight:H,
    centre:{x:c.cx,y:c.cy},shift:{x:c.cx-W/2,y:c.cy-H/2}}; }

// ---------- OBB 镜头净空:相机到大型动态物体 OBB 的最短距离 ----------
export function obbClearance(point,obb){
  if(!isV3(point))throw new Error('obbClearance point');
  if(!obb||!isV3(obb.center)||!Array.isArray(obb.half)||obb.half.length!==3
    ||!obb.half.every(h=>Number.isFinite(h)&&h>=0))throw new Error('obbClearance obb');
  if(!Array.isArray(obb.axes)||obb.axes.length!==3||!obb.axes.every(a=>isV3(a)))
    throw new Error('obbClearance axes');
  const d=sub3(point,obb.center);let s2=0;
  for(let i=0;i<3;i++){
    const l=dot3(d,obb.axes[i]),cl=clamp(l,-obb.half[i],obb.half[i]);
    s2+=(l-cl)*(l-cl); }
  return Math.sqrt(s2); }

// ---------- 导演窗口与混合:平滑窗进出;标题镜头→追逐镜头同路径混合 ----------
export function directorWindow(s,{start=0,end=1,fadeIn=.2,fadeOut=.2}={}){
  if(!(end>start))throw new Error('directorWindow end>start');
  const ramp=(x,f)=>f<=0?(x>=0?1:0):smooth01(x/f);
  return clamp01(ramp(s-start,fadeIn)*ramp(end-s,fadeOut)); }

export function blendHeroToChase(u){return smooth01(clamp01(u));}

// ---------- 镜头 jolt 增益:幅度随缩放等级衰减,越远越小 ----------
export function joltGain(zoom01,{slope=3}={}){
  if(!Number.isFinite(zoom01)||!(slope>=0))throw new Error('joltGain args');
  return 1/(1+slope*clamp01(zoom01)); }
