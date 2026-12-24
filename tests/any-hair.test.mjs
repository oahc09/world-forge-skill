import {test} from 'node:test';import assert from 'node:assert';
import {allocateChildren,clearRoot,clumpScale,childPoint,gatherBlend,
 gatherPoint,cardBudget,surfaceHold,bakeAudit,deviationAudit,
 whorlDirection,rootLiftAudit}
 from '../adapters/threejs/detail/any-hair.js';
test('children allocation sums exactly, zero weight gets zero',()=>{
 const a=allocateChildren([1,2,0,3],64000);
 assert.equal(a.reduce((x,y)=>x+y,0),64000);assert.equal(a[2],0);
 assert.ok(a[3]>a[1]&&a[1]>a[0])});
test('allocation largest remainder deterministic',()=>{
 assert.deepEqual(allocateChildren([1,1,1],10),[4,3,3])});
test('root inside scalp pushed out along normal',()=>{
 const r=clearRoot({point:[0,1,0],normal:[0,2,0],signedDist:-0.01,clearance:0.002});
 assert.equal(r.wasInside,true);assert.ok(Math.abs(r.pushed-0.012)<1e-9);
 assert.ok(Math.abs(r.point[1]-1.012)<1e-9)});
test('root already clear not moved',()=>{
 const r=clearRoot({point:[0,1,0],normal:[0,1,0],signedDist:0.01});
 assert.equal(r.pushed,0);assert.deepEqual(r.point,[0,1,0])});
test('clump scale zero at root, peaks mid, tapers tip',()=>{
 assert.equal(clumpScale(0),0);
 assert.ok(clumpScale(0.5)>clumpScale(0.1));
 assert.ok(clumpScale(1)<clumpScale(0.5))});
test('child point offset scaled by clump',()=>{
 const p=childPoint([0,0,0],[1,0,0],[0,0,1],[0.1,0],0.5);
 assert.ok(p[0]>0&&p[0]<0.1);assert.equal(p[2],0)});
test('gather blend peaks at tie, zero far',()=>{
 assert.equal(gatherBlend(0.35),1);assert.equal(gatherBlend(0),0);
 const p=gatherPoint([1,0,0],[0,0,0],0.35);
 assert.ok(Math.abs(p[0]-0.12)<1e-9)});
test('card budget catches tri/atlas/crown fails',()=>{
 const ok=cardBudget({cards:100,trisPerCard:20,budget:5000,atlasPx:1024,cardWidthM:0.5,crownCoverage:0.97});
 assert.equal(ok.pass,true);
 const bad1=cardBudget({cards:1000,trisPerCard:20,budget:5000,atlasPx:256,cardWidthM:1,crownCoverage:0.8});
 assert.deepEqual(bad1.fails,['tri-budget','atlas-density','crown-pinhole']);
 assert.equal(bad1.needsBackingCap,true)});
test('surface hold releases by arc length smoothly',()=>{
 assert.equal(surfaceHold(0.01),1);assert.equal(surfaceHold(0.1),0);
 const m=surfaceHold(0.045);assert.ok(m>0&&m<1)});
test('bake audit pin prefix and curvature',()=>{
 assert.equal(bakeAudit({pointsPerGuide:16,pinnedRoots:2,curvatureRetention:0.85,guides:1536}).pass,true);
 assert.equal(bakeAudit({pointsPerGuide:16,pinnedRoots:16,curvatureRetention:1.2,guides:10}).pass,false)});
test('deviation audit max not mean',()=>{
 const r=deviationAudit([1e-6,2e-6,9e-6],5e-6);
 assert.equal(r.pass,false);assert.equal(r.overCount,1);
 assert.ok(r.mean<5e-6)});
test('whorl direction unit and root lift audit',()=>{
 const d=whorlDirection({dx:0.03,dy:0});
 assert.ok(Math.abs(Math.hypot(...d)-1)<1e-9);
 assert.equal(rootLiftAudit([0.5,0.9]).pass,true);
 assert.equal(rootLiftAudit([0.5,-0.2]).buried,1)});
