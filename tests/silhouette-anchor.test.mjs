import{test}from'node:test';import assert from'node:assert/strict';
import{SILHOUETTE_ANCHORS,anchorAudit,reliefLevels,combTeeth,
 silhouetteGate,semanticBudget,silhouetteVerdict}
 from'../adapters/threejs/detail/silhouette-anchor.js';
test('six kinds x five anchors, all estimated, four dims present',()=>{
 assert.deepEqual(Object.keys(SILHOUETTE_ANCHORS).sort(),
  ['animal','building','mecha','person','still','vehicle']);
 for(const[kind,spec]of Object.entries(SILHOUETTE_ANCHORS)){
  assert.equal(spec.anchors.length,5,kind);
  for(const a of spec.anchors){
   assert.equal(a.source,'estimated',kind+'/'+a.id);
   assert.ok(a.range[0]<a.range[1],kind+'/'+a.id);}
  const ids=spec.anchors.map(a=>a.id);
  assert.ok(ids.some(id=>id.includes('negative-space')),kind);
  assert.ok(ids.some(id=>id.includes('frame')),kind);}});
test('anchor audit in-band / below / missing fail-closed',()=>{
 const mid={};for(const a of SILHOUETTE_ANCHORS.mecha.anchors)
  mid[a.id]=(a.range[0]+a.range[1])/2;
 assert.equal(anchorAudit('mecha',mid).pass,true);
 assert.equal(anchorAudit('mecha',{...mid,'shoulder-height':0.2}).pass,false);
 assert.equal(anchorAudit('mecha',{...mid,'shoulder-height':0.2})
  .checks.find(c=>c.id==='shoulder-height').verdict,'below');
 const partial={...mid};delete partial['negative-space'];
 assert.equal(anchorAudit('mecha',partial).pass,false);
 assert.equal(anchorAudit('dragon',mid).pass,false);});
// 三级起伏剖面:大峰(肩) 中谷(腰) 小齿(细节)
const shaped=[0.2,0.55,0.95,0.6,0.42,0.55,0.48,0.62,0.5,0.3,0.18];
test('relief levels three vs blob vs tube',()=>{
 assert.equal(reliefLevels(shaped).levels,3);
 assert.equal(reliefLevels([0.8,0.82,0.81,0.83,0.8,0.82]).levels,0);
 assert.equal(reliefLevels([0.2,0.9,0.25,0.9,0.25,0.9,0.2]).levels,1);
 assert.equal(reliefLevels([1,2]).verdict,'bad-profile');});
test('comb teeth equidistant detected, varied peaks pass',()=>{
 const comb=[0.1,0.8,0.1,0.8,0.1,0.8,0.1,0.8,0.1,0.8,0.1];
 assert.equal(combTeeth(comb).comb,true);
 assert.equal(combTeeth(shaped).comb,false);
 assert.equal(combTeeth([0.1,0.9,0.2,0.5,0.1]).comb,false);});
test('silhouette gate pass and each failure named',()=>{
 const good={coverage:0.32,heightCoverage:0.68,widths:shaped,negativeSpace:0.08};
 assert.equal(silhouetteGate(good).pass,true);
 assert.ok(silhouetteGate({...good,coverage:0.04}).reasons.includes('coverage-off'));
 assert.ok(silhouetteGate({...good,negativeSpace:0}).reasons
  .includes('negative-space-off'));
 const comb=[0.1,0.8,0.1,0.8,0.1,0.8,0.1,0.8,0.1,0.8,0.1];
 assert.ok(silhouetteGate({...good,widths:comb}).reasons
  .includes('equidistant-teeth'));
 assert.equal(silhouetteGate({}).pass,false);});
const sem=n=>Array.from({length:n},(_,i)=>({kind:'semantic',role:'part'+i,area:10}));
const scat=n=>Array.from({length:n},()=>({kind:'scatter',area:2}));
test('semantic budget 10 roles and scatter <=20% count+area',()=>{
 assert.equal(semanticBudget([...sem(10),...scat(2)]).pass,true);
 assert.equal(semanticBudget([...sem(9),...scat(1)]).pass,false);
 assert.equal(semanticBudget([...sem(10),...scat(3)]).pass,false);
 // 同 role 复制充数不算
 const dup=Array.from({length:12},()=>({kind:'semantic',role:'same',area:10}));
 assert.equal(semanticBudget(dup).pass,false);
 // 散布件少而大:面积账拦
 const big=[...sem(10),{kind:'scatter',area:40}];
 assert.equal(semanticBudget(big).pass,false);
 assert.equal(semanticBudget([]).pass,false);});
test('combined verdict all three gates',()=>{
 const mid={};for(const a of SILHOUETTE_ANCHORS.person.anchors)
  mid[a.id]=(a.range[0]+a.range[1])/2;
 const ok=silhouetteVerdict({kind:'person',values:mid,
  gate:{coverage:0.3,heightCoverage:0.65,widths:shaped,negativeSpace:0.05},
  budget:[...sem(10),...scat(2)]});
 assert.equal(ok.pass,true);
 const bad=silhouetteVerdict({kind:'person',values:mid,
  gate:{coverage:0.3,heightCoverage:0.65,widths:shaped,negativeSpace:0.05},
  budget:sem(5)});
 assert.equal(bad.pass,false);assert.match(bad.verdict,/semantic/);});

// 边界单测 (变异存活修复): 占幅下限 0.10 贴门, 改大 3 倍到 0.30 必须测出
// (旧好样本 coverage=0.32 恰在变异门上方, 测不出)。
test('silhouette gate coverage bounds 0.10/0.70 exact',()=>{
 const good={coverage:0.10,heightCoverage:0.68,widths:shaped,negativeSpace:0.08};
 assert.equal(silhouetteGate(good).pass,true);
 assert.ok(silhouetteGate({...good,coverage:0.099}).reasons.includes('coverage-off'));
 assert.equal(silhouetteGate({...good,coverage:0.70}).pass,true);
 assert.ok(silhouetteGate({...good,coverage:0.701}).reasons.includes('coverage-off'));
 assert.ok(silhouetteGate({...good,heightCoverage:0.349}).reasons.includes('height-coverage-off'));
 assert.equal(silhouetteGate({...good,heightCoverage:0.35}).pass,true);});
