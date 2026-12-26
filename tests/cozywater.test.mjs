import{test}from'node:test';import assert from'node:assert/strict';
import{surfPhase,boreFront,surfHeightCap,foamCarryAudit,
laceRankAudit,rippleDispersion,phaseBlend,fetchForcing,
wakeBudgetAudit,dipoleAudit,waterOwnership}
from'../adapters/threejs/detail/cozywater.js';
const near=(a,b,e=1e-9)=>Math.abs(a-b)<e;
test('surf crests crowd toward shore',()=>{
 assert.ok(surfPhase(1).density>surfPhase(100).density);
 assert.ok(surfPhase(100).phase>surfPhase(25).phase);
 assert.ok(near(surfPhase(64,8).phase,1));});
test('bore uprush then longer backwash, ends at zero',()=>{
 const up=boreFront(.5),top=boreFront(2/1.2);
 assert.equal(up.phase,'up');assert.ok(top.x>up.x);
 assert.equal(boreFront(2/1.2*2.7).phase,'done');
 assert.ok(boreFront(2/1.2+.1).v<0);});
test('wave height capped by depth, breaking flagged',()=>{
 assert.deepEqual(surfHeightCap(2,1),{height:.8,breaking:true,cap:.8});
 assert.equal(surfHeightCap(.5,1).breaking,false);});
test('foam collapse ledger and sand dies faster',()=>{
 const w=foamCarryAudit({dt:1,onSand:0});
 const s=foamCarryAudit({dt:1,onSand:1});
 assert.ok(s.residual<w.residual);assert.ok(w.lost>0);
 assert.equal(foamCarryAudit({forcing:.01}).pass,false);});
test('lace rank threshold equals coverage share',()=>{
 const s=Array.from({length:1000},(_,i)=>i/1000);
 assert.ok(laceRankAudit(s,.3).pass);
 assert.ok(!laceRankAudit(s.map(x=>x*x),.3).pass);});
test('dispersion minimum at crossover',()=>{
 const{ kCross,cMin}=rippleDispersion(100);
 assert.ok(near(rippleDispersion(kCross).speed,cMin,1e-6));
 assert.ok(rippleDispersion(kCross/4).speed>cMin);
 assert.ok(rippleDispersion(kCross*4).speed>cMin);});
test('phase blend variance preserved at midpoint',()=>{
 assert.ok(near(phaseBlend(1,1,.5).norm,Math.SQRT2));
 assert.ok(phaseBlend(1,-1,.5).value===0);});
test('fetch forcing monotonic, shelter half, sample fade',()=>{
 assert.ok(fetchForcing({wind:10,fetch:100}).forcing>
  fetchForcing({wind:5,fetch:100}).forcing);
 assert.equal(fetchForcing({shelter:1}).geomShelter,.5);
 assert.equal(fetchForcing({samplesPerWave:2.5}).sampleFade,0);
 assert.equal(fetchForcing({samplesPerWave:5}).sampleFade,1);
 assert.ok(fetchForcing({swell:1}).forcing>0);});
test('wake budget reserved kept, rank order independent',()=>{
 const src=[{id:'a',strength:1,distance:9,scale:1},
  {id:'hero',strength:0,distance:99,reserved:true},
  {id:'b',strength:2,distance:0,scale:1}];
 const r=wakeBudgetAudit(src,2);
 assert.deepEqual(r.kept,['hero','b']);
 assert.deepEqual(wakeBudgetAudit([...src].reverse(),2).kept,r.kept);});
test('dipole stationary and teleport inject nothing',()=>{
 assert.equal(dipoleAudit(5,5).inject,0);
 assert.equal(dipoleAudit(0,100).inject,0);
 const d=dipoleAudit(0,.5);assert.ok(d.front>0&&d.net===0);});
test('water ownership highest wet priority',()=>{
 assert.equal(waterOwnership([{id:'lake',wet:true,priority:1},
  {id:'river',wet:true,priority:3},
  {id:'sea',wet:false,priority:9}]).owner,'river');
 assert.equal(waterOwnership([]).owner,null);});
