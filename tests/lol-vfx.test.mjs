import{test}from'node:test';import assert from'node:assert/strict';
import{primarySecondaryAudit,hitboxAlignment,importanceAudit,
valueSatBudget,complementaryAudit,timingAudit,shapeNoiseAudit,
illuminationAudit,themePaletteAudit,handPaintedAudit,visualTimerAudit,
movementLingerAudit,VFX_THEMES}
from'../adapters/threejs/detail/lol-vfx.js';
const P={valueRange:.8,saturation:.8,opacity:.9,edgeSharpness:.9,size:.8,motion:.8};
const S={valueRange:.3,saturation:.4,opacity:.4,edgeSharpness:.3,size:.3,motion:.2};
test('primary wins all channels',()=>{
  const r=primarySecondaryAudit(P,S);assert.equal(r.wins,6);
  assert.equal(r.verdict,'ok')});
test('secondary competing fails',()=>{
  assert.equal(primarySecondaryAudit(P,{...S,opacity:1}).verdict,
    'fail-secondary-competes')});
test('single channel separation weak',()=>{
  assert.equal(primarySecondaryAudit(P,{...P,saturation:.4}).verdict,
    'fail-weak-separation')});
test('hitbox half radius understates',()=>{
  assert.equal(hitboxAlignment({visual:300,gameplay:600}).verdict,
    'fail-visual-understates')});
test('hitbox wider overstates, aligned aoe needs grounding',()=>{
  assert.equal(hitboxAlignment({visual:700,gameplay:600}).verdict,
    'fail-visual-overstates');
  assert.equal(hitboxAlignment({visual:600,gameplay:600,aoe:true}).verdict,
    'fail-hint-not-grounded');
  assert.equal(hitboxAlignment({visual:600,gameplay:600,aoe:true,
    groundProjected:true}).verdict,'ok')});
test('importance tiers monotone',()=>{
  const fx=[0,1,3,5].map(t=>({tier:t,valueRange:.2+.12*t,
    saturation:.2+.12*t,opacity:.2+.12*t,size:.2+.12*t}));
  assert.equal(importanceAudit(fx).verdict,'ok');
  fx[3].size=0;fx[3].opacity=0;
  assert.equal(importanceAudit(fx).verdict,'fail-tier-inversion')});
test('value budget extremes and span',()=>{
  const ok=valueSatBudget({vfx:{min:.1,max:.9},character:{min:.3,max:.7},
    scene:{min:0,max:.5}});
  assert.equal(ok.verdict,'ok');
  assert.equal(valueSatBudget({vfx:{min:0,max:1},
    character:{min:.3,max:.7},scene:{max:.5}}).verdict,'fail-extreme-value');
  assert.equal(valueSatBudget({vfx:{min:.4,max:.6},
    character:{min:.3,max:.7},scene:{max:.5}}).verdict,'fail-span-not-wider')});
test('complementary both loud fights, demoted ok',()=>{
  assert.equal(complementaryAudit({hue:0,saturation:.9,opacity:.9},
    {hue:180,saturation:.9,opacity:.9}).verdict,'fail-complementary-fight');
  assert.equal(complementaryAudit({hue:50,saturation:.9,opacity:.9},
    {hue:230,saturation:.3,opacity:.3}).verdict,'ok');
  assert.equal(complementaryAudit({hue:0,saturation:.9,opacity:.9},
    {hue:40,saturation:.9,opacity:.9}).verdict,'ok')});
test('timing mandatory phases and residue',()=>{
  assert.equal(timingAudit({dissipation:.2}).verdict,'fail-no-anticipation');
  assert.equal(timingAudit({anticipation:.1}).verdict,'fail-no-dissipation');
  assert.equal(timingAudit({anticipation:.1,dissipation:.2,residue:.9})
    .verdict,'fail-residue-over-budget');
  assert.equal(timingAudit({anticipation:.1,dissipation:.2,
    dissipationSamples:[.8,.5,.6]}).verdict,'fail-dissipation-not-decaying')});
