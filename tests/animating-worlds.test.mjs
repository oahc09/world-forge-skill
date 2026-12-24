import {test} from 'node:test';import assert from 'node:assert/strict';
import{applyElementEdit,choreographedJourney,temporalMeshSample,opticalCamera,
 scalePullback,twoSurfaceRefraction,fiberDeflection,detachmentTumble,
 axisLocalityAudit,worldReuseAudit}from'../adapters/threejs/detail/animating-worlds.js';

test('element edit local, keep preserved',()=>{
 const w={scarf:{color:'red',keep:true},light:{ev:10},cam:{fov:40}};
 const r=applyElementEdit(w,'light',{ev:11});
 assert.equal(r.local,true);assert.deepEqual(r.changed,['light']);
 assert.deepEqual(r.keepViolated,[])});
test('catch event emerges from force schedule',()=>{
 const r=choreographedJourney({from:[0,0,0],to:[1,0,0],
  forces:[{t0:0,t1:2,force:[2,0,0]},{t0:2,t1:4,force:[-2,0,0]}]});
 assert.equal(r.caught,true);assert.ok(r.tCatch>0&&r.tCatch<4);
 const miss=choreographedJourney({from:[0,0,0],to:[9,9,9],forces:[],maxT:1});
 assert.equal(miss.caught,false)});
test('temporal mesh morphs and renormalizes normals',()=>{
 const r=temporalMeshSample([0,0,0],[2,0,0],[1,0,0],[0,1,0],0.5);
 assert.deepEqual(r.positions,[1,0,0]);
 assert.ok(Math.abs(Math.hypot(...r.normals)-1)<1e-9)});
test('optical camera aperture ratio and reciprocal focus',()=>{
 const c=opticalCamera({boom:10,headAz:0,headEl:0,zoomMm:50,focusDist:4});
 assert.equal(c.apertureMm,10);assert.equal(c.focusReciprocal,0.25);
 assert.ok(Math.abs(c.eye[2]-10)<1e-9)});
test('scale pullback log midpoint is geometric mean',()=>{
 assert.ok(Math.abs(scalePullback(0.001,1000,0.5)-1)<1e-9);
 assert.equal(scalePullback(1,10,0),1)});
test('two-surface refraction exits parallel, TIR flagged',()=>{
 const r=twoSurfaceRefraction(30,1,1.5);
 assert.equal(r.tir,false);assert.ok(Math.abs(r.exitDeg-30)<1e-9);
 assert.equal(twoSurfaceRefraction(60,1.5,1).tir,true)});
test('fiber deflection ordering by stiffness and drag',()=>{
 const soft=fiberDeflection({stiffness:1,airDrag:1,wind:2,length:1});
 const stiff=fiberDeflection({stiffness:4,airDrag:1,wind:2,length:1});
 assert.ok(soft>stiff)});
test('detachment tumble from state',()=>{
 const r=detachmentTumble({velocity:[3,4,0],spin:2,steps:60});
 assert.equal(r.speed,5);assert.ok(Math.abs(r.angleRad-2)<1e-9)});
test('axis locality audit catches leak',()=>{
 const b={lighting:{ev:1},weather:{rain:0},camera:{fov:40}};
 const a={lighting:{ev:2},weather:{rain:0},camera:{fov:40}};
 assert.equal(axisLocalityAudit(b,a,'lighting').local,true);
 const leak={...a,weather:{rain:1}};
 assert.deepEqual(axisLocalityAudit(b,leak,'lighting').leaked,['weather'])});
test('world reuse completeness',()=>{
 const r=worldReuseAudit([{id:'goat'},{id:'stall'}],
  [{id:'goat',interactable:true}],['stall']);
 assert.equal(r.complete,true);
 assert.equal(worldReuseAudit([{id:'x'}],[]).complete,false)});
