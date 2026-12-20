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

// ---- governor:持续慢帧降到底并停住(降档有驻留,非 4 帧级联) ----
// 回归(2026-12-19):downDwellMs 缺省=minDwellMs/6=83.3ms,首降 t=0 立即,
// 之后每降间隔 ≥83.3ms → 到底 t=270ms;升档每档 ≥500ms 驻留,仍非对称。
function govRun(){
  const g=createGovernor({windowMs:200,slowMs:25,downRatio:.35,upRatio:.1,minDwellMs:500});
  const levels=[];let t=0;
  for(;t<1000;t+=10)levels.push(governorStep(g,40,t).level);
  for(;t<=4000;t+=10)levels.push(governorStep(g,10,t).level);
  return levels;}
{const L=govRun();
 const first4=L.indexOf(4);
 ok('governor first down immediate', L[0]===1);
 ok('governor down dwell no 4-frame cascade', first4===27
   &&L.slice(first4,100).every(v=>v===4));
 const first0=L.indexOf(0,first4);
 ok('governor recovers to top', first0>0&&L[L.length-1]===0);
 const desc=first4+1,asc=first0-first4;
 ok('governor ascent slower than descent', asc>desc*5);
 ok('governor level stays bounded', L.every(v=>v>=0&&v<=4));
}

// ---- governor downDwellMs:缺省解析/显式值/0=旧级联/快帧后首降立即 ----
{ok('downDwell default = minDwell/6', createGovernor().cfg.downDwellMs===500
   &&near(createGovernor({minDwellMs:500}).cfg.downDwellMs,500/6,1e-9));
 const g=createGovernor({downDwellMs:1000});
 ok('downDwell explicit gates cascade',
   governorStep(g,40,0).level===1&&governorStep(g,40,500).level===1
   &&governorStep(g,40,1000).level===2);
 const g0=createGovernor({downDwellMs:0});
 const lv0=[0,10,20,30].map(t=>governorStep(g0,40,t).level);
 ok('downDwell 0 legacy cascade', JSON.stringify(lv0)==='[1,2,3,4]');
 const gf=createGovernor({windowMs:200,slowMs:25,minDwellMs:500});
 for(let t=0;t<2000;t+=10)governorStep(gf,10,t);
 let downAt=-1;
 for(let t=2000;t<3000&&downAt<0;t+=10)
   if(governorStep(gf,40,t).level===1)downAt=t;
 // 占比跨阈当帧即降(无额外驻留等待),紧接着的下一帧被 downDwell 挡住
 ok('first down after fast period immediate', downAt>2000&&downAt<=2200
   &&governorStep(gf,40,downAt+10).level===1);}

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
// 降档驻留以 ms 计,换档时刻被帧网格量化(10ms 网格到底 t=270、20ms 网格
// t=300),级联瞬态内允许 ≤1 档差;到底后(t≥400)轨迹逐点一致。
{const script=dt=>{const g=createGovernor({windowMs:200,slowMs:25,downRatio:.35,upRatio:.1,minDwellMs:500});
   const out=[];for(let t=0;t<=4000;t+=dt)out.push([t,governorStep(g,t<1000?40:10,t).level]);
   return out;};
 const s20=script(20),s10=script(10);
 let same=true,maxTransientDiff=0;
 for(const [t,l] of s20){
   const m=s10.find(e=>e[0]===t);if(!m)continue;
   if(t>=400&&m[1]!==l)same=false;
   maxTransientDiff=Math.max(maxTransientDiff,Math.abs(m[1]-l));}
 const bottomAt=s=>s.find(e=>e[1]===4)[0];
 ok('governor wall-clock pattern rate indep', same&&maxTransientDiff<=1
   &&Math.abs(bottomAt(s10)-bottomAt(s20))<=100
   &&s20[s20.length-1][1]===s10[s10.length-1][1]);
}

