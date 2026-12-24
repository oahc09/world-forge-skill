import{test}from'node:test';import assert from'node:assert/strict';
import{brushRecipe,dabPositions,pressureShape,brushFalloff,vertexInfluence,
cavityGate,symmetryMirrors,attributeAudit,quadPairAudit,layerCompose,
layerFlatten,lodChain,remeshChoice,voxelResolution,strokeLatency,
generatorIntake}from'../adapters/threejs/detail/sculpt-forge.js';

test('brush recipe data not code clamp vs strict',()=>{
  const r=brushRecipe({name:'Bark',depth:2,pattern:'ridges',evil:'x'});
  assert.equal(r.recipe.depth,1);assert.deepEqual(r.clamped,['depth']);
  assert.deepEqual(r.dropped,['evil']);assert.ok(r.safeToShare);
  assert.throws(()=>brushRecipe({depth:2},{strict:true}),RangeError);
  assert.throws(()=>brushRecipe({evil:1},{strict:true}),RangeError);
  assert.equal(brushRecipe({direction:'bogus'}).recipe.direction,'normal');
});
test('dabs arc-length spacing carry across joints',()=>{
  const d=dabPositions([[0,0,0],[1,0,0],[1,1,0]],0.5,0.4); // step .2
  assert.equal(d.length,10);assert.ok(Math.abs(d[5][0]-1)<1e-9&&Math.abs(d[5][1])<1e-9);
  assert.equal(pressureShape(0.25,2),0.0625);
});
test('falloff centre rim plateau monotonic',()=>{
  assert.equal(brushFalloff(0),1);assert.equal(brushFalloff(1),0);
  assert.equal(brushFalloff(0.3,1),1);
  assert.ok(brushFalloff(0.8,0)>brushFalloff(0.9,0));
  assert.ok(brushFalloff(0.8,0,1)<brushFalloff(0.8,0,0));
});
test('influence mask hidden cavity symmetry',()=>{
  assert.equal(vertexInfluence({mask:0.25}),0.75);
  assert.equal(vertexInfluence({hidden:true}),0);
  assert.equal(cavityGate(0.5,1),0.5);assert.equal(cavityGate(0.5,-1),0);
  assert.equal(cavityGate(-0.5,-1),0.5);assert.equal(cavityGate(9,0),1);
  assert.equal(symmetryMirrors([1,2,3],['x','y']).length,4);
  assert.equal(symmetryMirrors([0,2,3],['x']).length,1);
});
test('attribute fate declared lossy named impossible caught',()=>{
  const ok=attributeAudit('voxel-remesh',{mask:'nearest',colors:'nearest',
    facegroups:'reset',hidden:'reset',uvs:'dropped',quadPartners:'inherit'});
  assert.ok(ok.ok);assert.deepEqual(ok.lossy,['facegroups','hidden','uvs']);
  assert.ok(!attributeAudit('voxel-remesh',{mask:'nearest'}).ok);
  const lie=attributeAudit('voxel-remesh',{mask:'nearest',colors:'nearest',
    facegroups:'exact',hidden:'reset',uvs:'exact',quadPartners:'inherit'});
  assert.ok(lie.issues.length>=2);
});
test('quad partners mutual shared edge same group',()=>{
  const faces=[[0,1,2],[0,2,3]];
  assert.ok(quadPairAudit(faces,[1,0],[0,0]).ok);
  assert.ok(!quadPairAudit(faces,[1,-1]).ok);
  assert.ok(!quadPairAudit(faces,[1,0],[0,1]).ok);
  assert.ok(!quadPairAudit([[0,1,2],[3,4,5]],[1,0]).ok);
});
test('layers compose flatten preserves look',()=>{
  const base=[[0,0,0],[1,0,0]];
  const layers=[{weight:0.5,deltas:[[0,2,0],[0,0,0]]},
    {weight:1,deltas:[[1,0,0],[0,1,0]]}];
  assert.deepEqual(layerCompose(base,layers),[[1,1,0],[1,1,0]]);
  assert.deepEqual(layerFlatten(base,layers),layerCompose(base,layers));
});
test('lod chain geometric blendshapes survive',()=>{
  const c=lodChain(8000,4,0.5);
  assert.deepEqual(c.map(x=>x.triangles),[8000,4000,2000,1000]);
  assert.ok(c.every(x=>x.blendShapes));
  assert.throws(()=>lodChain(100,2,1),RangeError);
});
test('remesh choice and resolution from feature',()=>{
  assert.equal(remeshChoice({keepAttributes:true}).method,'decimate');
  assert.equal(remeshChoice({quadFlow:true,followGroups:true}).method,'quad');
  const v=remeshChoice({watertight:true});
  assert.equal(v.method,'voxel');assert.ok(v.lossy.includes('uvs'));
  assert.equal(voxelResolution(2,0.01),400);
});
test('predictive stroke judged by preview and pop',()=>{
  assert.ok(strokeLatency({frameMs:12,previewLagPx:2,surfaceLagPx:300,
    popMean:0.05,releaseMs:0}).ok);
  const bad=strokeLatency({frameMs:100,previewLagPx:50,surfaceLagPx:50,
    popMean:0.5,releaseMs:100});
  assert.equal(bad.issues.length,4);
});
test('generator intake square cap key hygiene',()=>{
  const g=generatorIntake({width:2000,height:1000,hasAlpha:true,service:'hf'});
  assert.equal(g.sendSize,1024);assert.ok(g.steps.includes('voxel-remesh-watertight'));
  assert.ok(!generatorIntake({width:10,height:10,keyInCommand:true}).ok);
  assert.ok(generatorIntake({width:10,height:10}).ok);
});
