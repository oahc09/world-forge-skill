// detail/leg-locomotion @approx 步态执行层:位移相位钟/无滑步足端轨迹/二连杆IK/腿相位表/相位包络/刚性摆/滑步审计/人群微扰
// 规格 spec/astra-gallery-mechanisms.md §2;位于 detail/animal-gait 之下:彼为四足相位表/占空比/落足序,本件是其下的执行层(足端轨迹/IK/相位钟),四足相位表不在此重复。
// 纪律:相位由实际位移推进(帧率无关);着地期足端对地零速是无滑步的解析性质,不是调参;数值皆起始带;零依赖可 node 单测。
import { instancePhase, instanceFreq } from '../systems/motion-system.js';
const TAU=Math.PI*2;
const clamp01=v=>v<0?0:v>1?1:v;

// ---------- 相位钟(§2):频率=速度/步幅,相位=累计位移/步幅——速度只改相位速率,不改相位语义 ----------
export function gaitFrequency(speed,strideLength){
  if(!(strideLength>0))throw new Error('gaitFrequency strideLength>0');
  return speed/strideLength; }
export function walkPhase(distance,strideLength){
  if(!(strideLength>0))throw new Error('walkPhase strideLength>0');
  let u=(distance/strideLength)%1;
  if(u<0)u+=1;
  // 浮点残差吸附:整周期数差 1e-9 内(如 3.0 算成 2.9999999999)按整周期归 0
  if(u>1-1e-9)u=0;
  return u; }

// ---------- 足端轨迹(§2):身体系一周 u∈[0,1) ----------
// 着地期 x 线性后移、斜率恒 -stride:世界足速=体速+(-stride)·频率=0,解析无滑步;
// 摆动期 smoothstep 前移 + sin 抬腿(端点位置连续、速度趋零,落地无顿跳)。
// 着地相对行程 = stride·duty(不是 stride)——这是无滑步约束的直接推论。
export function footCycle(u,duty,{stride=1,lift=.15}={}){
  if(!(duty>0&&duty<1))throw new Error('footCycle duty in (0,1)');
  u=((u%1)+1)%1;
  const A=stride*duty/2;
  if(u<duty)return{ x:stride*(duty/2-u),y:0,stance:true };
  const t=(u-duty)/(1-duty),s=t*t*(3-2*t);
  return{ x:-A+2*A*s,y:lift*Math.sin(Math.PI*s),stance:false }; }

// ---------- 腿相位表(§2):六足三角(左右相位差 0.5=π)与二足;四足 walk/trot 请用 detail/animal-gait ----------
// duty 起始带:六足三角=0.5(两组交替,恒三点着地);人 walk≈0.6、慢跑≈0.4(估)。
export const LEG_PHASES={
  tripod:{legs:['L1','R1','L2','R2','L3','R3'],phase:[0,.5,.5,0,0,.5],duty:.5},
  walk:{legs:['L','R'],phase:[0,.5],duty:.62},
  trot:{legs:['L','R'],phase:[0,.5],duty:.4}};
// 用法:u_leg=(u_body+phase[i])%1 后喂 footCycle(u_leg,gait.duty,{stride,lift})

// ---------- 二连杆 IK(§2;余弦定理=公共数学):y 向上,a2=shank 相对 thigh 的有向角 ----------
// bend=+1 膝在 髋→足 向量左侧(CCW),-1 右侧;不可达时钳到可达域(|l1-l2|,l1+l2)并 ok:false。
export function twoLinkIK(hip,foot,l1,l2,bend=1){
  if(!(l1>0)||!(l2>0))throw new Error('twoLinkIK l1,l2>0');
  const dx=foot[0]-hip[0],dy=foot[1]-hip[1];
  const reach=Math.hypot(dx,dy);
  const d=Math.min(Math.max(reach,Math.max(Math.abs(l1-l2),1e-6)),l1+l2);
  const ux=reach>1e-12?dx/reach:1,uy=reach>1e-12?dy/reach:0;
  const cosA=Math.min(1,Math.max(-1,(d*d+l1*l1-l2*l2)/(2*d*l1)));
  const a=Math.acos(cosA)*bend;
  const ca=Math.cos(a),sa=Math.sin(a);
  const kx=hip[0]+(ux*ca-uy*sa)*l1,ky=hip[1]+(ux*sa+uy*ca)*l1;
  const a1=Math.atan2(ky-hip[1],kx-hip[0]);
  let a2=Math.atan2(foot[1]-ky,foot[0]-kx)-a1;
  if(a2>Math.PI)a2-=TAU;
  if(a2<-Math.PI)a2+=TAU;
  return{ a1,a2,reach,ok:Math.abs(reach-d)<1e-9 }; }
