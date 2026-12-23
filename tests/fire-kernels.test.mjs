import {test} from 'node:test'; import assert from 'node:assert';
import {erf,reactionLayerSegment,reactionLayerDensity,gaussianVolumeMass,
  fireGridCreate,fireSpreadStep,firebreakAudit,thermalBodyStep,
  windDisplacement,backtraceOrigin,transitFuelRate}
  from '../adapters/threejs/detail/fire-kernels.js';

test('erf sanity: erf(0)=0, odd, saturates',()=>{
  assert.equal(erf(0),0);
  assert.ok(Math.abs(erf(1)+erf(-1))<1e-12);
  assert.ok(Math.abs(erf(3)-1)<1e-4);
  assert.ok(Math.abs(erf(1)-0.8427008)<2e-7);
});
test('reaction layer: total mass independent of width (mass-normalized)',()=>{
  for(const width of [0.05,0.2,1,3]){
    const total=reactionLayerSegment({s0:-50,s1:50,center:0.7,width,mass:2.5});
    assert.ok(Math.abs(total-2.5)<1e-6,`width ${width}`);
  }
  // narrower layer = higher peak density, same total
  assert.ok(reactionLayerDensity(0,{center:0,width:0.1})>
            reactionLayerDensity(0,{center:0,width:1}));
});
test('reaction layer segment integral is additive over partitions',()=>{
  const opts={center:0.3,width:0.4,mass:1.7};
  const whole=reactionLayerSegment({s0:-1,s1:2,...opts});
  const parts=[[-1,-0.2],[-0.2,0.3],[0.3,1.1],[1.1,2]]
    .reduce((s,[a,b])=>s+reactionLayerSegment({s0:a,s1:b,...opts}),0);
  assert.ok(Math.abs(whole-parts)<1e-12);
  assert.equal(reactionLayerSegment({s0:1,s1:1,...opts}),0);
  assert.throws(()=>reactionLayerSegment({s0:2,s1:1,...opts}),RangeError);
  assert.throws(()=>reactionLayerSegment({s0:0,s1:1,center:0,width:0}),RangeError);
});
test('gaussian volume mass: box share + outside = mass, sigma reshapes only',()=>{
  const box={min:[-1,-1,-1],max:[1,1,1]};
  const a=gaussianVolumeMass({mass:4,center:[0,0,0],sigma:[0.5,0.5,0.5],box});
  assert.ok(Math.abs(a.inside+a.outside-4)<1e-12);
  const stretched=gaussianVolumeMass({mass:4,center:[0,0,0],sigma:[0.5,3,0.5],box});
  assert.ok(stretched.inside<a.inside); // stretched flame spills out of box
  const huge=gaussianVolumeMass({mass:4,center:[0,0,0],sigma:[0.5,3,0.5],
    box:{min:[-50,-50,-50],max:[50,50,50]}});
  assert.ok(Math.abs(huge.inside-4)<1e-6);
  assert.throws(()=>gaussianVolumeMass({center:[0,0],sigma:[1,1,1],box}),TypeError);
});
const SPREAD={dt:0.5,contactRate:1,radiationRate:0.2,burnRate:0.05,coolRate:0.1,seed:5};
function litGrid(w,h,fuelFill=1){
  const g=fireGridCreate({w,h,fuel:new Array(w*h).fill(fuelFill)});
  return g;
}
test('contact channel: adjacent ignites, two burning neighbors do not double (max)',()=>{
  const one=litGrid(3,1); one.heat[0]=1;
  const two=litGrid(3,1); two.heat[0]=1; two.heat[2]=1;
  const r1=fireSpreadStep(one,SPREAD), r2=fireSpreadStep(two,SPREAD);
  assert.equal(r1.grid.heat[1],0.5);           // contactRate*dt
  assert.equal(r2.grid.heat[1],r1.grid.heat[1]); // max, not sum
  const r3=fireSpreadStep(r1.grid,SPREAD);
  assert.equal(r3.grid.heat[1],1);
  assert.equal(r3.ignitions.contact,1);
});
test('radiation ring heats at distance 2 slower than contact',()=>{
  const g=litGrid(5,1); g.heat[0]=1;
  const r=fireSpreadStep(g,SPREAD);
  assert.ok(Math.abs(r.grid.heat[2]-0.1)<1e-12); // radiationRate*dt
  assert.ok(r.grid.heat[2]<r.grid.heat[1]);
  assert.equal(r.grid.heat[3],0); // outside ring
});
test('firebreak: fuel-free cells never heat; audit passes, tampered fails',()=>{
  const w=7,h=3,fuel=new Array(w*h).fill(1);
  for(let y=0;y<h;y++) fuel[y*w+3]=0; // firebreak column
  const g=fireGridCreate({w,h,fuel});
  g.heat[1*w+0]=1;
  const mask=fuel.map(f=>f===0);
  let cur=g;
  for(let i=0;i<20;i++){
    const r=fireSpreadStep(cur,{...SPREAD,emberProb:0});
    assert.equal(firebreakAudit(cur,r.grid,mask).pass,true);
    cur=r.grid;
  }
  assert.ok(cur.heat.every((v,i)=>mask[i]?v===0:true));
  const tampered={...cur,heat:[...cur.heat]}; tampered.heat[3]=0.5;
  assert.equal(firebreakAudit(g,tampered,mask).pass,false);
});
test('ember spotting is hash-deterministic: same seed same landings',()=>{
  const run=()=>{ const g=litGrid(12,5); g.heat[2*12+1]=1;
    let cur=g,landings=0;
    for(let i=0;i<6;i++){ const r=fireSpreadStep(cur,
      {...SPREAD,emberProb:0.6,emberHeat:1,windOffset:[4,0],seed:9});
      landings+=r.emberLandings; cur=r.grid; }
    return {heat:cur.heat,landings}; };
  assert.deepEqual(run(),run());
  const g=litGrid(12,5); g.heat[2*12+1]=1;
  assert.throws(()=>fireSpreadStep(g,{...SPREAD,emberProb:1.5}),RangeError);
});
test('burning consumes fuel, burnt-out cell cools and stops spreading',()=>{
  const g=litGrid(2,1); g.heat[0]=1; g.fuel[0]=0.04;
  let cur=g;
  for(let i=0;i<10;i++) cur=fireSpreadStep(cur,{...SPREAD,burnRate:0.1}).grid;
  assert.equal(cur.fuel[0],0);
  assert.ok(cur.heat[0]<1);
});
const THERM={ambientK:300,sourceKPerSec:0,tauSec:20,charTempK:600,
  charRate:1e-7,crustRate:1e-6,reigniteTempK:800};
