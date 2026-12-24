import {test} from 'node:test';import assert from 'node:assert';
import {pixelSparkStep,paletteAudit,burstLifecycle,
 lakeReflectionAudit,townLightCoupling,townLayerAudit,finaleBudget}
 from '../adapters/threejs/detail/lakeside-fireworks.js';

test('spark snaps to pixel grid, gravity bends fall',()=>{
  const s=pixelSparkStep({x:10.4,y:20.6,vx:1,vy:-2});
  assert.equal(Number.isInteger(s.x),true);
  assert.equal(Number.isInteger(s.y),true);
  const fall=pixelSparkStep({x:0,y:0,vx:0,vy:0,dt:10,gravity:0.1});
  assert.ok(fall.y>0)});
test('palette conservation catches leaks',()=>{
  assert.equal(paletteAudit(['gold','red'],['gold','red','blue']).verdict,
    'palette-held');
  assert.deepEqual(paletteAudit(['gold','pink'],['gold']).leaks,['pink'])});
test('burst lifecycle stages analytic in t',()=>{
  const a={launchAt:0,burstAt:10,sparkLife:20};
  assert.equal(burstLifecycle({t:-1,...a}).stage,'idle');
  assert.equal(burstLifecycle({t:5,...a}).stage,'launch');
  assert.equal(burstLifecycle({t:11,...a}).stage,'burst');
  assert.equal(burstLifecycle({t:25,...a}).stage,'fall');
  assert.equal(burstLifecycle({t:31,...a}).stage,'spent');
  assert.ok(burstLifecycle({t:11,...a}).brightness>
    burstLifecycle({t:25,...a}).brightness)});
test('lake reflection mirrored, wave-displaced, dimmed',()=>{
  const r=lakeReflectionAudit({y:20,waterline:50,waveAmp:2,wavePhase:1});
  assert.ok(r.mirrorY>50);assert.ok(r.brightness<1);
  assert.equal(r.verdict,'wave-displaced');
  assert.equal(lakeReflectionAudit({y:20,waterline:50,
    waveAmp:0,wavePhase:0}).verdict,'flat-mirror-suspect');
  assert.throws(()=>lakeReflectionAudit({y:20,waterline:50,
    waveAmp:1,wavePhase:0,decay:1}))});
test('burst light falls off, windows stay readable',()=>{
  const near=townLightCoupling({distance:0.5,burstBrightness:2});
  const far=townLightCoupling({distance:5,burstBrightness:2});
  assert.ok(near.burst>far.burst);
  assert.equal(far.windowStillReadable,true)});
test('town layers ordered and complete',()=>{
  assert.equal(townLayerAudit(['sky','ridge','town','lake',
    'foreground']).verdict,'layers-ok');
  assert.deepEqual(townLayerAudit(['sky','town']).missing,
    ['ridge','lake','foreground']);
  assert.equal(townLayerAudit(['town','sky','ridge','lake',
    'foreground']).verdict,'layer-order-wrong')});
test('finale budget cuts sparks per shell, not shells',()=>{
  const ok=finaleBudget({shells:5,sparksPerShell:500,pixelCells:100000});
  assert.equal(ok.verdict,'finale-ok');
  const over=finaleBudget({shells:20,sparksPerShell:5000,
    pixelCells:100000});
  assert.equal(over.verdict,'cut-sparks-per-shell');
  assert.ok(over.suggestedSparksPerShell<5000)});