export function fk2(a1,a2,l1,l2,hip=[0,0]){
  const kx=hip[0]+Math.cos(a1)*l1,ky=hip[1]+Math.sin(a1)*l1;
  return [kx+Math.cos(a1+a2)*l2,ky+Math.sin(a1+a2)*l2]; }

// ---------- 归一化相位钟与包络(§2;0..1 相位轴合成动作,与音效回调共用同一时钟) ----------
export function phaseClock(t,t0,dur){
  if(!(dur>0))throw new Error('phaseClock dur>0');
  return clamp01((t-t0)/dur); }
// bell 包络:sin² 窗,端点精确为 0、峰值 1(循环拼接无缝)
export function bellEnv(u){ const s=Math.sin(Math.PI*clamp01(u)); return s*s; }
// 起音包络:前 attack 段 smoothstep 起音,其余线性衰减到 0(u=1 归零)
export function attackEnv(u,{attack=.3}={}){
  u=clamp01(u);
  const a=Math.min(Math.max(attack,1e-6),1);
  if(a>=1){ const s=u; return s*s*(3-2*s); }
  if(u<a){ const s=u/a; return s*s*(3-2*s); }
  return 1-(u-a)/(1-a); }

// ---------- 刚性分区 rig 摆动(§2):模型分件挂枢轴,正弦摆+相位差即步态,无蒙皮 ----------
export function rigidSwing(t,{amp=.5,freq=1,phase=0}={}){
  return amp*Math.sin(TAU*freq*t+phase); }

// ---------- 滑步审计与步幅实测(§2) ----------
// slipRatio 与 detail/animal-gait slipCheck 同口径(彼含 GRIP/SKATING 判级):着地期足端
// 相对身体的倒退速度应等于体速→比值 0;>0.1 即滑冰。
export function slipRatio(footRelSpeed,bodySpeed){
  return Math.abs(footRelSpeed-bodySpeed)/Math.max(Math.abs(bodySpeed),1e-6); }
// positions=髋部等间隔采样,dt=间隔,cycles=覆盖的步态周期数;步幅=实际位移积分/周期数
export function strideFromDisplacement(positions,dt,cycles=1){
  if(!positions||positions.length<2)throw new Error('strideFromDisplacement >=2 positions');
  if(!(dt>0)||!(cycles>0))throw new Error('strideFromDisplacement dt,cycles>0');
  let dist=0;
  for(let i=1;i<positions.length;i++){
    let s2=0;
    for(let k=0;k<positions[i].length;k++){
      const d=(positions[i][k]??0)-(positions[i-1][k]??0);
      s2+=d*d; }
    dist+=Math.sqrt(s2); }
  return dist/cycles; }

// ---------- 人群微扰(§2):每实例相位/速度去同步,确定性(复用 motion-system 实例哈希) ----------
export function crowdPhases(count,seed=1,{spread=.15}={}){
  if(!(count>=1))throw new Error('crowdPhases count>=1');
  const phase=[],speed=[];
  for(let i=0;i<count;i++){
    phase.push(instancePhase(seed,i)/TAU);
    speed.push(instanceFreq(seed^0x5bd1,i,1,spread)); }
  return{phase,speed}; }
