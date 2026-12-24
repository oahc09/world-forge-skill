// detail/procedural-mesh @approx PARTIAL — see spec/procedural-mesh-mechanisms.md
// Original mesh-attribute / generation-contract audits distilled from
// SiggiG/ProceduralMeshDemos (MIT, read-only README 2026-12-24).
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};

// 1. Attribute arrays same length, indices in range, winding sign.
export function meshAttributeAudit({positions=[],normals,uvs,tangents,indices=[]}={}){
  const n=positions.length;let lenBad=0;
  for(const a of [normals,uvs,tangents])if(a&&a.length!==n)lenBad++;
  let idxBad=indices.length%3?1:0;
  for(const i of indices)if(!Number.isInteger(i)||i<0||i>=n)idxBad++;
  return{verts:n,tris:indices.length/3,lenBad,idxBad,
    verdict:lenBad?'fail-attribute-length':idxBad?'fail-index':'ok'}}
export function signedVolume(positions=[],indices=[]){
  let v=0;for(let t=0;t+2<indices.length;t+=3){
    const[a,b,c]=[indices[t],indices[t+1],indices[t+2]].map(i=>positions[i]);
    v+=a[0]*(b[1]*c[2]-b[2]*c[1])-a[1]*(b[0]*c[2]-b[2]*c[0])
      +a[2]*(b[0]*c[1]-b[1]*c[0])}
  return{volume:v/6,insideOut:v<0,verdict:v<0?'fail-winding-flipped':'ok'}}
// 2. Tangents must follow UV direction or normal maps rotate/flip.
export function tangentUvAudit(samples=[]){
  let worst=1;for(const s of samples){
    const d=s.tangent[0]*s.uvDir[0]+s.tangent[1]*s.uvDir[1]
      +s.tangent[2]*s.uvDir[2];worst=Math.min(worst,d)}
  return{worstDot:worst,verdict:worst<0.9?'fail-tangent-not-uv-aligned':'ok'}}
// 3. Duplicate at seams unless every attribute matches.
export function seamDecision(a={},b={}){
  const eq=(x,y)=>x===y||(Array.isArray(x)&&Array.isArray(y)
    &&x.length===y.length&&x.every((v,i)=>Math.abs(v-y[i])<1e-9));
  const same=['pos','normal','uv','tangent'].every(k=>eq(a[k],b[k]));
  return{weld:same,verdict:same?'ok-weld':'ok-duplicate-seam'}}
// 4. Non-coplanar quad / sharp dihedral => flat normals.
export function normalMode({nonCoplanar=0,dihedralDeg=0}={}){
  fin(nonCoplanar,'nonCoplanar');fin(dihedralDeg,'dihedralDeg');
  const flat=nonCoplanar>1e-4||dihedralDeg>60;
  return{mode:flat?'flat-per-triangle':'smooth-averaged',verdict:'ok'}}
// 5. Fractal exact counts + count-parameter clamping.
export function fractalBudget(kind,iterations,{maxTris=2e6}={}){
  if(!Number.isInteger(iterations)||iterations<0)bad('iterations');
  const base=kind==='menger'?20:kind==='sierpinski'?4:null;
  if(!base)bad('kind');
  const solids=base**iterations,tris=solids*(kind==='menger'?12:4);
  return{solids,tris,over:tris>maxTris,
    verdict:tris>maxTris?'fail-over-budget-clamp-iterations':'ok'}}
export function mengerSolid(x,y,z,iterations){
  let[a,b,c]=[x,y,z];
  for(let i=0;i<iterations;i++){
    const m=v=>Math.floor(v)%3;
    if((m(a)===1)+(m(b)===1)+(m(c)===1)>=2)return false;
    a/=3;b/=3;c/=3}
  return true}
export function clampCount(v,{min=1,max}={}){
  fin(v,'v');if(max===undefined)bad('max');
  const c=Math.min(max,Math.max(min,Math.round(v)));
  return{value:c,clamped:c!==v,verdict:'ok'}}
// 6. Space colonization attractor step + pipe-model radius.
export function colonizationStep(branchTip,attractors,{influence,kill}={}){
  let pull=[0,0,0],n=0;const alive=[];
  for(const a of attractors){
    const d=a.map((v,i)=>v-branchTip[i]);
    const len=Math.hypot(...d);
    if(len<=kill)continue;alive.push(a);
    if(len<=influence&&len>0){pull=pull.map((v,i)=>v+d[i]/len);n++}}
  const pl=Math.hypot(...pull);
  return{dir:pl?pull.map(v=>v/pl):null,influencing:n,alive}}
export function pipeRadius(childRadii=[]){
  return Math.sqrt(childRadii.reduce((s,r)=>s+fin(r,'r')**2,0))}
// 7. Tube bend: bend radius must exceed tube radius or inside folds.
export function tubeBendAudit({bendRadius,tubeRadius,slerpSteps=1}={}){
  fin(bendRadius,'bendRadius');fin(tubeRadius,'tubeRadius');
  const inner=bendRadius-tubeRadius;
  return{innerRadius:inner,slerpSteps,
    verdict:inner<=0?'fail-bend-inside-out':slerpSteps<1?'fail-no-joint-steps':'ok'}}
// 8. Params-only regeneration; clipboard blowup estimate.
export function regenerationAudit({storesMeshData=false,rebuildOnUndo=false,
  rebuildOnParamChange=false,doubleGenerateOnPlace=false,verts=0}={}){
  const clipboardMB=verts*8*12/1e6; // rough text-serialized estimate
  return{clipboardMB,
    verdict:storesMeshData?'fail-mesh-data-serialized'
      :doubleGenerateOnPlace?'fail-double-generate'
      :!rebuildOnUndo||!rebuildOnParamChange?'fail-stale-after-edit':'ok'}}
// 9. Animated update path: copies per frame + dirty attributes.
export function animatedUpdateAudit({path='pmc',recreatesProxy=false,
  dirtyAttrs=['position'],allAttrs=['position','normal','uv','tangent']}={}){
  const copies=path==='direct-proxy'?1:2;
  const overUpload=dirtyAttrs.length<allAttrs.length&&recreatesProxy;
  return{copiesPerFrame:copies,
    verdict:recreatesProxy?'fail-proxy-recreated-per-frame'
      :overUpload?'fail-full-reupload':'ok'}}
