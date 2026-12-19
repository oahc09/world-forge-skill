// quality-governor 纯函数核单测: node tests/quality-governor.test.mjs
import { pixelBudgetScale, budgetForTier, createGovernor, governorStep,
  detectTier, shouldSkipFrame, emaHysteresis, resizeBackbuffer }
  from '../adapters/threejs/systems/quality-governor.js';
let pass=0,fail=0; const ok=(n,c)=>{c?pass++:(fail++,console.log('FAIL',n));};
const near=(a,b,e=1e-9)=>Math.abs(a-b)<e;

// ---- pixelBudgetScale:公式/预算单调/像素≤预算/大屏小预算<1 ----
ok('budget scale formula', near(pixelBudgetScale({w:1000,h:500,dpr:2,budgetPx:1e6}),
  Math.sqrt(2),1e-12));
{const s=[4e5,1e6,2e6].map(b=>pixelBudgetScale({w:1280,h:720,dpr:2,budgetPx:b}));
 ok('budget scale monotonic', s[0]<s[1]&&s[1]<s[2]);}
{const sc=pixelBudgetScale({w:1600,h:900,dpr:1,budgetPx:1e6});
 ok('budget pixels <= budget (uncapped)', sc*sc*1600*900<=1e6*(1+1e-9));}
{const sc=pixelBudgetScale({w:3840,h:2160,dpr:2,budgetPx:1e6});
 ok('big screen small budget <1', sc<1&&sc===.5);}
ok('budget scale dpr cap', pixelBudgetScale({w:100,h:100,dpr:1,budgetPx:1e9})===1);

// ---- budgetForTier 读 PERF_TIERS ----
ok('budgetForTier values', budgetForTier('desktop')===3700000
  &&budgetForTier('mobile-low')===921600&&budgetForTier('mobile-mid')===1600000);

// ---- governor:持续慢帧降到底并停住 ----
function govRun(){
  const g=createGovernor({windowMs:200,slowMs:25,downRatio:.35,upRatio:.1,minDwellMs:500});
  const levels=[];let t=0;
  for(;t<1000;t+=10)levels.push(governorStep(g,40,t).level);
  for(;t<=4000;t+=10)levels.push(governorStep(g,10,t).level);
  return levels;}
{const L=govRun();
 const first4=L.indexOf(4);
 ok('governor slow cascades bottom', first4===3&&L.slice(first4,100).every(v=>v===4));
 const first0=L.indexOf(0,first4);
 ok('governor recovers to top', first0>0&&L[L.length-1]===0);
 const desc=first4+1,asc=first0-first4;
 ok('governor ascent slower than descent', asc>desc*10);
 ok('governor level stays bounded', L.every(v=>v>=0&&v<=4));
}

// ---- governor:阈值附近抖动不来回换档(死区零换动) ----
{const g=createGovernor({windowMs:200,slowMs:25,downRatio:.35,upRatio:.1,minDwellMs:500});
 for(let t=0;t<300;t+=10)governorStep(g,10,t);
 const pat=[40,10,10,10,10,10];
 let changes=0,prev=0;
 for(let t=300;t<=2500;t+=10){const r=governorStep(g,pat[((t/10)|0)%6],t);
   if(r.level!==prev)changes++;prev=r.level;}
 ok('governor dead zone no flip', changes===0&&prev===0);
 ok('governor slowRatio in dead band', governorStep(g,10,2510).slowRatio>.1
   &&governorStep(g,10,2520).slowRatio<.35);
}

// ---- governor:确定性(同脚本两次逐位一致) ----
ok('governor deterministic', JSON.stringify(govRun())===JSON.stringify(govRun()));

// ---- governor:同墙钟剧本 10ms/20ms 采样,级联稳定后档位轨迹一致 ----
{const script=dt=>{const g=createGovernor({windowMs:200,slowMs:25,downRatio:.35,upRatio:.1,minDwellMs:500});
   const out=[];for(let t=0;t<=4000;t+=dt)out.push([t,governorStep(g,t<1000?40:10,t).level]);
   return out;};
 const s20=script(20),s10=script(10);
 let same=true;
 for(const [t,l] of s20){if(t<100)continue;
   const m=s10.find(e=>e[0]===t);if(!m||m[1]!==l)same=false;}
 ok('governor wall-clock pattern rate indep', same&&s20[s20.length-1][1]===s10[s10.length-1][1]);
}

