// leg-locomotion 纯函数核单测: node tests/leg-locomotion.test.mjs
import { gaitFrequency, walkPhase, footCycle, LEG_PHASES, twoLinkIK, fk2,
  phaseClock, bellEnv, attackEnv, rigidSwing, slipRatio,
  strideFromDisplacement, crowdPhases } from '../adapters/threejs/detail/leg-locomotion.js';
let pass=0,fail=0;
const ok=(n,c)=>{c?pass++:(fail++,console.log('FAIL',n));};
const near=(a,b,e=1e-9)=>Math.abs(a-b)<e;
const throws=f=>{let t=false;try{f();}catch{t=true;}return t;};

// ---- 相位钟与频率:位移推进,帧率无关 ----
ok('gaitFrequency', near(gaitFrequency(1.6,.8),2)&&near(gaitFrequency(0,1),0));
ok('walkPhase wrap', near(walkPhase(2.4,.8),0)&&near(walkPhase(-.2,.8),.75)&&near(walkPhase(.4,.8),.5));
const nearCyc=(a,b,e=1e-9)=>{const d=Math.abs(a-b);return Math.min(d,1-d)<e;};
ok('phase step-independent', nearCyc((walkPhase(1.2,.8)+walkPhase(1.2,.8))%1,walkPhase(2.4,.8)));
ok('phase speed coupling', near(walkPhase(1.6*.7,.8),gaitFrequency(1.6,.8)*.7%1,1e-12));

// ---- footCycle:无滑步解析真值 ----
const stride=.8,duty=.62,lift=.12;
let stanceOk=true;
for(let u=0;u<duty;u+=.01){ const f=footCycle(u,duty,{stride,lift});
  if(f.y!==0||!f.stance)stanceOk=false; }
ok('stance y=0 stance flag', stanceOk);
// 着地期 dx/du=-stride(中心差分对照解析值)
let slopeOk=true;
for(const u of [.1,.3,duty-.05]){
  const h=1e-6;
  const dxd=(footCycle(u+h,duty,{stride,lift}).x-footCycle(u-h,duty,{stride,lift}).x)/(2*h);
  if(!near(dxd,-stride,1e-4))slopeOk=false; }
ok('stance slope = -stride (no slip)', slopeOk);
// 世界系:体速=stride·freq,足对地速度=体速度-stride·freq=0
const freq=gaitFrequency(1.6,stride),bodySpeed=stride*freq;
ok('stance world foot speed 0', near(bodySpeed-stride*freq,0));
ok('slipRatio planted 0, skating .1', slipRatio(bodySpeed,bodySpeed)===0
  &&near(slipRatio(bodySpeed*.9,bodySpeed),.1,1e-12));
// 边界连续(位置)与循环闭合
const e=1e-9;
const a=footCycle(duty-e,duty,{stride,lift}),b=footCycle(duty+e,duty,{stride,lift});
ok('footCycle boundary continuous', near(a.x,b.x,1e-7)&&a.y<1e-6&&b.y<1e-6);
const z=footCycle(1-e,duty,{stride,lift}),z0=footCycle(0,duty,{stride,lift});
ok('footCycle loop continuous', near(z.x,z0.x,1e-6)&&z.y<1e-6);
let yOk=true;
for(let u=duty;u<1;u+=.005){ const f=footCycle(u,duty,{stride,lift}); if(f.y<0||f.stance)yOk=false; }
ok('swing y>=0 mid lift', yOk&&footCycle((duty+1)/2,duty,{stride,lift}).y>lift*.9);
ok('stance excursion = stride*duty',
  near(footCycle(0,duty,{stride,lift}).x-footCycle(duty,duty,{stride,lift}).x,stride*duty,1e-9));
