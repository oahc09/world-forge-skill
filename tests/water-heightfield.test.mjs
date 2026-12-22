import{test}from'node:test';import assert from'node:assert/strict';
import{createHeightfield,stepWave,addDrop,displaceObstacle,normalsFromHeight,
 refractVec,criticalAngle,projectToFloor,causticAreaRatio,causticBrightness,
 cflNumber,heightfieldVerdict,waveEnergy,heightfieldStats}from'../adapters/threejs/detail/water-heightfield.js';
const energy=s=>[...s.h].reduce((a,x)=>a+x*x,0)+[...s.v].reduce((a,x)=>a+x*x,0);
test('flat stays flat',()=>{const s=createHeightfield(16,0.05);
 for(let i=0;i<50;i++)stepWave(s);assert.equal(energy(s),0);});
test('drop spreads: ring radius grows, center settles',()=>{const s=createHeightfield(64,0.05);
 addDrop(s,32,32,{radius:0.1,amp:0.5});
 const peakR=()=>{let best=0,br=0;for(let x=33;x<64;x++){const a=Math.abs(s.h[32*64+x]);
  if(a>best){best=a;br=x-32;}}return br;};
 for(let i=0;i<30;i++)stepWave(s,{c:1.2,dt:1/120,damping:0});
 const r1=peakR();for(let i=0;i<60;i++)stepWave(s,{c:1.2,dt:1/120,damping:0});
 assert.ok(peakR()>r1,`ring ${r1}->${peakR()}`);});
test('damping decays energy, no damping bounded',()=>{const mk=d=>{const s=createHeightfield(32,0.05);
 addDrop(s,16,16,{amp:0.5});const e0=energy(s);
 for(let i=0;i<240;i++)stepWave(s,{damping:d});return energy(s)/e0;};
 assert.ok(mk(0.8)<0.6);assert.ok(mk(0)<2);});
test('CFL violation throws, verdict flags',()=>{const s=createHeightfield(8,0.01);
 assert.throws(()=>stepWave(s,{c:5,dt:1/60}));
 assert.ok(cflNumber(1.2,1/120,0.05)<0.7071);
 assert.equal(heightfieldVerdict({c:1.2,dt:1/120,cell:0.05,boundary:'neumann-reflect',
  damping:0.35,dispersion:'constant-c declared'}).verdict,'PASS');
 assert.equal(heightfieldVerdict({}).verdict,'FAIL');});
test('edge drop no NaN (Neumann)',()=>{const s=createHeightfield(16,0.05);
 addDrop(s,0,0,{amp:0.5});for(let i=0;i<100;i++)stepWave(s);
 assert.ok([...s.h].every(Number.isFinite));});
test('obstacle displacement volume accounting',()=>{const s=createHeightfield(10,0.1);
 s.h.fill(0.02);const under=new Array(100).fill(null);
 for(let z=4;z<6;z++)for(let x=4;x<6;x++)under[z*10+x]=0;
 const{displacedVolume}=displaceObstacle(s,under);
 assert.ok(Math.abs(displacedVolume-4*0.01*0.02)<1e-9);
 assert.equal(s.h[4*10+4],0);});
test('normals: flat up, slope sign',()=>{const s=createHeightfield(8,0.1);
 let n=normalsFromHeight(s);assert.ok(Math.abs(n[1]-1)<1e-6);
 for(let z=0;z<8;z++)for(let x=0;x<8;x++)s.h[z*8+x]=x*0.01; // 向 +x 升高
 n=normalsFromHeight(s);assert.ok(n[(4*8+4)*3]<0);});
test('refract: normal incidence straight, TIR beyond critical',()=>{
 const r=refractVec([0,-1,0],[0,1,0],1/1.333);
 assert.ok(Math.abs(r[1]+1)<1e-9);
 const crit=criticalAngle(1.333,1);assert.ok(Math.abs(crit-0.852)<0.01); // ≈48.8°
 const steep=[Math.sin(1.2),-Math.cos(1.2),0]; // 水下 68° 入射
 assert.equal(refractVec(steep,[0,1,0],1.333),null);});
