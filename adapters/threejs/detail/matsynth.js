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

// --- 2026-12-28 Mapsynth increment (renamed upstream, micro/holo layer) ---
// 11. Micro-stat fingerprint: slope moments (kurtosis separates flat facets
// + sharp edges from uniform undulation at equal mean slope), azimuth/tilt
// histograms, height quantiles, octave slope-variance cascade, Minkowski
// triple (area/perimeter/Euler) per threshold. Height normalised before
// quantiles/Minkowski: absolute relief is NOT in the fingerprint and must
// be carried separately. No albedo/metal/glint: geometry statistics only.
export function microStatFingerprint({heights,size,roughness=null}={}){
 if(!Array.isArray(heights)||!Number.isInteger(size)||size<4||heights.length!==size*size)bad('heights grid');
 heights.forEach((v,i)=>fin(v,'height'+i));
 const at=(x,y)=>heights[((y+size)%size)*size+((x+size)%size)];
 const sx=[],sy=[],mag=[];
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const gx=(at(x+1,y)-at(x-1,y))/2,gy=(at(x,y+1)-at(x,y-1))/2;
  sx.push(gx);sy.push(gy);mag.push(Math.hypot(gx,gy));}
 const moments=a=>{const m=mean(a),v=mean(a.map(t=>(t-m)**2)),sd=Math.sqrt(v);
  const sk=sd>0?mean(a.map(t=>((t-m)/sd)**3)):0,ku=sd>0?mean(a.map(t=>((t-m)/sd)**4)):0;
  return{mean:m,sd,skew:sk,kurtosis:ku}};
 const az=new Array(16).fill(0),tilt=new Array(8).fill(0);let wsum=0;
 for(let i=0;i<mag.length;i++){const w=mag[i];wsum+=w;
  if(w>0){const a=Math.atan2(sy[i],sx[i]);az[Math.floor(((a+Math.PI)/(2*Math.PI))*16)%16]+=w;}
  tilt[Math.min(7,Math.floor(Math.atan(mag[i])/(Math.PI/2)*8))]++;}
 if(wsum>0)for(let i=0;i<16;i++)az[i]/=wsum;
 for(let i=0;i<8;i++)tilt[i]/=mag.length;
 const lo=Math.min(...heights),hi=Math.max(...heights),span=hi-lo||1;
 const norm=heights.map(v=>(v-lo)/span);
 const quantiles=[0,.125,.25,.375,.5,.625,.75,.875,1].map(q=>pct(norm,q));
 const minkowski=[.2,.35,.5,.65,.8].map(t=>{
  let area=0,perim=0,euler=0;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const c=norm[y*size+x]>=t?1:0;area+=c;
   if(c!==(norm[y*size+(x+1)%size]>=t?1:0))perim++;
   if(c!==(norm[((y+1)%size)*size+x]>=t?1:0))perim++;
   // Euler via 2x2 toroidal patterns: +1 convex corner, -1 saddle pair
   const p=[c,norm[y*size+(x+1)%size]>=t?1:0,norm[((y+1)%size)*size+(x+1)%size]>=t?1:0,norm[((y+1)%size)*size+x]>=t?1:0];
   const k=p.reduce((s,v)=>s+v,0);
   if(k===1)euler+=0.25;else if(k===3)euler-=0.25;
   else if(k===2&&(p[0]===p[2]))euler-=0.5;}
  return{threshold:t,area:area/(size*size),perimeter:perim/(size*size),euler};});
 // Octave cascade: slope variance after 2x box downsamples (toroidal).
 const octaves=[];let grid=heights.slice(),n=size;
 for(let o=0;o<4&&n>=4;o++){const s=[];
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const g=(grid[y*n+(x+1)%n]-grid[y*n+(x-1+n)%n])/2;s.push(g);}
  const m=mean(s);octaves.push(mean(s.map(v=>(v-m)**2)));
  const half=n>>1,next=new Array(half*half);
  for(let y=0;y<half;y++)for(let x=0;x<half;x++)
   next[y*half+x]=(grid[2*y*n+2*x]+grid[2*y*n+2*x+1]+grid[(2*y+1)*n+2*x]+grid[(2*y+1)*n+2*x+1])/4;
  grid=next;n=half;}
 let rough=null;
 if(roughness){roughness.forEach((v,i)=>fin(v,'rough'+i));
  const m=mean(roughness);rough={mean:m,sd:Math.sqrt(mean(roughness.map(v=>(v-m)**2)))};}
 return{slopeMag:moments(mag),slopeX:moments(sx),slopeY:moments(sy),
  azimuth:az,tilt,quantiles,minkowski,octaves,roughness:rough,
  reliefSpan:span,hasAlbedo:false,absoluteReliefInFingerprint:false};}
