import {test} from 'node:test'; import assert from 'node:assert';
import {roomGraphGenerate,roomGraphAudit,stillPoolLedger,tilePhase,
  auditTileWrap,tileMoireFade,wadeSpeedFactor,wadeStep}
  from '../adapters/threejs/detail/poolroom-kernels.js';

test('room graph: connected, loops present, doors aligned by construction',()=>{
  const g=roomGraphGenerate({cols:4,rows:3,seed:7,loopProb:0.5,moduleM:6,doorWidthM:1.2});
  const a=roomGraphAudit(g);
  assert.equal(a.pass,true);
  assert.equal(a.components,1);
  assert.ok(a.loopCount>0);
  assert.ok(g.edges.every(e=>e.doorOffsetA===e.doorOffsetB));
  // deterministic: same seed, same graph
  assert.deepEqual(roomGraphGenerate({cols:4,rows:3,seed:7,loopProb:0.5,moduleM:6,doorWidthM:1.2}),g);
});
test('room graph loopProb 0 is a pure tree (no loops, dead ends exist)',()=>{
  const a=roomGraphAudit(roomGraphGenerate({cols:3,rows:3,seed:3,loopProb:0}));
  assert.equal(a.loopCount,0);
  assert.equal(a.edges,a.rooms-1);
  assert.ok(a.deadEnds>=2);
});
test('room audit catches disconnected and misaligned-door negative controls',()=>{
  const rooms=[0,1,2].map(id=>({id}));
  const disc=roomGraphAudit({rooms,moduleM:6,edges:[
    {a:0,b:1,doorOffsetA:3,doorOffsetB:3,doorWidthM:1.2}]});
  assert.equal(disc.pass,false);
  assert.ok(disc.issues.some(i=>i.kind==='disconnected'));
  const mis=roomGraphAudit({rooms:rooms.slice(0,2),moduleM:6,edges:[
    {a:0,b:1,doorOffsetA:2,doorOffsetB:3.5,doorWidthM:1.2}]});
  assert.ok(mis.issues.some(i=>i.kind==='door-misaligned'));
  const out=roomGraphAudit({rooms:rooms.slice(0,2),moduleM:6,edges:[
    {a:0,b:1,doorOffsetA:5.8,doorOffsetB:5.8,doorWidthM:1.2}]});
  assert.ok(out.issues.some(i=>i.kind==='door-out-of-wall'));
  assert.throws(()=>roomGraphGenerate({cols:2,rows:2,loopProb:1.5}),RangeError);
  assert.throws(()=>roomGraphGenerate({cols:2,rows:2,moduleM:1,doorWidthM:1.2}),RangeError);
});
test('still pool ledger conserves energy per channel',()=>{
  const l=stillPoolLedger({depthM:1.5,viewCos:0.8,
    absorptionPerM:[0.45,0.08,0.02],causticFraction:0.35});
  l.energyResidual.forEach(r=>assert.ok(Math.abs(r)<1e-12));
  l.toFloor.forEach((v,i)=>assert.ok(Math.abs(l.caustic[i]+l.diffuse[i]-v)<1e-12));
  // red absorbed most: floor light shifts cyan with depth
  assert.ok(l.beer[0]<l.beer[1]&&l.beer[1]<l.beer[2]);
});
test('grazing view is a mirror, top view mostly transmits',()=>{
  const base={depthM:1,absorptionPerM:[0.1,0.05,0.02],causticFraction:0.2};
  const graze=stillPoolLedger({...base,viewCos:0.02});
  const top=stillPoolLedger({...base,viewCos:1});
  assert.ok(graze.reflectance>0.8);
  assert.ok(top.reflectance<0.03); // F0 of water ~0.02
  assert.ok(graze.pathM>top.pathM); // slanted path longer
  assert.throws(()=>stillPoolLedger({...base,viewCos:0}),RangeError);
  assert.throws(()=>stillPoolLedger({...base,viewCos:0.5,causticFraction:1.2}),RangeError); // 分账超支
  assert.throws(()=>stillPoolLedger({...base,viewCos:0.5,depthM:0}),RangeError);
});
test('tile phase is world-anchored and grout-aware',()=>{
  const p=tilePhase(2.3,{tileSizeM:0.5,groutWidthM:0.01});
  assert.equal(p.tileIndex,4);
  assert.ok(Math.abs(p.localM-0.3)<1e-12);
  assert.equal(tilePhase(2.0,{tileSizeM:0.5,groutWidthM:0.01}).inGrout,true);
  assert.equal(tilePhase(2.25,{tileSizeM:0.5,groutWidthM:0.01}).inGrout,false);
  // same world phase on both sides of a corner: coordinate decides, not wall
  assert.equal(tilePhase(-0.25,{tileSizeM:0.5}).tileIndex,-1);
  assert.throws(()=>tilePhase(0,{tileSizeM:0.5,groutWidthM:0.5}),RangeError);
});
test('tile wrap audit: aligned perimeter passes, misaligned corner fails unless cut declared',()=>{
  assert.equal(auditTileWrap({segmentsM:[3,2,3,2],tileSizeM:0.5}).pass,true);
  const bad=auditTileWrap({segmentsM:[3.2,2],tileSizeM:0.5});
  assert.equal(bad.pass,false);
  assert.ok(Math.abs(bad.corners[0].misalignM-0.2)<1e-9);
  assert.equal(auditTileWrap({segmentsM:[3.2,2],tileSizeM:0.5,cutDeclared:[0]}).pass,true);
});
test('moire fade: full contrast near, gone far, monotone in distance',()=>{
  const near=tileMoireFade({tileSizeM:0.1,distanceM:2,screenHeightPx:1080,fovDeg:60});
  const far=tileMoireFade({tileSizeM:0.1,distanceM:100,screenHeightPx:1080,fovDeg:60});
  assert.equal(near.groutFade,1);
  assert.equal(far.groutFade,0);
  let prev=Infinity;
  for(const d of [2,10,25,50,100]){
    const f=tileMoireFade({tileSizeM:0.1,distanceM:d,screenHeightPx:1080,fovDeg:60}).groutFade;
    assert.ok(f<=prev); prev=f;
  }
  assert.throws(()=>tileMoireFade({tileSizeM:0.25,distanceM:0,screenHeightPx:1080,fovDeg:60}),RangeError);
});
const ENV={drySpeedMps:3,wadeK:1.2,tauSec:0.25,radiusM:0.3,depthM:0,eyeHeightM:1.6,walls:[]};
test('wade speed factor: dry=1, deeper slower, monotone',()=>{
  assert.equal(wadeSpeedFactor(0,{wadeK:1.2}),1);
  assert.ok(wadeSpeedFactor(1,{wadeK:1.2})<wadeSpeedFactor(0.5,{wadeK:1.2}));
  assert.throws(()=>wadeSpeedFactor(-0.1,{wadeK:1.2}),RangeError);
});
test('wade step is frame-rate independent (analytic integral)',()=>{
  const run=(hz)=>{ let s={x:0,z:0,vx:0,vz:0};
    for(let i=0;i<hz;i++) s=wadeStep(s,{moveX:1,moveZ:0},1/hz,ENV);
    return s; };
  const a=run(30),b=run(120),c=run(7);
  assert.ok(Math.abs(a.x-b.x)<1e-9);
  assert.ok(Math.abs(a.x-c.x)<1e-9);
  assert.ok(Math.abs(a.vx-b.vx)<1e-9);
});
test('wade step: deep water slower and eye sinks; input over-magnitude throws',()=>{
  const dry=wadeStep({x:0,z:0,vx:3,vz:0},{moveX:1,moveZ:0},1,ENV);
  const deep=wadeStep({x:0,z:0,vx:3,vz:0},{moveX:1,moveZ:0},1,{...ENV,depthM:1.2});
  assert.ok(deep.x<dry.x);
  assert.ok(deep.eyeY<dry.eyeY);
  assert.throws(()=>wadeStep({x:0,z:0,vx:0,vz:0},{moveX:1,moveZ:1},0.1,ENV),RangeError);
  assert.throws(()=>wadeStep({x:0,z:0,vx:0,vz:0},{moveX:1,moveZ:0},0,ENV),RangeError);
});
test('wall collision slides along wall instead of sticking',()=>{
  const walls=[{minX:1,maxX:1.4,minZ:-5,maxZ:5}];
  let s={x:0.6,z:0,vx:0,vz:0};
  for(let i=0;i<60;i++) s=wadeStep(s,{moveX:0.7071,moveZ:0.7071},1/60,{...ENV,walls});
  assert.ok(s.x<=1-ENV.radiusM+1e-9); // never penetrates
  assert.ok(s.z>0.5);                  // kept sliding in z
});
