// detail/tiny-planet @approx PARTIAL — see spec/tiny-planet-mechanisms.md
// Original audits distilled from lasseastrup/Tinyplanet README/structure
// (no license file in repo root: ideas only, no code copied, 2026-12-24).
// Thresholds are tuned starting bands; climate constants are artistic
// ranges to calibrate per scene, not physical claims.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};
const clamp01=x=>Math.min(1,Math.max(0,x));

// 1. Geodesic icosphere counts: frequency f subdivision has no seams and
// no poles; vertex/face counts are exact, budget before generating.
export function icosphereStats(freq){
  if(!Number.isInteger(freq)||freq<1)bad('freq');
  return{vertices:10*freq*freq+2,faces:20*freq*freq,
    edges:30*freq*freq,seams:0,poles:0}}

// 2. Shape vs climate parameter split: shape params (seed/frequency/
// continents) regenerate terrain (worker); climate params (sea level/
// temperature/humidity) are GPU-instant and must NOT trigger regen —
// dragging a climate slider that rebuilds the mesh is the failure mode.
const SHAPE=new Set(['seed','frequency','continentScale','mountain',
  'terrace','crater','worldSize','lowPoly']);
const CLIMATE=new Set(['seaLevel','temperature','humidity','snowLine']);
const PROPS=new Set(['propBudget','forestDensity','villageCount']);
export function paramChangeAudit(changed){
  if(!Array.isArray(changed)||!changed.length)bad('changed');
  const regen=changed.filter(k=>SHAPE.has(k)),
    instant=changed.filter(k=>CLIMATE.has(k)),
    props=changed.filter(k=>PROPS.has(k)),
    unknown=changed.filter(k=>!SHAPE.has(k)&&!CLIMATE.has(k)&&!PROPS.has(k));
  return{regen,instant,props,unknown,
    needsRegen:regen.length>0,coalesce:regen.length>1,
    verdict:unknown.length?'unclassified-param'
      :(regen.length?'regenerate-worker':'instant-only')}}

// 3. Climate field: temperature from latitude + altitude lapse + noise;
// moisture from noise + Hadley latitude bands (equator wet, ~30deg dry,
// ~60deg wet) + coast distance (interiors drier). Ranges, not dead values.
export function climateAt({latDeg,altitude01=0,tempNoise=0,
    moistureNoise=0,coastDist01=0}={}){
  fin(latDeg,'latDeg');fin(altitude01,'altitude01');
  fin(tempNoise,'tempNoise');fin(moistureNoise,'moistureNoise');
  fin(coastDist01,'coastDist01');
  if(Math.abs(latDeg)>90||altitude01<0||altitude01>1||
     coastDist01<0||coastDist01>1)bad('climate range');
  const a=Math.abs(latDeg);
  const temperature=clamp01(1-a/90-0.45*altitude01+0.12*tempNoise);
  const hadley=0.5+0.5*Math.cos(3*a*Math.PI/90); // wet 0/60, dry 30/90
  const moisture=clamp01(0.55*hadley+0.3*(1-coastDist01)
    +0.25*moistureNoise-0.1);
  return{temperature,moisture,hadley}}

// 4. Whittaker biome lookup with override order: sea/sea-ice first,
// beach at shoreline, steep rock and snow cap beat climate biomes —
// order is the mechanism, a flat temp x moisture table alone misplaces
// beaches and cliffs.
export function biomeLookup({height,seaLevel,slope01=0,temperature,
    moisture}={}){
  fin(height,'height');fin(seaLevel,'seaLevel');fin(slope01,'slope01');
  fin(temperature,'temperature');fin(moisture,'moisture');
  if(height<seaLevel)return temperature<0.18?'sea-ice':'ocean';
  if(height-seaLevel<0.015)return'beach';
  if(temperature<0.16)return'snow-cap';
  if(slope01>0.72)return'rocky-slope';
  if(temperature<0.32)return moisture>0.45?'taiga':'tundra';
  if(temperature>0.68)return moisture>0.62?'jungle'
    :(moisture>0.35?'savanna':'desert');
  return moisture>0.55?'forest':'grassland'}

// 5. World-size relative scale: on tiny worlds features grow relative to
// the planet and relief is exaggerated so a whole world fits one view;
// scale must be monotonic in size and declared, not hand-tuned per preset.
export function worldSizeScale(size01){
  fin(size01,'size01');if(size01<0||size01>1)bad('size01 range');
  return{featureScale:2.2-1.4*size01,   // tiny: big features
    reliefScale:1.9-1.1*size01,          // tiny: exaggerated relief
    propScale:1.8-1.0*size01,
    circumnavigateSec:8+90*size01*size01}}

// 6. Prop anchoring by direction, not vertex index: props survive mesh
// refinement/export at another resolution only if anchored to a unit
// direction (+seeded jitter), never to a vertex id that renumbers.
export function propAnchor(dir,seedJitter=0){
  if(!Array.isArray(dir)||dir.length!==3||
     dir.some(x=>!Number.isFinite(x)))bad('dir');
  fin(seedJitter,'seedJitter');
  const l=Math.hypot(...dir);if(l<1e-12)bad('zero dir');
  return{unit:dir.map(x=>x/l),jitter:seedJitter,
    stableAcrossRefine:true}}
export function anchorSame(a,b,eps=1e-9){
  return a.unit.every((x,i)=>Math.abs(x-b.unit[i])<=eps)}

