// vitrine提炼核单测: portal-render/planar-reflection/slope-moments/comparison-gate/flight-dynamics
import * as P from '../adapters/threejs/detail/portal-render.js';
import * as R from '../adapters/threejs/detail/planar-reflection.js';
import * as S from '../adapters/threejs/detail/slope-moments.js';
import * as C from '../adapters/threejs/detail/comparison-gate.js';
import * as F from '../adapters/threejs/detail/flight-dynamics.js';
let pass=0,fail=0;const ok=(n,c)=>{c?pass++:(fail++,console.log('FAIL',n));};
const near=(n,a,b,e=1e-6)=>ok(n,Math.abs(a-b)<=e);
// portal: entry at origin facing +z, exit rotated 90deg about Y at x=10
{const entry=P.mat4Identity();
 const exit=P.mat4FromBasisPos([0,0,-1],[0,1,0],[1,0,0],[10,0,0]);
 const cam=P.mat4FromBasisPos([1,0,0],[0,1,0],[0,0,1],[0,0,5]);
 const vc=P.virtualCameraMatrix(entry,exit,cam);
 const p=P.transformPoint(vc,[0,0,0]);
 near('虚拟相机位置映射',p[0],15,1e-9);near('虚拟相机z',p[2],0,1e-9);
 const inv=P.mat4Mul(entry,P.mat4RigidInverse(entry));
 ok('刚体逆恒等',inv.every((v,i)=>Math.abs(v-P.mat4Identity()[i])<1e-9));
 ok('双面剔除前',P.portalFacesToRender(2).join()==='front');
 ok('双面剔除带内双渲',P.portalFacesToRender(0.1).length===2);
 const proj=P.perspective(1.1,1.6,0.1,100);
 const obl=P.obliqueProjection(proj,[0,0,-1,-0.1]); // 原近平面
 near('斜切代回近平面复现',obl[10],proj[10],0.02);
 const cross=P.crossingTransform(entry,exit,{pos:[0,0,0.1],vel:[0,0,-2],fwd:[0,0,-1]});
 near('穿越位置',cross.pos[0],10.1,1e-9);near('穿越速度转向',cross.vel[0],-2,1e-9);
 ok('穿越迟滞触发',P.shouldCross(0.1,-0.1)&&!P.shouldCross(0.01,-0.01));
 ok('预算深度截断',!P.portalBudget({screenFraction:0.5,depth:3}).render);
 ok('预算长边钳制',P.portalBudget({screenFraction:1}).longEdge<=1280);}
// planar reflection
{const plane={n:[0,1,0],d:0};
 const rp=R.reflectPoint([1,2,3],plane);ok('反射点',rp.join()==='1,-2,3');
 const m=R.reflectionMatrix(plane);
 near('反射矩阵作用',m[5],-1);
 ok('湿润mip单调',R.wetnessMip(0)>R.wetnessMip(0.5)&&R.wetnessMip(0.5)>R.wetnessMip(1));
 near('积水mip清',R.wetnessMip(1),0);
 ok('fresnel掠射强',R.fresnelSchlick(0)>R.fresnelSchlick(1));
 ok('图层契约过',R.checkLayerContract([{id:'a',kind:'real',main:true,reflection:false},{id:'b',kind:'proxy',main:false,reflection:true}]).ok);
 ok('图层契约抓违反',!R.checkLayerContract([{id:'a',kind:'real',main:true,reflection:true}]).ok);
 const t=R.reflectionTarget({width:1920,height:1080});ok('RT预算',t.width<=2048&&t.mipLevels>5);}
// slope moments: +-0.2 equal weight variance 0.04; half relief -> 0.01
{const m=S.slopeMoments([[0.2,0],[-0.2,0]]);
 near('斜率方差0.04',S.slopeVariance(m).vx,0.04,1e-12);
 const m2=S.slopeMoments([[0.1,0],[-0.1,0]]);
 near('relief减半方差0.01',S.slopeVariance(m2).vx,0.01,1e-12);
 const merged=S.mergeMoments(S.slopeMoments([[0.2,0]]),S.slopeMoments([[-0.2,0]]));
 near('mip合并保方差',S.slopeVariance(merged).vx,0.04,1e-12);
 ok('rEff随方差增',S.effectiveRoughness(0.2,0.04)>0.2);
 near('rEff零方差恒等',S.effectiveRoughness(0.35,0),0.35,1e-12);
 const n=S.bumpNormal(0.4,0.2,1),e=S.linearHeightNormal(0.4,0.2);
 ok('bump解析check',n.every((v,i)=>Math.abs(v-e[i])<1e-12));}
