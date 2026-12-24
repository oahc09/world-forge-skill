// detail/eteru-vfx @approx PARTIAL — see spec/eteru-vfx-mechanisms.md
// Original preset-catalog governance audits distilled from
// SunneV/Eteru-ThreeJS-VFX (Apache-2.0, read-only docs 2026-12-24;
// fx=419 page is a JS shell, preset name unverified, counts are
// author-stated and drift between versions).
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};

// 1. Published preset IDs are a share-link contract: unique, never
// reused after tombstoning, new IDs append monotonically.
export function idLockAudit(entries=[]){
  const seen=new Set(),tomb=new Set();let dup=0,reused=0,nonMono=0,prev=-1;
  for(const e of entries){const id=fin(e.id,'id');
    if(seen.has(id))dup++;seen.add(id);
    if(tomb.has(id)&&!e.tombstone)reused++;
    if(e.tombstone)tomb.add(id);
    if(id<prev&&!e.tombstone)nonMono++;prev=Math.max(prev,id)}
  return{dup,reused,nonMono,verdict:dup?'fail-duplicate-id':
    reused?'fail-tombstone-reused':nonMono?'fail-id-not-append-only':'ok'}}
// 2. Seed replay: default seed = preset id restores the original;
// URL params round-trip; repeat=0 plays once and stops.
export function seedReplay({fx,seed,view='normal',repeat=0}={}){
  fin(fx,'fx');if(fx<0||!Number.isInteger(fx))bad('fx');
  const s=seed===undefined?fx:fin(seed,'seed')>>>0;
  const q=`?fx=${fx}&seed=${s}&view=${view}&repeat=${repeat?1:0}`;
  return{seed:s,isOriginal:s===fx,query:q,loops:!!repeat,
    verdict:'ok'}}
export function parseShareQuery(q=''){
  const p=new URLSearchParams(q.replace(/^\?/,''));
  const fx=Number(p.get('fx'));if(!Number.isInteger(fx)||fx<0)bad('fx');
  return{fx,seed:p.has('seed')?Number(p.get('seed'))>>>0:fx,
    view:p.get('view')||'normal',repeat:p.get('repeat')==='1'?1:0}}
// 3. Three document levels: effect / composition (layer mods) /
// scene (actors+shots). Lower levels must not smuggle higher fields.
export function docLevelAudit(doc={}){
  const layers=doc.layers||[],actors=doc.actors||[],shots=doc.shots||[];
  const level=actors.length||shots.length?'scene':
    layers.length?'composition':'effect';
  const declared=doc.level||level;
  const smuggled=declared==='effect'&&(layers.length||actors.length)||
    declared==='composition'&&(actors.length||shots.length);
  const layerOk=layers.every(l=>Number.isFinite(l.offset??0)&&l.blend);
  return{level,declared,verdict:smuggled?'fail-level-smuggling':
    !layerOk?'fail-layer-undeclared':'ok'}}
// 4. Block/part/mini reuse: reference closure acyclic, depth bounded,
// shared part impact enumerable.
export function reuseClosure(graph={},root){
  const seen=new Set();let cycle=false,maxDepth=0;
  const walk=(n,d,path)=>{maxDepth=Math.max(maxDepth,d);
    if(path.has(n)){cycle=true;return}
    if(seen.has(n))return;seen.add(n);path.add(n);
    for(const c of graph[n]||[])walk(c,d+1,path);path.delete(n)};
  walk(root,0,new Set());
  return{closure:[...seen],maxDepth,cycle,
    verdict:cycle?'fail-reference-cycle':maxDepth>4?'fail-depth-over':'ok'}}
// 5. Surface reaction matrix: element x surface, missing cell is an
// explicit no-reaction, never silently borrowed from a neighbour.
export function surfaceReaction(matrix={},element,surface){
  const row=matrix[element];
  if(!row||!(surface in row))
    return{reaction:null,verdict:'undeclared-cell'};
  return{reaction:row[surface],verdict:'ok'}}
// 6. Reactive mist: projectile wake at flight height plus a delayed,
// weaker ground wave; displacement decays back to rest.
export function mistWake({speed=0,height=0,t=0,delay=0.4}={}){
  fin(speed,'speed');fin(height,'height');fin(t,'t');
  const flight=speed>0?Math.exp(-t*2)*Math.min(1,speed/20):0;
  const ground=t>delay?flight*0.5*Math.exp(-(t-delay)*1.5):0;
  return{flight,ground,verdict:speed===0&&(flight||ground)?
    'fail-mist-moves-at-rest':'ok'}}
// 7. Export fidelity: loop seam, ground anchor, glow retention and
// scale must each stay in tolerance; tier must be declared.
export function exportFidelity({seam=0,anchorOffset=0,glowRatio=1,
  scaleRatio=1,tier}={}){
  fin(seam,'seam');fin(anchorOffset,'anchor');fin(glowRatio,'glow');
  fin(scaleRatio,'scale');
  const verdict=!tier?'fail-tier-undeclared':
    seam>0.02?'fail-loop-seam':Math.abs(anchorOffset)>0.05?
    'fail-ground-anchor':glowRatio<0.8?'fail-glow-lost':
    Math.abs(scaleRatio-1)>0.05?'fail-scale-drift':'ok';
  return{verdict}}
// 8. Catalog denominators separate; LOD switch with hysteresis band
// so distance jitter inside the band never thrashes.
export function catalogDenominators({presets,cards,variants}={}){
  fin(presets,'presets');fin(cards,'cards');fin(variants,'variants');
  return{presets,cards,variants,
    verdict:cards>presets?'fail-cards-over-presets':
      variants<0?'fail-variants':'ok'}}
export function lodStep(current,distance,thresholds=[14.2,15.95,17.8],
  band=0.36){
  fin(distance,'distance');
  let lvl=current;
  while(lvl<thresholds.length&&distance>thresholds[lvl]+band)lvl++;
  while(lvl>0&&distance<thresholds[lvl-1]-band)lvl--;
  return lvl}
