// detail/sculpt-forge @approx PARTIAL — see spec/sculpt-forge-mechanisms.md
// Sculpting accounts (original): brush recipes as data, attribute
// preservation through topology ops, sculpt layers, remesh choice,
// predictive-stroke latency, generator intake. No GPL code copied.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));

// Brush is a recipe (data, never code): known keys only in strict
// mode, out-of-range clamped in lenient load, unknown dropped and
// reported. Ranges are the contract, not tuned values.
const RECIPE={depth:[-1,1],planeAmount:[0,1],pinch:[-1,1],drag:[0,1],
  smooth:[0,1],hardness:[0,1],tipSharpness:[0,1],patternScale:[0.03,2],
  patternAmount:[0,1],spacing:[0.02,2],jitter:[0,1],pressureCurve:[0.3,3],
  cavityMask:[-1,1],alphaAngle:[-180,180],alphaAngleJitter:[0,180]};
const ENUMS={direction:['normal','inflate','view','stroke'],
  plane:['none','clay','flatten','fill','scrape'],
  pattern:['none','noise','scales','ridges','pores','cracks']};
export function brushRecipe(input,{strict=false}={}){
  if(!input||typeof input!=='object')bad('recipe');
  const out={name:String(input.name||'unnamed').slice(0,64),
    direction:'normal',plane:'none',pattern:'none',depth:0,spacing:0.2,
    hardness:0.5,pressureCurve:1,frontFacesOnly:false};
  const dropped=[],clamped=[];
  for(const [k,v] of Object.entries(input)){
    if(k==='name'||k==='description'||k==='format'||k==='version')continue;
    if(k in ENUMS){if(!ENUMS[k].includes(v)){if(strict)bad(k);dropped.push(k);continue}out[k]=v;continue}
    if(k==='frontFacesOnly'){out[k]=!!v;continue}
    if(k in RECIPE){fin(v,k);const c=clamp(v,...RECIPE[k]);
      if(c!==v){if(strict)bad(k+' out of range');clamped.push(k)}out[k]=c;continue}
    if(strict)bad('unknown key '+k);dropped.push(k);
  }
  return {recipe:out,dropped,clamped,safeToShare:true};
}
// Dab placement by arc length: spacing is relative to brush radius,
// first dab at stroke start, remainder carried (no bunching at
// segment joints). Pressure curve reshapes tablet input only.
export function dabPositions(points,radius,spacing=0.2){
  if(!points?.length||!(radius>0)||!(spacing>0))bad('dab args');
  const step=radius*spacing,out=[points[0]];let carry=0;
  for(let i=1;i<points.length;i++){
    let a=points[i-1];const b=points[i];
    let seg=Math.hypot(b[0]-a[0],b[1]-a[1],(b[2]||0)-(a[2]||0));
    while(carry+seg>=step&&seg>0){const t=(step-carry)/seg;
      a=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,(a[2]||0)+((b[2]||0)-(a[2]||0))*t];
      out.push(a);seg=Math.hypot(b[0]-a[0],b[1]-a[1],(b[2]||0)-(a[2]||0));carry=0}
    carry+=seg;
  }
  return out;
}
export const pressureShape=(p,curve=1)=>Math.pow(clamp(fin(p,'p'),0,1),fin(curve,'curve'));
// Falloff: hardness moves the plateau edge, tip sharpness powers
// the dome; at rim exactly 0, at centre exactly 1 for any settings.
export function brushFalloff(r01,hardness=0.5,tip=0){
  const r=clamp(fin(r01,'r'),0,1);if(r>=1)return 0;if(r<=0)return 1;
  const edge=0.15+0.7*clamp(hardness,0,1);
  if(r<=edge)return 1;
  const t=(r-edge)/(1-edge),s=1-t*t*(3-2*t);
  return Math.pow(s,1+2*clamp(tip,0,1));
}
// Every displacement brush respects mask and hidden through one
// influence hook; mask brushes must not use it. Cavity sign selects
// cavities (+) or ridges (-), zero means everywhere.
export function vertexInfluence({mask=0,hidden=false}={}){
  return hidden?0:1-clamp(fin(mask,'mask'),0,1);
}
export function cavityGate(cavity,cavityMask=0){
  fin(cavity,'cavity');fin(cavityMask,'cavityMask');
  if(cavityMask===0)return 1;
  const s=cavityMask>0?cavity:-cavity;
  return clamp(s/Math.abs(cavityMask),0,1);
}
export function symmetryMirrors(point,axes=[]){
  const out=[point];
  for(const a of axes){if(!'xyz'.includes(a))bad('axis');
    const i='xyz'.indexOf(a);
    for(const p of [...out]){const q=[...p];q[i]=-q[i];
      if(!out.some(o=>o.every((v,j)=>v===q[j])))out.push(q)}}
  return out;
}
// Attributes are lazy: absent means default (nothing masked, group
// 0, all visible), zero memory. Topology ops declare per-attribute
// fate; silent loss is the bug, declared reset/drop is a contract.
const FATES=['exact','interpolate','nearest','inherit','reset','dropped','flatten'];
export function attributeAudit(op,fates){
  const need=['mask','colors','facegroups','hidden','uvs','quadPartners'];
  const issues=[];
  for(const a of need){if(!(a in fates))issues.push('undeclared:'+a);
    else if(!FATES.includes(fates[a]))issues.push('bad-fate:'+a)}
  if(fates.uvs==='exact'&&op==='voxel-remesh')issues.push('uv-exact-impossible');
  if(fates.facegroups==='exact'&&op==='voxel-remesh')issues.push('groups-reset-not-exact');
  return {op,ok:!issues.length,issues,
    lossy:need.filter(a=>['reset','dropped','flatten'].includes(fates[a]))};
}
// Quad partners: mutual, share exactly one edge wound oppositely,
// same face group; anything else unpairs (stale pair worse than none).
export function quadPairAudit(faces,partners,groups=[]){
  const issues=[];
  faces.forEach((f,t)=>{const u=partners[t];if(u==null||u<0)return;
    if(partners[u]!==t){issues.push('not-mutual:'+t);return}
    if(t>u)return;
    const shared=f.filter(v=>faces[u].includes(v));
    if(shared.length!==2)issues.push('shared-edge:'+t);
    if((groups[t]||0)!==(groups[u]||0))issues.push('group-split:'+t);
  });
  return {ok:!issues.length,issues};
}
// Sculpt layers are blend shapes: base + sum(weight*delta). A
// topology change that cannot carry layers flattens the stack into
// the base, preserving the look at current weights exactly.
export function layerCompose(base,layers){
  return base.map((p,i)=>{const o=[...p];
    for(const L of layers){fin(L.weight,'weight');
      for(let k=0;k<3;k++)o[k]+=L.weight*(L.deltas[i]?.[k]||0)}
    return o});
}
export function layerFlatten(base,layers){return layerCompose(base,layers)}
// LOD chain: geometric ratios, blend shapes survive every level or
// the chain is broken; target counts strictly decrease.
export function lodChain(triangles,levels=4,ratio=0.5,{blendShapes=true}={}){
  if(!(triangles>0)||!Number.isInteger(levels)||levels<1||!(ratio>0&&ratio<1))bad('lod args');
  const out=[];let n=triangles;
  for(let i=0;i<levels;i++){out.push({level:i,triangles:Math.round(n),blendShapes});n*=ratio}
  return out;
}
// Remesh choice: voxel = watertight sculptable base (groups/UVs
// reset), quad = flow + follow groups + symmetry, decimate = keep
// attributes exact. Resolution from smallest feature to preserve.
export function remeshChoice({watertight=false,quadFlow=false,followGroups=false,
  symmetry=false,keepAttributes=false}={}){
  if(keepAttributes&&!watertight)return {method:'decimate',lossy:[]};
  if(quadFlow||followGroups||symmetry)
    return {method:'quad',lossy:['uvs-approx'],followGroups,symmetry};
  return {method:'voxel',lossy:['facegroups','hidden','uvs'],watertight:true};
}
export function voxelResolution(size,smallestFeature){
  if(!(size>0)||!(smallestFeature>0))bad('voxel args');
  return Math.ceil(size/(smallestFeature/2)); // >=2 cells per feature
}
// Predictive stroke: solver trails, preview covers unsolved dabs,
// frame rate independent of dab cost. Judge preview lag and pop
// (preview->surface jump), not surface lag alone; release must not
// block UI. A/B runs interleaved under same load.
export function strokeLatency({frameMs,previewLagPx,surfaceLagPx,popMean,releaseMs}){
  for(const [n,v] of Object.entries({frameMs,previewLagPx,surfaceLagPx,popMean,releaseMs}))fin(v,n);
  const issues=[];
  if(frameMs>16.7)issues.push('frame-over-60fps');
  if(previewLagPx>8)issues.push('preview-lag');
  if(popMean>0.2)issues.push('visible-pop');
  if(releaseMs>1)issues.push('release-blocks');
  return {ok:!issues.length,issues,surfaceLagPx,
    note:'surface may trail if preview covers and pop is small'};
}
// Generator intake: crop subject, centre square, cap 1024, poll,
// weld seams, morph targets become layers, default voxel remesh to
// watertight. Keys never in command line; provenance per service.
export function generatorIntake({width,height,hasAlpha=false,service='offline',
  remesh=true,keyInCommand=false}={}){
  if(!(width>0)||!(height>0))bad('image size');
  const side=Math.min(1024,Math.max(width,height));
  const issues=[];
  if(keyInCommand)issues.push('key-in-command-line');
  if(service!=='offline'&&!hasAlpha)issues.push('background-not-removed');
  return {ok:!issues.length,issues,sendSize:side,square:true,
    steps:['crop-subject','centre-square','poll','download',
      'weld-seams','morph-to-layers',...(remesh?['voxel-remesh-watertight']:[])],
    provenance:service};
}
