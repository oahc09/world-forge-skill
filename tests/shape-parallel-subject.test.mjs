// shape-parallel-subject 单测:选路真值表/探针真值表/配方审计/剪影量解析真值
import {test} from 'node:test';import assert from 'node:assert/strict';
import * as SP from '../adapters/threejs/detail/shape-parallel-subject.js';
import {fieldFromPrims,compileFieldXYZ,cubicBounds,extractMesh,auditMesh}
  from '../adapters/threejs/forms/sdf-form.js';

test('选路:合格候选借',()=>{const r=SP.routeSubject({kind:'person',
  candidates:[{id:'a',license:'CC0',style:'real',format:'glb',tris:9000}],
  need:{style:'real',maxTris:20000}});assert.equal(r.route,'borrow');assert.equal(r.candidateId,'a');});
test('选路:许可未知不借降SDF',()=>{const r=SP.routeSubject({kind:'person',
  candidates:[{id:'a',license:'unknown'}]});assert.equal(r.route,'sdf-recipe');});
test('选路:NC商用不借',()=>{const s=SP.scoreBorrowCandidate(
  {id:'a',license:'CC-BY-NC'},{commercial:true});assert.equal(s.eligible,false);});
test('选路:禁再分发不借',()=>{const s=SP.scoreBorrowCandidate(
  {id:'a',license:'CC0',redistribute:false},{redistribute:true});assert.equal(s.eligible,false);});
test('选路:需骨骼无骨骼淘汰',()=>{const s=SP.scoreBorrowCandidate(
  {id:'a',license:'CC0',rigged:false},{rigged:true});assert.equal(s.eligible,false);});
test('选路:风格不合+锚偏离降级不硬借',()=>{const r=SP.routeSubject({kind:'mecha',
  candidates:[{id:'a',license:'CC0',style:'chibi',anchorOff:['shoulder','head']}],
  need:{style:'real'}});assert.equal(r.route,'sdf-recipe');});
test('选路:无候选有图有探针走探针',()=>{const r=SP.routeSubject({kind:'still',
  hasRefImage:true,probeAvailable:true});assert.equal(r.route,'image-to-3d-probe');});
test('选路:有图无探针走SDF',()=>{const r=SP.routeSubject({kind:'vehicle',
  hasRefImage:true,probeAvailable:false});assert.equal(r.route,'sdf-recipe');});
test('选路:建筑走拼装kit',()=>{assert.equal(SP.routeSubject({kind:'building'}).route,'assembled-kit');});
test('选路:未知类无候选剪影面片不冒充',()=>{assert.equal(
  SP.routeSubject({kind:'dragon'}).route,'silhouette-billboard');});
test('选路:多候选取最高分',()=>{const r=SP.routeSubject({kind:'person',need:{style:'real'},
  candidates:[{id:'bad',license:'CC0',style:'chibi',format:'fbx'},
              {id:'good',license:'CC0',style:'real',format:'glb'}]});
  assert.equal(r.candidateId,'good');});
test('选路:降级理由非空',()=>{const r=SP.routeSubject({kind:'person',candidates:[]});
  assert.ok(r.reasons.length>=2);});

test('探针输入:合格单图带背面警告',()=>{const g=SP.probeInputGate(
  {views:1,occupancy:0.6,providerLicense:'MIT'});assert.ok(g.ok);
  assert.ok(g.warnings.some(w=>w.includes('背面')));});
test('探针输入:占幅太小拒',()=>{assert.equal(SP.probeInputGate(
  {occupancy:0.1,providerLicense:'MIT'}).ok,false);});
test('探针输入:许可未知拒',()=>{assert.equal(SP.probeInputGate(
  {occupancy:0.6}).ok,false);});
test('探针输入:地域不覆盖拒',()=>{assert.equal(SP.probeInputGate(
  {occupancy:0.6,providerLicense:'community',territoryOk:false}).ok,false);});
test('探针输入:背景不可分拒',()=>{assert.equal(SP.probeInputGate(
  {occupancy:0.6,providerLicense:'MIT',bgSeparable:false}).ok,false);});
test('探针产物:合格过',()=>{assert.ok(SP.probeOutputGate(
  {components:1,frontIoU:0.9,backVerified:true}).ok);});
