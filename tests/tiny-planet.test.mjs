import {test} from 'node:test';import assert from 'node:assert';
import {icosphereStats,paramChangeAudit,climateAt,biomeLookup,
 worldSizeScale,propAnchor,anchorSame,propBudgetPlan,villageAudit,
 terminatorState,exportAudit,sphereFlightStep,nameSeed,urlStateAudit}
 from '../adapters/threejs/detail/tiny-planet.js';

test('icosphere counts exact, no seams/poles',()=>{
  assert.deepEqual(icosphereStats(1),
    {vertices:12,faces:20,edges:30,seams:0,poles:0});
  assert.equal(icosphereStats(10).vertices,1002);
  assert.throws(()=>icosphereStats(0))});
test('climate params instant, shape params regenerate',()=>{
  const c=paramChangeAudit(['seaLevel','temperature']);
  assert.equal(c.needsRegen,false);assert.equal(c.verdict,'instant-only');
  const s=paramChangeAudit(['seed','frequency','seaLevel']);
  assert.equal(s.needsRegen,true);assert.equal(s.coalesce,true);
  assert.equal(paramChangeAudit(['bogus']).verdict,'unclassified-param')});
test('climate: equator warm, pole cold, altitude lapse, Hadley dry belt',()=>{
  const eq=climateAt({latDeg:0}),pole=climateAt({latDeg:85}),
    high=climateAt({latDeg:0,altitude01:1}),
    dry=climateAt({latDeg:30}),wet=climateAt({latDeg:0});
  assert.ok(eq.temperature>pole.temperature);
  assert.ok(high.temperature<eq.temperature);
  assert.ok(dry.moisture<wet.moisture);
  assert.throws(()=>climateAt({latDeg:91}))});
test('biome override order: sea, beach, snow, rock beat climate',()=>{
  const b={seaLevel:0.5,temperature:0.8,moisture:0.8};
  assert.equal(biomeLookup({...b,height:0.4}),'ocean');
  assert.equal(biomeLookup({...b,height:0.4,temperature:0.1}),'sea-ice');
  assert.equal(biomeLookup({...b,height:0.505}),'beach');
  assert.equal(biomeLookup({...b,height:0.9,temperature:0.1}),'snow-cap');
  assert.equal(biomeLookup({...b,height:0.7,slope01:0.9}),'rocky-slope');
  assert.equal(biomeLookup({...b,height:0.6}),'jungle');
  assert.equal(biomeLookup({height:0.6,seaLevel:0.5,
    temperature:0.8,moisture:0.1}),'desert')});
test('world size scale monotonic: tiny bigger features/relief',()=>{
  const tiny=worldSizeScale(0),large=worldSizeScale(1);
  assert.ok(tiny.featureScale>large.featureScale);
  assert.ok(tiny.reliefScale>large.reliefScale);
  assert.ok(tiny.circumnavigateSec<large.circumnavigateSec);
  assert.throws(()=>worldSizeScale(2))});
test('prop anchor by direction stable across refinement',()=>{
  const a=propAnchor([2,0,0]),b=propAnchor([5,0,0]);
  assert.equal(anchorSame(a,b),true);
  assert.equal(a.stableAcrossRefine,true);
  assert.throws(()=>propAnchor([0,0,0]))});
test('prop budget exact sum largest remainder',()=>{
  const p=propBudgetPlan(4000,{forest:5,rock:2,village:1});
  assert.equal(p.forest+p.rock+p.village,4000);
  assert.ok(p.forest>p.rock&&p.rock>p.village);
  assert.throws(()=>propBudgetPlan(10,{a:0}))});
test('village doors face square, fields outside',()=>{
  const ok=villageAudit({houses:[
    {doorAngle:0.1,toSquareAngle:0,houseRadius:1,fieldRadius:2},
    {doorAngle:3.0,toSquareAngle:3.1,houseRadius:1,fieldRadius:2}]});
  assert.equal(ok.pass,true);
  const badV=villageAudit({houses:[
    {doorAngle:0,toSquareAngle:Math.PI,houseRadius:2,fieldRadius:1}]});
  assert.equal(badV.pass,false)});
test('terminator coupling: city lights night+habitable, aurora polar',()=>{
  assert.equal(terminatorState({sunDot:-0.5,habitable:true}).cityLights,true);
  assert.equal(terminatorState({sunDot:-0.5,habitable:false}).cityLights,false);
  assert.equal(terminatorState({sunDot:0.5,habitable:true}).cityLights,false);
  const tw=terminatorState({sunDot:0,latDeg:80});
  assert.equal(tw.phase,'twilight');assert.ok(tw.warmFilter>0);
  assert.equal(tw.aurora,true)});
test('export audit declares non-exported shader effects',()=>{
  assert.equal(exportAudit({vertexColors:true,instancingOptional:true,
    paramsEmbedded:true,effectsDeclared:true}).pass,true);
  const m=exportAudit({vertexColors:true});
  assert.equal(m.pass,false);
  assert.ok(m.missing.includes('shader-effects-not-exported'))});
test('sphere flight great circle unit + hops props',()=>{
  const s=sphereFlightStep({pos:[1,0,0],headingAxis:[0,1,0],
    angleRad:Math.PI/2,terrainH:0.01,propH:0.05});
  assert.ok(Math.abs(Math.hypot(...s.unit)-1)<1e-12);
  assert.ok(Math.abs(s.unit[2])>0.99);
  assert.equal(s.hopsObstacle,true);
  assert.ok(s.altitude>0.05)});
test('name seed stable + url state round trip',()=>{
  assert.equal(nameSeed('Pocket'),nameSeed('Pocket'));
  assert.notEqual(nameSeed('Pocket'),nameSeed('Isle'));
  assert.equal(urlStateAudit({seed:42,sea:0.5},
    {seed:42,sea:0.5}).pass,true);
  assert.deepEqual(urlStateAudit({seed:42},{seed:43}).lost,['seed'])});
