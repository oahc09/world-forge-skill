import {test} from 'node:test';import assert from 'node:assert';
import {timeStateAt,provenanceAudit,simAudit,inverseInterval,
 crowdFormation,linkedSelection,projectionAmbiguous,inflationStep,
 crushAt,paramSweep} from '../adapters/threejs/detail/astra63-atlas.js';
const S=[{t:0,present:['village'],attrs:{height:2,lit:0}},
 {t:10,present:['village','tower'],attrs:{height:20,lit:0.5}},
 {t:20,present:['tower'],attrs:{height:20,lit:1}}];
test('time scrub lerp + presence switch + reversible',()=>{
 const a=timeStateAt(S,4,['village','tower']);
 assert.equal(a.attrs.height,9.2);assert.deepEqual(a.present,['village']);
 const b=timeStateAt(S,6,['village','tower']);
 assert.deepEqual(b.present,['village','tower']);
 assert.deepEqual(timeStateAt(S,4,['village','tower']),a)});
test('time state rejects unsorted / unknown entity',()=>{
 assert.throws(()=>timeStateAt([S[1],S[0]],0,[]));
 assert.throws(()=>timeStateAt(S,0,['nope']))});
test('provenance shares + untagged fails',()=>{
 const r=provenanceAudit([{source:'measured',weight:6},
  {source:'inferred',weight:3},{source:'invented',weight:1}]);
 assert.equal(r.inferred,0.3);assert.equal(r.pass,true);
 assert.throws(()=>provenanceAudit([{weight:1}]))});
test('sim audit gates units/criteria/assumptions/numeric',()=>{
 assert.equal(simAudit({quantities:[{unit:'kN'}],
  failureCriteria:['stress>yield'],omittedAssumptions:['wind'],
  claimed:100,recomputed:100.5}).pass,true);
 const bad1=simAudit({quantities:[{}],failureCriteria:[],
  claimed:100,recomputed:130});
 assert.equal(bad1.pass,false);assert.equal(bad1.label,'示意动画');
 assert.ok(bad1.missing.includes('numericMismatch'))});
test('inverse interval widens with occlusion',()=>{
 const a=inverseInterval(10,1,0),b=inverseInterval(10,1,0.5);
 assert.ok(b.hi-b.lo>a.hi-a.lo);assert.throws(()=>inverseInterval(10,0))});
test('crowd formation violations + density',()=>{
 const grid=[];for(let x=0;x<10;x++)for(let y=0;y<10;y++)grid.push([x,y]);
 const r=crowdFormation(grid,0.9);assert.equal(r.pass,true);
 assert.equal(r.medianCell,1);
 assert.equal(crowdFormation([[0,0],[0.1,0],[5,5]],0.9).violations,1)});
test('linked selection subset ok, invented id fails',()=>{
 const r=linkedSelection({a:[1,2,3],b:[1,3],c:[1,2,3]});
 assert.deepEqual(r.filtered,['b']);
 assert.throws(()=>linkedSelection({a:[1],b:[2]}))});
test('projection ambiguity: swapped corners same 3 projections',()=>{
 const a=[[0,0,0],[0,1,1],[1,0,1],[1,1,0]];
 const b=[[0,0,1],[0,1,0],[1,0,0],[1,1,1]];
 // parity tetrahedra share all orthographic projection multisets
 assert.equal(projectionAmbiguous(a,b).ambiguous,true);
 assert.equal(projectionAmbiguous(a,a).identical,true);
 assert.equal(projectionAmbiguous(a,[[0,0,0]]).ambiguous,false)});
test('inflation hysteresis band',()=>{
 let s={volume:0,spikes:false};
 s=inflationStep(s,1,0.4);assert.equal(s.spikes,true);
 s=inflationStep(s,0,0.4); // volume .3, inside band, spikes stay
 assert.ok(Math.abs(s.volume-0.3)<1e-9);assert.equal(s.spikes,true);
 s=inflationStep(s,0,1);assert.equal(s.spikes,false)});
test('crush preset monotonic + irreversible flag',()=>{
 const c=[0,0.2,0.55,0.9];
 assert.ok(crushAt(3,c,3).fold>crushAt(1,c,3).fold);
 assert.equal(crushAt(0,c,3).irreversible,false);
 assert.equal(crushAt(1,c,3).preset,true);
 assert.throws(()=>crushAt(4,c,3))});
test('param sweep margin vs noise, no global claim',()=>{
 const r=paramSweep([{id:'a',metric:9},{id:'b',metric:8.9},
  {id:'c',metric:5}],0.2);
 assert.equal(r.best,'a');assert.equal(r.distinguishable,false);
 assert.equal(r.globalClaim,false);
 assert.equal(paramSweep([{id:'a',metric:9},{id:'b',metric:5}],0.2)
  .distinguishable,true)});
