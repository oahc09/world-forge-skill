// detail/atlas5-polish @approx PARTIAL — see spec/atlas5-polish-mechanisms.md
// Targeted audits distilled from atlas5 five-case 3-round polish
// (2026-12-24): winter/fishing/coldsmoke/ton618/eigengrau. Each audit
// encodes a failure that actually happened in those rounds; thresholds
// are tuned starting bands, same-scene paired use only.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};
const v3=(v,n)=>{if(!Array.isArray(v)||v.length!==3||
  v.some(x=>!Number.isFinite(x)))bad(n);return v};
const norm=v=>{const l=Math.hypot(...v);if(l<1e-12)bad('zero vector');
  return v.map(x=>x/l)};

// 1. Slope-cover sign gate (winter roof snow): a cover laid on a slope
// must reuse the adapter slope formula; wrong rotation sign cuts into
// the roof and reads as plate patchwork. Mechanical: normals align.
export function slopeCoverAudit(coverNormal,slopeNormal,minDot=0.99){
  const a=norm(v3(coverNormal,'coverNormal')),
        b=norm(v3(slopeNormal,'slopeNormal'));fin(minDot,'minDot');
  const dot=a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  return{dot,pass:dot>=minDot,
    verdict:dot>=minDot?'aligned':(dot<0?'sign-flipped':'misaligned')}}

// 2. Bright-area dose (winter night snow): mean gap usually comes from
// missing white AREA, not exposure. If bright fraction is far below
// target, verdict is area-first; exposure-only would wash out.
export function brightAreaDose({mean,bright,targetMean,targetBright}={}){
  fin(mean,'mean');fin(bright,'bright');fin(targetMean,'targetMean');
  fin(targetBright,'targetBright');
  if(mean<0||targetMean<=0||bright<0||bright>1||
     targetBright<=0||targetBright>1)bad('dose params');
  const meanRatio=mean/targetMean,brightRatio=bright/targetBright;
  const verdict=brightRatio<0.6?'area-first'
    :(meanRatio<0.85?'exposure':'balanced');
  return{meanRatio,brightRatio,verdict,
    exposureOnlySafe:verdict!=='area-first'}}

// 3. Post-chain hard rules (winter DOF): RT is linear/no tonemap, so
// post ACES must be the engine's exact curve, blur in LDR domain
// (HDR blur spreads glow = extra bloom), custom ShaderMaterials that
// skip tonemapping need inverse compensation before entering the RT.
export function postChainAudit({blurDomain,acesExact,
    customShaderCompensated=true,hasCustomShader=false}={}){
  if(blurDomain!=='ldr'&&blurDomain!=='hdr')bad('blurDomain');
  const violations=[];
  if(blurDomain!=='ldr')violations.push('hdr-blur-spreads-glow');
  if(!acesExact)violations.push('aces-approximation-midtones');
  if(hasCustomShader&&!customShaderCompensated)
    violations.push('custom-shader-double-tonemap');
  return{pass:violations.length===0,violations}}

// 4. Assembly-piece surface conventions (fishing): check uv layout and
// vertex-color role before texturing; tiled uv or multiplier vertex
// colors silently eat a case-layer texture.
export function surfaceConventionAudit({uvLayout,vertexColorRole,
    expectsTexture}={}){
  if(!['atlas','tiled','planar'].includes(uvLayout))bad('uvLayout');
  if(!['none','multiplier','albedo'].includes(vertexColorRole))
    bad('vertexColorRole');
  const violations=[];
  if(expectsTexture&&uvLayout==='tiled')
    violations.push('tiled-uv-eats-texture');
  if(expectsTexture&&vertexColorRole==='multiplier')
    violations.push('vertex-color-multiplier-tints-texture');
  return{pass:violations.length===0,violations,
    restoreFirst:violations.length>0}}

// 5. Decal-over-transparent order (fishing reflection): a decal above
// transparent water must render after it, else it is drawn and hidden;
// "drawn but invisible" checks order before alpha.
export function decalOrderAudit({decalOrder,surfaceOrder,
    surfaceTransparent}={}){
  fin(decalOrder,'decalOrder');fin(surfaceOrder,'surfaceOrder');
  const pass=!surfaceTransparent||decalOrder>surfaceOrder;
  return{pass,verdict:pass?'visible':'hidden-by-transparent-surface'}}

// 6. Splash three-population distribution (fishing/coldsmoke): crown
// rim + body shed + base churn; uniform scatter reads as rain/snow,
// strand length is the rain-feel switch.
export function splashPlan(total,{rim=0.45,shed=0.35,churn=0.2,
    strandLen=0.3}={}){
  fin(total,'total');fin(strandLen,'strandLen');
  if(total<=0||strandLen<0)bad('splash params');
  const s=rim+shed+churn;if(s<=0)bad('splash weights');
  const counts={rim:Math.round(total*rim/s),
    shed:Math.round(total*shed/s)};
  counts.churn=total-counts.rim-counts.shed;
  return{counts,total:counts.rim+counts.shed+counts.churn,
    rainRisk:strandLen>0.6?'high':(strandLen>0.4?'mid':'low')}}

