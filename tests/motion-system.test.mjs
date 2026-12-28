// motion-system 纯函数核单测: node tests/motion-system.test.mjs
import { loopPhase, quantizeCycles, loopSin, periodicNoise1, periodicFbm1,
  EASING, ease, cubicBezier, damp, springStep, springAudit, pressScale,
  createMotionSampler,
  sway, instancePhase, instanceFreq, windField, windBend, flexBend,
  particleWindVelocity, gustModulation, parallaxFactor, parallaxOffset, coc01,
  cameraDrift, handheldShake, cameraPathAt, pathArcLengths,
  rippleAmplitude, rippleRadius, rippleField,
  meanAbsDiff, frameSequenceStats, flickerIndex, motionSmoothness,
  seamVelocityJump } from '../adapters/threejs/systems/motion-system.js';
import { makeStudy, study } from '../examples/field-study/model.js';
let pass=0,fail=0; const ok=(n,c)=>{c?pass++:(fail++,console.log('FAIL',n));};
const near=(a,b,e=1e-9)=>Math.abs(a-b)<e;

// 循环相位与整数周期量化
ok('phase wrap', near(loopPhase(8,8),0)&&near(loopPhase(-2,8),.75)&&near(loopPhase(10,8),.25));
const q=quantizeCycles(.6,8); ok('quantize', q.cycles===5&&near(q.freq,.625));
ok('loopSin periodic', near(loopSin(1.3,8,3,.5),loopSin(1.3+8,8,3,.5),1e-12));
ok('loopSin seam velocity', near(
  (loopSin(8-1e-6,8,2)-loopSin(8-2e-6,8,2)),
  (loopSin(1e-6,8,2)-loopSin(0,8,2)),1e-9));
let threw=false; try{loopPhase(1,0);}catch{threw=true;} ok('phase T guard',threw);

// 周期噪声逐位周期 + 值域
ok('noise periodic exact', periodicNoise1(3.37,8,5)===periodicNoise1(3.37+8,8,5));
ok('fbm periodic exact', periodicFbm1(1.73,4,9,3)===periodicFbm1(1.73+4,4,9,3));
let inRange=true; for(let x=0;x<20;x+=.13){const v=periodicFbm1(x,4,2,4); if(v<0||v>=1)inRange=false;}
ok('fbm range',inRange);
ok('noise seed differs', periodicNoise1(2.5,8,1)!==periodicNoise1(2.5,8,2));

// 缓动端点/单调/过冲界 + bezier
for(const n of Object.keys(EASING)){
  if(n==='anticipate')continue;
  ok(`ease ${n} ends`, near(ease(n,0),0,1e-9)&&near(ease(n,1),1,1e-9)); }
ok('anticipate dips then lands', ease('anticipate',.15)<0&&near(ease('anticipate',1),1,1e-9));
ok('easeOutBack overshoot bounded', ease('easeOutBack',.7)>1&&ease('easeOutBack',.7)<1.12);
const bz=cubicBezier(.16,1,.3,1);
ok('bezier ends', near(bz(0),0)&&near(bz(1),1));
ok('bezier ease-out shape', bz(.5)>.8&&bz(.5)<1);
const bzLin=cubicBezier(0,0,1,1); ok('bezier linear', near(bzLin(.37),.37,1e-5));

// damp 帧率无关:一步 vs 多步同终点
ok('damp framerate indep', near(damp(0,1,5,1/30),
  damp(damp(0,1,5,1/60),1,5,1/60),1e-12));

