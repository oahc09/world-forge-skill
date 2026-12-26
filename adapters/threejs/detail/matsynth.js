// detail/matsynth @approx PARTIAL — see spec/matsynth-mechanisms.md
// xirtus/Matsynth (MPL-2.0, read-only): formation-process materials,
// semantic byproducts, stack oracles, fit loop, solid faces,
// footprint averaging, sun-time/trace/events, panel manufacture.
// Original implementation; no code/values/glyphs copied.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};
const clamp01=x=>Math.max(0,Math.min(1,x));
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
function corr(a,b){const ma=mean(a),mb=mean(b);let n=0,da=0,db=0;
 for(let i=0;i<a.length;i++){n+=(a[i]-ma)*(b[i]-mb);da+=(a[i]-ma)**2;db+=(b[i]-mb)**2}
 return da>0&&db>0?n/Math.sqrt(da*db):0}
const pct=(a,q)=>{const s=[...a].sort((x,y)=>x-y);return s[Math.min(s.length-1,Math.floor(q*s.length))]};

// 1. Crack age layers: older cracks wider/deeper, fresh inner bark.
export function processAgeAudit(cracks){
 if(!Array.isArray(cracks)||!cracks.length)bad('cracks');
 let mono=true;const s=[...cracks].sort((a,b)=>a.age-b.age);
 for(let i=1;i<s.length;i++)if(s[i].width<s[i-1].width-1e-9||s[i].depth<s[i-1].depth-1e-9)mono=false;
 const fresh=s[0].fresh??0,old=s[s.length-1].fresh??0;
 return{pass:mono&&fresh>=old,monotonic:mono,freshGradient:fresh-old,count:s.length};}
// Deposition: order is physics; density per m2; top semantic wins.
export function depositionAudit(layers,areaM2=1){
 fin(areaM2,'area');if(areaM2<=0)bad('area');
 let cover=0;const tops={};
 for(const l of layers){fin(l.perM2,'perM2');fin(l.itemArea,'itemArea');
  const c=1-Math.exp(-l.perM2*areaM2*l.itemArea/areaM2);
  tops[l.kind]=c*(1-cover);cover+=(1-cover)*c;}
 return{coverage:cover,topShare:tops,layerCount:layers.length,
  pass:cover>0&&cover<=1};}
// Joint families old->new: younger stops at older => T junctions.
export function jointTopologyAudit(families){
 let t=0,cross=0;
 for(let i=0;i<families.length;i++)for(let j=i+1;j<families.length;j++){
  const d=Math.abs(((families[i].angle-families[j].angle)%Math.PI+Math.PI)%Math.PI);
  const meet=Math.min(families[i].count,families[j].count);
  if(d>0.15&&d<Math.PI-0.15){if(families[j].stopsAtOlder)t+=meet;else cross+=meet;}}
 return{tJunctions:t,crossings:cross,pass:t>0&&cross===0};}
// Semantic byproducts must be exported, not just maps.
export function semanticByproductAudit({idCoverage=0,sdf=false,topCoverage=0,ageMask=false}={}){
 const missing=[];if(idCoverage<0.99)missing.push('id');if(!sdf)missing.push('sdf');
 if(topCoverage<0.99)missing.push('top');if(!ageMask)missing.push('age');
 return{pass:missing.length===0,missing};}

// 2. Stack consistency oracles (report numbers, amplitude too).
export function stackConsistencyAudit({hSlope,nSlope,cavity,height,albedo,seamSteps,innerSteps}){
 const cHN=corr(hSlope,nSlope);
 const amp=mean(nSlope.map(Math.abs))/Math.max(1e-9,mean(hSlope.map(Math.abs)));
 const cCH=corr(cavity,height),cAC=corr(albedo,cavity);
 const seamRatio=pct(seamSteps,.95)/Math.max(1e-9,pct(innerSteps,.95));
 return{slopeCorr:cHN,amplitudeRatio:amp,cavityHeightCorr:cCH,
  albedoCavityCorr:cAC,seamP95Ratio:seamRatio,
  pass:cHN>0.8&&amp>0.5&&amp<2&&seamRatio<3,
  aoIsHeightReskin:cCH>0.95,bakedLightSuspect:Math.abs(cAC)>0.6};}