// 7. Prop budget allocation by biome suitability, exact sum (largest
// remainder): forests in patches with meadows between comes from a
// patch field gate, not uniform scatter; budget must sum exactly.
export function propBudgetPlan(budget,weights){
  if(!Number.isInteger(budget)||budget<0)bad('budget');
  if(!weights||typeof weights!=='object')bad('weights');
  const ks=Object.keys(weights);
  if(!ks.length||ks.some(k=>!Number.isFinite(weights[k])||
     weights[k]<0))bad('weights');
  const tot=ks.reduce((s,k)=>s+weights[k],0);if(tot<=0)bad('weights sum');
  const raw=ks.map(k=>budget*weights[k]/tot),
    base=raw.map(Math.floor);
  let rest=budget-base.reduce((s,x)=>s+x,0);
  const order=ks.map((k,i)=>[raw[i]-base[i],i])
    .sort((x,y)=>y[0]-x[0]);
  for(let i=0;rest>0;i=(i+1)%order.length){base[order[i][1]]++;rest--}
  return Object.fromEntries(ks.map((k,i)=>[k,base[i]]))}

// 8. Village composition: chapel at center, house doors face the square,
// fields ring outside. Audit facing error; a village of randomly rotated
// houses around nothing reads as scatter, not settlement.
export function villageAudit({houses}={}){
  if(!Array.isArray(houses)||!houses.length)bad('houses');
  let maxErr=0,fieldsOutside=true;
  for(const h of houses){
    fin(h.doorAngle,'doorAngle');fin(h.toSquareAngle,'toSquareAngle');
    let d=Math.abs(h.doorAngle-h.toSquareAngle)%(2*Math.PI);
    if(d>Math.PI)d=2*Math.PI-d;maxErr=Math.max(maxErr,d);
    if(h.fieldRadius!==undefined&&h.houseRadius!==undefined&&
       h.fieldRadius<=h.houseRadius)fieldsOutside=false}
  return{maxFacingErrorRad:maxErr,fieldsOutside,
    pass:maxErr<0.35&&fieldsOutside}}

// 9. Terminator coupling: one sun dot drives day/twilight/night; city
// lights only habitable lowlands on night side, aurora polar, surface
// light warmed through atmosphere at terminator. Separate ad-hoc
// thresholds per effect drift apart.
export function terminatorState({sunDot,latDeg=0,habitable=false}={}){
  fin(sunDot,'sunDot');fin(latDeg,'latDeg');
  if(sunDot<-1||sunDot>1||Math.abs(latDeg)>90)bad('terminator range');
  const phase=sunDot>0.12?'day':(sunDot<-0.12?'night':'twilight');
  return{phase,
    cityLights:phase==='night'&&!!habitable,
    aurora:Math.abs(latDeg)>62&&phase!=='day',
    warmFilter:phase==='twilight'?1-Math.abs(sunDot)/0.12:0}}

// 10. Export fidelity audit: baked vertex colors + optional instancing
// extension (fallback copies hide inside planet) + params in extras;
// shader effects (atmosphere/cloud layers) are NOT in the export and
// must be declared, else the .glb silently looks broken elsewhere.
export function exportAudit({vertexColors=false,instancingOptional=false,
    paramsEmbedded=false,effectsDeclared=false}={}){
  const missing=[];
  if(!vertexColors)missing.push('vertex-colors');
  if(!instancingOptional)missing.push('instancing-fallback');
  if(!paramsEmbedded)missing.push('params-extras');
  if(!effectsDeclared)missing.push('shader-effects-not-exported');
  return{pass:missing.length===0,missing}}

// 11. Sphere flight: move along great circles, stay level with local up,
// hold height over max(terrain, props); daylight-follows-you keeps sun
// dot in band by rolling planet, declared not hidden.
export function sphereFlightStep({pos,headingAxis,angleRad,
    terrainH=0,propH=0,clearance=0.02}={}){
  if(!Array.isArray(pos)||pos.length!==3||
     pos.some(x=>!Number.isFinite(x)))bad('pos');
  if(!Array.isArray(headingAxis)||headingAxis.length!==3||
     headingAxis.some(x=>!Number.isFinite(x)))bad('headingAxis');
  fin(angleRad,'angleRad');fin(terrainH,'terrainH');
  fin(propH,'propH');fin(clearance,'clearance');
  const pl=Math.hypot(...pos),al=Math.hypot(...headingAxis);
  if(pl<1e-12||al<1e-12)bad('zero vector');
  const p=pos.map(x=>x/pl),a=headingAxis.map(x=>x/al);
  const c=Math.cos(angleRad),s=Math.sin(angleRad);
  const cross=[a[1]*p[2]-a[2]*p[1],a[2]*p[0]-a[0]*p[2],
    a[0]*p[1]-a[1]*p[0]];
  const dot=a[0]*p[0]+a[1]*p[1]+a[2]*p[2];
  const next=p.map((x,i)=>x*c+cross[i]*s+a[i]*dot*(1-c));
  const nl=Math.hypot(...next);
  return{unit:next.map(x=>x/nl),
    altitude:Math.max(terrainH,propH)+clearance,
    hopsObstacle:propH>terrainH}}

// 12. Name-as-seed + URL state: same name/params reproduce exactly;
// hash must be stable across runs (FNV-1a), params round-trip audit.
export function nameSeed(name){
  if(typeof name!=='string'||!name.length)bad('name');
  let h=0x811c9dc5;
  for(let i=0;i<name.length;i++){h^=name.charCodeAt(i);
    h=Math.imul(h,0x01000193)>>>0}
  return h>>>0}
export function urlStateAudit(params,roundTripped){
  if(!params||typeof params!=='object'||
     !roundTripped||typeof roundTripped!=='object')bad('params');
  const ks=Object.keys(params);
  const lost=ks.filter(k=>JSON.stringify(params[k])!==
    JSON.stringify(roundTripped[k]));
  return{pass:lost.length===0,lost,reproducible:lost.length===0}}