// 弹簧:欠阻尼过冲/临界无过冲/帧率三档轨迹近一致/不爆
const under=springAudit({omega:16,zeta:.35});
ok('spring under overshoots', under.overshoot>.1&&under.overshoot<.45);
ok('spring settles', under.settle<2&&near(under.final,1,.01));
const crit=springAudit({omega:8,zeta:1});
ok('spring critical no overshoot', crit.overshoot<.005);
const run=fps=>{let s={x:0,v:0};for(let k=0;k<fps;k++)s=springStep(s,1,{omega:14,zeta:.5},1/fps);return s.x;};
ok('spring framerate indep', Math.abs(run(30)-run(120))<.01&&Math.abs(run(60)-run(120))<.005);
let s={x:0,v:0}; for(let k=0;k<60;k++)s=springStep(s,1,{omega:60,zeta:.4},1/30);
ok('spring stiff stable', Number.isFinite(s.x)&&Math.abs(s.x-1)<.05);

// 按压回弹:按下凹陷/回弹过冲/衰减归一
ok('press dip', near(pressScale(0,{amount:.06}),.94));
ok('press recovers', Math.abs(pressScale(1.5,{amount:.06})-1)<.005);
let pmax=0; for(let a=0;a<1;a+=.01)pmax=Math.max(pmax,pressScale(a,{amount:.06}));
ok('press rebound bounded', pmax>1&&pmax<1.04);

// 自然运动:循环摆动周期/去同步/频率微扰有界
ok('sway loop periodic', near(sway(2.1,{freq:.6,loopT:8}),sway(10.1,{freq:.6,loopT:8}),1e-12));
const phases=new Set(); for(let i=0;i<50;i++)phases.add(instancePhase(7,i).toFixed(6));
ok('instance phases desync', phases.size===50);
let fOk=true; for(let i=0;i<200;i++){const f=instanceFreq(3,i,1,.15); if(f<.85||f>1.15)fOk=false;}
ok('instance freq bounded',fOk);

ok('flexBend signed load, clamped span', flexBend(-1,2)===0&&flexBend(.5,-2,2)===-.25&&flexBend(2,2,2)===1);
ok('windBend preserves gust square and stiffness floor', near(windBend(.5,-.4,0),.8));
// 风场:循环周期/阵风值域/弯曲根零尖满/粒子耦合龄包络/调制封顶
const w1=windField(3,-2,1.7,{loopT:8}), w2=windField(3,-2,9.7,{loopT:8});
ok('wind loop periodic', near(w1.x,w2.x,1e-12)&&near(w1.gust,w2.gust,1e-12));
let gOk=true; for(let t=0;t<8;t+=.31)for(let x=-20;x<20;x+=3.7){
  const g=windField(x,x*.4,t,{loopT:8}).gust; if(g<0||g>=1)gOk=false; }
ok('gust range',gOk);
ok('windBend root zero tip max', windBend(0,1)===0&&near(windBend(1,1),1)&&windBend(.5,1)<windBend(1,1));
const pv=particleWindVelocity([0,-1,0],{x:4,z:2},{coupling:.8,age01:.5});
ok('particle wind coupling', near(pv[0],3.2)&&near(pv[1],-1));
const pv0=particleWindVelocity([0,-1,0],{x:4,z:2},{coupling:.8,age01:0});
ok('particle wind birth zero', near(pv0[0],0));
ok('gust modulation bounded', gustModulation(1,.18)<=1.18&&gustModulation(0,.18)>=.82
  &&gustModulation(1,9)<=1.35);

// 视差:焦点零/近层大/远层封顶反向/CoC
ok('parallax focus zero', near(parallaxFactor(10,10),0));
ok('parallax near bigger', parallaxFactor(5,10)>parallaxFactor(8,10));
ok('parallax far capped', near(parallaxFactor(1000,10),-.99,.02));
ok('parallax offset sign', parallaxOffset([.5,0],5,10,{amp:16}).x<0
  &&parallaxOffset([.5,0],40,10,{amp:16}).x>0);
ok('coc focus sharp far blur', coc01(10,10,4)===0&&coc01(20,10,4)===1&&coc01(16,10,4)===.5);

