import {test} from 'node:test'; import assert from 'node:assert';
import {dissolveField,dissolveCoverage,dissolveVerdict,fresnelRim,rimHalfCos,rimVerdict,
  matcapUV,matcapShade,flowDecode,flowPhases,flowSample,triplanarSample,triplanarUVs,
  thinFilmRGB,materialEffectVerdict} from '../adapters/threejs/detail/material-effects.js';

const samples=Array.from({length:1001},(_,i)=>i/1000);
test('dissolve endpoints + monotonic coverage',()=>{
  assert.equal(dissolveCoverage(samples,0),1);
  assert.ok(dissolveCoverage(samples,1)<=0.001);
  let prev=1;for(const t of [0.2,0.4,0.6,0.8]){const c=dissolveCoverage(samples,t);
    assert.ok(c<prev&&Math.abs(c-(1-t))<0.01);prev=c;}});
test('dissolve edge preserves coverage + surviving side only',()=>{
  // 改 edge 不改变切除集合
  for(const n of samples)assert.equal(dissolveField(n,0.5,0.02).discarded,
    dissolveField(n,0.5,0.3).discarded);
  assert.equal(dissolveField(0.49,0.5,0.1).edgeFactor,0);      // 切除侧无边
  assert.ok(dissolveField(0.51,0.5,0.1).edgeFactor>0.5);       // 存活侧近阈值最亮
  assert.equal(dissolveField(0.9,0.5,0.1).edgeFactor,0);});
test('dissolve verdict negative',()=>{
  assert.equal(dissolveVerdict({noiseSpace:'object',depthCutout:true,edgeSide:'surviving'}).verdict,'PASS');
  assert.equal(dissolveVerdict({noiseSpace:'object'}).verdict,'FAIL');});
test('fresnel rim silhouette + power narrows band',()=>{
  assert.equal(fresnelRim(1,2.8,1),0);                        // 正对相机无边光
  assert.equal(fresnelRim(0,2.8,1),1);                        // 轮廓最强
  assert.ok(fresnelRim(0.5,4,1)<fresnelRim(0.5,1.5,1));
  assert.ok(rimHalfCos(4)<rimHalfCos(1.5));
  assert.equal(fresnelRim(0,2.8,0),0);});                     // 零强度只剩本体
test('rim verdict caps',()=>{
  assert.equal(rimVerdict({power:2.8,intensity:1.3,depthWrite:false,depthTest:true,blending:'additive'}).verdict,'PASS');
  assert.equal(rimVerdict({power:2.8,intensity:5,depthWrite:true,blending:'additive'}).verdict,'FAIL');});
test('matcap uv + finishes',()=>{
  assert.deepEqual(matcapUV(0,0,1),[0.5,0.5]);
  assert.deepEqual(matcapUV(1,0,0),[1,0.5]);
  for(const f of ['clay','chrome','jade']){
    const c=matcapShade(f,0.5,0.5);assert.ok(c.every(v=>v>=0&&v<=1),f);}
  assert.deepEqual(matcapShade('clay',0,0),[0,0,0]);           // 圆外无捕获
  const jade=matcapShade('jade',0.5,0.5);assert.ok(jade[1]>jade[0]); // 玉绿
  const chromeHi=matcapShade('chrome',0.5,0.85),chromeLo=matcapShade('chrome',0.5,0.15);
  assert.ok(chromeHi[0]!==chromeLo[0]);});                     // 环境带明暗差
test('flow phases weights + wrap zero',()=>{
  for(const t of [0,0.3,1.7,5.25]){const p=flowPhases(t,0.5);
    assert.ok(Math.abs(p.weightA+p.weightB-1)<1e-9);
    assert.ok(Math.abs(((p.phaseB-p.phaseA)%1+1)%1-0.5)<1e-9);}
  assert.equal(flowPhases(0,0.5).weightA,0);                   // 回绕点权重恰0
  assert.deepEqual(flowDecode(0.5,0.5),[0,0]);
  assert.deepEqual(flowDecode(1,0),[1,-1]);});
test('flow zero strength static + moving differs',()=>{
  const sampler=uv=>[((uv[0]%1)+1)%1,((uv[1]%1)+1)%1,0.5];
  const a=flowSample([0.2,0.3],[1,0],0,{strength:0,sampler});
  const b=flowSample([0.2,0.3],[1,0],10,{strength:0,sampler});
  assert.deepEqual(a,b);
  const c=flowSample([0.2,0.3],[1,0],0.4,{strength:0.5,sampler});
  assert.notDeepEqual(a,c);});