// 帧率无关:相位一次累计 vs 分两半,足端同位
const u1=walkPhase(1.3,stride),uSplit=(walkPhase(.7,stride)+walkPhase(.6,stride))%1;
ok('footCycle frame-rate independent', near(footCycle(u1,duty).x,footCycle(uSplit,duty).x,1e-12)
  &&near(footCycle(u1,duty).y,footCycle(uSplit,duty).y,1e-12));
ok('footCycle guard', throws(()=>footCycle(.5,0))&&throws(()=>footCycle(.5,1)));

// ---- 腿相位表:三角步态左右差 π ----
const g=LEG_PHASES.tripod;
ok('tripod 6 legs left-right pi', g.legs.length===6&&g.phase.length===6&&g.duty===.5
  &&[0,1,2].every(i=>Math.abs(Math.abs(g.phase[2*i]-g.phase[2*i+1])-.5)<1e-12));
ok('gait tables duty in (0,1) phase in [0,1)',
  Object.values(LEG_PHASES).every(t=>t.duty>0&&t.duty<1&&t.phase.every(p=>p>=0&&p<1)));
ok('biped walk/trot alternate', JSON.stringify(LEG_PHASES.walk.legs)==='["L","R"]'
  &&LEG_PHASES.walk.phase[1]-LEG_PHASES.walk.phase[0]===.5
  &&LEG_PHASES.trot.phase[1]-LEG_PHASES.trot.phase[0]===.5);

// ---- 二连杆 IK <-> FK 往返 ----
const hip=[0,0],l1=1.2,l2=1.1;
let ikRt=true;
for(const ft of [[1.5,.4],[.8,1.2],[-1.1,.6],[2,0],[.5,-1.4]])
  for(const bend of [1,-1]){
    const r=twoLinkIK(hip,ft,l1,l2,bend);
    if(!r.ok)continue;
    const f=fk2(r.a1,r.a2,l1,l2,hip);
    if(Math.hypot(f[0]-ft[0],f[1]-ft[1])>1e-9)ikRt=false; }
ok('IK<->FK round trip 1e-9', ikRt);
const far=twoLinkIK(hip,[3,0],1.2,1.1,1);
ok('IK unreachable ok:false straight', !far.ok
  &&near(Math.hypot(...fk2(far.a1,far.a2,l1,l2,hip)),l1+l2,1e-9));
const up1=twoLinkIK(hip,[2,0],l1,l2,1),dn1=twoLinkIK(hip,[2,0],l1,l2,-1);
const kneeUp=[l1*Math.cos(up1.a1),l1*Math.sin(up1.a1)];
const kneeDn=[l1*Math.cos(dn1.a1),l1*Math.sin(dn1.a1)];
ok('knee bend direction', kneeUp[1]>0&&kneeDn[1]<0);
ok('IK fold clamp ok:false', !twoLinkIK(hip,[0,.05],l1,l2,1).ok);
ok('IK deterministic', JSON.stringify(twoLinkIK(hip,[1.5,.4],l1,l2,1))
  ===JSON.stringify(twoLinkIK(hip,[1.5,.4],l1,l2,1)));
ok('IK guards', throws(()=>twoLinkIK(hip,[1,1],0,1,1))&&throws(()=>twoLinkIK(hip,[1,1],1,-1,1)));

// ---- 相位钟与包络 ----
ok('phaseClock clamp', phaseClock(-1,0,2)===0&&phaseClock(1,0,2)===.5&&phaseClock(5,0,2)===1);
ok('phaseClock guard', throws(()=>phaseClock(0,0,0)));
ok('bell ends zero peak one', bellEnv(0)===0&&near(bellEnv(1),0,1e-30)&&bellEnv(.5)===1&&bellEnv(.25)>bellEnv(.1));
ok('attack rise peak fall', attackEnv(0,{attack:.3})===0&&attackEnv(.15,{attack:.3})>0
  &&attackEnv(.3,{attack:.3})===1&&attackEnv(1,{attack:.3})===0);