// 镜头:漂移周期+速度连续/手持周期有界/路径端点+弧长
const d1=cameraDrift(1.3,8),d2=cameraDrift(9.3,8);
ok('drift periodic', near(d1.x,d2.x,1e-12)&&near(d1.angle,d2.angle,1e-12));
const hs=handheldShake(2.2,8),hs2=handheldShake(10.2,8);
ok('shake periodic bounded', near(hs.yaw,hs2.yaw,1e-12)&&Math.abs(hs.yaw)<=.003);
const keys=[{t:0,pos:[0,0,10],look:[0,0,0],fov:50},{t:4,pos:[6,2,6],look:[0,1,0],fov:42},
  {t:8,pos:[0,0,10],look:[0,0,0],fov:50}];
ok('path endpoints', near(cameraPathAt(keys,0).pos[2],10)&&near(cameraPathAt(keys,8).pos[2],10));
ok('path fov interp', cameraPathAt(keys,4).fov===42);
ok('path loop wrap', near(cameraPathAt(keys,9,{loop:true,loopT:8}).pos[0],
  cameraPathAt(keys,1,{loop:true,loopT:8}).pos[0],1e-9));
const arc=pathArcLengths(keys); ok('path arc length', arc.total>12&&arc.total<30);

// 触摸涟漪:波前峰值/衰减/半径/叠加
ok('ripple front peak', rippleAmplitude(1,.8,{speed:.8})>rippleAmplitude(1,0,{speed:.8})
  &&rippleAmplitude(1,.8,{speed:.8})>rippleAmplitude(1,2,{speed:.8}));
ok('ripple decays', rippleAmplitude(2,1.6,{speed:.8})<rippleAmplitude(.5,.4,{speed:.8}));
ok('ripple radius', near(rippleRadius(1.5,.8),1.2)&&rippleRadius(-1)===0);
ok('ripple field sum', rippleField([{t:0,x:0,z:0},{t:0,x:0,z:0}],.8,0,1)
  >rippleField([{t:0,x:0,z:0}],.8,0,1));

// 帧序列指标:已知真值
ok('meanAbsDiff', near(meanAbsDiff([0,1],[.5,.5]),.5));
// 构造无缝序列:亮度正弦周期,末帧=首帧的下一循环帧
const mk=k=>{const v=.5+.4*Math.sin(k/24*Math.PI*2);return[v,v,v];};
const seamless=Array.from({length:25},(_,k)=>mk(k));
const st=frameSequenceStats(seamless,{seamPair:[23,24]});
ok('seamless ratio ~1', st.seamRatio>0.5&&st.seamRatio<1.6);
// 负对照:接缝跳变序列必须大比值
const jump=[...Array.from({length:24},(_,k)=>mk(k)),[.05,.05,.05]];
const stJ=frameSequenceStats(jump,{seamPair:[23,24]});
ok('jump seam FAILs', stJ.seamRatio>3);
const fl=flickerIndex([.5,.5,.5,.5]); ok('flicker static zero', fl.cv===0&&fl.highFreq===0);
const fl2=flickerIndex([.4,.6,.4,.6,.4,.6]);
ok('flicker alternating high', fl2.highFreq>.3);
const line=Array.from({length:9},(_,k)=>[k,0]);
ok('smoothness straight zero', motionSmoothness(line).jerkRatio===0);
const circ=Array.from({length:25},(_,k)=>[Math.cos(k/24*Math.PI*2),Math.sin(k/24*Math.PI*2)]);
const sm=motionSmoothness(circ);
ok('smoothness circle ~2pi/N', Math.abs(sm.jerkRatio-2*Math.PI/24)<.02);
ok('seam velocity jump', seamVelocityJump([1,0],[1,0],2)===0
  &&near(seamVelocityJump([1,0],[-1,0],2),1));