test('探针产物:薄片伪影拒',()=>{assert.equal(SP.probeOutputGate(
  {frontIoU:0.9,thinPlaneFrac:0.2}).ok,false);});
test('探针产物:针状伪影拒',()=>{assert.equal(SP.probeOutputGate(
  {frontIoU:0.9,needleFrac:0.1}).ok,false);});
test('探针产物:无IoU不判过',()=>{assert.equal(SP.probeOutputGate({}).ok,false);});
test('探针产物:IoU低拒',()=>{assert.equal(SP.probeOutputGate({frontIoU:0.5}).ok,false);});
test('探针产物:碎片多拒',()=>{assert.equal(SP.probeOutputGate(
  {frontIoU:0.9,components:9}).ok,false);});

for(const [kind,fn,k,res,euler] of [
  ['person',SP.personPrims,0.035,64,2],['mecha',SP.mechaPrims,0.02,56,2],
  ['vehicle',SP.vehiclePrims,0.03,64,null],['still',SP.vesselPrims,0.025,56,0]]){
  test('配方 '+kind+':连通/提取单分量无边界',()=>{
    const prims=SP.splitRecipe(fn()).sdf;
    assert.equal(SP.primConnectivity(prims,{k}).components,1);
    const field=fieldFromPrims(prims,{k});field.xyz=compileFieldXYZ(prims,{k});
    const m=extractMesh(field,{...cubicBounds(prims,0.08),res});
    const a=auditMesh(m.positions,m.faces,{});
    assert.equal(a.components,1);assert.equal(a.boundaryEdges,0);
    if(euler!==null)assert.equal(a.euler,euler); // still 把手环 genus1→euler0
    assert.ok(m.faces.length>1000);
  });
  test('配方 '+kind+':剪影自IoU=1且与团块可分辨',()=>{
    const prims=SP.splitRecipe(fn()).sdf;
    const field=fieldFromPrims(prims,{k});const b=cubicBounds(prims,0.08);
    const view=kind==='vehicle'?'side':'front';
    const mask=SP.silhouetteMask(field,{...b,res:32,view});
    assert.equal(SP.maskIoU(mask,mask),1);
    const c=b.min.map((v,i)=>(v+b.max[i])/2),rad=b.max.map((v,i)=>(v-b.min[i])/2*0.82);
    const blob=p=>Math.hypot((p[0]-c[0])/rad[0],(p[1]-c[1])/rad[1],(p[2]-c[2])/rad[2])-1;
    const bm=SP.silhouetteMask(blob,{...b,res:32,view});
    assert.ok(SP.maskIoU(mask,bm)<0.75,'IoU vs blob='+SP.maskIoU(mask,bm));
  });
}
test('机甲天线走拼装拆分',()=>{const {sdf,assembled}=SP.splitRecipe(SP.mechaPrims());
  assert.equal(assembled.length,1);assert.ok(sdf.length>=15);});
test('薄特征:低res报警并反推',()=>{const t=SP.thinFeaturePreflight(
  SP.personPrims(),{boxSize:2.02,res:32});assert.ok(t.verdict.startsWith('thin-risk'));
  assert.ok(t.requiredRes>32);});
test('薄特征:hero res过',()=>{assert.equal(SP.thinFeaturePreflight(
  SP.personPrims(),{boxSize:2.02,res:96}).verdict,'thin-ok');});
test('长膜守卫:人腿间隙开',()=>{const f=fieldFromPrims(SP.personPrims(),{k:0.035});
  assert.ok(SP.gapGuard(f,[0,0.35,0]).ok);});
test('长膜守卫:k过大长膜被抓',()=>{const prims=SP.personPrims().map(({k,...p})=>p);const f=fieldFromPrims(prims,{k:0.3}); // 须剥逐件k,否则全局k被覆盖
  assert.equal(SP.gapGuard(f,[0,0.35,0]).ok,false);});
test('负空间:壶把手环>0',()=>{const prims=SP.vesselPrims();
  const f=fieldFromPrims(prims,{k:0.025});
  const m=SP.silhouetteMask(f,{...cubicBounds(prims,0.08),res:36,view:'front'});
  assert.ok(SP.negativeSpaceFrac(m).frac>0.03);});
