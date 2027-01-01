import{test}from'node:test';import assert from'node:assert/strict';
import {readFileSync} from 'node:fs';
import{selectProp,licenseGate,auditLibraryManifest,expandAssembly,materialQuota,normalizePlan}from'../adapters/threejs/detail/asset-library.js';
test('CC0 商用改编再分发全放行免署名',()=>{
  assert.equal(licenseGate('CC0',{commercial:1,modify:1,redistribute:1}).verdict,'allow');});
test('CC-BY 放行但须署名;NC 商用 block;ND 改编 block',()=>{
  assert.equal(licenseGate('CC-BY',{commercial:1}).verdict,'allow-credit');
  assert.equal(licenseGate('CC-BY-NC',{commercial:1}).verdict,'block');
  assert.equal(licenseGate('CC-BY-ND',{modify:1}).verdict,'block');});
test('许可未知 block 不猜',()=>assert.equal(licenseGate(undefined,{}).verdict,'block'));
const good=[
 {id:'hammer',kind:'prop',license:'CC0',source:'lib',version:'1',hash:'a',units:'m',tris:800},
 {id:'pipe-kit',kind:'kit',license:'CC0',source:'lib',version:'1',hash:'b',units:'m',tris:2000,deps:['rust-mat']},
 {id:'rust-mat',kind:'material',license:'CC0',source:'lib',version:'1',hash:'c'},
 {id:'bench',kind:'assembly',license:'CC0',source:'lib',version:'1',hash:'d',units:'m',
  parts:[{id:'hammer',count:3},{id:'pipe-kit'}]}];
test('清单齐全审计过',()=>assert.equal(auditLibraryManifest(good,{commercial:1}).ok,true));
test('缺 hash/依赖缺失/单位未归一逐项报',()=>{
  const bad=[{id:'x',kind:'prop',license:'CC0',source:'s',version:'1',units:'cm',deps:['gone']}];
  const r=auditLibraryManifest(bad,{});assert.equal(r.ok,false);
  assert.ok(r.issues.some(i=>i.includes('hash')));
  assert.ok(r.issues.some(i=>i.includes('依赖缺失')));
  assert.ok(r.issues.some(i=>i.includes('units')));});
test('仿真缓存缺帧账报',()=>{
  const r=auditLibraryManifest([{id:'smoke',kind:'vfx-cache',license:'CC0',source:'s',version:'1',hash:'h',units:'m'}],{});
  assert.ok(r.issues.some(i=>i.includes('frameRange')));});
test('预组装展开叶子计数+三角预算',()=>{
  const r=expandAssembly(good,'bench');
  assert.deepEqual(r.leaves,{hammer:3,'pipe-kit':1});
  assert.equal(r.instances,4);assert.equal(r.tris,3*800+2000);});
test('组装成环/零件缺失抛错',()=>{
  assert.throws(()=>expandAssembly([{id:'a',kind:'assembly',parts:[{id:'a'}]}],'a'));
  assert.throws(()=>expandAssembly(good,'nope'));});
test('材质配额总数精确',()=>{
  const q=materialQuota(10,{metal:.5,wood:.3,rust:.2});
  assert.equal(Object.values(q).reduce((a,b)=>a+b,0),10);
  assert.deepEqual(q,{metal:5,wood:3,rust:2});
  assert.equal(Object.values(materialQuota(7,{a:1,b:1,c:1})).reduce((x,y)=>x+y,0),7);});
test('入场归一 cm→m + 尺度异常警告',()=>{
  const p=normalizePlan({units:'cm',sizeUnits:30,up:'Z'},0.3);
  assert.ok(Math.abs(p.sizeMeters-0.3)<1e-9);assert.match(p.axisMap,/Z-up/);
  assert.equal(p.warnings.length,0);
  assert.equal(normalizePlan({units:'m',sizeUnits:30,up:'Y'},0.3).warnings.length,1);
  assert.throws(()=>normalizePlan({units:'yard',sizeUnits:1}));});

test('shade-12 逐件审计、厘米归一和受预算约束的自动回退',async()=>{
  const [cap]=JSON.parse(readFileSync(new URL('../examples/field-study/props.json',import.meta.url)));
  const need={role:'lamp-cap',width:.34,maxTris:520,proceduralTris:348,fallbackTris:144};
  const {asset,route}=await selectProp([cap],need);
  assert.equal(route,'hybrid');
  assert.equal(asset.tris,144);
  assert.equal((await selectProp([cap,cap],need)).route,'procedural');
  assert.equal((await selectProp([],{...need,maxTris:490})).route,'blocked');
  const xs=asset.positions.filter((_,i)=>i%3===0);
  assert.equal(Math.max(...xs)-Math.min(...xs),need.width);
  assert.equal(Math.min(...asset.positions.filter((_,i)=>i%3===1)),0);
  for(const patch of [{license:'constructor'},{credit:''},{hash:'stale'},{units:'mm'},
    {rig:true},{textures:['missing']},{indices:cap.indices.slice(3)},{evidence:''}]){
    const fallback=await selectProp([{...cap,...patch}],need);
    assert.equal(fallback.route,'procedural');
    assert.equal(fallback.rejected.length,1);
  }
  assert.equal((await selectProp([cap],{...need,maxTris:330,mode:'library'})).route,'blocked');
  assert.equal((await selectProp([cap],{...need,proceduralTris:0})).route,'library');
  assert.equal((await selectProp([cap],{...need,mode:'procedural'})).asset,undefined);
});
