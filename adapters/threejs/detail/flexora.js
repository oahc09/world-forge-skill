// detail/flexora @approx PARTIAL — see spec/flexora-mechanisms.md
// Original audits distilled from recode2025/Flexora README
// (add-on GPL-3.0-or-later, NeDO Apache-2.0: ideas only,
// no code copied, 2026-12-24). Strength constants are tuned
// starting bands; author frame/stitch numbers are not constants.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};

// 1. Per-column load sharing: a slipped column sheds its load to
// neighbours by distance; total load conserved. Ladder runs stop
// at a different row per column, unlike a uniform sheet tear.
export function columnLoadShare(loads,slipped){
  if(!Array.isArray(loads)||!loads.length)bad('loads');
  loads.forEach((x,i)=>{fin(x,'load');if(x<0)bad('load sign')});
  const slip=new Set(slipped||[]);
  slip.forEach(i=>{if(!Number.isInteger(i)||i<0||i>=loads.length)bad('slipped')});
  const out=loads.slice();let shed=0;
  slip.forEach(i=>{shed+=out[i];out[i]=0});
  const alive=loads.map((_,i)=>i).filter(i=>!slip.has(i));
  if(shed>0&&!alive.length)bad('all slipped');
  if(shed>0){let wsum=0;const w=alive.map(i=>{
      const d=Math.min(...[...slip].map(s=>Math.abs(s-i)));
      const wi=1/(1+d);wsum+=wi;return wi});
    alive.forEach((i,k)=>{out[i]+=shed*w[k]/wsum})}
  const total=out.reduce((a,b)=>a+b,0),
    before=loads.reduce((a,b)=>a+b,0);
  return{loads:out,total,conserved:Math.abs(total-before)<1e-9,
    maxLoad:Math.max(...out)}}

// 2. Release dose-response audit: dropped stitches must fall
// monotonically as release strength rises, and displacement
// scaling is a threshold response, not linear proportion.
export function releaseDoseAudit(series){
  if(!Array.isArray(series)||series.length<2)bad('series');
  series.forEach(p=>{fin(p.dose,'dose');fin(p.dropped,'dropped');
    if(p.dropped<0)bad('dropped sign')});
  const s=[...series].sort((a,b)=>a.dose-b.dose);
  let monotone=true;
  for(let i=1;i<s.length;i++)if(s[i].dropped>s[i-1].dropped)monotone=false;
  const threshold=s.find(p=>p.dropped>0);
  return{monotone,thresholdDose:threshold?threshold.dose:null,
    verdict:monotone?'dose-response-ok':'non-monotone'}}

// 3. Creep release under held displacement: grips hold still yet
// stitches keep dropping; rate scales with load/strength and
// decays as the run lengthens.
export function creepRelease({holdFrames,load,strength=1,alreadyDropped=0}={}){
  fin(holdFrames,'holdFrames');fin(load,'load');fin(strength,'strength');
  fin(alreadyDropped,'alreadyDropped');
  if(holdFrames<0||load<0||strength<=0||alreadyDropped<0)bad('creep range');
  let dropped=alreadyDropped;
  for(let f=0;f<holdFrames;f++)
    dropped+=load/strength/(1+0.05*dropped);
  return{dropped,added:dropped-alreadyDropped,
    stillReleasing:load>0&&holdFrames>0}}

// 4. Recoil audit: released loops stay open after grips withdraw
// and the ladder does not retract; a rim lift raises the opening
// edge without moving the ladder. Judge separately.
export function recoilAudit({openBefore,openAfter,ladderBefore,ladderAfter,
    rimLiftMm=0}={}){
  [openBefore,openAfter,ladderBefore,ladderAfter,rimLiftMm]
    .forEach((x,i)=>fin(x,'recoil'+i));
  if(openBefore<0||openAfter<0)bad('open sign');
  const retained=openBefore?openAfter/openBefore:1;
  return{retained,ladderMoved:Math.abs(ladderAfter-ladderBefore)>1e-9,
    rimLiftMm,verdict:retained>=0.9&&ladderAfter===ladderBefore
      ?'loops-stay-open':'recoil-suspect'}}

// 5. Ply cascade: individual plies break in strength order as
// load ramps, frame by frame; all-at-once reads as a cut.
export function plyCascade(plies,loadPerFrame){
  if(!Array.isArray(plies)||!plies.length)bad('plies');
  fin(loadPerFrame,'loadPerFrame');if(loadPerFrame<=0)bad('loadPerFrame');
  plies.forEach(p=>{fin(p.strength,'strength');if(p.strength<=0)bad('strength')});
  const order=plies.map((p,i)=>({i,frame:Math.ceil(p.strength/loadPerFrame)}))
    .sort((a,b)=>a.frame-b.frame||a.i-b.i);
  const frames=new Set(order.map(o=>o.frame));
  return{order,distinctFrames:frames.size,
    cascade:frames.size>1||plies.length===1}}

// 6. Two-layer load transfer: outer layer breaking sheds load
// onto the inner layer in the same bake.
export function layerLoadTransfer({outerLoad,innerLoad,outerBroken01}={}){
  fin(outerLoad,'outerLoad');fin(innerLoad,'innerLoad');
  fin(outerBroken01,'outerBroken01');
  if(outerLoad<0||innerLoad<0||outerBroken01<0||outerBroken01>1)
    bad('layer range');
  const shed=outerLoad*outerBroken01;
  return{outer:outerLoad-shed,inner:innerLoad+shed,shed,
    conserved:true}}

// 7. Representation by camera visibility: sheet for a run,
// loops to follow one strand, fishnet for mesh openings; detail
// below a pixel threshold is waste.
export function representationSelect({featurePx,needStrand=false,
    meshOpening=false}={}){
  fin(featurePx,'featurePx');if(featurePx<0)bad('featurePx');
  if(featurePx<2)return{mode:'sheet',reason:'feature-subpixel'};
  if(meshOpening)return{mode:'fishnet',reason:'mesh-opening-visible'};
  if(needStrand)return{mode:'loops',reason:'strand-follow'};
  return{mode:'sheet',reason:'run-only'}}

// 8. Weak-zone paint audit: fixed edges, grip patches and a weak
// zone must all be painted before a fitted tear; local refine
// only inside the weak zone.
export function weakZoneAudit({fixed,grips,weak,refinedOutsideWeak=0}={}){
  [fixed,grips,weak,refinedOutsideWeak].forEach((x,i)=>fin(x,'zone'+i));
  const missing=[['fixed',fixed],['grips',grips],['weak',weak]]
    .filter(([,v])=>!(v>0)).map(([k])=>k);
  return{missing,refinedOutsideWeak,
    verdict:missing.length?'unpainted-zone'
      :(refinedOutsideWeak>0?'refine-outside-weak':'fitted')}}

// 9. Bake carryover: cache object separate, source stays editable,
// UV/material/color attributes carried or declared missing.
export function bakeCarryoverAudit({sourceEditable,cacheSeparate,
    carried=[],required=['uv','material','color'],declaredMissing=[]}={}){
  const missing=required.filter(r=>!carried.includes(r)
    &&!declaredMissing.includes(r));
  return{missing,sourceEditable:!!sourceEditable,
    cacheSeparate:!!cacheSeparate,
    verdict:!sourceEditable||!cacheSeparate?'rig-not-kept'
      :(missing.length?'silent-carryover-loss':'bake-ok')}}