// ---- detectTier:表驱动用例 ----
{const cases=[
  [{cores:4,memoryGB:8,width:1280,dpr:2},{tier:'mid',workers:1}],
  [{cores:2,memoryGB:8,width:1280,dpr:1},{tier:'low',workers:0,prewarmLanes:0}],
  [{cores:6,memoryGB:2,width:1280,dpr:2},{tier:'low',workers:0}],
  [{cores:8,memoryGB:8,width:400,dpr:2,pointer:'coarse'},{tier:'low',workers:0}],
  [{cores:6,memoryGB:8,width:1280,dpr:2},{tier:'mid',workers:2,shadowMap:2048,
    prewarmLanes:4,pixelBudget:2073600}],
  [{cores:8,memoryGB:8,width:1280,dpr:2,pointer:'coarse'},{tier:'mid',workers:3,prewarmLanes:2}],
  [{cores:12,memoryGB:16,width:2560,dpr:2},{tier:'high',workers:3,shadowMap:4096,
    prewarmLanes:4,pixelBudget:3700000}],
  [{cores:2,memoryGB:8,width:360,dpr:2},{tier:'low',pixelBudget:921600}]];
 let tableOk=true;
 for(const [input,expect] of cases){const r=detectTier(input);
   for(const k of Object.keys(expect))if(r[k]!==expect[k])tableOk=false;}
 ok('detectTier table', tableOk);
}
{const seq=[2,4,6,8,9].map(c=>detectTier({cores:c,memoryGB:8,width:1280,dpr:1}));
 const rank={low:0,mid:1,high:2};
 let mono=true;
 for(let k=1;k<seq.length;k++)if(rank[seq[k].tier]<rank[seq[k-1].tier]
   ||seq[k].workers<seq[k-1].workers)mono=false;
 ok('detectTier cores monotonic', mono
   &&JSON.stringify(seq.map(r=>r.workers))==='[0,1,2,3,3]');
}
ok('detectTier preload gating', detectTier({saveData:true}).speculativePreload===false
  &&detectTier({effectiveType:'2g'}).speculativePreload===false
  &&detectTier({effectiveType:'slow-2g'}).speculativePreload===false
  &&detectTier({}).speculativePreload===true);

// ---- shouldSkipFrame / emaHysteresis / resizeBackbuffer ----
ok('skip frame hidden/idle', shouldSkipFrame({hidden:true,idleFrames:0})===true
  &&shouldSkipFrame({hidden:false,idleFrames:29})===false
  &&shouldSkipFrame({hidden:false,idleFrames:30})===true
  &&shouldSkipFrame({})===false);
ok('ema hold/down/up', emaHysteresis(16,16,.1,14,22).verdict==='hold'
  &&emaHysteresis(16,30,.5,14,22).verdict==='down'
  &&emaHysteresis(16,10,.5,14,22).verdict==='up');
ok('ema boundary strict', emaHysteresis(20,22,.5,14,22).ema===21
  &&emaHysteresis(20,22,.5,14,22).verdict==='hold');
{let e=0;for(let k=0;k<100;k++)e=emaHysteresis(e,30,.2,14,22).ema;
  ok('ema converges', near(e,30,1e-8));}
ok('backbuffer even floor min2', JSON.stringify(resizeBackbuffer(100,100,1))==='{"width":100,"height":100}'
  &&JSON.stringify(resizeBackbuffer(101,101,1))==='{"width":100,"height":100}'
  &&JSON.stringify(resizeBackbuffer(1919,1080,1))==='{"width":1918,"height":1080}'
  &&JSON.stringify(resizeBackbuffer(10,10,.35))==='{"width":2,"height":2}'
  &&JSON.stringify(resizeBackbuffer(4,4,.1))==='{"width":2,"height":2}');

// ---- 守卫:非法输入抛错 ----
const throws=f=>{let t=false;try{f();}catch{t=true;}return t;};
ok('guards pixelBudget', throws(()=>pixelBudgetScale({w:0,h:100}))
  &&throws(()=>pixelBudgetScale({w:100,h:100,budgetPx:-1}))
  &&throws(()=>budgetForTier('nope')));
ok('guards governorStep', throws(()=>governorStep(null,16,0))
  &&throws(()=>governorStep(createGovernor(),NaN,0))
  &&throws(()=>governorStep(createGovernor(),16,NaN))
  &&throws(()=>governorStep(createGovernor(),-1,0)));
ok('guards misc', throws(()=>shouldSkipFrame({idleFrames:-1}))
  &&throws(()=>emaHysteresis(0,1,0,14,22))
  &&throws(()=>emaHysteresis(0,1,.1,22,14))
  &&throws(()=>resizeBackbuffer(0,10,1))
  &&throws(()=>resizeBackbuffer(10,10,0)));

console.log(`quality-governor: ${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
