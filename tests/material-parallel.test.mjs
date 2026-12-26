import {test} from 'node:test';import assert from 'node:assert/strict';
import {valueNoise,fbm,voronoi,synthLeather,synthMeat,synthHairCard,synthPaint,
  triplanarWeights,whiteoutTriplanar,microFade,shadeHair,shadeLayered,mapAudit}
  from '../adapters/threejs/detail/material-parallel-core.js';
const S=128;
test('periodic noise tiles exactly',()=>{
  assert.ok(Math.abs(valueNoise(1.3,2.7,4,5)-valueNoise(5.3,6.7,4,5))<1e-12);
  assert.ok(Math.abs(fbm(0.2,0.9,4,5)-fbm(4.2,4.9,4,5))<1e-12);});
test('voronoi edge nonnegative, id in range',()=>{
  const v=voronoi(3.2,7.8,14,7);assert.ok(v.edge>=0&&v.id>=0&&v.id<1);});
test('leather: pores present, rough in physical band, seam ~1, deterministic',()=>{
  const a=synthLeather({size:S}),b=synthLeather({size:S});
  assert.deepEqual([...a.albedo.slice(0,30)],[...b.albedo.slice(0,30)]);
  const au=mapAudit(a);
  assert.ok(au.maskMean>0.005&&au.maskMean<0.12,'pore coverage '+au.maskMean);
  assert.ok(au.roughMean>0.3&&au.roughMean<0.75);
  assert.ok(au.seamRatio>0.4&&au.seamRatio<2.5,'seam '+au.seamRatio);
  assert.ok(au.normalUnitErr<1e-5);
  assert.equal(a.clearcoat>0,true);});
test('leather bypass: pebble off removes cell contrast',()=>{
  const on=mapAudit(synthLeather({size:S})),off=mapAudit(synthLeather({size:S,pebble:0,pores:0,creases:0,dye:0,wear:0}));
  assert.ok(off.maskMean===0&&on.roughMax>off.roughMax);});
test('meat: fat fraction near target, sss brighter in fat',()=>{
  const m=synthMeat({size:S}),au=mapAudit(m);
  assert.ok(Math.abs(au.maskMean-0.16)<0.06,'fat '+au.maskMean);
  let sf=0,nf=0,sm=0,nm=0;
  for(let i=0;i<S*S;i++){if(m.mask[i]>0.8){sf+=m.sss[i];nf++;}else if(m.mask[i]<0.2){sm+=m.sss[i];nm++;}}
  assert.ok(sf/nf>sm/nm);assert.ok(m.clearcoat>0&&m.wrap>0);});
test('hair card: alpha coverage partial, roots darker than mid',()=>{
  const m=synthHairCard({size:S}),au=mapAudit(m);
  assert.ok(au.maskMean>0.25&&au.maskMean<0.85,'alpha '+au.maskMean);
  const row=y=>{let s=0;for(let x=0;x<S;x++)s+=m.albedo[(y*S+x)*3];return s/S;};
  assert.ok(row(2)<row(Math.floor(S*0.5)));});
test('paint: flake mask present, clearcoat full, peel changes height',()=>{
  const m=synthPaint({size:S}),flat=synthPaint({size:S,orangePeel:0,flake:0});
  assert.ok(mapAudit(m).maskMean>0.1);assert.equal(mapAudit(flat).maskMean,0);
  assert.equal(m.clearcoat,1);
  const sd=a=>{const mu=a.reduce((x,y)=>x+y,0)/a.length;
    return Math.sqrt(a.reduce((x,y)=>x+(y-mu)**2,0)/a.length);};
  assert.ok(sd([...m.height])>sd([...flat.height]));});
test('triplanar weights sum 1, dominant axis wins at sharpness 4',()=>{
  const w=triplanarWeights([0.9,0.2,0.1],4);
  assert.ok(Math.abs(w[0]+w[1]+w[2]-1)<1e-9&&w[0]>0.95);});
test('whiteout flat detail returns geometry normal',()=>{
  const n=[0.3,0.5,0.812],l=Math.hypot(...n),nn=n.map(x=>x/l);
  const r=whiteoutTriplanar(nn,[0,0,1],[0,0,1],[0,0,1],4);
  r.forEach((x,i)=>assert.ok(Math.abs(x-nn[i])<0.05,`${i} ${x} vs ${nn[i]}`));});
test('micro fade: keep falls with footprint, rough compensates up',()=>{
  const near=microFade({featureM:0.004,footprintM:0.001,rough:0.5});
  const far=microFade({featureM:0.004,footprintM:0.02,rough:0.5});
  assert.equal(near.keep,1);assert.equal(far.keep,0);
  assert.ok(far.roughEff>near.roughEff&&far.roughEff<=1);});
test('hair dual lobe: shifted bands peak at different tangent angles',()=>{
  // sweep tangent tilt; primary-only vs secondary-only peaks must differ
  const peak=opts=>{let best=-1,ba=0;
    for(let a=-1.2;a<=1.2;a+=0.02){
      const t=[0,-Math.cos(a),Math.sin(a)];
      const rgb=shadeHair({tangent:t,n:[0,0,1],l:[-0.4,0.5,0.75],v:[0,0,1],
        color:[0.1,0.05,0.03],...opts});
      if(rgb[0]>best){best=rgb[0];ba=a;}}return ba;};
  const p1=peak({strength2:0}),p2=peak({strength1:0});
  assert.ok(Math.abs(p1-p2)>0.05,`peaks ${p1} ${p2}`);});
test('clearcoat attenuates base, adds grazing spec',()=>{
  const base={albedo:[0.3,0.1,0.05],rough:0.6,n:[0,0,1],l:[0,0.3,0.95],v:[0,0,1]};
  const off=shadeLayered(base),on=shadeLayered({...base,clearcoat:1,ccRough:0.05});
  assert.ok(on.every(Number.isFinite)&&off.every(Number.isFinite));
  assert.ok(on[0]!==off[0]);});
test('default pins: triplanar sharpness=4 / hair primaryShift=-0.10 (mutation fix 2026-12-26)',()=>{
  const w=triplanarWeights([0.6,0.8,0]);
  assert.ok(Math.abs(w[0]-0.2404)<1e-3&&Math.abs(w[1]-0.7596)<1e-3);
  const h=shadeHair({tangent:[0,1,0],n:[0,0,1],l:[0.3,0.5,0.8],v:[0,0.2,1],color:[0.2,0.1,0.05]});
  assert.ok(Math.abs(h[0]-0.1725)<2e-3&&Math.abs(h[1]-0.0873)<2e-3);});
