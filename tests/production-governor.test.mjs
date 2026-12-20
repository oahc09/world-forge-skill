// production-governor 单测：并发分波/资产去重/中间文件回收/渲染阶梯/缺帧/增长审计/实例化内存
import * as G from '../adapters/threejs/detail/production-governor.js';
import assert from 'node:assert/strict';
let pass=0,fail=0;const ok=(n,c)=>{c?pass++:(fail++,console.log('FAIL',n));};
const near=(n,a,b,e=1e-9)=>ok(n,Math.abs(a-b)<=e);
// 并发：128GB reserve .2 → cap 102.4；14 个 20GB job → 每波 5 个
{const jobs=Array.from({length:14},(_,i)=>({id:'j'+i,peakRamGB:20,priority:14-i}));
 const p=G.planConcurrency({ramGB:128,jobs});
 near('cap',p.capRamGB,102.4,1e-9); ok('波数3',p.waves.length===3);
 ok('每波不超cap',p.waves.every(w=>w.peakRamGB<=p.capRamGB+1e-9));
 ok('全job安置',p.waves.flatMap(w=>w.jobs).length===14);
 const over=G.planConcurrency({ramGB:16,jobs:[{id:'big',peakRamGB:64}]});
 ok('超顶单独成波标over',over.waves[0].overBudget===true&&over.waves.length===1);
 let threw=false;try{G.planConcurrency({ramGB:16,reserve:1,jobs:[]});}catch{threw=true;}ok('reserve越界抛错',threw);}
for (const peakVramGB of [NaN, Infinity, -1, null]) {
  assert.throws(() => G.planConcurrency({ ramGB: 16, vramGB: 8,
    jobs: [{ id: 'gpu-job', peakRamGB: 2, peakVramGB }] }), /gpu-job peakVramGB/);
}
assert.throws(() => G.planConcurrency({ ramGB: 16, vramGB: NaN, jobs: [] }), /vramGB/);
assert.throws(() => G.planConcurrency({ ramGB: 16, jobs: [{ id: 'cpu-job', peakRamGB: -1 }] }), /peakRamGB/);
// 去重：3 镜头共享建筑 10GB + 各自 1GB 独有
{const d=G.dedupAssets([
  {id:'b1',hash:'h',bytes:10e9,shots:['s1']},{id:'b2',hash:'h',bytes:10e9,shots:['s2']},
  {id:'b3',hash:'h',bytes:10e9,shots:['s3']},{id:'u1',hash:'x',bytes:1e9,shots:['s1']}]);
 near('naive',d.naiveBytes,31e9); near('stored',d.storedBytes,11e9);
 near('savedRatio',d.savedRatio,20/31,1e-12);
 ok('引用合并',d.unique[0].shots.join()==='s1,s2,s3'&&d.unique[0].aliases.length===2);
 let threw=false;try{G.dedupAssets([{id:'a',hash:'h',bytes:1},{id:'b',hash:'h',bytes:2}]);}catch{threw=true;}
 ok('hash同bytes异抛错',threw);}
const unhashed = G.dedupAssets([
  { id: 'a', bytes: 1024 }, { id: 'b', bytes: 1024 }, { id: 'c', hash: ' ', bytes: 1024 },
]);
assert.deepEqual(unhashed.unique.map(asset => asset.id), ['a', 'b', 'c']);
assert.equal(unhashed.savedBytes, 0);
// 回收：source/final/引用不删，过期中间+多余备份回收
{const r=G.retentionPlan([
  {path:'src',bytes:5,kind:'source',ageDays:99},{path:'fin',bytes:5,kind:'final',ageDays:99},
  {path:'ref',bytes:5,kind:'intermediate',ageDays:99,referenced:true},
  {path:'old',bytes:100,kind:'intermediate',ageDays:30},
  {path:'new',bytes:100,kind:'intermediate',ageDays:1},
  {path:'bk1',bytes:10,kind:'backup',ageDays:1},{path:'bk2',bytes:10,kind:'backup',ageDays:2},
  {path:'bk3',bytes:10,kind:'backup',ageDays:3}],{keepBackups:2});
 ok('回收清单',r.reclaim.sort().join()==='bk3,old'); near('回收字节',r.reclaimBytes,110);
 ok('源终引用保留',['src','fin','ref','new'].every(p=>r.keep.includes(p)));}
// 渲染阶梯：240s×24fps=5760 帧；预览档成本远低于终渲；局部重渲按比例
{const L=G.renderLadder({durationSec:240,fps:24,farmMachines:100,tiers:[
  {name:'preview',secPerFrame:0.02,width:960,height:540},
  {name:'mid',secPerFrame:2,width:1920,height:1080},
  {name:'final',secPerFrame:60,width:3840,height:2160}]});
 ok('帧数5760',L.frames===5760); near('终渲秒',L.rows[2].totalSec,345600);
 near('农场理想秒',L.rows[2].farmSec,3456); ok('预览成本比小',L.rows[0].costVsFinal<0.001);
 const R=G.renderLadder({durationSec:10,fps:24,regionFraction:0.05,tiers:[{name:'f',secPerFrame:60,width:3840,height:2160}]});
 near('局部重渲5%',R.rows[0].totalSec,720);}
// 缺帧区间
{const m=G.missingFrameRanges(1,10,[1,2,5,6,10]);
 ok('缺帧区间',JSON.stringify(m.ranges)==='[[3,4],[7,9]]'); ok('缺帧数',m.missing===5);
 ok('无缺帧',G.missingFrameRanges(1,3,[1,2,3]).missing===0);}
// 增长审计：3x 拦截、1.5x 警告、正常 ok
{ok('拦截',G.growthAudit({tris:1e6},{tris:4e6}).verdict==='intercept');
 ok('警告',G.growthAudit({mem:10},{mem:16}).verdict==='warn');
 ok('正常',G.growthAudit({mem:10},{mem:11}).verdict==='ok');}
// 实例化：100 树 4 原型，内存数量级下降
{const m=G.instancingMemory({count:100,prototypes:4,meshMB:50,deformMB:280});
 near('naiveMB',m.naiveMB,33000); ok('实例化<1/10',m.instancedMB<m.naiveMB/10);
 ok('原型=实例数时不省',G.instancingMemory({count:4,prototypes:4,meshMB:50,deformMB:280}).ratio<1.01);}
console.log(`production-governor: ${pass} pass, ${fail} fail`);
if(fail)process.exit(1);
