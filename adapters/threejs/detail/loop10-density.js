// detail/loop10-density @approx PARTIAL — see spec/loop10-density-mechanisms.md
// Rounds 31-40 after loop30 (2026-12-25, atlas10 r30 frames): density/form
// mechanisms. Measured: edge density already near target on most cases, so
// statistical density is saturated; remaining gap is semantic asset
// placement/form, which image-space density cannot fix. PARTIAL.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};
export const LOOP10_TARGETS=[
 'bandpass-detail','luminance-microtexture','coarse-form-shading',
 'contour-density','flat-area-break','shadow-detail','highlight-detail',
 'midtone-detail','chromatic-detail','tile-local-contrast'];
// Edge-density gap verdict: within tolerance = saturated, adding texture
// only games the statistic; route effort to asset form/placement instead.
export function densityVerdict({edge,targetEdge,tol=0.15}={}){
 fin(edge,'edge');fin(targetEdge,'targetEdge');fin(tol,'tol');
 if(edge<0||targetEdge<=0||tol<0)bad('domain');
 const rel=(targetEdge-edge)/targetEdge;
 return{relGap:rel,
  verdict:Math.abs(rel)<=tol?'saturated-route-to-form'
   :rel>0?'add-density':'reduce-density'}}
// Round outcome summary with rollback accounting (kept rounds named).
export function densityLoopAudit(rounds){
 if(!Array.isArray(rounds)||rounds.length<2)bad('rounds');
 let kept=0;const rollbacks=[];
 for(let i=1;i<rounds.length;i++){fin(rounds[i].all,'all');
  if(rounds[i].kept)kept++;else rollbacks.push(rounds[i].target)}
 return{rounds:rounds.length-1,kept,rollbacks,
  allGain:rounds.at(-1).all-rounds[0].all,
  trainGain:rounds.at(-1).train-rounds[0].train,
  heldGain:rounds.at(-1).held-rounds[0].held}}
