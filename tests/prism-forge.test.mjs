import {test} from 'node:test';import assert from 'node:assert/strict';
import{profileVolume,fillHeight,tiltSurface,beerLambert,
 auditMaterialPreset,causticEstimate,labelWrap,auditDependencyBake}
 from'../adapters/threejs/detail/prism-forge.js';

const cyl=[{y:0,r:1},{y:2,r:1}];
test('cylinder volume analytic, fill inverse exact',()=>{
 assert.ok(Math.abs(profileVolume(cyl,2)-2*Math.PI)<1e-12);
 const f=fillHeight(cyl,Math.PI);
 assert.ok(Math.abs(f.height-1)<1e-9);assert.equal(f.overflow,0)});
test('tapered glass: same volume sits higher than cylinder guess',()=>{
 const cone=[{y:0,r:0.5},{y:2,r:1}];
 const f=fillHeight(cone,profileVolume(cone,2)/2);
 assert.ok(f.height>1)});
test('overflow reported, not clamped silently',()=>{
 const f=fillHeight(cyl,100);
 assert.equal(f.height,2);assert.ok(f.overflow>90)});
test('tilt: low side rises, spill angle exact',()=>{
 const t=tiltSurface({rimHeight:2,rimRadius:1,fill:1.5,angleDeg:0});
 assert.equal(t.spills,false);assert.ok(Math.abs(t.maxAngleDeg-
   Math.atan(0.5)*180/Math.PI)<1e-9);
 assert.equal(tiltSurface({rimHeight:2,rimRadius:1,fill:1.5,
   angleDeg:40}).spills,true)});
test('beer-lambert: zero thickness clear, thicker darker monotone',()=>{
 assert.deepEqual(beerLambert([1,2,3],0),[1,1,1]);
 const a=beerLambert([0.5,1,2],1),b=beerLambert([0.5,1,2],2);
 assert.ok(a.every((c,i)=>c>b[i]&&c<1))});
test('preset audit: tint without thickness not comparable',()=>{
 assert.equal(auditMaterialPreset({ior:1.5,sigma:[0,0,0],
   referenceThickness:0.01,roughness:0.05}).ok,true);
 const bad=auditMaterialPreset({ior:1.5,sigma:[1,0,0],roughness:0});
 assert.equal(bad.ok,false);assert.ok(bad.issues.length>=1)});
test('caustic gain is area ratio times transmission, mode declared',()=>{
 const c=causticEstimate({apertureArea:4,focusArea:1,
   transmission:0.5,mode:'fake'});
 assert.equal(c.gain,2);assert.equal(c.concentrated,true);
 assert.throws(()=>causticEstimate({apertureArea:1,focusArea:1,
   transmission:1}))});
test('label wrap: cylinder no distortion, cone needs prewarp',()=>{
 const flat=labelWrap({radiusTop:1,radiusBottom:1,labelWidth:Math.PI,
   labelHeight:1});
 assert.ok(Math.abs(flat.wrapAngleDeg-180)<1e-9);
 assert.equal(flat.needsPrewarp,false);
 assert.equal(labelWrap({radiusTop:0.5,radiusBottom:1,
   labelWidth:1,labelHeight:1}).needsPrewarp,true)});
test('dependency bake: silent procedural node breaks portability',()=>{
 const r=auditDependencyBake([{id:'caustic',procedural:true},
   {id:'glass',procedural:true,baked:true},
   {id:'label',procedural:true,declared:true}]);
 assert.equal(r.portable,false);assert.deepEqual(r.unbaked,['caustic']);
 assert.deepEqual(r.declared,['label']);assert.equal(r.baked,1)});
test('domain errors throw',()=>{
 assert.throws(()=>profileVolume([{y:0,r:1}],1));
 assert.throws(()=>beerLambert([1,2],1));
 assert.throws(()=>tiltSurface({rimHeight:1,rimRadius:0,fill:0,
   angleDeg:0}))});
