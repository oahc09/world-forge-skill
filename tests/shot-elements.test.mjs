import {test} from 'node:test';import assert from 'node:assert';
import * as S from '../adapters/threejs/detail/shot-elements.js';
test('flare:鬼影沿中心轴外推,离轴越远越弱',()=>{
  const a=S.lensFlareGhosts([0.2,0.2]),b=S.lensFlareGhosts([0.45,0.45]);
  assert.ok(b.ghosts[0].intensity>a.ghosts[0].intensity);
  assert.ok(a.ghosts[4].uv[0]>a.ghosts[0].uv[0]); // 光源左上->鬼影向右下
  assert.ok(a.streak<b.streak);});
test('torusKnot:管面点距中心线=tube,周期闭合',()=>{
  const c=S.torusKnotPoint(1.3),p=S.torusKnotTube(1.3,0.7);
  assert.ok(Math.abs(Math.hypot(p[0]-c[0],p[1]-c[1],p[2]-c[2])-0.12)<1e-4);
  const p0=S.torusKnotPoint(0),p1=S.torusKnotPoint(2*Math.PI);
  assert.ok(Math.hypot(p0[0]-p1[0],p0[1]-p1[1],p0[2]-p1[2])<1e-9);});
test('parametricGrid:顶点/索引计数',()=>{
  const g=S.parametricGrid(4,3,(u,v)=>[u,v,0]);
  assert.equal(g.vertexCount,20);assert.equal(g.indices.length,4*3*6);});
test('clipBuild:平面扫过覆盖0->1单调,错峰排程有序',()=>{
  const items=[{id:'a',center:[0,0,0],size:1},{id:'b',center:[0,2,0],size:1}];
  const plan=S.clipBuildPlan(items);
  assert.equal(S.clipCoverage(items,S.clipPlaneAt(plan,0)),0);
  assert.equal(S.clipCoverage(items,S.clipPlaneAt(plan,4)),1);
  assert.ok(plan.schedule[1].startSec>plan.schedule[0].startSec);});
test('cauchy:蓝光IOR>红光,无色散材料spread=0回白',()=>{
  assert.ok(S.cauchyIOR(486)>S.cauchyIOR(656));
  assert.ok(S.dispersionSpread(40,0.02).spreadM>0);
  assert.equal(S.dispersionSpread(40,0.02,{A:1.5,B:0}).spreadM,0);});
test('snellChain:嵌套两层角度递减,Beer透射<1,全反射判',()=>{
  const r=S.snellChain(50,[{ior:1.49,thicknessM:0.002,sigma:[2,1,0.5]},
    {ior:1.33,thicknessM:0.05,sigma:[0.4,0.1,0.02]}]);
  assert.ok(!r.tir&&r.layers[0].thetaDeg<50&&r.transmittance[0]<r.transmittance[2]);
  const tir=S.snellChain(80,[{ior:1.33,thicknessM:0.01}]); // 空气入水不会TIR
  assert.ok(!tir.tir);});
test('nestedDowngrade:预算紧走LUT且PARTIAL',()=>{
  assert.equal(S.nestedDowngrade({layers:2,budgetMs:0.5}).route,'precomputed-lut');
  assert.equal(S.nestedDowngrade({layers:1,dispersion:false}).verdict,'PASS');});
test('droplet:球冠体积守恒,接触角小更扁',()=>{
  const V=1e-9,d=S.dropletCap(V,90);
  const vBack=Math.PI*d.heightM**2*(d.sphereR-d.heightM/3);
  assert.ok(Math.abs(vBack-V)/V<1e-4);
  assert.ok(S.dropletCap(V,30).heightM<d.heightM);});
test('bond/meniscus:毫米液滴毛细主导,毛细长度~2.7mm',()=>{
  assert.equal(S.bondNumber({L:0.0005}).regime,'capillary');
  assert.ok(Math.abs(S.meniscusRise().capillaryLengthM-0.00271)<0.0002);});
test('vat:布局字节账,16bit量化误差<毫米,插值端点',()=>{
  const l=S.vatLayout({vertices:10000,frames:120});
  assert.equal(l.bytes,10000*120*3*2*2);assert.ok(l.fits4k===false||l.texW>4096);
  assert.equal(S.vatQuantError({rangeM:2,bits:16}).verdict,'PASS');
  assert.deepEqual(S.vatSample([[0,0],[2,4]],0.5),[1,2]);});
test('volume:透射率Beer,降级等效步数',()=>{
  assert.ok(Math.abs(S.volumeTransmittance([{sigma:1,stepM:1}]).transmittance-Math.exp(-1))<1e-4);
  const d=S.volumeDowngrade({steps:64,historyWeight:0.9});
  assert.equal(d.effectiveSteps,640);assert.equal(d.verdict,'PASS');});
test('transition:权重和=1两端纯态,SDF混合符号',()=>{
  const t=S.shotTransition(0.5);assert.equal(t.sum,1);assert.ok(!t.pure);
  assert.ok(S.shotTransition(0).pure&&S.shotTransition(1).pure);
  assert.ok(S.sdfMorphCoverage(-1,1,0.25).inside);});
test('sdfText:覆盖率边缘0.5,MSDF中值',()=>{
  assert.equal(S.sdfTextCoverage(0).coverage,0.5);
  assert.equal(S.sdfTextCoverage(2).coverage,1);
  assert.equal(S.msdfMedian([0.2,0.9,0.5]),0.5);});
test('declare:色散无降级FAIL,齐全PASS',()=>{
  assert.equal(S.shotElementsDeclareVerdict({nested:{layers:2,dispersion:true}}).verdict,'FAIL');
  assert.equal(S.shotElementsDeclareVerdict({nested:{layers:2,dispersion:true,downgrade:'lut'},
    text:{pxRange:4},vat:{frames:60}}).verdict,'PASS');});