test('caustic area ratio: flat=1 focus>1 degenerate null',()=>{
 assert.equal(causticAreaRatio(2,2),1);assert.equal(causticAreaRatio(2,0.5),4);
 assert.equal(causticAreaRatio(2,0),null);
 assert.equal(causticBrightness(100),4);assert.equal(causticBrightness(null),null);});
test('project to floor analytic',()=>{assert.deepEqual(
 projectToFloor([0,0,0],[0,-1,0],-1),[0,-1,0]);
 assert.equal(projectToFloor([0,0,0],[1,0,0],-1),null);});
// --- 2026-12-22 深挖:能量守恒/CFL边界/边界三态/净动量/边缘法线 ---
test('proper energy bounded no drift, damping decays',()=>{
 const run=damp=>{const s=createHeightfield(64,0.05);addDrop(s,32,32,{radius:0.1,amp:0.5});
  let e0=null,emin=1e9,emax=0;
  for(let i=0;i<=600;i++){const e=waveEnergy(s,1.2);
   if(i===10)e0=e;if(i>10){emin=Math.min(emin,e);emax=Math.max(emax,e);}
   stepWave(s,{c:1.2,dt:0.5*0.05/1.2,damping:damp});}
  return{emin:emin/e0,emax:emax/e0,end:waveEnergy(s,1.2)/e0};};
 const free=run(0);assert.ok(free.emax<1.1&&free.emin>0.9,`osc ${free.emin}-${free.emax}`);
 assert.ok(Math.abs(free.end-1)<0.1,'no secular drift');
 assert.ok(run(0.35).end<0.05);});
test('invalid params throw not silent NaN',()=>{
 const s=createHeightfield(8,0.05);
 for(const a of[{c:NaN},{c:0},{c:-1},{dt:0},{dt:-1/120},{damping:-2},{boundary:'banana'}])
  assert.throws(()=>stepWave(s,a),JSON.stringify(a));
 assert.throws(()=>createHeightfield(0,0.05));assert.throws(()=>createHeightfield(2.5,0.05));
 assert.throws(()=>createHeightfield(8,0));assert.throws(()=>addDrop(s,4,4,{amp:NaN}));
 assert.throws(()=>addDrop(s,4,4,{radius:-1}));});
test('zero-mean drop: no mean waterline drift',()=>{
 const s=createHeightfield(32,0.05);const r=addDrop(s,16,16,{amp:0.5});
 assert.ok(Math.abs(r.net)<1e-6&&r.injected>0);
 for(let i=0;i<500;i++)stepWave(s,{damping:0});
 assert.ok(Math.abs(heightfieldStats(s).meanH)<1e-4,`meanH ${heightfieldStats(s).meanH}`);
 const s2=createHeightfield(32,0.05);addDrop(s2,16,16,{amp:0.5,zeroMean:false});
 for(let i=0;i<500;i++)stepWave(s2,{damping:0});
 assert.ok(heightfieldStats(s2).meanH>0.02,'net injection drifts (negative control)');});
test('boundary periodic wraps, absorb kills edge energy vs neumann',()=>{
 const mk=b=>{const s=createHeightfield(48,0.05);addDrop(s,4,24,{radius:0.1,amp:0.5});
  for(let i=0;i<300;i++)stepWave(s,{damping:0,boundary:b});return s;};
 const per=mk('periodic');
 assert.ok(Math.abs(per.h[24*48+47])>0||Math.abs(per.h[24*48+46])>0,'wave wrapped to far edge');
 const eN=waveEnergy(mk('neumann-reflect'),1.2),eA=waveEnergy(mk('absorb'),1.2);
 assert.ok(eA<eN*0.7,`absorb ${eA} vs neumann ${eN}`);});
test('verdict rejects banana/absorb-without-sponge/neg damping',()=>{
 const base={c:1,dt:0.01,cell:0.05,damping:0.3,dispersion:'constant-c declared'};
 assert.equal(heightfieldVerdict({...base,boundary:'banana'}).verdict,'FAIL');
 assert.equal(heightfieldVerdict({...base,boundary:'absorb'}).verdict,'FAIL');
 assert.equal(heightfieldVerdict({...base,boundary:'absorb',spongeWidth:6}).verdict,'PASS');
 assert.equal(heightfieldVerdict({...base,boundary:'periodic',damping:-1}).verdict,'FAIL');});
