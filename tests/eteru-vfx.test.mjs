import{test}from'node:test';import assert from'node:assert/strict';
import{idLockAudit,seedReplay,parseShareQuery,docLevelAudit,
reuseClosure,surfaceReaction,mistWake,exportFidelity,
catalogDenominators,lodStep}from
'../adapters/threejs/detail/eteru-vfx.js';
test('id lock append-only',()=>{
 assert.equal(idLockAudit([{id:1},{id:2},{id:5}]).verdict,'ok');
 assert.equal(idLockAudit([{id:1},{id:1}]).verdict,'fail-duplicate-id');
 assert.equal(idLockAudit([{id:1,tombstone:true},{id:1}]).verdict,
  'fail-duplicate-id')});
test('seed default restores original, query round-trips',()=>{
 const r=seedReplay({fx:419,seed:419,repeat:0});
 assert.equal(r.isOriginal,true);assert.equal(r.loops,false);
 assert.deepEqual(parseShareQuery(r.query),
  {fx:419,seed:419,view:'normal',repeat:0});
 assert.equal(seedReplay({fx:419}).seed,419);
 assert.equal(seedReplay({fx:419,seed:7}).isOriginal,false)});
test('doc levels no smuggling',()=>{
 assert.equal(docLevelAudit({level:'effect'}).verdict,'ok');
 assert.equal(docLevelAudit({level:'effect',layers:[{blend:'add'}]})
  .verdict,'fail-level-smuggling');
 assert.equal(docLevelAudit({layers:[{offset:0.2,blend:'add'}]}).level,
  'composition');
 assert.equal(docLevelAudit({layers:[{}]}).verdict,
  'fail-layer-undeclared')});
test('reuse closure cycle and depth',()=>{
 const g={a:['b','c'],b:['d'],c:['d'],d:[]};
 const r=reuseClosure(g,'a');
 assert.equal(r.verdict,'ok');assert.equal(r.closure.length,4);
 assert.equal(reuseClosure({a:['b'],b:['a']},'a').verdict,
  'fail-reference-cycle')});
test('surface reaction missing cell explicit',()=>{
 const m={lightning:{puddle:'follow-water'},fire:{grass:'spread'}};
 assert.equal(surfaceReaction(m,'lightning','puddle').reaction,
  'follow-water');
 assert.equal(surfaceReaction(m,'lightning','grass').verdict,
  'undeclared-cell')});
test('mist wake delayed weaker ground wave, rest still',()=>{
 const early=mistWake({speed:20,height:2,t:0.1});
 assert.ok(early.flight>0&&early.ground===0);
 const late=mistWake({speed:20,height:2,t:1});
 assert.ok(late.ground>0&&late.ground<early.flight);
 assert.deepEqual(mistWake({speed:0,t:1}).flight,0)});
test('export fidelity gates',()=>{
 assert.equal(exportFidelity({tier:'flipbook'}).verdict,'ok');
 assert.equal(exportFidelity({}).verdict,'fail-tier-undeclared');
 assert.equal(exportFidelity({tier:'flipbook',seam:0.1}).verdict,
  'fail-loop-seam');
 assert.equal(exportFidelity({tier:'flipbook',glowRatio:0.5}).verdict,
  'fail-glow-lost');
 assert.equal(exportFidelity({tier:'3d',anchorOffset:0.2}).verdict,
  'fail-ground-anchor')});
test('catalog denominators and lod hysteresis',()=>{
 assert.equal(catalogDenominators({presets:4962,cards:3397,
  variants:100}).verdict,'ok');
 assert.equal(catalogDenominators({presets:10,cards:20,variants:0})
  .verdict,'fail-cards-over-presets');
 // inside band: no thrash either direction
 assert.equal(lodStep(0,14.2+0.2),0);
 assert.equal(lodStep(1,14.2-0.2),1);
 assert.equal(lodStep(0,20),3);
 assert.equal(lodStep(3,5),0)});