let amx=0;
for(let u=0;u<=1.001;u+=.01)amx=Math.max(amx,attackEnv(u,{attack:.3}));
ok('attack bounded <=1', amx<=1);
ok('attackEnv full-attack smooth', near(attackEnv(.5,{attack:1}),.5));
// 回归:attack<1 循环拼接 C1 连续——两端值 0 且斜率同趋 0(旧线性衰减 u=1- 斜率 -1.43 折角)
{
  const e=1e-6,s0=(attackEnv(e,{attack:.3})-attackEnv(0,{attack:.3}))/e;
  const s1=(attackEnv(1,{attack:.3})-attackEnv(1-e,{attack:.3}))/e;
  ok('attackEnv loop wrap C1', attackEnv(0,{attack:.3})===attackEnv(1,{attack:.3})
    &&Math.abs(s0)<1e-3&&Math.abs(s1)<1e-3);
}

// ---- 刚性摆/步幅实测/人群 ----
let rmx=0;
for(let t=0;t<10;t+=.001)rmx=Math.max(rmx,Math.abs(rigidSwing(t,{amp:.4,freq:1.3})));
ok('rigidSwing bounded periodic', rmx<=.4
  &&near(rigidSwing(0,{amp:.4,freq:1.3,phase:.7}),rigidSwing(0+1/1.3,{amp:.4,freq:1.3,phase:.7}),1e-9));
const v=.9,T=stride/v,dt=T/40,pos=[];
for(let k=0;k<=40;k++)pos.push([v*k*dt,0]);
ok('strideFromDisplacement uniform = stride', near(strideFromDisplacement(pos,dt,1),stride,1e-9));
ok('stride cycles divide', near(strideFromDisplacement(pos,dt,2),stride/2,1e-9));
ok('stride guards', throws(()=>strideFromDisplacement([[0,0]],1,1))
  &&throws(()=>strideFromDisplacement(pos,0,1)));
const cp1=crowdPhases(20,5),cp2=crowdPhases(20,5),cp3=crowdPhases(20,6);
ok('crowd deterministic', JSON.stringify(cp1)===JSON.stringify(cp2)
  &&JSON.stringify(cp1)!==JSON.stringify(cp3));
ok('crowd phase range + speed spread', cp1.phase.every(p=>p>=0&&p<1)
  &&cp1.speed.some(sv=>sv!==1)&&cp1.speed.every(sv=>sv>.8&&sv<1.2));
ok('crowd guard', throws(()=>crowdPhases(0,1)));


// ---- 第1轮B组回归 ----
ok('guard non-finite phase/foot',throws(()=>gaitFrequency(NaN,1))
  &&throws(()=>walkPhase(Infinity,1))&&throws(()=>footCycle(NaN,.5))
  &&throws(()=>footCycle(.75,.5,{lift:-1}))&&throws(()=>phaseClock(NaN,0,1))
  &&throws(()=>bellEnv(NaN))&&throws(()=>attackEnv(.5,{attack:NaN}))
  &&throws(()=>rigidSwing(NaN))&&throws(()=>slipRatio(NaN,1)));
// bend 非 ±1 旧版 ok:true 但 FK 不落 foot(假成立),现抛错;±1 的 FK 往返仍精确
ok('IK bend guard + FK exact',throws(()=>twoLinkIK([0,0],[1,0],1,1,0))
  &&throws(()=>twoLinkIK([0,0],[1,0],1,1,2))
  &&throws(()=>twoLinkIK([0,0],[NaN,0],1,1))
  &&[1,-1].every(b=>{const r=twoLinkIK([0,0],[1,.5],1,1,b);
    const f=fk2(r.a1,r.a2,1,1);return r.ok&&near(f[0],1,1e-9)&&near(f[1],.5,1e-9);}));
ok('stride/crowd guards',throws(()=>strideFromDisplacement([[0],[NaN]],1))
  &&throws(()=>strideFromDisplacement([[0,0],[1]],1))
  &&throws(()=>strideFromDisplacement([[0],[1]],1,Infinity))
  &&throws(()=>crowdPhases(2.5,1))&&throws(()=>crowdPhases(3,1,{spread:NaN})));