test('剪影门:无参考不判过',()=>{const prims=SP.vesselPrims();
  const f=fieldFromPrims(prims,{k:0.025});
  const m=SP.silhouetteMask(f,{...cubicBounds(prims,0.08),res:24,view:'front'});
  assert.equal(SP.silhouetteGate(m,{}).pass,false);
  assert.ok(SP.silhouetteGate(m,{refMask:m}).pass);});
test('宽度剖面长度=res',()=>{const prims=SP.vesselPrims();
  const f=fieldFromPrims(prims,{k:0.025});
  const m=SP.silhouetteMask(f,{...cubicBounds(prims,0.08),res:20,view:'front'});
  assert.equal(SP.widthProfile(m).length,20);});
test('配方 scale 线性',()=>{const a=SP.personPrims({scale:2});
  assert.ok(Math.abs(a[3].c[1]-3.26)<1e-9);});
test('reach 姿态手向前',()=>{const p=SP.personPrims({pose:'reach'});
  assert.ok(Math.max(...p.map(x=>x.c?.[2]??x.b?.[2]??0))>0.4);});
test('primSphere 各型',()=>{assert.equal(SP.primSphere({type:'sphere',c:[0,0,0],r:2}).minR,2);
  assert.equal(SP.primSphere({type:'torus',c:[0,0,0],axis:[0,1,0],R:1,r:0.2}).minR,0.2);
  assert.equal(SP.primSphere({type:'ellipsoid',c:[0,0,0],radii:[1,2,3]}).minR,1);
  assert.throws(()=>SP.primSphere({type:'nope'}));});
test('连通:孤立件被抓',()=>{const r=SP.primConnectivity(
  [{type:'sphere',c:[0,0,0],r:0.5},{type:'sphere',c:[5,0,0],r:0.5}]);
  assert.equal(r.components,2);assert.ok(r.verdict.startsWith('isolated'));});
test('IoU:不交=0 空=1',()=>{const a={mask:new Uint8Array([1,0,0,0]),res:2};
  const b={mask:new Uint8Array([0,1,0,0]),res:2};
  const e={mask:new Uint8Array(4),res:2};
  assert.equal(SP.maskIoU(a,b),0);assert.equal(SP.maskIoU(e,e),1);
  assert.throws(()=>SP.maskIoU(a,{mask:new Uint8Array(9),res:3}));});
test('负空间:实心块=0',()=>{assert.equal(SP.negativeSpaceFrac(
  {mask:new Uint8Array(16).fill(1),res:4}).frac,0);});
test('探针输入:多视图无背面警告',()=>{const g=SP.probeInputGate(
  {views:4,occupancy:0.6,providerLicense:'MIT'});
  assert.ok(!g.warnings.some(w=>w.includes('背面')));});
test('探针产物:非水密只警告',()=>{const g=SP.probeOutputGate(
  {frontIoU:0.9,watertight:false,backVerified:true});
  assert.ok(g.ok);assert.ok(g.warnings.length>=1);});
test('选路:面数超预算扣分不淘汰',()=>{const s=SP.scoreBorrowCandidate(
  {id:'a',license:'CC0',tris:99999},{maxTris:1000});
  assert.ok(s.eligible);assert.ok(s.score<100);});
test('配方件数下限',()=>{assert.ok(SP.personPrims().length>=15);
  assert.ok(SP.mechaPrims().length>=15);assert.ok(SP.vehiclePrims().length>=8);
  assert.ok(SP.vesselPrims().length>=5);});
test('SDF_RECIPE_KINDS 覆盖5类',()=>{assert.deepEqual([...SP.SDF_RECIPE_KINDS].sort(),
  ['animal','mecha','person','still','vehicle']);});
test('默认钉死:minIoU=0.8/negBand下限(变异存活修复2026-12-26)',()=>{
  const full={mask:new Uint8Array(16).fill(1),res:4};
  const half={mask:new Uint8Array([1,1,1,1,1,1,1,1,0,0,0,0,0,0,0,0]),res:4};
  assert.equal(SP.silhouetteGate(full,{refMask:half}).pass,false,'IoU0.5默认门必须FAIL');
  assert.equal(SP.silhouetteGate(full,{refMask:full,negBand:[0.05,0.18]}).pass,false,'负空间0低于带下限必须FAIL');});
