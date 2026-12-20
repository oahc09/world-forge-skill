// detail/leg-locomotion @approx 步态执行层:位移相位钟/无滑步足端轨迹/二连杆IK/腿相位表/相位包络/刚性摆/滑步审计/人群微扰
// 规格 spec/astra-gallery-mechanisms.md §2;位于 detail/animal-gait 之下:彼为四足相位表/占空比/落足序,本件是其下的执行层(足端轨迹/IK/相位钟),四足相位表不在此重复。
// 纪律:相位由实际位移推进(帧率无关);着地期足端对地零速是无滑步的解析性质,不是调参;数值皆起始带;零依赖可 node 单测。
import { instancePhase, instanceFreq } from '../systems/motion-system.js';
const TAU=Math.PI*2;
const clamp01=v=>v<0?0:v>1?1:v;
const isFin=v=>Number.isFinite(v);

// ---------- 相位钟(§2):频率=速度/步幅,相位=累计位移/步幅——速度只改相位速率,不改相位语义 ----------
export function gaitFrequency(speed,strideLength){
  if(!isFin(speed)||!(strideLength>0)||!isFin(strideLength))
    throw new Error('gaitFrequency speed/strideLength 须有限');
  return speed/strideLength; }
export function walkPhase(distance,strideLength){
  if(!isFin(distance)||!(strideLength>0)||!isFin(strideLength))
    throw new Error('walkPhase distance/strideLength 须有限');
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
  if(!isFin(u)||!(stride>=0)||!isFin(stride)||!(lift>=0)||!isFin(lift))
    throw new Error('footCycle u/stride/lift 须有限且 stride,lift>=0');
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
// 命名空间别名(spec/astra-gallery-mechanisms.md §15.1 裁决,2026-12-19 第2轮D组落地):
// 本件 walk/trot 是二足执行层(duty .62/.40),与 animal-gait 四足 GAITS.walk/trot
// (duty .65/.50)同名不同值,不统一数值。跨件引用一律带前缀 leg.walk/leg.trot/
// leg.tripod(四足为 quad.*);裸键保留兼容旧调用(同对象引用,非副本),
// 新代码与文档/declare 中裸写 walk/trot 视为未声明腿数。
LEG_PHASES['leg.tripod']=LEG_PHASES.tripod;
LEG_PHASES['leg.walk']=LEG_PHASES.walk;
LEG_PHASES['leg.trot']=LEG_PHASES.trot;
// 用法:u_leg=(u_body+phase[i])%1 后喂 footCycle(u_leg,gait.duty,{stride,lift})

// ---------- 二连杆 IK(§2;余弦定理=公共数学):y 向上,a2=shank 相对 thigh 的有向角 ----------
// bend=+1 膝在 髋→足 向量左侧(CCW),-1 右侧;不可达时钳到可达域(|l1-l2|,l1+l2)并 ok:false。
export function twoLinkIK(hip,foot,l1,l2,bend=1){
  if(!(l1>0)||!isFin(l1)||!(l2>0)||!isFin(l2))throw new Error('twoLinkIK l1,l2>0');
  // bend 只许 ±1:旧版 bend=0/2 时 ok:true 但 FK 落点远离 foot(假成立)
  if(bend!==1&&bend!==-1)throw new Error('twoLinkIK bend 须 ±1');
  if(!hip||!foot||![hip[0],hip[1],foot[0],foot[1]].every(isFin))
    throw new Error('twoLinkIK hip/foot 须有限');
  const dx=foot[0]-hip[0],dy=foot[1]-hip[1];
  const reach=Math.hypot(dx,dy);
  // 量级守卫(第8轮):l=1e160 时 d²/l² 溢出 Inf、cosA=NaN,a1/a2 全 NaN 却
  // ok:true(假成立);l1+l2 本身也可溢出。角度只依赖比值,故全程按
  // m=max(l1,l2,reach) 缩放求解(保语义不抛错),膝位不落回世界坐标
  // (hip+l1·方向在 l1=1e308 时同样溢出)。dx/dy/reach 本身溢出
  // (hip/foot 异号极值)无有限比值可救,抛错。
  if(!isFin(dx)||!isFin(dy)||!isFin(reach))
    throw new Error('twoLinkIK hip/foot 间距溢出');
  const m=Math.max(l1,l2,reach),l1n=l1/m,l2n=l2/m;
  // dn 下限与 ok 容差都须在缩放系内(2026-12-19 C线探针):旧版下限 1e-6/m、
  // ok 容差绝对 1e-9——l=1e-6 可达的近折叠位 ok:false、l=1e-12 不可达
  // (reach=3l>2l)反 ok:true。缩放系下限 1e-6 只防 dn=0 除零;ok 按可达域
  // [|l1n-l2n|,l1n+l2n] 相对容差判,与求解钳制解耦(折叠 reach=0 等长亦 ok)。
  const dn=Math.min(Math.max(reach/m,Math.max(Math.abs(l1n-l2n),1e-6)),l1n+l2n);
  const ux=reach>1e-12?dx/reach:1,uy=reach>1e-12?dy/reach:0;
  const cosA=Math.min(1,Math.max(-1,(dn*dn+l1n*l1n-l2n*l2n)/(2*dn*l1n)));
  const a=Math.acos(cosA)*bend;
  const ca=Math.cos(a),sa=Math.sin(a);
  const tx=ux*ca-uy*sa,ty=ux*sa+uy*ca; // thigh 单位方向
  let a1=Math.atan2(uy,ux)+a;
  if(a1>Math.PI)a1-=TAU;
  if(a1<-Math.PI)a1+=TAU;
  // a2 仍指向实际 foot(不可达时 shank 朝 foot 伸直,旧语义),缩放系内求
  let a2=Math.atan2(dy/m-ty*l1n,dx/m-tx*l1n)-a1;
  if(a2>Math.PI)a2-=TAU;
  if(a2<-Math.PI)a2+=TAU;
  const rn=reach/m;
  return{ a1,a2,reach,
    ok:rn>=Math.abs(l1n-l2n)-1e-9&&rn<=l1n+l2n+1e-9 }; }
export function fk2(a1,a2,l1,l2,hip=[0,0]){
  if(![a1,a2,l1,l2].every(isFin)||!hip||![hip[0],hip[1]].every(isFin))
    throw new Error('fk2 args 须有限');
  const kx=hip[0]+Math.cos(a1)*l1,ky=hip[1]+Math.sin(a1)*l1;
  return [kx+Math.cos(a1+a2)*l2,ky+Math.sin(a1+a2)*l2]; }

// ---------- 归一化相位钟与包络(§2;0..1 相位轴合成动作,与音效回调共用同一时钟) ----------
export function phaseClock(t,t0,dur){
  if(!isFin(t)||!isFin(t0)||!(dur>0)||!isFin(dur))throw new Error('phaseClock t/t0/dur 须有限');
  return clamp01((t-t0)/dur); }
// bell 包络:sin² 窗,端点精确为 0、峰值 1(循环拼接无缝)
export function bellEnv(u){ if(!isFin(u))throw new Error('bellEnv u 须有限');
  const s=Math.sin(Math.PI*clamp01(u)); return s*s; }
// 起音包络:前 attack 段 smoothstep 起音,其余 smoothstep 形衰减到 0(u=1 归零)。
// 循环拼接:attack<1 时 u=0/1 两端值 0 且导数同为 0(C1 连续)——旧版线性衰减在 u=1- 处
// 斜率 -1/(1-a)(a=.3 时 -1.43/周期)回绕到 u=0+ 的 0 斜率,拼接处有折角(调制听感/步态顿挫);
// 改衰减形状是语义变化:中段衰减比线性慢起快落,端点/峰值/峰位不变。
// attack>=1 是纯起音 one-shot 包络(u=1 为峰值 1),不可循环拼接,循环请用 bellEnv 或 attack<1。
export function attackEnv(u,{attack=.3}={}){
  if(!isFin(u)||Number.isNaN(attack))throw new Error('attackEnv u/attack');
  u=clamp01(u);
  const a=Math.min(Math.max(attack,1e-6),1);
  if(a>=1){ const s=u; return s*s*(3-2*s); }
  if(u<a){ const s=u/a; return s*s*(3-2*s); }
  const s=(u-a)/(1-a); return 1-s*s*(3-2*s); }

// ---------- 刚性分区 rig 摆动(§2):模型分件挂枢轴,正弦摆+相位差即步态,无蒙皮 ----------
export function rigidSwing(t,{amp=.5,freq=1,phase=0}={}){
  if(![t,amp,freq,phase].every(isFin))throw new Error('rigidSwing args 须有限');
  return amp*Math.sin(TAU*freq*t+phase); }

// ---------- 滑步审计与步幅实测(§2) ----------
// slipRatio 与 detail/animal-gait slipCheck 同口径(彼含 GRIP/SKATING 判级):着地期足端
// 相对身体的倒退速度应等于体速→比值 0;>0.1 即滑冰。
export function slipRatio(footRelSpeed,bodySpeed){
  if(!isFin(footRelSpeed)||!isFin(bodySpeed))throw new Error('slipRatio args 须有限');
  return Math.abs(footRelSpeed-bodySpeed)/Math.max(Math.abs(bodySpeed),1e-6); }
// positions=髋部等间隔采样,dt=间隔,cycles=覆盖的步态周期数;步幅=实际位移积分/周期数
export function strideFromDisplacement(positions,dt,cycles=1){
  if(!positions||positions.length<2)throw new Error('strideFromDisplacement >=2 positions');
  if(!(dt>0)||!isFin(dt)||!(cycles>0)||!isFin(cycles))
    throw new Error('strideFromDisplacement dt,cycles>0');
  const dim=positions[0]&&positions[0].length;
  if(!dim||positions.some(p=>!p||p.length!==dim||![...p].every(isFin)))
    throw new Error('strideFromDisplacement positions 须同维有限');
  let dist=0;
  for(let i=1;i<positions.length;i++){
    let s2=0;
    for(let k=0;k<positions[i].length;k++){
      const d=positions[i][k]-positions[i-1][k];
      s2+=d*d; }
    dist+=Math.sqrt(s2); }
  return dist/cycles; }

// ---------- 人群微扰(§2):每实例相位/速度去同步,确定性(复用 motion-system 实例哈希) ----------
export function crowdPhases(count,seed=1,{spread=.15}={}){
  // count 须整数:旧版 2.5 给 3 个、Infinity 死循环;spread NaN 让全部 speed 变 NaN
  if(!Number.isInteger(count)||count<1)throw new Error('crowdPhases count 须正整数');
  // seed 须整数(C线探针):浮点 seed 被哈希位运算静默截断,1.5 与 1 同表假装不同种子
  if(!Number.isInteger(seed)||!(spread>=0)||!isFin(spread))throw new Error('crowdPhases seed 整数/spread');
  const phase=[],speed=[];
  for(let i=0;i<count;i++){
    phase.push(instancePhase(seed,i)/TAU);
    speed.push(instanceFreq(seed^0x5bd1,i,1,spread)); }
  return{phase,speed}; }
