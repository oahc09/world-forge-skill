import{test}from'node:test';import assert from'node:assert/strict';
import{ringRadius,wrapZ,bend,unbend,seamAudit,mistIntegral,surge,sheetShift,dropAudit,mirrorShift,streakMix,pathFollow,leapState,wingPhase,placementPick,fadeMove,adaptiveScale,dripEvent}from'../adapters/threejs/detail/neon-river.js';

test('bend unbend inverse and wrap',()=>{
  const L=220;assert.ok(Math.abs(ringRadius(L)-L/Math.PI)<1e-9);
  const p={x:10.5,y:3,z:-40},q=unbend(bend(p,L),L);
  assert.ok(Math.abs(q.x-p.x)<1e-9&&Math.abs(q.z-p.z)<1e-9);
  assert.equal(wrapZ(0,0,L),0);
  assert.ok(Math.abs(wrapZ(100,30,L)-(-90))<1e-9);
  assert.ok(seamAudit({L,cyclesPerRepeat:40,seamDistance:110,hazeDistance:90}).ok);
  assert.ok(!seamAudit({L,cyclesPerRepeat:40.5,seamDistance:110,hazeDistance:90}).ok);
});
test('mist integral height decay and glow burns through',()=>{
  const low=mistIntegral({camY:1,dirY:0,dist:60});
  const high=mistIntegral({camY:8,dirY:0,dist:60});
  assert.ok(low.alpha>high.alpha&&low.alpha<1);
  assert.ok(mistIntegral({camY:1,dirY:0,dist:60,glow:1}).effectiveAlpha<low.alpha);
  assert.equal(mistIntegral({camY:1,dirY:1,dist:60}).tau<low.tau,true);
});
test('surge front travels and decays',()=>{
  assert.equal(surge({z:0,y:0,z0:0,age:-1}),0);
  const near=surge({z:9,y:0,z0:0,age:1});
  const far=surge({z:40,y:0,z0:0,age:1});
  assert.ok(near>far);
  assert.ok(surge({z:9,y:5,z0:0,age:1})<near);
});
test('sheet shift cells plus fraction, drop budget',()=>{
  assert.deepEqual(sheetShift(0.03,0.05,0.04),{cells:2,frac:0});
  const s=sheetShift(0,0.05,0.04);assert.equal(s.cells,1);assert.ok(Math.abs(s.frac-0.01)<1e-9);
  const d=dropAudit([{k:1,r:0.1},{k:1,r:-0.1},{k:0,r:0.1}],1);
  assert.equal(d.live,2);assert.equal(d.overflow,1);assert.equal(d.silentDrops,1);
});
test('mirror shift asymmetry and streak near',()=>{
  const m=mirrorShift({slopeForward:0.1,slopeSide:0.1,viewY:0.1,fovX:1,fovY:1});
  assert.ok(m.dv>m.du);
  assert.ok(streakMix(4)>streakMix(60));
});
test('path follow arclength and leap ballistic',()=>{
  const path=[{x:0,y:0,z:0},{x:0,y:1,z:1},{x:0,y:0,z:2}];
  const seg=Math.SQRT2;
  const mid=pathFollow(path,seg);
  assert.ok(Math.abs(mid.y-1)<1e-9);
  assert.deepEqual(pathFollow(path,99),path[0]);
  const leap=leapState({vy:4.905,t:0.5});
  assert.ok(Math.abs(leap.vy)<1e-9&&leap.airborne);
  assert.ok(Math.abs(leap.flightT-1)<1e-9);
});
test('wing tip trails root',()=>{
  assert.equal(wingPhase({span01:0,t:0.3}),0);
  assert.notEqual(wingPhase({span01:1,t:0}),wingPhase({span01:0.5,t:0}));
  assert.throws(()=>wingPhase({span01:2,t:0}),RangeError);
});
test('placement avoids UI and light pool, fade swap, adaptive floor',()=>{
  const pick=placementPick([{x:0.5,y:0.9,size:10},{x:0.5,y:0.5,size:5}],
    {uiRects:[{x0:0,y0:0.8,x1:1,y1:1}]});
  assert.equal(pick.size,5);
  assert.equal(fadeMove(0.5).alpha,1);assert.ok(fadeMove(0.5).swap);
  assert.equal(adaptiveScale({fps:20,scale:0.63}),0.62);
  assert.ok(adaptiveScale({fps:60,scale:0.9})>0.9);
});
test('drip ring and bell same event',()=>{
  const d=dripEvent({fallHeight:4.905});
  assert.ok(Math.abs(d.tLand-1)<1e-9&&d.ringAt===d.bellAt);
});