test('thermal body: exact exponential cooling to ambient',()=>{
  const s={tempK:1000,charDepthM:0,crust:0,reignitions:0,wasHot:true};
  const out=thermalBodyStep(s,THERM,20);
  assert.ok(Math.abs(out.tempK-(300+700*Math.exp(-1)))<1e-9);
  const long=thermalBodyStep(s,THERM,10000);
  assert.ok(Math.abs(long.tempK-300)<1e-6);
});
test('thermal body: one big step equals many small steps (temp and char)',()=>{
  const s={tempK:1100,charDepthM:0,crust:0,reignitions:0,wasHot:true};
  const big=thermalBodyStep(s,THERM,30);
  let cur=s; for(let i=0;i<300;i++) cur=thermalBodyStep(cur,THERM,0.1);
  assert.ok(Math.abs(big.tempK-cur.tempK)<1e-9);
  assert.ok(Math.abs(big.charDepthM-cur.charDepthM)<1e-12);
  assert.ok(big.charDepthM>0);
});
test('char and crust are monotone; cooling below char temp adds nothing',()=>{
  let cur={tempK:1100,charDepthM:0,crust:0,reignitions:0,wasHot:true};
  let prevChar=0,prevCrust=0;
  for(let i=0;i<50;i++){ cur=thermalBodyStep(cur,THERM,2);
    assert.ok(cur.charDepthM>=prevChar&&cur.crust>=prevCrust);
    prevChar=cur.charDepthM; prevCrust=cur.crust; }
  const cold=thermalBodyStep({tempK:400,charDepthM:0.01,crust:0.2,reignitions:0,wasHot:true},THERM,100);
  assert.equal(cold.charDepthM,0.01); assert.equal(cold.crust,0.2);
});
test('reignition counted only on cool-then-reheat cycle',()=>{
  const hot={...THERM,sourceKPerSec:40}; // equilibrium 300+800=1100K
  let cur={tempK:1000,charDepthM:0,crust:0,reignitions:0,wasHot:true};
  cur=thermalBodyStep(cur,THERM,60);            // cool below 800
  assert.ok(cur.tempK<800); assert.equal(cur.reignitions,0);
  cur=thermalBodyStep(cur,hot,60);              // reheat above 800
  assert.ok(cur.tempK>=800); assert.equal(cur.reignitions,1);
  cur=thermalBodyStep(cur,hot,60);              // stays hot: no new count
  assert.equal(cur.reignitions,1);
});
test('wind displacement integrates history; backtrace inverts it',()=>{
  const samples=[{t:0,vx:1,vz:0},{t:10,vx:3,vz:2}];
  const d=windDisplacement(samples,0,10);
  assert.ok(Math.abs(d.dx-20)<1e-12); // trapezoid (1+3)/2*10
  assert.ok(Math.abs(d.dz-10)<1e-12);
  const origin=backtraceOrigin(samples,{x:20,z:10},10,10);
  assert.ok(Math.abs(origin.x)<1e-12&&Math.abs(origin.z)<1e-12);
  // gust history matters: same end wind, different past, different origin
  const calm=[{t:0,vx:3,vz:2},{t:10,vx:3,vz:2}];
  assert.notEqual(backtraceOrigin(calm,{x:20,z:10},10,10).x,origin.x);
  assert.throws(()=>windDisplacement(samples,10,0),RangeError);
  assert.throws(()=>windDisplacement([{t:1,vx:0,vz:0},{t:1,vx:0,vz:0}],0,2),RangeError);
});
test('transit fuel: valve close reaches tip after pipe delay, not instantly',()=>{
  const opts={commands:[{t:0,rate:2},{t:5,rate:0}],pipeLengthM:6,flowSpeedMps:3};
  assert.equal(transitFuelRate(4.9,opts).rate,2);
  assert.equal(transitFuelRate(6.9,opts).rate,2);  // in-transit fuel still arriving
  assert.equal(transitFuelRate(7.1,opts).rate,0);  // delay=2s after close at 5
  assert.equal(transitFuelRate(0,opts).delaySec,2);
  // opening also delayed
  assert.equal(transitFuelRate(1.9,opts).rate,0);
  assert.equal(transitFuelRate(2.1,opts).rate,2);
});
test('transit dispersion ramps the tip instead of a step',()=>{
  const opts={commands:[{t:0,rate:2},{t:5,rate:0}],pipeLengthM:6,
    flowSpeedMps:3,dispersionSec:2};
  const mid=transitFuelRate(7,opts).rate;
  assert.ok(mid>0&&mid<2);
  assert.ok(Math.abs(mid-1)<1e-12); // centered average
  assert.throws(()=>transitFuelRate(0,{commands:[],pipeLengthM:1,flowSpeedMps:1}),TypeError);
});
