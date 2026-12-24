import {test} from 'node:test';import assert from 'node:assert';
import {slopeCoverAudit,brightAreaDose,postChainAudit,
 surfaceConventionAudit,decalOrderAudit,splashPlan,noiseThresholdAudit,
 streakAxisAudit,badgeAudit,hueSpanAudit,volumeLayerAudit,edgeFadeAudit}
 from '../adapters/threejs/detail/atlas5-polish.js';

test('slope cover: aligned pass, sign flip named, zero vector throws',()=>{
  assert.equal(slopeCoverAudit([0,1,0.2],[0,2,0.4]).pass,true);
  const flip=slopeCoverAudit([0,1,-0.5],[0,1,0.5]);
  assert.equal(flip.pass,false);
  assert.equal(slopeCoverAudit([0,-1,0],[0,1,0]).verdict,'sign-flipped');
  assert.throws(()=>slopeCoverAudit([0,0,0],[0,1,0]))});
test('bright area dose: winter numbers verdict area-first',()=>{
  const d=brightAreaDose({mean:100.8,bright:0.07,
    targetMean:130.6,targetBright:0.273});
  assert.equal(d.verdict,'area-first');
  assert.equal(d.exposureOnlySafe,false);
  const ok=brightAreaDose({mean:136,bright:0.25,
    targetMean:130.6,targetBright:0.273});
  assert.equal(ok.verdict,'balanced');
  assert.throws(()=>brightAreaDose({mean:1,bright:2,
    targetMean:1,targetBright:0.5}))});
test('post chain: hdr blur / approx aces / custom shader violations',()=>{
  assert.equal(postChainAudit({blurDomain:'ldr',acesExact:true}).pass,true);
  const bad=postChainAudit({blurDomain:'hdr',acesExact:false,
    hasCustomShader:true,customShaderCompensated:false});
  assert.equal(bad.violations.length,3);
  assert.throws(()=>postChainAudit({blurDomain:'x',acesExact:true}))});
test('surface conventions: tiled uv + multiplier vertex color flagged',()=>{
  const r=surfaceConventionAudit({uvLayout:'tiled',
    vertexColorRole:'multiplier',expectsTexture:true});
  assert.equal(r.pass,false);assert.equal(r.restoreFirst,true);
  assert.equal(surfaceConventionAudit({uvLayout:'atlas',
    vertexColorRole:'none',expectsTexture:true}).pass,true)});
test('decal order: below transparent surface hidden, above visible',()=>{
  assert.equal(decalOrderAudit({decalOrder:1,surfaceOrder:2,
    surfaceTransparent:true}).pass,false);
  assert.equal(decalOrderAudit({decalOrder:3,surfaceOrder:2,
    surfaceTransparent:true}).pass,true);
  assert.equal(decalOrderAudit({decalOrder:1,surfaceOrder:2,
    surfaceTransparent:false}).pass,true)});
test('splash plan: three populations sum exact, strand rain risk',()=>{
  const p=splashPlan(5700);
  assert.equal(p.total,5700);
  assert.ok(p.counts.rim>p.counts.shed&&p.counts.shed>p.counts.churn);
  assert.equal(splashPlan(100,{strandLen:0.9}).rainRisk,'high');
  assert.throws(()=>splashPlan(0))});
test('noise threshold: outside range never/always triggers',()=>{
  assert.equal(noiseThresholdAudit({min:-1,max:1,threshold:0.53})
    .verdict,'in-range');
  assert.equal(noiseThresholdAudit({min:-1,max:1,threshold:1.2})
    .verdict,'never-triggers');
  assert.equal(noiseThresholdAudit({min:0,max:1,threshold:0})
    .verdict,'always-triggers')});
test('streak axis: down-slope pass, contour direction fails',()=>{
  assert.equal(streakAxisAudit([0,-1,0.2],[0,-2,0.4]).pass,true);
  assert.equal(streakAxisAudit([1,0,0],[0,-1,0]).verdict,'contour-read')});
test('badge audit: hard ring stripes = badge, organic passes',()=>{
  assert.equal(badgeAudit({edgeWidth:0.005,ringPerturb:0,
    stripeFreq:40}).verdict,'badge');
  assert.equal(badgeAudit({edgeWidth:0.08,ringPerturb:0.05,
    stripeFreq:10}).verdict,'organic')});
test('hue span: full wheel neon, locked warm sector pass, wrap ok',()=>{
  assert.equal(hueSpanAudit([0,60,120,180,240,300]).pass,false);
  assert.equal(hueSpanAudit([350,10,40,70]).pass,true);
  assert.equal(hueSpanAudit([350,10,40,70]).span,80);
  assert.throws(()=>hueSpanAudit([]))});
test('volume layers: dark base + crown + irregular edge required',()=>{
  assert.equal(volumeLayerAudit({baseLum:0.3,coreLum:0.8,
    crownLum:0.95,edgeIrregularity:0.4}).pass,true);
  const flat=volumeLayerAudit({baseLum:0.8,coreLum:0.8,
    crownLum:0.7,edgeIrregularity:0.02});
  assert.equal(flat.violations.length,3)});
test('edge fade: toward negative space, alpha+desat both required',()=>{
  assert.equal(edgeFadeAudit({fadeDir:[-1,0,0],
    negativeSpaceDir:[-1,0.2,0],alphaFade:0.6,
    desaturate:0.5}).pass,true);
  const bad=edgeFadeAudit({fadeDir:[0,0,0].map((x,i)=>i?0:1),
    negativeSpaceDir:[-1,0,0],alphaFade:0.6,desaturate:0});
  assert.equal(bad.pass,false);assert.equal(bad.violations.length,2)});
