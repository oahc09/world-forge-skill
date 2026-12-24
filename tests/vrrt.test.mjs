import {test} from 'node:test';import assert from 'node:assert/strict';
import{allocateRayBudget,temporalGradient,accumulateHistory,
 groupByDirection,auditRelightablePair,orderReuse,cacheEligible,
 auditDenoiseInput,perfComparison}from'../adapters/threejs/detail/vrrt.js';

test('budget constant, need gets more, sum exact',()=>{
 const px=[{disoccluded:true},{},{},{active:false}];
 const r=allocateRayBudget(px,{avgSpp:1});
 assert.equal(r.budget,3);assert.equal(r.spent,3);
 assert.equal(r.spp[3],0);assert.ok(r.spp[0]>r.spp[1])});
test('spp capped, surplus redistributed exact',()=>{
 const px=[{gradient:100},{},{}];
 const r=allocateRayBudget(px,{avgSpp:4,maxSpp:4});
 assert.ok(r.spp.every(s=>s<=4));assert.equal(r.spent,12)});
test('gradient prepass samples sparse, invalid is disoccluded',()=>{
 const n=64,curr=Array(n).fill(1),prev=Array(n).fill(0);
 const valid=Array(n).fill(true);valid[0]=false;
 const r=temporalGradient({curr,prev,valid,tile:8,width:8});
 assert.equal(r.sampled,1);assert.equal(r.disoccluded[0],true);
 assert.ok(r.gradient.some(g=>g===1))});
test('history: disocclusion resets, zero spp keeps',()=>{
 assert.deepEqual(accumulateHistory({history:0,count:60,value:1,
  spp:4,disoccluded:true}),{value:1,count:4});
 assert.deepEqual(accumulateHistory({history:0.5,count:10,value:1,
  spp:0}),{value:0.5,count:10});
 const r=accumulateHistory({history:0,count:3,value:1,spp:1});
 assert.equal(r.value,0.25);assert.equal(r.count,4)});
test('direction grouping stable and binned',()=>{
 const g=groupByDirection([{dir:[1,0,0]},{dir:[1,0,0.1]},
  {dir:[-1,0,0]}],8);
 assert.equal(g.reduce((s,x)=>s+x.indices.length,0),3);
 assert.ok(g.length>=2)});
test('relightable pair needs same transform, coverage, material',()=>{
 const base={gaussians:[{center:[0,0,0],albedo:[1,0,0],
   normal:[0,1,0],roughness:0.5}],
  proxyBox:{min:[-1,-1,-1],max:[1,1,1]},
  gaussianTransform:{p:[0,0,0]},proxyTransform:{p:[0,0,0]}};
 assert.equal(auditRelightablePair(base).relightable,true);
 assert.equal(auditRelightablePair({...base,
  proxyTransform:{p:[1,0,0]}}).relightable,false)});
test('order reuse only stable view and static scene',()=>{
 assert.equal(orderReuse({viewAngleDeltaDeg:1,sceneMoved:false}).reuse,true);
 assert.equal(orderReuse({viewAngleDeltaDeg:1,sceneMoved:true}).reuse,false);
 assert.equal(orderReuse({viewAngleDeltaDeg:9,sceneMoved:false}).reuse,false)});
test('cache eligibility excludes primary and glossy',()=>{
 assert.equal(cacheEligible({roughness:0.9,bounce:1,hitDistance:2}).eligible,true);
 assert.equal(cacheEligible({roughness:0.05,bounce:1,hitDistance:2}).eligible,false);
 assert.equal(cacheEligible({roughness:0.9,bounce:0,hitDistance:2}).eligible,false)});
test('zero spp without history is a hole',()=>{
 const r=auditDenoiseInput([{spp:0,historyValid:true},
  {spp:0,historyValid:false},{spp:4,historyValid:false}]);
 assert.equal(r.holes,1);assert.equal(r.ok,false);
 assert.equal(r.totalSpp,4)});
test('perf speedup not pure when shading differs',()=>{
 const r=perfComparison({a:[80,90,100],b:[120,135,150],
  sameAssets:true,samePath:true,shadingDiffers:true});
 assert.equal(r.speedup,1.5);assert.equal(r.comparable,true);
 assert.equal(r.pureSamplingGain,false)});
