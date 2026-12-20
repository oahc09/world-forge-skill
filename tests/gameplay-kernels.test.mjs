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
// 阈值参数化:80ms 默认 good,放宽 perfectMs=100 变 perfect;非法阈值抛错
ok('meter thresholds parameterized',
  meterError(.58,.5,{period:1}).grade==='good'
  &&meterError(.58,.5,{period:1,perfectMs:100,goodMs:200}).grade==='perfect'
  &&meterError(.58,.5,{period:1,perfectMs:10,goodMs:50}).grade==='off');
th=false;try{meterError(0,0,{perfectMs:200,goodMs:100});}catch{th=true;}
ok('guard meter thresholds',th);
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
// 回归:非有限输入抛错,不静默回 common
th=false;try{rarityGate(NaN,.5);}catch{th=true;}
let th2=false;try{rarityGate(.5,Infinity);}catch{th2=true;}
ok('rarity guard non-finite',th&&th2);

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


// ---- 第1轮B组回归:非有限/畸形输入不得静默 NaN(探针复现后修) ----
{const th2=f=>{try{f();return false;}catch{return true;}};
ok('guard non-finite cfg/dt',th2(()=>softArmor(10,50,{regenPerSec:Infinity},0))
  &&th2(()=>holdCharge(.5,true,0,{rate:Infinity}))&&th2(()=>holdCharge(.5,true,Infinity))
  &&th2(()=>timingMeter(NaN))&&th2(()=>timingMeter(1,{period:Infinity}))
  &&th2(()=>meterError(.5,.5,{period:Infinity}))
  &&th2(()=>aoeTelegraph(Infinity,1))&&th2(()=>aoeTelegraph(1,1,{total:Infinity})));
ok('guard sun/shadow finite',th2(()=>sunShadowPolygons([{x:0,z:0,w:1,d:1,h:1}],{azimuth:NaN}))
  &&th2(()=>sunShadowPolygons([{x:NaN,z:0,w:1,d:1,h:1}],{}))
  &&th2(()=>inShadow({x:NaN,z:0},[])));
ok('guard rarity malformed band',th2(()=>rarityGate(.5,.9,[{tier:'x',phase:[.4]}]))
  &&th2(()=>rarityGate(.5,.9,[{tier:'x',tide:[0,NaN]}])));
ok('guard mask dup/non-int',th2(()=>packInputMask({a:true},['a','a']))
  &&th2(()=>unpackInputMask(NaN,['a']))&&th2(()=>unpackInputMask(1.9,['a','b']))
  &&th2(()=>unpackInputMask(-1,['a'])));
// dt=0 解析值:无回充无衰减,爆发份额照常吸收
ok('dt0 exact',softArmor(100,100,CFG,0).taken===60
  &&holdCharge(.5,true,0)===.5&&holdCharge(.5,false,0)===.5);
}

// ---- 变异审计补强(2026-12-19 第2轮E组:漏检变异→解析值钉住) ----
{const th2=f=>{try{f();return false;}catch{return true;}};
// G1 holdCharge decay 3→1.5 曾漏检(只查方向/有界):钉解析值
// decay=3 时 0.1s 掉 0.3、rate=1 时 0.25s 充 0.25。
ok('mut holdCharge exact rate/decay',
  near(holdCharge(1,false,.1),.7,1e-12)
  &&near(holdCharge(.5,false,.1),.2,1e-12)
  &&near(holdCharge(0,true,.25),.25,1e-12));
// G3 aoeTelegraph urgentAt>0 守卫删除曾漏检(只查 total):urgentAt<=0 抛错。
ok('mut aoe urgentAt guard',
  th2(()=>aoeTelegraph(3,1,{urgentAt:0}))
  &&th2(()=>aoeTelegraph(3,1,{urgentAt:-1})));
}

// ---- 第4轮J组:模糊探针真 bug 回归 ----
// '__proto__' 键曾被原型 setter 吞掉(unpack 返 {});pack 读原型链真值凭空置位
{const KEYS2=['__proto__','constructor','toString'];
 const o=unpackInputMask(0b101,KEYS2);
 ok('mask proto keys own + round trip',
   Object.hasOwn(o,'__proto__')&&o['__proto__']===true
   &&Object.hasOwn(o,'constructor')&&o['constructor']===false
   &&Object.hasOwn(o,'toString')&&o['toString']===true
   &&packInputMask(o,KEYS2)===0b101
   &&packInputMask({},KEYS2)===0
   &&unpackInputMask(0,['__proto__'])['__proto__']===false);
 const th2=f=>{try{f();return false;}catch{return true;}};
 ok('mask non-string keys throw',
   th2(()=>unpackInputMask(1,[1]))&&th2(()=>packInputMask({},['1',1])));}

// ---- C线回归:aoe urgentAt>total 抛错(urgency 开场即半满的静默语义破坏) ----
{ const th3=f=>{try{f();return false;}catch{return true;}};
  ok('C aoe urgentAt>total throws',
    th3(()=>aoeTelegraph(3,1.5,{total:1.5,urgentAt:3}))
    &&aoeTelegraph(3,1.5,{total:1.5,urgentAt:1.5}).urgency===0); }

// ---- C线变异补测:P-M5 perfect 边界含等 / P-M10 阴影方向 / P-M12 池上限 ----
ok('C meter perfect boundary inclusive',
  meterError(0.5625,0.5,{perfectMs:62.5,goodMs:100}).grade==='perfect');
ok('C shadow extends anti-sun',
  sunShadowWalkable([{x:0,z:0,w:2,d:2,h:10}],{x:0,z:-8},
    {azimuth:0,elevation:Math.PI/4})
  &&!sunShadowWalkable([{x:0,z:0,w:2,d:2,h:10}],{x:0,z:8},
    {azimuth:0,elevation:Math.PI/4}));
ok('C armor pool capped at poolMax',softArmor(0,100,{},10).pool===100);

console.log(`gameplay-kernels: ${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
