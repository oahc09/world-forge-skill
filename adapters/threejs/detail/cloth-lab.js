// detail/cloth-lab @approx PARTIAL — see spec/cloth-lab-mechanisms.md
// aronhy/clothlab-3d (proprietary, read-only README, ideas only):
// drapery reference studio accounting. Cloth solver itself lives
// in systems/cloth-system. Original code, nothing copied.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};

// 1. XPBD: stiffness from compliance, not iteration count; doubling
// substeps must not stiffen cloth. Slow-mo scales clock, not dt.
export function xpbdAudit({stretchAtSubsteps,slowMo=1,dtStable=true}){
 const v=Object.values(stretchAtSubsteps);if(v.length<2)bad('substeps');
 const spread=Math.max(...v)-Math.min(...v);
 if(spread>0.02)return{pass:false,verdict:'substep-stiffening',spread};
 if(!(slowMo>0&&slowMo<=1))return{pass:false,verdict:'slowmo-range'};
 if(slowMo<1&&!dtStable)return{pass:false,verdict:'slowmo-changed-dt'};
 return{pass:true,verdict:'xpbd-ok',spread};}

// 2. Fastener: release removes constraint for good; tools exclusive.
export function fastenerAudit({constraintsBefore,constraintsAfter,
 released,rebound=false,activeTools=[]}){
 if(released&&constraintsAfter>=constraintsBefore)
  return{pass:false,verdict:'release-kept-constraint'};
 if(rebound)return{pass:false,verdict:'fastener-rebound'};
 if(activeTools.length>1)return{pass:false,verdict:'tools-not-exclusive'};
 return{pass:true,verdict:'fastener-ok'};}

// 3. Pattern cut: cut removes crossing constraints, undo restores
// exact graph hash, layers cut independently.
export function cutAudit({hashBefore,hashAfterCut,hashAfterUndo,
 outerLayerChanged=false}){
 if(hashAfterCut===hashBefore)return{pass:false,verdict:'cut-noop'};
 if(hashAfterUndo!==hashBefore)return{pass:false,verdict:'undo-not-exact'};
 if(outerLayerChanged)return{pass:false,verdict:'cut-leaked-layer'};
 return{pass:true,verdict:'cut-ok'};}

// 4. Sheer layer: denier->alpha, Fresnel grazing brightens,
// fishnet is alpha-cutout not translucency.
export function sheerLayer({denier,viewDot,fishnet=false}){
 fin(denier,'denier');fin(viewDot,'viewDot');
 if(denier<=0||viewDot<0||viewDot>1)bad('range');
 const base=Math.min(0.95,denier/60);
 const fresnel=Math.pow(1-viewDot,3);
 return{alpha:Math.min(1,base+fresnel*0.3),fresnel,
  mode:fishnet?'alpha-cutout':'translucent'};}

// 5. Morph/pose: SDF collider version must track morph version.
export function morphSyncAudit({morphVersion,colliderVersion,
 penetration=0,shareRoundTrip=true}){
 if(morphVersion!==colliderVersion)
  return{pass:false,verdict:'collider-stale'};
 if(penetration>0.001)return{pass:false,verdict:'cloth-penetrates'};
 if(!shareRoundTrip)return{pass:false,verdict:'share-lossy'};
 return{pass:true,verdict:'morph-sync-ok'};}

// 6. Multi-pass export: all passes same size/camera/frame.
export function exportAudit(passes){
 if(!Array.isArray(passes)||passes.length<2)bad('passes');
 const p0=passes[0];
 for(const p of passes){
  if(p.w!==p0.w||p.h!==p0.h)return{pass:false,verdict:'pass-size-mismatch',at:p.name};
  if(p.camera!==p0.camera)return{pass:false,verdict:'pass-camera-mismatch',at:p.name};
  if(p.frame!==p0.frame)return{pass:false,verdict:'pass-frame-mismatch',at:p.name};}
 return{pass:true,verdict:'export-aligned',passes:passes.length};}

// 7. Local import/hand tracking: zero upload, audit before entry,
// camera denial degrades honestly.
export function localImportAudit({uploaded=false,triangles=0,
 maxTriangles=1e6,cameraDenied=false,claimsTracking=false}){
 if(uploaded)return{pass:false,verdict:'uploaded-local-asset'};
 if(triangles>maxTriangles)return{pass:false,verdict:'import-over-budget'};
 if(cameraDenied&&claimsTracking)
  return{pass:false,verdict:'fake-tracking'};
 return{pass:true,verdict:'local-ok'};}

// 8. Studio presets: light switch must not mutate cloth state;
// reset clears cloth and cuts together.
export function studioAudit({clothHashBefore,clothHashAfterLight,
 resetClearsCuts=true}){
 if(clothHashBefore!==clothHashAfterLight)
  return{pass:false,verdict:'light-mutated-cloth'};
 if(!resetClearsCuts)return{pass:false,verdict:'reset-kept-cuts'};
 return{pass:true,verdict:'studio-ok'};}