// 7. Noise threshold range gate (ton618 streaks): check the noise
// value range before setting a threshold; threshold outside range =
// feature does not exist, however good the formula looks.
export function noiseThresholdAudit({min,max,threshold}={}){
  fin(min,'min');fin(max,'max');fin(threshold,'threshold');
  if(max<=min)bad('noise range');
  const frac=(max-threshold)/(max-min); // uniform approx, declared
  return{triggerFractionApprox:Math.min(1,Math.max(0,frac)),
    pass:threshold>min&&threshold<max,
    verdict:threshold>=max?'never-triggers'
      :(threshold<=min?'always-triggers':'in-range')}}

// 8. Streak axis audit (ton618): streaks follow the fall line; axis
// across slope reads as contour lines / wood grain.
export function streakAxisAudit(streakDir,fallLine,minAlign=0.8){
  const a=norm(v3(streakDir,'streakDir')),
        b=norm(v3(fallLine,'fallLine'));fin(minAlign,'minAlign');
  const align=Math.abs(a[0]*b[0]+a[1]*b[1]+a[2]*b[2]);
  return{align,pass:align>=minAlign,
    verdict:align>=minAlign?'down-slope':'contour-read'}}

// 9. Badge-ification audit (eigengrau): perfect rings + hard edges +
// high-frequency stripes = geometric badge. Softening must move edge
// width, ring perturbation and stripe band together.
export function badgeAudit({edgeWidth,ringPerturb,stripeFreq}={}){
  fin(edgeWidth,'edgeWidth');fin(ringPerturb,'ringPerturb');
  fin(stripeFreq,'stripeFreq');
  if(edgeWidth<0||ringPerturb<0||stripeFreq<0)bad('badge params');
  const risks=[];
  if(edgeWidth<0.02)risks.push('hard-edge');
  if(ringPerturb<0.01)risks.push('perfect-ring');
  if(stripeFreq>24)risks.push('high-freq-stripes');
  return{badgeRisk:risks.length,risks,
    verdict:risks.length>=2?'badge':(risks.length===1?'watch':'organic')}}

// 10. Hue-span neon audit (eigengrau disc): neon feel comes from hue
// span (full color wheel), not brightness; lock a hue sector instead
// of crushing exposure.
export function hueSpanAudit(huesDeg,maxSpan=140){
  if(!Array.isArray(huesDeg)||huesDeg.length===0)bad('hues');
  huesDeg.forEach(h=>fin(h,'hue'));fin(maxSpan,'maxSpan');
  const hs=[...new Set(huesDeg.map(h=>((h%360)+360)%360))]
    .sort((a,b)=>a-b);
  let maxGap=0;
  for(let i=0;i<hs.length;i++){
    const next=hs[(i+1)%hs.length]+(i===hs.length-1?360:0);
    maxGap=Math.max(maxGap,next-hs[i]);}
  const span=360-maxGap;
  return{span,pass:span<=maxSpan,
    verdict:span<=maxSpan?'locked-sector':'full-wheel-neon'}}

// 11. Volume three-layer audit (coldsmoke cloud): a bright volume
// needs dark base shadow + bright core + highlight crown and an
// irregular edge; single soft sprite melts into the background.
export function volumeLayerAudit({baseLum,coreLum,crownLum,
    edgeIrregularity}={}){
  fin(baseLum,'baseLum');fin(coreLum,'coreLum');
  fin(crownLum,'crownLum');fin(edgeIrregularity,'edgeIrregularity');
  const violations=[];
  if(!(baseLum<coreLum))violations.push('no-dark-base');
  if(!(crownLum>=coreLum))violations.push('no-highlight-crown');
  if(edgeIrregularity<0.15)violations.push('smooth-sprite-edge');
  return{pass:violations.length===0,violations}}

// 12. Edge fade direction audit (eigengrau fan): fade toward negative
// space with alpha + desaturation together; uniform radial fade
// wounds the full-bleed side.
export function edgeFadeAudit({fadeDir,negativeSpaceDir,
    alphaFade,desaturate}={}){
  const a=norm(v3(fadeDir,'fadeDir')),
        b=norm(v3(negativeSpaceDir,'negativeSpaceDir'));
  fin(alphaFade,'alphaFade');fin(desaturate,'desaturate');
  const align=a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const violations=[];
  if(align<0.5)violations.push('fade-not-toward-negative-space');
  if(alphaFade<=0)violations.push('no-alpha-fade');
  if(desaturate<=0)violations.push('no-desaturation');
  return{align,pass:violations.length===0,violations}}