// --- 2026-12-22 深挖:极端/模糊输入与假PASS修复 ---
test('域外抛错:flare/grid/clip/cauchy/droplet/bond/vat/volume',()=>{
  assert.throws(()=>S.lensFlareGhosts([NaN,.2]));
  assert.throws(()=>S.lensFlareGhosts([.2,.2],{count:2.5}));
  assert.throws(()=>S.lensFlareGhosts([.2,.2],{strength:-1}));
  assert.equal(S.lensFlareGhosts([.5,.5],{count:0}).ghosts.length,0);
  assert.throws(()=>S.parametricGrid(0,2,(u,v)=>[u,v,0]));
  assert.throws(()=>S.clipBuildPlan([]));
  assert.throws(()=>S.clipBuildPlan([{center:[0,0,0],size:1}],{stagger:2}));
  assert.throws(()=>S.clipBuildPlan([{center:[0,0,0],size:1}],{axis:5}));
  assert.throws(()=>S.cauchyIOR(0));assert.throws(()=>S.cauchyIOR(-486));
  assert.throws(()=>S.dropletCap(1e-9,0));assert.throws(()=>S.dropletCap(1e-9,200));
  assert.throws(()=>S.dropletCap(-1e-9,90));
  assert.throws(()=>S.bondNumber({gamma:0}));assert.throws(()=>S.bondNumber({L:-.01}));
  assert.throws(()=>S.meniscusRise({gamma:-.072}));
  assert.throws(()=>S.vatLayout({vertices:-100,frames:120}));
  assert.throws(()=>S.vatQuantError({bits:0}));assert.throws(()=>S.vatQuantError({rangeM:-2}));
  assert.throws(()=>S.vatSample([],.5));assert.throws(()=>S.vatSample([[0,0],[1]],1));
  assert.throws(()=>S.volumeTransmittance([{sigma:-1,stepM:1}]));
  assert.throws(()=>S.volumeDowngrade({scale:0}));
  assert.throws(()=>S.volumeDowngrade({historyWeight:1}));
  assert.throws(()=>S.shotTransition(NaN));
  assert.throws(()=>S.msdfMedian([.2,.9]));});
test('torus:p/q非整数不闭合抛错,管距不变量扫掠',()=>{
  assert.throws(()=>S.torusKnotPoint(0,{p:2.5}));
  for(const[p,q]of[[2,3],[3,7],[5,2]]){
    let maxErr=0;
    for(let i=0;i<=500;i++){const t=i/500*2*Math.PI;
      const c=S.torusKnotPoint(t,{p,q}),pt=S.torusKnotTube(t,.7,{p,q});
      maxErr=Math.max(maxErr,Math.abs(Math.hypot(pt[0]-c[0],pt[1]-c[1],pt[2]-c[2])-.12));}
    assert.ok(maxErr<2e-6,`p${p}q${q} err=${maxErr}`);}});
test('snell:介质内入射TIR可达,平面链不变量声明',()=>{
  // 空气入射平面链 TIR 不可能;incidentIor=1.5 玻璃内 50°>临界角 41.8° 全反射
  assert.ok(S.snellChain(50,[{ior:1,thicknessM:.01}],{incidentIor:1.5}).tir);
  const r=S.snellChain(30,[{ior:1,thicknessM:.01}],{incidentIor:1.5});
  assert.ok(!r.tir&&Math.abs(r.layers[0].thetaDeg-48.59)<.01);
  assert.throws(()=>S.snellChain(120,[{ior:1.5,thicknessM:.01}]));
  assert.throws(()=>S.snellChain(10,[{ior:1.5,thicknessM:-.1,sigma:[10,10,10]}]));
  assert.throws(()=>S.snellChain(10,[{ior:0,thicknessM:.01}]));});
test('vat分块账与declare收紧',()=>{
  const l=S.vatLayout({vertices:10000,frames:9000});
  assert.equal(l.tileCols,3);assert.equal(l.tileRows,3);assert.equal(l.fits4k,false);
  assert.equal(S.shotElementsDeclareVerdict({droplet:{contactAngleDeg:999}}).verdict,'FAIL');
  assert.equal(S.shotElementsDeclareVerdict({vat:{frames:2.5}}).verdict,'FAIL');
  assert.equal(S.shotElementsDeclareVerdict({text:{pxRange:Infinity}}).verdict,'FAIL');});

// --- 2026-12-22 打磨轮C:±Inf/0px降级/网格NaN/预算不可达 ---
test('±Inf 抛错不产 NaN 强度',()=>{
  assert.throws(()=>S.lensFlareGhosts([.5,.5],{strength:Infinity}));
  assert.throws(()=>S.bondNumber({L:1e200}));
  assert.equal(S.sdfTextCoverage(Infinity).coverage,1);}); // 覆盖声明钳制
test('volumeDowngrade 极小 scale 不产 0x0 PASS',()=>{
  const d=S.volumeDowngrade({screenW:10,screenH:10,scale:0.01});
  assert.equal(d.renderW,1);assert.equal(d.renderH,1);
  assert.ok(d.samplesPerFrame>0);});
test('parametricGrid fn 产 NaN 明错',()=>{
  assert.throws(()=>S.parametricGrid(2,2,()=>[NaN,0,0]));
  assert.throws(()=>S.parametricGrid(2,2,()=>null));});
test('nestedDowngrade 预算不可达明示 overBudget',()=>{
  assert.equal(S.nestedDowngrade({layers:5,budgetMs:0.1}).overBudget,true);
  assert.equal(S.nestedDowngrade({layers:5,budgetMs:0.5}).overBudget,false);});