// comparison gate
{const W=4,a=new Uint8Array(W*W*3).fill(100),b=new Uint8Array(W*W*3).fill(120),rep=new Uint8Array(W*W*3).fill(100);
 const mt=C.regionMetrics(a,b,rep,W);
 near('change量测',mt.changeRGB,20);near('drift零',mt.driftRGB,0);
 ok('判读MEASURED',C.comparisonVerdict({target:mt}).verdict==='MEASURED');
 const rep2=new Uint8Array(W*W*3).fill(118);
 const mt2=C.regionMetrics(a,b,rep2,W);
 ok('drift同量级INCONCLUSIVE',C.comparisonVerdict({target:mt2}).verdict==='INCONCLUSIVE');
 ok('control变化未隔离',C.comparisonVerdict({target:mt,control:{changeRGB:5}}).verdict==='NOT_ISOLATED');
 const pulse=C.pulseAnalysis([0,0,0.3,0.8,0.4,0.02,0],{baseline:0});
 ok('pulse onset/peak/recovery',pulse.onset===2&&pulse.peakStep===3&&pulse.recovered);
 ok('观察契约完整',C.validateObservationContract({claim:'x',evidenceType:'photo',evidenceLimit:'single light',matched:['camera'],targetRegion:'r',controlRegion:'c',heldOut:'view B',rejectCriterion:'drift',costCondition:'equal-cost'}).ok);
 ok('观察契约缺字段',!C.validateObservationContract({claim:'x'}).ok);
 // 量测入参守卫(旧版长度不等越界读使 drift=NaN,比较恒假静默判 MEASURED)
 {const short=new Uint8Array(10);let threw=false;
  try{C.regionMetrics(a,b,short,W);}catch{threw=true;}
  ok('量测长度不等抛错',threw);
  threw=false;try{C.regionMetrics(a,b,rep,W,{x:3,y:3,w:4,h:4});}catch{threw=true;}
  for (const region of [{ x: W, y: 0, w: 1, h: 1 }, { x: 0.25, y: 0, w: 1, h: 1 }]) {
    let rejected = false;
    try { C.regionMetrics(a, b, rep, W, region); } catch { rejected = true; }
    ok('非法区域在读像素前被拒绝', rejected);
  }
  ok('量测区域越界抛错',threw);
  near('整图区域显式=默认',C.regionMetrics(a,b,rep,W,{x:0,y:0,w:W,h:W}).changeRGB,mt.changeRGB,1e-12);
  ok('非有限指标判INCONCLUSIVE',C.comparisonVerdict({target:{changeRGB:5,driftRGB:NaN}}).verdict==='INCONCLUSIVE'
   &&C.comparisonVerdict({target:mt,control:{changeRGB:Infinity}}).verdict==='INCONCLUSIVE'
   &&C.comparisonVerdict({target:null}).verdict==='INCONCLUSIVE');}}
// flight
{near('协调转弯率',F.coordinatedTurnRate(Math.atan(0.5),50),9.80665*0.5/50,1e-9);
 near('载荷因子60度',F.loadFactor(Math.PI/3),2,1e-9);
 ok('失速上抬',F.stallSpeed(0.6,20)>20);
 let st={bank:0,rollRate:0};for(let i=0;i<240;i++)st=F.rollStep(st,1,1/120);
 ok('滚转收敛目标坡度',Math.abs(st.bank-1.0)<0.05);
 ok('短按authority低',F.authorityRamp(0.05)<F.authorityRamp(0.45));
 ok('襟翼包线钳速',!F.flapEnvelope(3,60).ok&&F.flapEnvelope(3,30).ok);
 ok('自动驾驶限幅',Math.abs(F.autopilotBank(3))<=0.45);}
console.log(`vitrine-kernels: ${pass} pass, ${fail} fail`);
if(fail)process.exit(1);