test('timing peak alignment and linear speed',()=>{
  assert.equal(timingAudit({anticipation:.1,dissipation:.2,
    peakTime:.5,eventTime:.8}).verdict,'fail-peak-misses-event');
  assert.equal(timingAudit({anticipation:.1,dissipation:.2,
    speedSamples:[1,1,1,1]}).verdict,'warn-linear-speed');
  assert.equal(timingAudit({anticipation:.1,dissipation:.2,
    peakTime:.5,eventTime:.52,speedSamples:[.2,1,.3]}).verdict,'ok')});
test('shape noise and streak',()=>{
  assert.equal(shapeNoiseAudit({detailDensity:.9,silhouetteClarity:.4})
    .verdict,'fail-detail-noise');
  assert.equal(shapeNoiseAudit({speed:10}).verdict,
    'fail-no-directional-streak');
  assert.equal(shapeNoiseAudit({speed:10,streakLength:2,streakAngle:95,
    velocityAngle:90}).verdict,'ok');
  assert.equal(shapeNoiseAudit({speed:10,streakLength:2,streakAngle:0,
    velocityAngle:90}).verdict,'fail-no-directional-streak')});
test('invalid inputs throw',()=>{
  assert.throws(()=>hitboxAlignment({visual:0,gameplay:1}),RangeError);
  assert.throws(()=>importanceAudit([{tier:1}]),RangeError)});

test('illumination centre glow backdrop ration',()=>{
  assert.equal(illuminationAudit({centerValue:.5,edgeValue:.6,glow:.3}).verdict,'fail-no-value-centre');
  assert.equal(illuminationAudit({centerValue:.9,edgeValue:.4}).verdict,'fail-no-illumination');
  assert.equal(illuminationAudit({centerValue:.9,edgeValue:.4,glow:.3,darkBackdrops:3}).verdict,'fail-dark-backdrop-overuse');
  assert.equal(illuminationAudit({centerValue:.9,edgeValue:.4,glow:.3,darkBackdrops:1}).verdict,'ok')});
test('theme palette and indicators',()=>{
  assert.equal(VFX_THEMES.length,12);
  assert.equal(themePaletteAudit({theme:'void',vfxSpan:.8,modelSpan:.5}).verdict,'ok');
  assert.equal(themePaletteAudit({theme:'void',indicator:'ally-red',vfxSpan:.8,modelSpan:.5}).verdict,'fail-indicator-hue');
  assert.equal(themePaletteAudit({theme:'void',vfxSpan:.4,modelSpan:.5}).verdict,'fail-vfx-span-not-wider-than-model');
  assert.equal(themePaletteAudit({theme:'plasma',vfxSpan:.8,modelSpan:.5}).verdict,'fail-unknown-theme')});
test('hand painted soft sharp',()=>{
  assert.equal(handPaintedAudit({photoTexture:true,softShare:.5,sharpShare:.5}).verdict,'fail-photo-texture');
  assert.equal(handPaintedAudit({softShare:1,sharpShare:0}).verdict,'fail-no-soft-sharp-mix');
  assert.equal(handPaintedAudit({softShare:.5,sharpShare:.5,detailDensity:.9}).verdict,'fail-superfluous-detail');
  assert.equal(handPaintedAudit({softShare:.5,sharpShare:.5,detailDensity:.4}).verdict,'ok')});
test('visual timer and fade channels',()=>{
  assert.equal(visualTimerAudit({progress:[0,.5,1],showsRange:true}).verdict,'fail-timer-incomplete');
  assert.equal(visualTimerAudit({progress:[0,.8,.5],showsRange:true,showsTime:true,fadeChannels:{opacity:1}}).verdict,'fail-timer-not-monotonic');
  assert.equal(visualTimerAudit({progress:[0,.5,1],showsRange:true,showsTime:true}).verdict,'fail-fade-no-channel-moves');
  assert.equal(visualTimerAudit({progress:[0,.5,1],showsRange:true,showsTime:true,fadeChannels:{value:1,size:1}}).verdict,'ok')});
test('movement influence and linger',()=>{
  assert.equal(movementLingerAudit({influence:-1,expectedSign:1}).verdict,'fail-influence-wrong-direction');
  assert.equal(movementLingerAudit({influence:1,peakOpacity:.9,linger:2}).verdict,'fail-linger-dominates');
  assert.equal(movementLingerAudit({influence:1,peakOpacity:.5,linger:.2}).verdict,'ok')});
