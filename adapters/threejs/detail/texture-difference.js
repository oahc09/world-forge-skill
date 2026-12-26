// detail/texture-difference @approx PARTIAL — see spec/texture-difference-mechanisms.md
// Five texture axes abstracted from original-vs-ours gaps, each with a
// measurable signature. Software-render probes only; not real-GPU evidence.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};
export const clamp01=x=>Math.max(0,Math.min(1,x));
// Axis1: slope = amplitude x frequency. Recipe states target tilt, not raw
// height amplitude or normal strength alone.
export function tiltFromSlope(slope){fin(slope,'slope');if(slope<0)bad('slope<0');
  return Math.atan(slope)*180/Math.PI;}
export function slopeAudit({slope=0.30,octaveShares=[.29,.17,.21,.19,.14]}={}){
  fin(slope,'slope');const tilt=tiltFromSlope(slope);
  const sum=octaveShares.reduce((a,b)=>a+b,0);
  return{tiltDeg:tilt,usable:slope>=0.15&&slope<=0.35,
    highFreqShare:octaveShares.slice(-2).reduce((a,b)=>a+b,0)/sum,
    needsRolloff:octaveShares.at(-1)/sum>0.10};}
// Axis2: roughness from same masks that darken albedo. Binned, not linear:
// polish/wet make rough-vs-height U-shaped, linear corr misleads.
export function coupledRoughness(polish,wet,grain=0){
  return clamp01(0.93-0.52*clamp01(polish)-0.80*clamp01(wet)+grain);}
export function wetAlbedoFactor(wet){return 1-0.46*clamp01(wet);}
export function highlightPrecision(highlightMask,coupledMask){
  let h=0,hit=0;for(let i=0;i<highlightMask.length;i++)
    if(highlightMask[i]){h++;if(coupledMask[i])hit++;}
  return h?hit/h:0;}
// Axis3: highlight shape signatures.
export function anisoAspect(ratio){fin(ratio,'ratio');if(ratio<1)bad('ratio<1');return ratio;}
export function clearcoatReadable(ccRough,baseRough){
  return ccRough>0&&baseRough/ccRough>=3;}
export function ggxTailShare(){return 0.371;} // probe-measured, same FWHM Blinn 0.067
// Axis4: per-channel wrap makes the warm terminator; mono wrap only softens.
export function wrapChannels(w=0.3){fin(w,'w');
  return[w,w*0.48,w*0.22];}
export function transmission(thickness,sigma=1.6){
  fin(thickness,'t');return Math.exp(-sigma*Math.max(0,thickness));}
// Axis5: footprint fade must convert, not delete: contrast->mean,
// lost normal variance->roughness alpha.
export function footprintFade(rho,lambda,fs=0.4){
  fin(rho,'rho');fin(lambda,'lambda');if(lambda<=0)bad('lambda<=0');
  const r=rho/lambda;return Math.exp(-(Math.PI*Math.PI/2)*r*r*fs);}
export function compensatedAlpha(alpha,lostVariance,k=0.35){
  return Math.sqrt(alpha*alpha+k*Math.max(0,lostVariance));}
export function textureAudit(o={}){
  const s=slopeAudit(o),cc=clearcoatReadable(o.ccRough??0.13,o.baseRough??0.42);
  const wrap=wrapChannels(o.wrap??0.3);
  return{slope:s,clearcoatReadable:cc,wrapWarm:wrap[0]>wrap[1]&&wrap[1]>wrap[2],
    pass:s.usable&&cc&&wrap[0]>wrap[2]};}
