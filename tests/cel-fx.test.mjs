import{test}from'node:test';import assert from'node:assert/strict';
import{holdDrawing,drawingPlan,onionNeighbours,timeWarp,impactAt,
 rankedPool,motionCount,motionPick,varyAudit,coverageField,
 coverGuarantee,transitionSpan,coverFrames,celLocal,celGrow,
 cutTotal,cutOrder,rolePalette,tonesCollapse,duoLevels,
 recipeSanitize}from'../adapters/threejs/detail/cel-fx.js';

test('tsume holds relax 1->2->3, fixed step and loop hold',()=>{
  const dur=42,a=Math.min(6,Math.round(dur*.16));
  for(let f=0;f<a;f++)assert.equal(holdDrawing(f,{dur}),f);
  const plan=drawingPlan(dur);
  assert.equal(plan.reduce((s,p)=>s+p.hold,0),dur);
  assert.ok(plan.slice(0,a).every(p=>p.hold===1));
  assert.ok(plan[plan.length-1].hold>=2);
  assert.deepEqual(drawingPlan(10,{step:2}).map(p=>p.hold),[2,2,2,2,2]);
  assert.deepEqual(drawingPlan(6,{loop:true}).map(p=>p.drawing),[0,2,4]);
  assert.throws(()=>holdDrawing(0,{dur:1}),RangeError);
});
test('onion neighbours skip held duplicates',()=>{
  const o=onionNeighbours(5,10,{step:2}); // drawing 4 held 4-5
  assert.equal(o.prev,2);assert.equal(o.next,6);
  assert.equal(onionNeighbours(0,10,{step:2}).prev,null);
});
test('time warp modes endpoints and monotonic standard',()=>{
  for(let m=0;m<6;m++){assert.ok(timeWarp(0,m)>=0&&timeWarp(1,m)<=1)}
  assert.equal(timeWarp(.5,0),.5);assert.equal(timeWarp(0,3),1);
  assert.ok(timeWarp(.3,1)<.05); // hold then release
  assert.ok(timeWarp(.3,2)>.3);  // burst then linger
  assert.throws(()=>timeWarp(.5,9),RangeError);
});
test('impact anchored by inverting warp, shake decays, loop none',()=>{
  const r=impactAt(10,{dur:42,hit:.02});
  assert.ok(r.hitFrame<=2);
  assert.equal(impactAt(r.hitFrame,{dur:42,hit:.02}).phase,1);
  assert.equal(impactAt(r.hitFrame+2,{dur:42,hit:.02}).phase,2);
  const s1=impactAt(r.hitFrame+4,{dur:42,hit:.02}).shakeAmp;
  const s2=impactAt(r.hitFrame+12,{dur:42,hit:.02}).shakeAmp;
  assert.ok(s1>s2&&s2>0);
  assert.equal(impactAt(0,{dur:24,loop:true}).phase,0);
  // reverse warp: hit near the end of the frame range
  assert.ok(impactAt(0,{dur:42,hit:.02,mode:3}).hitFrame>30);
});
test('motion algebra: affinity ordering, honest count, pick diversity',()=>{
  assert.deepEqual(rankedPool(['b','a'],['a','b','c','d']),['b','a','c','d']);
  assert.equal(motionCount([16,14,7]),224); // ending excluded
  const picks=motionPick([16,14,7],8,42);
  assert.equal(new Set(picks.map(p=>p[0])).size,8);
  assert.equal(new Set(picks.map(p=>p[1])).size,8);
  assert.deepEqual(motionPick([16,14,7],8,42),picks); // seeded
  assert.equal(varyAudit({multi:1},{multi:1,spin:0,tm:1}).ok,true);
  assert.deepEqual(varyAudit({multi:1},{multi:3,spin:.5,tm:3}).reuse,
    ['multi','spin','reverse']);
});
test('coverage field range and bounded-displacement guarantee',()=>{
  for(let k=0;k<10;k++)for(const[x,y]of[[-1.7,-1],[0,0],[1.7,1],[.5,-.3]]){
    const s=coverageField(k,x,y);assert.ok(s>=-.01&&s<=1.01,`k${k} ${s}`);}
  const g=coverGuarantee(.2);
  assert.ok(Math.abs(g.fullAt-1.2)<1e-9&&Math.abs(g.emptyAt+.2)<1e-9);
  // worst case s=1,d=1 covered exactly at fullAt
  assert.ok(g.fullAt-1-.2*1>=-1e-9);
  assert.throws(()=>coverageField(10,0,0),RangeError);
});
test('transition span widened by gap, cover frames exist',()=>{
  const sp=transitionSpan(.14,.3);
  assert.ok(sp.t2-sp.t1>=.3);assert.ok(sp.end>=1-.3);
  const cov=coverFrames(32,{step:2,holdFrac:.22});
  assert.ok(cov&&cov.first<=cov.last&&cov.cut===cov.first);
  const coarse=coverFrames(32,{step:3,holdFrac:.14});
  assert.ok(coarse,'coarse holds still contain a covered drawing');
});
test('cel stacking local/grow/total/order/role palette',()=>{
  const cel={dur:24,loop:true,n:2,at:10,type:'fire'};
  assert.equal(celLocal(cel,9),-1);
  assert.equal(celLocal(cel,10),0);
  assert.equal(celLocal(cel,10+48),-1);
  assert.ok(celGrow(cel,10)<1&&celGrow({...cel,type:'lines'},10)===1);
  assert.equal(cutTotal([cel,{dur:42,at:22}]),64);
  const ordered=cutOrder([{role:'m',id:1},{role:'s',id:2},{role:'k',id:3}]);
  assert.deepEqual(ordered.map(c=>c.id),[2,1,3]); // smoke behind
  assert.equal(rolePalette(['a','b','c'],'s'),'b');
  assert.throws(()=>rolePalette(['a'],'m'),RangeError);
});
test('tones collapse by aliasing, duo ink levels, recipe sanitize',()=>{
  const pal=['c0','c1','c2','c3','ln','s5','s6','s7'];
  assert.deepEqual(tonesCollapse(pal,4),pal);
  assert.equal(tonesCollapse(pal,3)[3],'c2');
  assert.equal(tonesCollapse(pal,2)[0],'c1');
  assert.deepEqual(duoLevels(2),[1,1,0,0,0,1,0,0]);
  const d={seed:8,dur:42};
  const r=recipeSanitize({seed:1e9,dur:3,step:9,impact:1},d);
  assert.equal(r.seed,99999);assert.equal(r.dur,8);assert.equal(r.step,3);
  assert.equal(recipeSanitize({},d).dur,42);
});
