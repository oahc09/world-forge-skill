// gameplay-kernels 纯函数核单测: node tests/gameplay-kernels.test.mjs
import { softArmor, holdCharge, timingMeter, meterError, rarityGate,
  aoeTelegraph, sunShadowPolygons, inShadow, sunShadowWalkable,
  packInputMask, unpackInputMask } from '../adapters/threejs/detail/gameplay-kernels.js';
let pass=0,fail=0; const ok=(n,c)=>{c?pass++:(fail++,console.log('FAIL',n));};
const near=(a,b,e=1e-9)=>Math.abs(a-b)<e;
const CFG={poolMax:100,burstShare:.4,regenPerSec:5};

// ---- 软装甲:爆发被限 / 持续不受损 / 池空全额 / 守恒(taken≤dmg、池有界) ----
let r=softArmor(100,100,CFG,1/60);
ok('burst limited',Math.abs(r.taken-60)<.1&&r.taken<=100);
r=softArmor(100,0,CFG,1/60);
ok('pool empty full',r.taken===100&&r.pool>=0&&r.pool<=100);
r=softArmor(50,80,CFG,1/60);
ok('pool accounting',r.taken<=50&&50-r.taken<=80&&r.pool<=100&&r.pool>=0
  &&r.pool<=80-CFG.regenPerSec/60+.01);
// 持续火力逐 tick 全额,池不被吃空
let pool=100,sum=0;
for(let k=0;k<600;k++){const o=softArmor(.05,pool,CFG,1/60);pool=o.pool;sum+=o.taken;}
ok('sustained unaffected',near(sum,30,.01)&&pool>90);
// 步长无关:慢打 1s 一次 vs 60 tick 结果一致(线性区)
const one=softArmor(3,100,CFG,1);
let multi=0,mp=100;
for(let k=0;k<60;k++){const o=softArmor(.05,mp,CFG,1/60);mp=o.pool;multi+=o.taken;}
ok('softArmor step indep',near(one.taken,multi,1e-9)&&near(one.pool,mp,1e-9));
// 爆发序列:无回充时池被打空,此后全额(池耗尽才全额)
const CFG0={poolMax:100,burstShare:.4,regenPerSec:0};
let p2=100;const tk=[];
for(let k=0;k<6;k++){const o=softArmor(60,p2,CFG0,1/60);p2=o.pool;tk.push(o.taken);}
ok('burst degrades to full',tk[0]<40&&tk[5]===60&&p2===0);

// ---- 双环充能:双入上升 / 单入下降 / 有界 / 步长无关 ----
ok('charge rise',holdCharge(0,true,1/60)>.016&&holdCharge(0,true,1)===1);
ok('charge fall fast',holdCharge(1,false,1)===0&&holdCharge(1,false,1/60)<1
  &&holdCharge(1,false,1/3)<holdCharge(1,false,1/60));
let c=.5;
for(let k=0;k<300;k++)c=holdCharge(c,k%2===0,1/60);
ok('charge bounded',c>=0&&c<=1);
ok('charge step indep',near(holdCharge(.2,true,.5),
  holdCharge(holdCharge(.2,true,.25),true,.25),1e-12));
let th=false;
try{holdCharge(.5,true,-1);}catch{th=true;}
ok('guard charge dt',th);

// ---- 时机条:周期精确 / 对称 / 确定性 / 误差分级 ----
ok('meter period exact',near(timingMeter(0,{period:1}),0)&&near(timingMeter(1,{period:1}),1)
  &&near(timingMeter(2,{period:1}),0)&&near(timingMeter(2.5,{period:1}),.5));
ok('meter symmetry',near(timingMeter(.3,{period:1}),timingMeter(1.7,{period:1}),1e-12)
  &&near(timingMeter(.3,{period:1}),timingMeter(-1.7,{period:1}),1e-12));
ok('meter deterministic',timingMeter(.7,{period:2})===timingMeter(.7,{period:2}));
const me=meterError(.53,.5,{period:1});
ok('meter error late ms',me.errorMs>0&&near(me.errorMs,30,1e-9)&&me.grade==='perfect');
ok('meter grades',meterError(.5,.53,{period:1}).grade==='perfect'
  &&meterError(0,.1,{period:1}).grade==='good'&&meterError(0,.3,{period:1}).grade==='off');
ok('meter early sign',meterError(0,.95,{period:1}).errorMs<0);
th=false;try{timingMeter(1,{period:0});}catch{th=true;}
ok('guard meter period',th);