test('triplanar axis-aligned single projection + weights sum',()=>{
  const sampler=(uv,axis)=>axis==='x'?[1,0,0]:axis==='y'?[0,1,0]:[0,0,1];
  const r=triplanarSample([1,2,3],[0,1,0],{sampler});
  assert.deepEqual(r.color,[0,1,0]);                            // Y面只用XZ投影
  const d=triplanarSample([0,0,0],[1,1,1],{sampler});
  assert.ok(Math.abs(d.weights.reduce((s,w)=>s+w,0)-1)<1e-9);
  assert.deepEqual(triplanarUVs([1,2,3],2),{x:[6,4],y:[2,6],z:[2,4]});});
test('thin film bounded + thickness changes color + grazing shifts',()=>{
  for(const d of [100,300,550,900])for(const c of [1,0.5,0.1]){
    const rgb=thinFilmRGB(d,c);assert.ok(rgb.every(v=>v>=0&&v<=1));}
  assert.notDeepEqual(thinFilmRGB(300,1),thinFilmRGB(600,1));
  assert.notDeepEqual(thinFilmRGB(400,1),thinFilmRGB(400,0.2));
  assert.deepEqual(thinFilmRGB(0,1),[0,0,0]);});               // 无膜无干涉
test('material effect verdict routing + negatives',()=>{
  assert.equal(materialEffectVerdict('matcap',{role:'lookdev'}).verdict,'PASS');
  assert.equal(materialEffectVerdict('matcap',{role:'final-lighting'}).verdict,'FAIL');
  assert.equal(materialEffectVerdict('flow-map',{strengthTilingSeparated:true}).verdict,'PASS');
  assert.equal(materialEffectVerdict('triplanar',{}).verdict,'FAIL');
  assert.equal(materialEffectVerdict('thin-film',{energyAccount:'additive'}).verdict,'FAIL');
  assert.equal(materialEffectVerdict('nope',{}).verdict,'FAIL');});
// --- 2026-12-22 深挖:NaN fail-closed/溶解边光极端/薄膜能量账 ---
test('NaN inputs throw across kernels',()=>{
 assert.throws(()=>dissolveField(NaN,0.5));assert.throws(()=>dissolveField(0.5,NaN));
 assert.throws(()=>fresnelRim(NaN));assert.throws(()=>fresnelRim(0.5,-1,1));
 assert.throws(()=>matcapUV(0,0,0));assert.throws(()=>matcapShade('banana',0.5,0.5));
 assert.throws(()=>matcapShade('clay',NaN,0.5));assert.throws(()=>thinFilmRGB(NaN,1));
 assert.throws(()=>triplanarSample([0,0,0],[0,0,0],{sampler:()=>[1,1,1]}));
 assert.throws(()=>triplanarSample([0,0,0],[1,0,0],{sharpness:-2,sampler:()=>[1,1,1]}));});
test('dissolve threshold=1 endpoint fully discarded',()=>{
 assert.equal(dissolveCoverage(samples,1),0);
 assert.equal(dissolveField(1,1,0.08).discarded,true);
 assert.throws(()=>dissolveField(0.5,0.5,0));assert.throws(()=>dissolveField(0.5,0.5,-0.1));});
test('rim verdict requires depthTest',()=>{
 assert.equal(rimVerdict({power:2.8,intensity:1,depthWrite:false,depthTest:false,blending:'additive'}).verdict,'FAIL');});
test('thin film Airy energy: soap peak ~0.077, no white blowout',()=>{
 let mx=0,sum=0;for(let d=0;d<=1200;d+=2)for(const c of[1,0.7,0.4,0.1]){
  const r=thinFilmRGB(d,c);mx=Math.max(mx,...r);sum=Math.max(sum,r[0]+r[1]+r[2]);}
 assert.ok(mx>0.05&&mx<0.09,`soap peak ${mx}`);
 assert.ok(sum<0.25,`channel sum peak ${sum} (old sin2 norm was 2.89)`);
 const oil=thinFilmRGB(400,1,1.45,{substrateIor:1.33});
 assert.ok(oil.every(v=>v>=0&&v<0.08),'oil-on-water shallow modulation');
 const vivid=thinFilmRGB(300,1,1.33,{normalize:true});
 assert.ok(Math.max(...vivid)>0.9,'normalize artistic shape retained');
 assert.ok(thinFilmRGB(0,1,1.45,{substrateIor:1.33})
  .every(v=>Math.abs(v-0.0201)<0.001),'d->0 substrate Fresnel ~0.02');});
test('flow reverse speed wrap weight still zero',()=>{
 const p=flowPhases(2,0.5);assert.equal(p.weightA,0);
 for(const t of[0.3,1.7]){const q=flowPhases(t,-0.5);
  assert.ok(Math.abs(q.weightA+q.weightB-1)<1e-9);}});
