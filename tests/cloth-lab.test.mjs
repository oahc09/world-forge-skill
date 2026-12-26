import{test}from'node:test';import assert from'node:assert/strict';
import{xpbdAudit,fastenerAudit,cutAudit,sheerLayer,morphSyncAudit,
 exportAudit,localImportAudit,studioAudit}
 from'../adapters/threejs/detail/cloth-lab.js';
test('xpbd substep invariance',()=>{
 assert.equal(xpbdAudit({stretchAtSubsteps:{10:0.05,20:0.055}}).pass,true);
 assert.equal(xpbdAudit({stretchAtSubsteps:{10:0.02,20:0.09}}).verdict,'substep-stiffening');
 assert.equal(xpbdAudit({stretchAtSubsteps:{10:0.05,20:0.05},slowMo:0.2,dtStable:false}).pass,false);});
test('fastener release',()=>{
 assert.equal(fastenerAudit({constraintsBefore:12,constraintsAfter:11,released:true,activeTools:['fastener']}).pass,true);
 assert.equal(fastenerAudit({constraintsBefore:12,constraintsAfter:12,released:true}).pass,false);
 assert.equal(fastenerAudit({constraintsBefore:1,constraintsAfter:0,released:true,activeTools:['cut','grab']}).pass,false);});
test('cut undo exact',()=>{
 assert.equal(cutAudit({hashBefore:'a',hashAfterCut:'b',hashAfterUndo:'a'}).pass,true);
 assert.equal(cutAudit({hashBefore:'a',hashAfterCut:'b',hashAfterUndo:'c'}).pass,false);
 assert.equal(cutAudit({hashBefore:'a',hashAfterCut:'b',hashAfterUndo:'a',outerLayerChanged:true}).pass,false);});
test('sheer denier fresnel',()=>{
 assert.ok(sheerLayer({denier:40,viewDot:1}).alpha>sheerLayer({denier:15,viewDot:1}).alpha);
 assert.ok(sheerLayer({denier:15,viewDot:0}).alpha>sheerLayer({denier:15,viewDot:1}).alpha);
 assert.equal(sheerLayer({denier:15,viewDot:1,fishnet:true}).mode,'alpha-cutout');});
test('morph collider sync',()=>{
 assert.equal(morphSyncAudit({morphVersion:3,colliderVersion:3}).pass,true);
 assert.equal(morphSyncAudit({morphVersion:3,colliderVersion:2}).verdict,'collider-stale');
 assert.equal(morphSyncAudit({morphVersion:3,colliderVersion:3,penetration:0.01}).pass,false);});
test('export pass alignment',()=>{
 const p=[{name:'rgb',w:1024,h:1024,camera:'c1',frame:7},
  {name:'depth',w:1024,h:1024,camera:'c1',frame:7}];
 assert.equal(exportAudit(p).pass,true);
 assert.equal(exportAudit([p[0],{...p[1],frame:8}]).pass,false);
 assert.equal(exportAudit([p[0],{...p[1],w:512}]).pass,false);});
test('local import privacy',()=>{
 assert.equal(localImportAudit({triangles:5000}).pass,true);
 assert.equal(localImportAudit({uploaded:true}).pass,false);
 assert.equal(localImportAudit({cameraDenied:true,claimsTracking:true}).pass,false);});
test('studio light isolation',()=>{
 assert.equal(studioAudit({clothHashBefore:'x',clothHashAfterLight:'x'}).pass,true);
 assert.equal(studioAudit({clothHashBefore:'x',clothHashAfterLight:'y'}).pass,false);});
