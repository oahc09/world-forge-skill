import {test} from 'node:test';import assert from 'node:assert/strict';
import{exactEdt,intrinsicRecovery,affinityArrival,revealCount,shelterField,
 groundFootprint,liftedOutline,overhangFilaments,antiStraightCut,
 paletteConservationAudit,packPhaseMap,unpackPhaseMap,albedoInvarianceAudit,
 windFlipAudit}from'../adapters/threejs/detail/pixel-phase.js';
const rect=(w,h,x0,y0,x1,y1,id=1)=>{const g=new Int32Array(w*h).fill(-1);
 for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)g[y*w+x]=id;return g};

test('EDT exact: center of 9x9 block distance, background zero',()=>{
 const m=Array.from(rect(11,11,1,1,10,10),v=>v>=0?1:0),d=exactEdt(m,11,11);
 assert.equal(d[5*11+5],5);assert.equal(d[0],0);assert.equal(d[1*11+1],1)});
test('intrinsic: clusters, outline is boundary, height peaks inside',()=>{
 const g=rect(12,10,2,2,10,8);g[4*12+4]=2; // island id inside
 const r=intrinsicRecovery(g,12,10);
 assert.equal(r.clusters.length,2);
 assert.equal(r.outline[2*12+2],1);assert.equal(r.outline[5*12+6],0);
 assert.ok(r.height[5*12+6]>r.height[2*12+2])});
test('albedo invariance: recoloring ids same partition, same geometry',()=>{
 const a=rect(10,10,2,2,8,8,1),b=rect(10,10,2,2,8,8,7);
 assert.equal(albedoInvarianceAudit(a,b,10,10).same,true)});
test('affinity sign flip: snow cavity late vs moss cavity first',()=>{
 const g=rect(14,12,2,2,12,10),geo=intrinsicRecovery(g,14,12);
 const sh=new Float64Array(14*12);
 const base={normal:0.45,curvature:0.15,distance:0.35,exposure:0.35};
 const snow=affinityArrival(geo,sh,14,12,{...base,cavity:-0.35});
 const moss=affinityArrival(geo,sh,14,12,{...base,cavity:0.6});
 // most-cavity pixel: moss arrival <= snow arrival
 let mi=0;for(let i=0;i<14*12;i++)if(geo.cavity[i]>geo.cavity[mi])mi=i;
 assert.ok(moss.arrival[mi]<=snow.arrival[mi]+1e-9);
 for(let i=0;i<14*12;i++)if(geo.mask[i]){
   assert.ok(snow.stage[i]>=1&&snow.stage[i]<=4);
   assert.ok(snow.rank[i]>=1&&snow.rank[i]<=254)}});
test('reveal monotone in progress, full at 1',()=>{
 const g=rect(10,10,1,1,9,9),geo=intrinsicRecovery(g,10,10);
 const a=affinityArrival(geo,new Float64Array(100),10,10,
  {normal:1,curvature:0,cavity:0,distance:0,exposure:0});
 let prev=-1;for(const p of[0,0.25,0.5,0.75,1]){
   const n=revealCount(a.arrival,p);assert.ok(n>=prev);prev=n}
 assert.equal(prev,64)});
test('shelter: blocker shelters downwind, flip mirrors on symmetric scene',()=>{
 const w=15,h=12,b=new Uint8Array(w*h);b[2*w+7]=1;
 const s=shelterField(b,w,h,{slope:0.5});
 assert.ok(s[6*w+9]>0);assert.equal(s[6*w+2],0);
 const f=windFlipAudit(b,w,h,0.5);assert.equal(f.left,f.right)});
test('footprint projects down by height (oblique top-down)',()=>{
 const m=new Uint8Array(100);m[2*10+5]=1;
 const fp=groundFootprint(m,10,10,4);assert.equal(fp[6*10+5],1);
 assert.equal(fp[2*10+5],0)});
test('lifted outline re-wraps above cap, buried outline removed',()=>{
 const w=8,h=8,o=new Uint8Array(w*h),cap=new Uint8Array(w*h);
 o[3*w+4]=1;cap[3*w+4]=1;const out=liftedOutline(o,cap,w,h);
 assert.equal(out[2*w+4],1);assert.equal(out[3*w+4],0)});
test('overhang only from down-facing, deterministic',()=>{
 const g=rect(12,12,3,3,9,7),geo=intrinsicRecovery(g,12,12);
 const a=overhangFilaments(geo,12,12,{seed:3}),b=overhangFilaments(geo,12,12,{seed:3});
 assert.deepEqual([...a],[...b]);
 assert.ok(a.some(v=>v===1))});
test('anti-straight-cut perturbs long straight boundary only',()=>{
 const w=20,h=6,a=new Float64Array(w*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)a[y*w+x]=x<10?0.1:0.9;
 const out=antiStraightCut(a,w,h,{runMin:4});
 assert.ok([...out].some((v,i)=>v!==a[i]));
 for(let i=0;i<w*h;i++)assert.ok(Math.abs(out[i]-a[i])<=0.031)});
test('palette conservation: LUT replacement ok, blend leak caught',()=>{
 const src=[1,1,2,2],lut={1:5,2:6};
 assert.equal(paletteConservationAudit(src,[5,5,6,6],lut).ok,true);
 const badA=paletteConservationAudit(src,[5,99,6,6],lut);
 assert.equal(badA.ok,false);assert.deepEqual(badA.leaked,[99])});
test('phase map round-trip and field validation',()=>{
 const px=packPhaseMap({rank:200,tone:3,stage:4,flags:5,crack:220});
 assert.deepEqual(unpackPhaseMap(px),{rank:200,tone:3,stage:4,flags:5,crack:220});
 assert.throws(()=>packPhaseMap({rank:0,tone:9,stage:1}),RangeError);
 assert.throws(()=>affinityArrival(intrinsicRecovery(rect(4,4,0,0,4,4),4,4),
  new Float64Array(16),4,4,{normal:NaN,curvature:0,cavity:0,distance:0,exposure:0}),RangeError)});