// Distance: hand weights are a starting gear, not perceptual truth.
// Any non-finite field => maximal distance, never a perfect match.
export function microStatDistance(a,b){
 const flat=f=>[f.slopeMag.mean,f.slopeMag.sd,f.slopeMag.kurtosis,
  ...f.azimuth,...f.tilt,...f.quantiles,...f.octaves,
  ...f.minkowski.flatMap(m=>[m.area,m.perimeter,m.euler])];
 const fa=flat(a),fb=flat(b);
 if(fa.some(v=>!Number.isFinite(v))||fb.some(v=>!Number.isFinite(v)))
  return{distance:Number.MAX_VALUE,pass:false,reason:'non-finite field'};
 const hist=(x,y)=>x.reduce((s,v,i)=>s+Math.abs(v-y[i]),0)/2;
 const parts={
  slope:Math.abs(a.slopeMag.mean-b.slopeMag.mean)+Math.abs(a.slopeMag.sd-b.slopeMag.sd)
   +Math.abs(Math.log1p(a.slopeMag.kurtosis)-Math.log1p(b.slopeMag.kurtosis)),
  azimuth:hist(a.azimuth,b.azimuth),tilt:hist(a.tilt,b.tilt),
  quantiles:mean(a.quantiles.map((v,i)=>Math.abs(v-b.quantiles[i]))),
  octaves:mean(a.octaves.map((v,i)=>Math.abs(Math.log((v+1e-12)/(b.octaves[i]+1e-12))))),
  minkowski:mean(a.minkowski.map((m,i)=>Math.abs(m.area-b.minkowski[i].area)
   +Math.abs(m.perimeter-b.minkowski[i].perimeter)/4
   +Math.abs(Math.sign(m.euler)-Math.sign(b.minkowski[i].euler))))};
 const distance=parts.slope+parts.azimuth+parts.tilt+parts.quantiles
  +0.5*parts.octaves+parts.minkowski;
 return{distance,parts,weightsAreStartingGear:true,provesLookAlike:false};}
// 12. Band-limited detail: keep(w,px) smoothstep between 1px and 3px;
// a layer contributes keep(fine)-keep(coarse); vanished slope variance
// folds into roughness (r^4+var)^(1/4), never just disappears.
// px must carry anisotropy (major/minor) at grazing angles; scalar px
// is declared, not silently accepted as sufficient.
export function keepBand(width,px){fin(width,'width');fin(px,'px');
 if(width<=0||px<=0)bad('width/px positive');
 const t=clamp01((width/px-1)/2);return t*t*(3-2*t);}
export function bandLayerAudit({layers,px,pxMinor=null,roughBase=0.6}={}){
 if(!Array.isArray(layers)||!layers.length)bad('layers');
 fin(px,'px');let lostVar=0;const rows=layers.map(l=>{
  fin(l.width,'layer width');fin(l.slopeVar??0,'slopeVar');
  const keep=keepBand(l.width,px);
  const coarse=l.coarseWidth?keepBand(l.coarseWidth,px):0;
  lostVar+=(1-keep)*(l.slopeVar??0);
  return{width:l.width,keep,band:keep-coarse,owner:l.owner??null};});
 const rough=Math.min(1,(roughBase**4+lostVar)**0.25);
 const unowned=rows.filter(r=>!r.owner).length;
 return{rows,lostVar,roughness:rough,roughnessRose:rough>=roughBase,
  anisotropicDeclared:pxMinor!==null,unownedLayers:unowned,
  pass:unowned===0};}