// ---- 稀有度门:默认表语义 / 潮内单调 / 守卫 ----
ok('rarity common early',rarityGate(.3,.1)==='common');
ok('rarity uncommon late tide',rarityGate(.3,.6)==='uncommon');
ok('rarity rare phase+late',rarityGate(.8,.6)==='rare');
ok('rarity mythic slack',rarityGate(.02,.9)==='mythic'&&rarityGate(.99,.9)==='mythic');
ok('rarity mythic tide gated',rarityGate(.99,.5)!=='mythic');
ok('rarity phase wrap',rarityGate(1.02,.9)===rarityGate(.02,.9));
const TIERS=['common','uncommon','rare','mythic'];
let mono=true;
for(let ph=0;ph<1;ph+=.07){
  let best=-1;
  for(let td=0;td<=1.0001;td+=.05){
    const ix=TIERS.indexOf(rarityGate(ph,td));
    if(ix<best)mono=false;
    best=Math.max(best,ix); } }
ok('rarity tide monotone',mono);
th=false;try{rarityGate(.5,.5,[{tide:[0,1]}]);}catch{th=true;}
ok('rarity guard tier',th);

// ---- AoE 预警:单调 / 端点 / 晚窗 ----
ok('telegraph start zero',aoeTelegraph(3,1.5,{total:1.5}).fill===0
  &&aoeTelegraph(3,1.5,{total:1.5}).urgency===0);
let mono2=true,pf=-1,pu=-1;
for(let t=1.5;t>=0;t-=.05){
  const o=aoeTelegraph(3,t,{total:1.5,urgentAt:.6});
  if(o.fill<pf-1e-12||o.urgency<pu-1e-12)mono2=false;
  pf=o.fill;pu=o.urgency; }
ok('telegraph monotone',mono2&&aoeTelegraph(3,0,{total:1.5}).fill===1
  &&aoeTelegraph(3,0,{total:1.5}).urgency===1);
ok('telegraph urgent window',aoeTelegraph(3,1,{total:1.5,urgentAt:.6}).urgency===0
  &&aoeTelegraph(3,.2,{total:1.5,urgentAt:.6}).urgency>.5
  &&aoeTelegraph(3,9,{total:1.5}).fill===0);
th=false;try{aoeTelegraph(3,1,{total:0});}catch{th=true;}
ok('telegraph guard total',th);

// ---- 拖太阳:天顶≈footprint / 越低越长(单调) / inShadow 判定 ----
const box=[{x:0,z:0,w:4,d:2,h:3}];
const sun=e=>({azimuth:Math.PI/4,elevation:e});
const zen=sunShadowPolygons(box,sun(Math.PI/2));
const mid=sunShadowPolygons(box,sun(Math.PI/4));
const low=sunShadowPolygons(box,sun(Math.PI/8));
const area=p=>{let a=0;
  for(let i=0;i<p.length;i++){const j=(i+1)%p.length;a+=p[i][0]*p[j][1]-p[j][0]*p[i][1];}
  return Math.abs(a)/2; };
ok('zenith near footprint',Math.abs(area(zen[0])-8)<1e-6);
ok('shadow grows as sun lowers',area(mid[0])>area(zen[0])&&area(low[0])>area(mid[0]));
ok('inShadow inside outside',inShadow({x:0,z:0},zen)&&!inShadow({x:50,z:50},zen)
  &&!inShadow({x:0,z:0},[]));
ok('walkable shaded only',sunShadowWalkable(box,{x:0,z:0},sun(Math.PI/8))
  &&!sunShadowWalkable(box,{x:20,z:20},sun(Math.PI/8)));
th=false;try{sunShadowPolygons(box,sun(0));}catch{th=true;}
ok('guard sun elevation',th);

// ---- 输入位掩码:5bit 语义 / 全域往返无损 / 守卫 ----
const KEYS=['pedal','brake','back','front','jump'];
ok('mask pack semantic',packInputMask({pedal:true,jump:true},KEYS)===0b10001
  &&packInputMask({},KEYS)===0&&packInputMask({brake:true,front:true},KEYS)===0b01010);
ok('mask unpack semantic',(()=>{const o=unpackInputMask(0b10001,KEYS);
  return o.pedal===true&&o.brake===false&&o.jump===true&&o.front===false;})());
ok('mask roundtrip lossless',(()=>{let good=true;
  for(let m=0;m<32;m++){if(packInputMask(unpackInputMask(m,KEYS),KEYS)!==m)good=false;}
  return good;})());
ok('mask deterministic',packInputMask({jump:true},KEYS)===packInputMask({jump:true},KEYS));
th=false;try{packInputMask({},Array.from({length:32},(_,i)=>'k'+i));}catch{th=true;}
ok('mask guard 31 keys',th);
th=false;try{unpackInputMask(3,[]);}catch{th=true;}
ok('mask guard empty keys',th);

console.log(`gameplay-kernels: ${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
