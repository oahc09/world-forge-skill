import {test} from 'node:test';import assert from 'node:assert';
import {planAudit,fitsYear,cookState,ageState,stateAudit,
 leastFinished,pantryAudit,hangPlacement,tableItemAudit,idleAudit}
 from '../adapters/threejs/detail/foods.js';

test('plan JSON, left range throws, uncuttable cut flagged',()=>{
  assert.equal(planAudit({kind:'loaf',seed:7,left:0.6}).cut,true);
  assert.equal(planAudit({kind:'soup',left:0.5,cuttable:false}).verdict,
    'not-cuttable');
  assert.throws(()=>planAudit({kind:'loaf',left:0.05}))});
test('anachronism: dish year and ingredient arrival per region',()=>{
  assert.equal(fitsYear({dishYear:1500,tableYear:1450}).verdict,
    'dish-not-invented');
  const r=fitsYear({dishYear:1400,tableYear:1450,region:'naples',
    arrivals:[{ingredient:'tomato',year:1550}]});
  assert.equal(r.fits,false);assert.deepEqual(r.late,['tomato']);
  assert.equal(fitsYear({dishYear:1400,tableYear:1600}).fits,true)});
test('cook: thick lags thin, wet caps 100 and never browns',()=>{
  const thin=cookState({method:'bake',tempC:180,minutes:30,thicknessCm:2});
  const thick=cookState({method:'bake',tempC:180,minutes:30,thicknessCm:8});
  assert.ok(thin.core>thick.core);
  const boiled=cookState({method:'boil',tempC:200,minutes:120});
  assert.ok(boiled.core<=100);assert.equal(boiled.brown,0);
  assert.equal(cookState({method:'bake',tempC:260,minutes:300}).verdict,
    'charcoal');
  assert.throws(()=>cookState({method:'microwave',tempC:100,minutes:5}))});
test('dough rises then sets; scrub pure in minutes',()=>{
  const a=cookState({method:'bake',tempC:180,minutes:15,dough:true});
  const b=cookState({method:'bake',tempC:180,minutes:15,dough:true});
  assert.deepEqual(a,b);assert.ok(a.rise>0)});
test('age: berries before apples, honey outlasts, covered slows mould',()=>{
  const berry=ageState({days:4,perish:3,humidity:0.9});
  const apple=ageState({days:4,perish:1,humidity:0.9});
  const honey=ageState({days:60,perish:0.01,humidity:0.9});
  assert.ok(berry.mould>apple.mould);
  assert.equal(honey.verdict,'fresh');
  assert.ok(ageState({days:9,humidity:0.9,covered:true}).mould
    <ageState({days:9,humidity:0.9}).mould);
  assert.equal(ageState({days:0}).verdict,'fresh')});
test('state ranges and least-finished part, not average',()=>{
  assert.equal(stateAudit({cook:0.5,brown:2.5}).ok,true);
  assert.throws(()=>stateAudit({brown:3.5}));
  assert.throws(()=>stateAudit({mould:1.2}));
  assert.equal(leastFinished([{name:'crust',doneness:1},
    {name:'centre',doneness:0.4}]).name,'centre')});
test('pantry capacity, one draw per dish, glass +1, no rebuild',()=>{
  const p=pantryAudit({capacity:91,used:40,
    dishes:[{},{glass:true},{}]});
  assert.equal(p.draws,4);assert.equal(p.free,51);
  assert.equal(p.geometryRebuild,false);
  assert.equal(p.shadowNeedsUpdate,true);
  assert.throws(()=>pantryAudit({capacity:10,used:11}))});
test('hang placement and table tuple',()=>{
  assert.equal(hangPlacement({nailY:2,hangs:0.35}).groupY,1.65);
  assert.equal(tableItemAudit(['loaf',0.2,-0.1,1.2,0.6,0]).hanging,false);
  assert.equal(tableItemAudit(['onionrope',0,0,0,1,0.4]).hanging,true);
  assert.throws(()=>tableItemAudit(['loaf',0,0]))});
test('idle: no redraw unchanged, steam one draw host time',()=>{
  assert.equal(idleAudit({changed:false,secondsSinceChange:5}).redraw,false);
  assert.equal(idleAudit({changed:true,secondsSinceChange:1}).redraw,true);
  assert.equal(idleAudit({changed:true,secondsSinceChange:0}).steamDraws,1)});