// 13. Point-sample contract audit: unified edge-distance sign convention
// and glint semantics must be declared; undeclared = not cross-engine.
export function holoSampleAudit(s={}){
 const missing=[];
 for(const k of['albedo','normal','roughness','metalness','heightM','edgeDist','openness','glint','layerId'])
  if(s[k]===undefined)missing.push(k);
 const finite=['roughness','metalness','heightM','edgeDist','openness','glint']
  .every(k=>s[k]===undefined||Number.isFinite(s[k]));
 const rangeOk=(s.roughness===undefined||(s.roughness>=0&&s.roughness<=1))
  &&(s.metalness===undefined||(s.metalness>=0&&s.metalness<=1))
  &&(s.openness===undefined||(s.openness>=0&&s.openness<=1));
 return{missing,finite,rangeOk,
  edgeSignDeclared:s.edgeSign==='inside-negative'||s.edgeSign==='inside-positive',
  glintDeclared:s.glintKind==='density-proxy'||s.glintKind==='view-dependent',
  pass:missing.length===0&&finite&&rangeOk
   &&(s.edgeSign==='inside-negative'||s.edgeSign==='inside-positive')
   &&(s.glintKind==='density-proxy'||s.glintKind==='view-dependent')};}
// 14. Closed-loop fit skeleton: log-axis scale params, bounds scale with
// tile size, monotone acceptance only, residual split reported. Colour
// term required: geometry-only distance can shrink while look worsens.
export function microFitAudit({steps=[],hasColourTerm=false,prototypeScanFirst=false}={}){
 let monotone=true;
 for(let i=1;i<steps.length;i++)if(steps[i].distance>steps[i-1].distance+1e-12)monotone=false;
 const logAxis=steps.every(s=>s.scaleParamsOnLogAxis!==false);
 return{monotone,logAxis,hasColourTerm,prototypeScanFirst,evals:steps.length,
  pass:monotone&&logAxis&&hasColourTerm&&prototypeScanFirst&&steps.length>0};}
// 15. Micromesh: tolerance is a knob, not an error guarantee (midpoint
// criterion cannot bound interior error). Require measured max error,
// boundary texel alignment, edge-band forced refinement, cluster caps.
export function micromeshAudit({tolerance,measuredMaxError,boundaryAligned=false,
 edgeBandRefined=false,clusterVerts=64,clusterTris=64}={}){
 fin(tolerance,'tolerance');fin(measuredMaxError,'measuredMaxError');
 return{tolerance,measuredMaxError,
  errorRatio:tolerance>0?measuredMaxError/tolerance:Infinity,
  withinTolerance:measuredMaxError<=tolerance,
  boundaryAligned,edgeBandRefined,clusterVerts,clusterTris,
  pass:measuredMaxError<=tolerance&&boundaryAligned&&edgeBandRefined
   &&clusterVerts<=64&&clusterTris<=64};}
// 16. Distill policy: reference scans become provenance-tagged statistics
// only; licence whitelist; raw assets never enter the pack.
export function distillPolicyAudit({licence,source,rawAssetIncluded=false,
 warningsRecorded=false}={}){
 const ok=['CC0','CC-BY','MIT','MPL-2.0','Apache-2.0'].includes(licence);
 const academicOnly=licence==='academic-noncommercial';
 return{licenceOk:ok,academicOnly,hasSource:!!source,rawAssetIncluded,
  warningsRecorded,
  pass:ok&&!!source&&!rawAssetIncluded&&warningsRecorded};}
// 17. Preset honesty: scores expose template/scale mismatch; a preset
// without engine version + parameter hash silently changes meaning when
// defaults move. Storage bytes and degrees of freedom reported apart.
export function presetHonestyAudit({lumaDb,slopeDb,engineVersion=null,
 paramHash=null,storedNumbers=0,degreesOfFreedom=0}={}){
 fin(lumaDb,'lumaDb');fin(slopeDb,'slopeDb');
 const mismatch=lumaDb>6||slopeDb>6;
 return{mismatch,versioned:!!engineVersion&&!!paramHash,
  storedNumbers,degreesOfFreedom,
  pass:!mismatch&&!!engineVersion&&!!paramHash};}
// 18. CPU/GPU twin audit: outlier rate, not mean; tolerance must be
// derivable from quantisation step. Software renderer proves agreement,
// never speed.
export function gpuTwinAudit({diffs,tolerance,quantStep=null,renderer='hardware'}={}){
 if(!Array.isArray(diffs)||!diffs.length)bad('diffs');
 fin(tolerance,'tolerance');
 const outliers=diffs.filter(d=>Math.abs(d)>tolerance).length;
 return{outlierRate:outliers/diffs.length,samples:diffs.length,
  toleranceDerivable:quantStep!==null&&tolerance>=quantStep/2,
  provesSpeed:renderer==='hardware',
  pass:outliers/diffs.length<=0.01&&quantStep!==null};}