// ---- hash1 分布锁(2026-12-17):有符号 >> 清最高位使输出恒 <0.5,
// 逐实例相位只占半圈 [0,π)、频率微扰恒 ≤ 基频、gust 均值 0.26。
// 修复(>>>+Math.imul)后同种子相位/噪声形态会变。
{
  let sum = 0, gtPi = 0, mn = 9, mx = -9; const N = 4096;
  for (let i = 0; i < N; i++) {
    const p = instancePhase(7, i);
    sum += p; gtPi += p > Math.PI; mn = Math.min(mn, p); mx = Math.max(mx, p);
  }
  ok('instancePhase mean ~pi (full circle)', Math.abs(sum / N - Math.PI) < .15);
  ok('instancePhase range [0,2pi)', mn >= 0 && mx < 2 * Math.PI && mx > 6);
  ok('instancePhase upper half populated', gtPi / N > .42 && gtPi / N < .58);
  ok('instancePhase deterministic', instancePhase(7, 42) === instancePhase(7, 42));
  let fsum = 0, fmn = 9, fmx = -9;
  for (let i = 0; i < N; i++) {
    const f = instanceFreq(7, i, 1, .15);
    fsum += f; fmn = Math.min(fmn, f); fmx = Math.max(fmx, f);
  }
  ok('instanceFreq mean ~base both sides', Math.abs(fsum / N - 1) < .02
    && fmn < .9 && fmx > 1.1);
  // 整数格点 periodicNoise1 = hash1 本体
  let hsum = 0, hgt = 0, hmn = 1, hmx = 0;
  for (let i = 0; i < N; i++) {
    const v = periodicNoise1(i, 8192, 5);
    hsum += v; hgt += v > .5; hmn = Math.min(hmn, v); hmx = Math.max(hmx, v);
  }
  ok('hash1 mean ~0.5', Math.abs(hsum / N - .5) < .03);
  ok('hash1 range [0,1) upper half', hmn >= 0 && hmx < 1 && hmx > .95
    && hgt / N > .42 && hgt / N < .58);
  let gsum = 0;
  for (let i = 0; i < 1024; i++) gsum += periodicFbm1(i * .37, 4, 9, 3);
  ok('periodicFbm mean ~0.5', Math.abs(gsum / 1024 - .5) < .05);
}

{
  const sample = createMotionSampler([{ id:'spin', damping:.4 },
    { id:'stem', mass:.2, stiffness:3, min:-.1, max:.1 }],
    t => ({ spin:Math.sin(t), stem:t<1 ? 5 : -5 }));
  const first = sample(1);
  ok('hard stop removes outward velocity', first.channels.stem.position===.1 && first.channels.stem.velocity===0);
  const final = JSON.stringify(sample(2));
  ok('reversed load releases stop', sample(2).channels.stem.position===-.1);
  for (const fps of [30, 60, 144]) {
    for (let j=0; j<=2*fps; j++) sample(j/fps);
    ok('replay at '+fps, JSON.stringify(sample(2))===final);
  }
  let rejected=false;
  try { createMotionSampler([{id:'a'}],()=>({}))(1); } catch { rejected=true; }
  ok('missing channel load fails visibly', rejected);
}

{
  const scene=makeStudy(), start=scene.at(0), moved=scene.at(2);
  ok('all planned items placed',scene.diagnostics.every(d=>d.shortfall===0)
    && scene.items.length===120);
  const rocks=scene.items.filter(p=>p.response).sort((a,b)=>a.wetness-b.wetness);
  ok('wet stone responds to local field',rocks[0].response.roughness>rocks.at(-1).response.roughness);
  ok('same flow moves rotor and reeds',moved.channels.reed.position>0 &&
    moved.channels.wheel.position<0 && moved.plan.nodes[3].frame.origin[0]!==start.plan.nodes[3].frame.origin[0]);
  ok('rotor stays seated',moved.audit.ok && moved.plan.updated.length===study.blades+1 &&
    moved.plan.nodes[0]===start.plan.nodes[0]);
  scene.at(3);
  ok('seek restores blade poses',JSON.stringify(scene.at(2).plan)===JSON.stringify(moved.plan));
  let rejected=false;
  try { makeStudy({...study,blades:study.budget.tertiary}); } catch(e) { rejected=e instanceof RangeError; }
  ok('wheel also consumes tertiary budget',rejected);
}

console.log(`motion-system: ${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
