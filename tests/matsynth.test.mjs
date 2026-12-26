import test from 'node:test';import assert from 'node:assert/strict';
import * as M from '../adapters/threejs/detail/matsynth.js';

test('crack age monotonic width/depth, fresh gradient',()=>{
 const r=M.processAgeAudit([{age:1,width:.1,depth:.01,fresh:1},{age:9,width:.5,depth:.05,fresh:0}]);
 assert.equal(r.pass,true);assert.equal(M.processAgeAudit([{age:1,width:.5,depth:.05,fresh:0},{age:9,width:.1,depth:.01,fresh:1}]).pass,false);});
test('deposition coverage and top shares sum to coverage',()=>{
 const r=M.depositionAudit([{kind:'leaf',perM2:50,itemArea:.01},{kind:'twig',perM2:10,itemArea:.005}],1);
 assert.ok(r.coverage>0&&r.coverage<1);
 assert.ok(Math.abs(Object.values(r.topShare).reduce((a,b)=>a+b,0)-r.coverage)<1e-9);});
test('joint families T junctions only when younger stops',()=>{
 assert.equal(M.jointTopologyAudit([{angle:0,count:5},{angle:1.2,count:4,stopsAtOlder:true}]).pass,true);
 assert.equal(M.jointTopologyAudit([{angle:0,count:5},{angle:1.2,count:4}]).pass,false);});
test('semantic byproducts all required',()=>{
 assert.equal(M.semanticByproductAudit({idCoverage:1,sdf:true,topCoverage:1,ageMask:true}).pass,true);
 assert.deepEqual(M.semanticByproductAudit({}).missing,['id','sdf','top','age']);});
test('stack oracle: amplitude and seam p95 catch fakes',()=>{
 const h=[0,1,2,3,4],n=h.map(v=>v*2);
 const r=M.stackConsistencyAudit({hSlope:h,nSlope:n,cavity:h,height:h,albedo:[1,1,1,1,1],seamSteps:[1,1,1,10],innerSteps:[1,1,1,1]});
 assert.equal(r.slopeCorr,1);assert.equal(r.amplitudeRatio,2);assert.equal(r.aoIsHeightReskin,true);assert.ok(r.seamP95Ratio>3);});
test('spectral distance zero for identical, positive else',()=>{
 assert.equal(M.spectralDistance([1,2],[1,2]).db,0);assert.ok(M.spectralDistance([1,2],[2,2]).db>0);});
test('quantile calib monotonic, clamps ends, partial WB quarter',()=>{
 assert.equal(M.quantileCalib(-1,[0,.5,1],[0,.6,1]),0);
 assert.equal(M.quantileCalib(2,[0,.5,1],[0,.6,1]),1);
 assert.ok(Math.abs(M.quantileCalib(.25,[0,.5,1],[0,.6,1])-.3)<1e-9);
 assert.equal(M.partialWhiteBalance(1,2),1.25);
 assert.throws(()=>M.quantileCalib(.5,[0,1],[1,0]));});
test('fit stages require measure/freeze/held-out, disabled stay off',()=>{
 assert.equal(M.fitStageAudit({measuredFirst:true,frozenAtLowRes:true,heldOut:true}).pass,true);
 assert.equal(M.fitStageAudit({disabledOpened:true}).pass,false);});
test('solid face burn reveals, glaze does not absorb',()=>{
 assert.equal(M.solidFaceAudit({face:'broken',burn:1,material:'metal'}).metalnessDrop,1);
 assert.equal(M.solidFaceAudit({wet:1,material:'glaze'}).darkening,0);
 assert.ok(M.solidFaceAudit({wet:1,material:'brick'}).darkening>0);});
test('footprint fades to average with rough compensation',()=>{
 const near=M.footprintAverageAudit({feature:1,px:.1,near:0,average:.5});
 const far=M.footprintAverageAudit({feature:.01,px:1,near:0,average:.5});
 assert.equal(near.keep,1);assert.equal(far.keep,0);assert.equal(far.value,.5);
 assert.ok(far.rough>near.rough);assert.equal(M.scaleInvarianceAudit(.5,.52).pass,true);});
test('snow optics blue deepest, thin transmits under colour',()=>{
 const s=M.snowOptics({density:300,grainMm:.2,thicknessM:.01,under:.2});
 assert.equal(s.blueDeepest,true);assert.ok(s.transmittance>0);
 assert.ok(M.snowOptics({thicknessM:5}).transmittance<s.transmittance);});
test('sun-time gap and topology mismatch no moment interp',()=>{
 const a={rise:6,gapStart:10,gapEnd:11,set:18},b={rise:6,gapStart:null,gapEnd:null,set:18};
 assert.equal(M.sunTimeEval(a,10.5),0);assert.equal(M.sunTimeEval(a,12),1);
 assert.equal(M.sunTimeAudit(a,b,10.5).interpolatedMoments,false);
 assert.equal(M.sunTimeAudit(a,a,12).interpolatedMoments,true);});
test('trace recipe variance into roughness',()=>{
 const r=M.traceRecipeAudit({stones:40,dualNets:true,slopeVar:.1,roughBase:.6});
 assert.equal(r.pass,true);assert.ok(r.roughness>.6);assert.equal(r.varianceConserved,true);});
test('event volume conserved and dirty local',()=>{
 assert.equal(M.eventDirtyAudit({rutVolume:1,bermVolume:.99,changed:10,dirty:12,total:1000}).pass,true);
 assert.equal(M.eventDirtyAudit({rutVolume:1,bermVolume:.5,changed:10,dirty:12,total:1000}).pass,false);});
test('panel fill tangent non-overlap tiers, integer repeat closes',()=>{
 const r=M.panelFillAudit([{x:0,y:0,r:.4},{x:.55,y:0,r:.15}],1);
 assert.equal(r.pass,true);assert.equal(r.tangent,1);assert.deepEqual(r.tiers,['full','small']);
 const i=M.integerRepeatAudit(3,.14);assert.equal(i.closureError,0);assert.ok(i.count>=20);});
test('seam hide lead from id diff, knot tier',()=>{
 const r=M.seamHideAudit({idGrid:[[1,1,2],[1,2,2]],darkness:[[.9,.9,.1],[.9,.1,.1]],knotsAcross:50});
 assert.ok(r.leadCells>0);assert.equal(r.detailTier,'coarse');});