test('edge normal slope exact (one-sided span)',()=>{
 const s=createHeightfield(8,0.1);
 for(let z=0;z<8;z++)for(let x=0;x<8;x++)s.h[z*8+x]=x*0.05; // slope 0.5
 const n=normalsFromHeight(s);
 for(const x of[0,4,7])assert.ok(Math.abs(-n[(4*8+x)*3]/n[(4*8+x)*3+1]-0.5)<1e-5,`x=${x}`);});
test('refract nonunit normalized, backface/eta throw, Snell ratio',()=>{
 const d=[Math.sin(0.6),-Math.cos(0.6),0];
 const r1=refractVec(d,[0,1,0],1/1.333),r2=refractVec(d.map(v=>v*2),[0,2,0],1/1.333);
 assert.ok(Math.abs(Math.hypot(...r2)-1)<1e-9);
 assert.ok(r1.every((v,i)=>Math.abs(v-r2[i])<1e-9));
 assert.ok(Math.abs(Math.abs(r1[0])/Math.sin(0.6)-1/1.333)<1e-3);
 assert.throws(()=>refractVec([0,1,0],[0,1,0],1/1.333));
 assert.throws(()=>refractVec(d,[0,1,0],0));});
test('obstacle redistribute conserves volume, unplaced accounted',()=>{
 const s=createHeightfield(10,0.1);s.h.fill(0.02);
 const under=new Array(100).fill(null);
 for(let z=4;z<6;z++)for(let x=4;x<6;x++)under[z*10+x]=0;
 const v0=heightfieldStats(s).volume;
 const r=displaceObstacle(s,under,{redistribute:true});
 assert.equal(r.unplacedVolume,0);
 assert.ok(Math.abs(heightfieldStats(s).volume-v0)<1e-9,'volume conserved');
 const s2=createHeightfield(4,0.1);s2.h.fill(0.02);
 const r2=displaceObstacle(s2,new Array(16).fill(0),{redistribute:true});
 assert.ok(r2.unplacedVolume>0,'all-obstacle unplaced not swallowed');
 assert.throws(()=>displaceObstacle(s,[null]));});
test('caustic cap/NaN guards',()=>{
 assert.equal(causticBrightness(NaN),null);
 assert.throws(()=>causticBrightness(2,{cap:-1}));});
// --- 2026-12-22 打磨轮C:海绵验参/域外落滴/Inf declare ---
test('sponge 负强度/NaN 宽度抛错,state 形状验',()=>{
 const s=createHeightfield(8,0.05);
 assert.throws(()=>stepWave(s,{boundary:'absorb',spongeStrength:-1}));
 assert.throws(()=>stepWave(s,{boundary:'absorb',spongeWidth:NaN}));
 assert.throws(()=>stepWave({n:8,cell:0.05,h:new Float32Array(3),v:new Float32Array(64)}));});
test('addDrop 域外无覆盖抛错,amp=0 合法 no-op',()=>{
 const s=createHeightfield(8,0.05);
 assert.throws(()=>addDrop(s,1000,1000,{}));
 assert.equal(addDrop(s,1000,1000,{amp:0}).injected,0);});
test('verdict Inf cell/damping 不假 PASS,energy/project/caustic 守卫',()=>{
 const base={c:1,dt:0.01,cell:0.05,boundary:'periodic',damping:0.3,
  dispersion:'constant-c declared'};
 assert.equal(heightfieldVerdict({...base,cell:Infinity}).verdict,'FAIL');
 assert.equal(heightfieldVerdict({...base,damping:Infinity}).verdict,'FAIL');
 assert.throws(()=>waveEnergy(createHeightfield(4),NaN));
 assert.throws(()=>projectToFloor([0,1,0],[NaN,-1,0],0));
 assert.equal(causticBrightness(-2),null);});