// 确定性:同输入逐位同输出(足端/包络)
ok('deterministic foot/env',JSON.stringify(footCycle(.37,.6,{stride:2,lift:.2}))
  ===JSON.stringify(footCycle(.37,.6,{stride:2,lift:.2}))
  &&attackEnv(.37)===attackEnv(.37)&&bellEnv(.37)===bellEnv(.37));

// 回归(2026-12-19 第2轮D组 §15.1):命名空间别名键 leg.* 与裸键同对象,旧键兼容
ok('leg.* alias keys same object',
  LEG_PHASES['leg.walk']===LEG_PHASES.walk&&LEG_PHASES['leg.trot']===LEG_PHASES.trot
  &&LEG_PHASES['leg.tripod']===LEG_PHASES.tripod
  &&LEG_PHASES['leg.walk'].duty===.62&&LEG_PHASES['leg.trot'].duty===.4);

// ---- 第8轮量级守卫:twoLinkIK 缩放求解 ----
// 旧版 l=1e160 时 d²/l² 溢出,a1/a2 全 NaN 却 ok:true;现按 max(l1,l2,reach)
// 缩放,角度与单位尺度同构(FK 在单位尺度落 foot)。hip/foot 异号极值
// 间距本身溢出则抛错。
{const big=twoLinkIK([0,0],[1e160,0],1e160,1e160,1);
 const unit=twoLinkIK([0,0],[1,0],1,1,1);
 const f=fk2(big.a1,big.a2,1,1);
 ok('R8 IK huge l scaled finite + ok',
   big.ok&&Number.isFinite(big.a1)&&Number.isFinite(big.a2)
   &&near(big.a1,unit.a1,1e-12)&&near(big.a2,unit.a2,1e-12)
   &&near(f[0],1,1e-9)&&near(f[1],0,1e-9));
 const huge=twoLinkIK([0,0],[1,0],1e308,1e308,-1);
 ok('R8 IK l sum overflow finite angles',
   Number.isFinite(huge.a1)&&Number.isFinite(huge.a2)&&huge.ok);
 ok('R8 IK hip/foot span overflow throws',
   throws(()=>twoLinkIK([-1e308,0],[1e308,0],1,1)));}

// ---- C线(2026-12-19 时序回放)回归 ----
// IK 尺度:微尺度可达/不可达 ok 判定与常尺度同口径(旧版 1e-12 不可达 ok:true)
{ let scaleOk=true;
  for(const s of [1,1e-6,1e-9,1e-12,1e6]){
    if(twoLinkIK([0,0],[3*s,0],s,s,1).ok)scaleOk=false;      // reach=3s>2s
    if(!twoLinkIK([0,0],[0.1*s,0],s,s,1).ok)scaleOk=false;   // 近折叠可达
    if(!twoLinkIK([0,0],[0,0],s,s,1).ok)scaleOk=false;       // 全折叠可达
    const r=twoLinkIK([0,0],[1.2*s,0.5*s],s,s,-1),f=fk2(r.a1,r.a2,s,s);
    if(!r.ok||Math.hypot(f[0]-1.2*s,f[1]-0.5*s)>1e-9*s)scaleOk=false; }
  ok('C IK ok scale-invariant',scaleOk);
  ok('C crowdPhases float seed throws',throws(()=>crowdPhases(3,1.5))); }

// ---- C线变异补测:G-M9 rigidSwing 相位符号 ----
ok('C rigidSwing phase sign',
  Math.abs(rigidSwing(0,{amp:.5,freq:1,phase:Math.PI/2})-.5)<1e-12
  &&Math.abs(rigidSwing(0,{amp:.5,freq:1,phase:-Math.PI/2})+.5)<1e-12);

console.log(`leg-locomotion: ${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
