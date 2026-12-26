import{test}from'node:test';import assert from'node:assert/strict';
import{lookDeltaAudit,causticRole,footprintGuard,coverAudit,laplace9,
 waveAudit,flowClockAudit,patchUploadAudit,impactLedger,sheetMargin,
 depthEdge,slideAudit,mirrorAudit}
 from'../adapters/threejs/detail/stylized-water.js';
const near=(a,b,e=1e-9)=>assert.ok(Math.abs(a-b)<e,`${a}!=${b}`);

test('look sparse delta, baseline, unknown key throws',()=>{
 const d={a:1,b:2,c:3};
 assert.equal(lookDeltaAudit(d,{}).isBaseline,true);
 const r=lookDeltaAudit(d,{b:9});
 assert.equal(r.changed,1);assert.equal(r.resolved.a,1);
 assert.equal(r.resolved.b,9);near(r.sparsity,2/3);
 assert.throws(()=>lookDeltaAudit(d,{zz:1}),RangeError);});

test('caustic lift remaps bed->surface, jitter0 grid, paint/light',()=>{
 const bed=causticRole({lift:0,line:2});
 assert.equal(bed.bedShare,1);assert.equal(bed.paint,0);
 const surf=causticRole({lift:1,jitter:0,line:2.5});
 assert.equal(surf.surfaceShare,1);assert.equal(surf.gridness,1);
 assert.equal(surf.paint,1);near(surf.lightOverflow,1.5);
 assert.ok(causticRole({jitter:.5}).gridness<.01);});

test('footprint guard caps sharpness, monotonic in fwidth',()=>{
 assert.equal(footprintGuard(24,0).capped,false);
 const a=footprintGuard(120,.01),b=footprintGuard(120,.1);
 assert.ok(a.capped&&b.capped);assert.ok(b.effective<a.effective);
 near(b.effective,8.5);assert.equal(footprintGuard(10,.5).degenerate,true);});

test('cover rises with crust, cleared by broken, split gates',()=>{
 assert.ok(coverAudit({crust:.8}).covered>
  coverAudit({crust:.2}).covered);
 assert.equal(coverAudit({crust:1,broken:1}).covered,0);
 const open=coverAudit({crust:1,split:0,painted:1});
 const shut=coverAudit({crust:1,split:1,painted:1});
 assert.equal(open.causticThrough,1);
 assert.equal(shut.causticThrough,0);});

test('laplace9 constant field zero, peak negative',()=>{
 near(laplace9(2,[2,2,2,2],[2,2,2,2]),0);
 assert.ok(laplace9(1,[0,0,0,0],[0,0,0,0])<0);
 assert.throws(()=>laplace9(0,[0],[0]),RangeError);});

test('wave CFL and limited height bounded near-identity small',()=>{
 const w=waveAudit({speed:1.48,dt:1/120,dx:.01875});
 assert.ok(w.stable);near(w.k,(1.48/120/.01875)**2,1e-12);
 assert.equal(waveAudit({speed:10,dt:1/60,dx:.01}).stable,false);
 near(w.limited(.001),.001,1e-5);
 assert.ok(Math.abs(w.limited(100))<.36);
 assert.ok(w.limited(2)>w.limited(1));});

test('flow clock separate from wave clock',()=>{
 const ice=flowClockAudit({flow:0});
 assert.equal(ice.driftAdvance,0);assert.ok(ice.waveAdvance>0);
 assert.equal(ice.frozen,true);});

test('patch upload union previous, tile aligned, empty null',()=>{
 assert.equal(patchUploadAudit(null,null).upload,null);
 const r=patchUploadAudit({x:100,z:100,endX:110,endZ:110},
  {x:200,z:50,endX:205,endZ:55});
 assert.ok(r.aligned);assert.ok(r.upload.x<=100);
 assert.ok(r.upload.endX>=205);assert.equal(r.upload.x%16,0);});

test('impact ledger paired signs net zero',()=>{
 const l=impactLedger(1);
 assert.ok(l.press<0&&l.rebound>0&&l.retreat<0&&l.ring>0);
 near(l.netCenter,0);near(l.foamDecay,.934);});

test('sheet margin tears with age and stretch',()=>{
 assert.equal(sheetMargin({strength:.2,age:0,stretch:1}).torn,false);
 assert.equal(sheetMargin({strength:.2,age:.3,stretch:1}).torn,true);
 assert.ok(sheetMargin({strength:.2,age:.1,stretch:4}).margin<
  sheetMargin({strength:.2,age:.1,stretch:0}).margin);});

test('depth edge flat zero, fold positive',()=>{
 assert.equal(depthEdge(.5,.4,.6,.45,.55).edge,0);
 assert.ok(depthEdge(.5,.5,.5,.5,.9).bend>=0);
 assert.ok(depthEdge(.9,.9,.9,.9,.99).edge>=0);});

test('slide grabbed key owned by user, endpoint exact',()=>{
 const moves=[{key:'a',from:0,to:10},{key:'b',from:0,to:4}];
 const mid=slideAudit(moves,'a',.5);
 assert.equal(mid.a.owned,'user');near(mid.b.value,2);
 assert.equal(slideAudit(moves,null,1).a.value,10);});

test('mirror fallback rises with slope, border keeps offset',()=>{
 assert.equal(mirrorAudit({slope:0}).panoramaShare,0);
 assert.ok(mirrorAudit({slope:.84}).panoramaShare>.8);
 assert.ok(mirrorAudit({border:0}).offsetKeep<
  mirrorAudit({border:.5}).offsetKeep);});