// ---- detectTier:表驱动用例 ----
{const cases=[
  [{cores:4,memoryGB:8,width:1280,dpr:2},{tier:'mid',workers:1}],
  [{cores:2,memoryGB:8,width:1280,dpr:1},{tier:'low',workers:0,prewarmLanes:0}],
  [{cores:6,memoryGB:2,width:1280,dpr:2},{tier:'low',workers:0}],
  [{cores:8,memoryGB:8,width:400,dpr:2,pointer:'coarse'},{tier:'low',workers:0}],
  // 回归(2026-12-19 第2轮D组):mid 大屏预算守 mobile-mid 档顶 1.6M,
  // 不被 1080p 底线抬到 2073600 越顶(§15.2 裁决:档顶是天花板)
  [{cores:6,memoryGB:8,width:1280,dpr:2},{tier:'mid',workers:2,shadowMap:2048,
    prewarmLanes:4,pixelBudget:1600000}],
  [{cores:8,memoryGB:8,width:1280,dpr:2,pointer:'coarse'},{tier:'mid',workers:3,prewarmLanes:2}],
  [{cores:12,memoryGB:16,width:2560,dpr:2},{tier:'high',workers:3,shadowMap:4096,
    prewarmLanes:4,pixelBudget:3700000}],
  [{cores:2,memoryGB:8,width:360,dpr:2},{tier:'low',pixelBudget:921600}],
  // 回归(2026-12-19):低配大屏预算不被 1080p 底线抬(底线只对 mid/high)
  [{cores:2,memoryGB:8,width:2560,dpr:2},{tier:'low',pixelBudget:921600}],
  [{cores:6,memoryGB:2,width:1920,dpr:1},{tier:'low',pixelBudget:921600}],
  [{cores:8,memoryGB:8,width:500,dpr:4,pointer:'coarse'},{tier:'low',pixelBudget:921600}]];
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
// 回归(2026-12-19 第2轮D组):各档×屏幕矩阵预算永不越档顶;
// declareCapPx 只许压到档顶以内,写大也不越顶(§15.2)
{const caps={low:budgetForTier('mobile-low'),mid:budgetForTier('mobile-mid'),
   high:budgetForTier('desktop')};
 const devs=[{cores:2,memoryGB:4},{cores:6,memoryGB:8},{cores:12,memoryGB:16}];
 let neverOver=true;
 for(const d of devs)for(const [w,dpr] of [[360,2],[1280,1],[1280,2],[1920,1],[2560,2],[3840,2]]){
   const r=detectTier({...d,width:w,dpr});
   if(r.pixelBudget>caps[r.tier])neverOver=false;
   const r2=detectTier({...d,width:w,dpr,declareCapPx:99999999});
   if(r2.pixelBudget>caps[r2.tier])neverOver=false;}
 ok('detectTier budget never over tier cap (matrix)', neverOver);
 ok('detectTier declareCapPx clamps inside cap',
   detectTier({cores:12,memoryGB:16,width:2560,dpr:2,declareCapPx:2000000}).pixelBudget===2000000
   &&detectTier({cores:6,memoryGB:8,width:2560,dpr:2,declareCapPx:1000000}).pixelBudget===1000000);}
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
ok('guards governorStep', throws(()=>createGovernor({downDwellMs:-1}))
  &&throws(()=>governorStep(null,16,0))
  &&throws(()=>governorStep(createGovernor(),NaN,0))
  &&throws(()=>governorStep(createGovernor(),16,NaN))
  &&throws(()=>governorStep(createGovernor(),-1,0)));
ok('guards misc', throws(()=>shouldSkipFrame({idleFrames:-1}))
  &&throws(()=>emaHysteresis(0,1,0,14,22))
  &&throws(()=>emaHysteresis(0,1,.1,22,14))
  &&throws(()=>resizeBackbuffer(0,10,1))
  &&throws(()=>resizeBackbuffer(10,10,0)));


// ---- 打磨回归(2026-12-19 第1轮A组) ----
{const throws2=f=>{let t=false;try{f();}catch{t=true;}return t;};
 ok('regress pixelBudgetScale dpr/min/max guards',
   throws2(()=>pixelBudgetScale({w:1920,h:1080,dpr:NaN}))
   &&throws2(()=>pixelBudgetScale({w:100,h:100,minScale:3,maxScale:2}))
   &&throws2(()=>pixelBudgetScale({w:100,h:100,minScale:NaN})));}
{const throws2=f=>{let t=false;try{f();}catch{t=true;}return t;};
 ok('regress governor cfg guards',
   throws2(()=>createGovernor({levels:[.5,1]}))
   &&throws2(()=>createGovernor({levels:[1,Infinity]}))
   &&throws2(()=>createGovernor({slowMs:NaN}))
   &&throws2(()=>createGovernor({windowMs:Infinity}))
   &&throws2(()=>createGovernor({downRatio:2}))
   &&throws2(()=>governorStep({cfg:createGovernor().cfg,level:99,buf:[],lastChange:null,first:null},16,0)));}
{const g=createGovernor();
 for(let i=0;i<20000;i++)governorStep(g,16,1000);
 ok('regress governor same-timestamp buf bounded', g.buf.length<=8192);}
{const throws2=f=>{let t=false;try{f();}catch{t=true;}return t;};
 ok('regress detectTier/skip/resize guards',
   throws2(()=>detectTier({cores:NaN}))&&throws2(()=>detectTier({width:NaN}))
   &&throws2(()=>detectTier({memoryGB:null}))
   &&throws2(()=>detectTier({declareCapPx:NaN}))&&throws2(()=>detectTier({declareCapPx:-1}))
   &&throws2(()=>shouldSkipFrame({idleSkipAfter:Infinity}))
   &&throws2(()=>resizeBackbuffer(1e308,100,10))
   &&shouldSkipFrame({idleFrames:0,idleSkipAfter:0})===true);}

// ---- 第6轮M组:未知 cfg 键 / cores 整数 / minScale 优先声明 ----
{const throws2=f=>{let t=false;try{f();}catch{t=true;}return t;};
 ok('M createGovernor unknown cfg key throws',
   throws2(()=>createGovernor({windowMss:1000}))
   &&throws2(()=>createGovernor({downDwell:5}))
   &&createGovernor({downDwellMs:250}).cfg.downDwellMs===250
   &&createGovernor().cfg.downDwellMs===500);
 ok('M detectTier cores integer, prewarmLanes integer',
   throws2(()=>detectTier({cores:4.5}))&&throws2(()=>detectTier({cores:0}))
   &&Number.isInteger(detectTier({cores:4}).prewarmLanes)
   &&detectTier({cores:4}).prewarmLanes===3);
 // 优先级声明锁定:minScale 地板优先于 budgetPx/declareCap(极小 cap 被击穿
 // 是已声明语义);自设 minScale≤√(budget/(w·h)) 时 cap 才成硬顶。
 const sFloor=pixelBudgetScale({w:3840,h:2160,dpr:2,budgetPx:100000});
 const sCap=pixelBudgetScale({w:3840,h:2160,dpr:2,budgetPx:100000,
   minScale:Math.sqrt(100000/(3840*2160))});
 ok('M minScale floor wins over tiny budget (declared), opt-in hard cap',
   sFloor===.5&&3840*2160*sFloor*sFloor>100000
   &&3840*2160*sCap*sCap<=100000+1e-6);}


// ---- A线(2026-12-19)模拟设备矩阵闭环:收敛/振荡/恢复量化(模型内,非真机标定) ----
// 旧版 phone-mid 120s 换档68/反转33 极限环;修=换档清窗+升档探针退避后 14/12。
{
  const mulberry32=seed=>()=>{seed|=0;seed=seed+0x6D2B79F5|0;
    let t=Math.imul(seed^seed>>>15,1|seed);
    t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
  const runDev=({base,pixelCost,seconds=120,loadAt=null,seed=1})=>{
    const rng=mulberry32(seed),gov=createGovernor({});
    let now=0,level=0,scale=1,changes=0,frames=0,slow=0,scaleSum=0,topAt=null;
    while(now<seconds*1000){
      let cost=pixelCost;
      if(loadAt&&now>=loadAt.atSec*1000)cost*=loadAt.factor;
      const ms=(base+cost*scale*scale)*(1+(rng()*2-1)*.08);
      const r=governorStep(gov,ms,now);
      if(r.level!==level){changes++;level=r.level;
        if(loadAt&&level===0&&now>loadAt.atSec*1000&&topAt===null)topAt=now/1000;}
      scale=r.scale;frames++;if(ms>20)slow++;scaleSum+=scale;
      now+=Math.max(1000/60,ms);}
    return{level,changes,slowPct:100*slow/frames,meanScale:scaleSum/frames,topAt};};
  const mid=runDev({base:6,pixelCost:22});
  ok('A phone-mid 收敛 level2 换档<=20 慢帧<5%',
    mid.level===2&&mid.changes<=20&&mid.slowPct<5&&mid.meanScale>.68);
  const low=runDev({base:7,pixelCost:38});
  ok('A phone-low 收敛到底 换档<=20 慢帧<5%',
    low.level===4&&low.changes<=20&&low.slowPct<5);
  const eq=runDev({base:8,pixelCost:26});
  ok('A 档间均衡点不极限环(换档<=20)',eq.changes<=20&&eq.slowPct<5);
  const rec=runDev({base:7,pixelCost:38,loadAt:{atSec:60,factor:.35}});
  ok('A 负载消失恢复到顶(退避代价有界<30s)',
    rec.topAt!==null&&rec.topAt-60<30);
  const surge=runDev({base:6,pixelCost:22,loadAt:{atSec:60,factor:2.2}});
  ok('A 负载突增降到底且慢帧<5%',surge.level===4&&surge.slowPct<5);
  const desk=runDev({base:4,pixelCost:6});
  ok('A desktop 零换档恒满档',desk.level===0&&desk.changes===0);
}

// ---- slowMs 语义锁 (2026-12-20): 默认20≈50fps目标可配不改默认 ----
// 判据 frameMs>slowMs 严格大于; 17ms 帧 (~58.8fps, 达不到 60fps)
// 默认口径不算慢不降档, slowMs=16.7 (60fps 目标) 时全慢降档——
// 默认不是 60fps 保证, 要 60fps 须显式配 slowMs 并复验矩阵。
{ok('slowMs default 20 (~50fps target, unchanged)',
   createGovernor().cfg.slowMs===20);
 const feed=(cfg,ms,n=60)=>{const g=createGovernor(cfg);let r;
   for(let i=0;i<n;i++)r=governorStep(g,ms,i*17);return r;};
 ok('slowMs strict >: frame==slowMs not slow',
   feed({},20).slowRatio===0&&feed({},20).level===0
   &&feed({},20.001).slowRatio>0);
 ok('slowMs 17ms frames not slow under default 20 (not 60fps guarantee)',
   feed({},17).level===0&&feed({},17).slowRatio===0);
 ok('slowMs=16.7 (60fps target) 17ms frames all slow -> downgrade',
   feed({slowMs:16.7},17).level>0);
 ok('slowMs configurable respected (33.3 ~30fps)',
   createGovernor({slowMs:33.3}).cfg.slowMs===33.3
   &&feed({slowMs:33.3},25).level===0&&feed({},25).level>0);}

console.log(`quality-governor: ${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
