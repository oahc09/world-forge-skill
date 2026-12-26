import{test}from'node:test';import assert from'node:assert/strict';
import{MATERIAL_CALIBRATION,MATERIAL_NAMES,doseRanges,suggestDose,
 doseAudit,signatureAudit,luminanceFromRGBA,highlightBudget}
 from'../adapters/threejs/detail/material-calibration.js';
test('six materials, all estimated, ranges sane',()=>{
 assert.deepEqual([...MATERIAL_NAMES].sort(),
  ['carPaint','glass','hair','metal','skin','snow']);
 for(const m of MATERIAL_NAMES){
  const e=MATERIAL_CALIBRATION[m];
  assert.equal(e.estimated,true,m);
  for(const tier of['hero','support'])
   for(const[k,r]of Object.entries(doseRanges(m,tier))){
    if(!r)continue;
    assert.ok(r[0]<=r[1],`${m}.${tier}.${k}`);
    assert.ok(r[0]>=0,`${m}.${tier}.${k} negative`);}
  // signature extreme is a sub-range of the hero range
  const s=e.signature,hr=e.hero[s.param];
  assert.ok(s.extreme[0]>=hr[0]&&s.extreme[1]<=hr[1],m+' signature');
  // support is demoted: env ceiling never above hero ceiling
  assert.ok(doseRanges(m,'support').env[1]
   <=doseRanges(m,'hero').env[1],m+' support env');}});
test('suggestDose midpoint passes its own audit',()=>{
 for(const m of MATERIAL_NAMES)for(const tier of['hero','support']){
  const a=doseAudit(m,suggestDose(m,tier),tier);
  assert.equal(a.pass,true,m+'/'+tier);
  assert.deepEqual(a.missing,[]);}
 // metal ior is n/a and omitted, not invented
 assert.ok(!('ior' in suggestDose('metal')));});
test('doseAudit fails closed: out/unknown/n-a/NaN',()=>{
 assert.equal(doseAudit('glass',{transmission:0.5}).pass,false);
 assert.equal(doseAudit('glass',{transmission:0.99}).pass,true);
 assert.equal(doseAudit('snow',{bogus:1}).unknown.length,1);
 assert.deepEqual(doseAudit('metal',{ior:1.5}).notApplicable,['ior']);
 assert.throws(()=>doseAudit('snow',{roughness:NaN}),RangeError);
 assert.throws(()=>doseAudit('plastic',{}),RangeError);
 // subset is allowed but missing params are reported
 const a=doseAudit('skin',{sss:0.7});
 assert.equal(a.pass,true);assert.ok(a.missing.includes('roughness'));
 // hero dose judged as support must fail (demotion is real)
 assert.equal(doseAudit('carPaint',suggestDose('carPaint'),'support')
  .pass,false);});
test('signatureAudit: exactly one extreme hero, rest demoted',()=>{
 const hero={id:'car',material:'carPaint',tier:'hero',
  params:{...suggestDose('carPaint'),clearcoat:0.98}};
 const road={id:'road',material:'metal',tier:'support',
  params:suggestDose('metal','support')};
 const ok=signatureAudit([hero,road]);
 assert.equal(ok.pass,true);assert.equal(ok.hero,'car');
 // two heroes compete -> fail
 assert.equal(signatureAudit([hero,
  {id:'orb',material:'glass',tier:'hero',
   params:{...suggestDose('glass'),transmission:0.99}}]).verdict,
  'multiple-heroes');
 // no hero -> fail
 assert.equal(signatureAudit([road]).verdict,'no-hero');
 // hero label without extreme dose -> fail
 assert.equal(signatureAudit([{...hero,
  params:{...suggestDose('carPaint'),clearcoat:0.91}},road]).verdict,
  'hero-not-extreme');
 // support entry carrying hero dose -> fail
 assert.equal(signatureAudit([hero,
  {id:'rail',material:'metal',tier:'support',
   params:suggestDose('metal')}]).verdict,'dose-out-of-range');});
const frame=(w,h,bright)=>{const a=new Float64Array(w*h).fill(0.1);
 for(const[x,y,v]of bright)a[y*w+x]=v;return a;};
test('highlightBudget: brightest 1% centroid on subject',()=>{
 // 100x100, top 1% = 100 px; put 100 bright px inside subject box
 const bright=[];for(let y=40;y<50;y++)for(let x=40;x<50;x++)
  bright.push([x,y,1]);
 const r=highlightBudget({luminance:frame(100,100,bright),
  width:100,height:100,subjectBox:{x0:0.3,y0:0.3,x1:0.7,y1:0.7}});
 assert.equal(r.pass,true);assert.equal(r.count,100);
 assert.ok(Math.abs(r.centroid.x-0.45)<0.01);
 assert.equal(r.shareInside,1);});
test('highlightBudget: off-subject and scattered both fail',()=>{
 const box={x0:0.3,y0:0.3,x1:0.7,y1:0.7};
 const corner=[];for(let y=0;y<10;y++)for(let x=0;x<10;x++)
  corner.push([x,y,1]);
 const off=highlightBudget({luminance:frame(100,100,corner),
  width:100,height:100,subjectBox:box});
 assert.equal(off.pass,false);
 assert.equal(off.verdict,'highlight-off-subject');
 // symmetric corners: centroid lands in box, share 0 -> scattered
 const sym=[];for(const[ox,oy]of[[0,0],[90,0],[0,90],[90,90]])
  for(let y=oy;y<oy+5;y++)for(let x=ox;x<ox+5;x++)sym.push([x,y,1]);
 const sc=highlightBudget({luminance:frame(100,100,sym),
  width:100,height:100,subjectBox:box});
 assert.equal(sc.centroidIn,true);assert.equal(sc.shareInside,0);
 assert.equal(sc.pass,false);
 assert.equal(sc.verdict,'highlight-scattered');});
test('highlightBudget/luminance fail closed on bad input',()=>{
 const box={x0:0.3,y0:0.3,x1:0.7,y1:0.7};
 assert.throws(()=>highlightBudget({luminance:[0.1],width:2,
  height:2,subjectBox:box}),RangeError);
 assert.throws(()=>highlightBudget({luminance:[NaN,0,0,0],width:2,
  height:2,subjectBox:box}),RangeError);
 assert.throws(()=>highlightBudget({luminance:[0,0,0,0],width:2,
  height:2,subjectBox:{x0:0.8,y0:0,x1:0.2,y1:1}}),RangeError);
 assert.throws(()=>luminanceFromRGBA([255,0,0]),RangeError);
 const lum=luminanceFromRGBA([255,255,255,255,0,0,0,255]);
 assert.ok(Math.abs(lum[0]-1)<1e-9&&lum[1]===0);});