// Octave band spectral distance in dB + tilt/grain deltas.
export function spectralDistance(ref,syn){
 if(ref.length!==syn.length||!ref.length)bad('bands');
 let s=0;for(let i=0;i<ref.length;i++){fin(ref[i],'ref');fin(syn[i],'syn');
  const d=10*Math.log10(Math.max(1e-12,syn[i])/Math.max(1e-12,ref[i]));s+=d*d;}
 return{db:Math.sqrt(s/ref.length),bands:ref.length};}
// Quantile tone calib: monotonic map, ends clamp, partial WB.
export function quantileCalib(x,srcQ,dstQ){
 fin(x,'x');if(srcQ.length!==dstQ.length||srcQ.length<2)bad('quantiles');
 for(let i=1;i<srcQ.length;i++)if(srcQ[i]<srcQ[i-1]||dstQ[i]<dstQ[i-1])bad('monotonic');
 if(x<=srcQ[0])return dstQ[0];if(x>=srcQ[srcQ.length-1])return dstQ[dstQ.length-1];
 for(let i=1;i<srcQ.length;i++)if(x<=srcQ[i]){
  const u=(x-srcQ[i-1])/Math.max(1e-12,srcQ[i]-srcQ[i-1]);
  return dstQ[i-1]+u*(dstQ[i]-dstQ[i-1]);}
 return dstQ[dstQ.length-1];}
export function partialWhiteBalance(gain,target,frac=0.25){
 fin(gain,'gain');fin(target,'target');return gain+(target-gain)*clamp01(frac);}
// Fit stages: measured first, frozen at low res, disabled stay off,
// held-out required or it is overfitting one scan.
export function fitStageAudit({measuredFirst=false,frozenAtLowRes=false,
 disabledOpened=false,heldOut=false}={}){
 const issues=[];if(!measuredFirst)issues.push('measure-first');
 if(!frozenAtLowRes)issues.push('freeze-fine-knobs');
 if(disabledOpened)issues.push('disabled-opened');
 if(!heldOut)issues.push('no-held-out');
 return{pass:issues.length===0,issues};}

// 3. Solid face: burn reveals underlayer, wet by absorption class.
const ABSORB={glaze:0,metal:0,paint:0.2,varnish:0.25,brick:1,mortar:1,concrete:0.9,stone:0.8,wood:0.6};
export function solidFaceAudit({face='finished',burn=0,wet=0,material='wood'}={}){
 if(!['finished','sawn','broken'].includes(face))bad('face');
 const absorb=ABSORB[material]??0.5,b=clamp01(burn),w=clamp01(wet)*absorb;
 return{face,underlayerRevealed:b>0.5,metalnessDrop:material==='metal'?b:0,
  darkening:w,roughDrop:Math.max(0,w-0.7)*2,
  interiorVisible:face!=='finished'};}
// Footprint: detail fades to analytic average; rough compensates.
export function footprintAverageAudit({feature,px,near,average,roughNear=0.8,roughComp=0.15}){
 fin(feature,'feature');fin(px,'px');if(feature<=0||px<0)bad('size');
 const keep=clamp01(feature/Math.max(1e-9,px)-0.5); // 1 near, 0 far
 const value=average+(near-average)*keep;
 return{keep,value,rough:roughNear+roughComp*(1-keep),
  drift:Math.abs(value-average)};}
export function scaleInvarianceAudit(nearMean,farMean,tol=0.03){
 const drift=Math.abs(nearMean-farMean);return{drift,pass:drift<=tol};}
// Snow optics: density/grain -> scattering; blue reaches deepest.
export function snowOptics({density=300,grainMm=0.2,thicknessM=1,under=0.2}={}){
 fin(density,'density');fin(grainMm,'grain');fin(thicknessM,'thick');
 const phi=clamp01(density/917);
 const scatter=phi/Math.max(0.02,grainMm); // finer grain scatters more
 const reach={blue:0.12/Math.max(0.2,scatter*0.1),red:0.03/Math.max(0.2,scatter*0.1)};
 const trans=Math.exp(-thicknessM/Math.max(1e-6,reach.blue));
 return{phi,scatter,reach,blueDeepest:reach.blue>reach.red,
  albedo:clamp01(1-trans*0.1)*(1-trans)+under*trans,transmittance:trans};}

// 4. Sun-time intervals: topology mismatch => no moment interp.
export function sunTimeEval(row,t){ // row {rise,gapStart,gapEnd,set} hours
 fin(t,'t');if(t<row.rise||t>row.set)return 0;
 if(row.gapStart!=null&&t>row.gapStart&&t<row.gapEnd)return 0;return 1;}
export function sunTimeAudit(rowA,rowB,t,u=0.5){
 const topoA=rowA.gapStart!=null,topoB=rowB.gapStart!=null;
 if(topoA!==topoB)return{value:(1-u)*sunTimeEval(rowA,t)+u*sunTimeEval(rowB,t),
  interpolatedMoments:false};
 const mix=k=>rowA[k]==null?null:rowA[k]+(rowB[k]-rowA[k])*u;
 return{value:sunTimeEval({rise:mix('rise'),gapStart:mix('gapStart'),
  gapEnd:mix('gapEnd'),set:mix('set')},t),interpolatedMoments:true};}
// Trace recipe: dual nets, sub-texel slope variance -> roughness.
export function traceRecipeAudit({stones=0,dualNets=false,slopeVar=0,roughBase=0.6}={}){
 fin(slopeVar,'slopeVar');
 const rough=Math.min(1,Math.sqrt(roughBase*roughBase+slopeVar));
 return{pass:stones>0&&dualNets,roughness:rough,
  varianceConserved:Math.abs(rough*rough-roughBase*roughBase-slopeVar)<1e-9||rough>=1};}
// Events: rut volume = berm volume; dirty covers change; local.
export function eventDirtyAudit({rutVolume,bermVolume,changed,dirty,total}){
 fin(rutVolume,'rut');fin(bermVolume,'berm');
 const volErr=Math.abs(rutVolume-bermVolume)/Math.max(1e-9,rutVolume);
 return{volumeError:volErr,dirtyCovers:dirty>=changed,
  local:dirty<total,pass:volErr<0.05&&dirty>=changed};}

// 5. Panel fill: tangent, non-overlap, inside contour; tier by size.
export function panelFillAudit(discs,contourR){
 fin(contourR,'contourR');let overlap=0,outside=0,tangent=0;
 for(let i=0;i<discs.length;i++){const d=discs[i];
  if(Math.hypot(d.x,d.y)+d.r>contourR+1e-9)outside++;
  for(let j=i+1;j<discs.length;j++){const e=discs[j];
   const dist=Math.hypot(d.x-e.x,d.y-e.y);
   if(dist<d.r+e.r-1e-6)overlap++;
   else if(Math.abs(dist-(d.r+e.r))<0.02*(d.r+e.r))tangent++;}}
 const tier=r=>r>=0.3?'full':r>=0.15?'small':'rose';
 return{overlap,outside,tangent,tiers:discs.map(d=>tier(d.r)),
  pass:overlap===0&&outside===0};}
export function integerRepeatAudit(length,idealPitch){
 fin(length,'length');fin(idealPitch,'pitch');if(length<=0||idealPitch<=0)bad('size');
 const n=Math.max(1,Math.round(length/idealPitch));
 return{count:n,pitch:length/n,closureError:Math.abs(n*(length/n)-length)};}
// Manufacture seams: lead from id diff; cut hides in dark; knots.
export function seamHideAudit({idGrid,darkness,knotsAcross=0}){
 let lead=0,leadDark=0,total=0;
 for(let y=0;y<idGrid.length;y++)for(let x=0;x<idGrid[y].length;x++){
  total++;const id=idGrid[y][x];
  const diff=(x+1<idGrid[y].length&&idGrid[y][x+1]!==id)||
             (y+1<idGrid.length&&idGrid[y+1][x]!==id);
  if(diff){lead++;if(darkness[y][x]>0.6)leadDark++;}}
 return{leadCells:lead,leadInDarkShare:lead?leadDark/lead:0,
  detailTier:knotsAcross>=200?'full':knotsAcross>=80?'reduced':'coarse',
  pass:lead>0};}
