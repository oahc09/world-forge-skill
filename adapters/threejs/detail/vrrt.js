// detail/vrrt @approx PARTIAL — see spec/vrrt-mechanisms.md
// Variable-rate ray tracing accounts (original): constant ray budget
// reallocated by need, temporal-gradient prepass, history accumulation
// with disocclusion reset, direction-coherent scheduling, relightable
// Gaussian+proxy pairing, order reuse, radiance-cache eligibility,
// variable-spp denoise input audit, honest perf comparison. No code
// copied; FPS numbers in the source README are author self-report.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));

// 1. Constant budget, variable rate: total rays fixed (avg spp x active
// pixels), integer spp 0..maxSpp by need weight, largest-remainder so
// the sum is exact. Inactive pixels get 0 and leave the denominator.
export function allocateRayBudget(pixels,{avgSpp=1,maxSpp=16}={}){
  fin(avgSpp,'avgSpp');if(avgSpp<=0||maxSpp<1)bad('budget');
  const active=pixels.filter(p=>p.active!==false);
  const budget=Math.round(avgSpp*active.length);
  const need=p=>Math.max(0,(p.disoccluded?4:0)+(p.gradient||0)*2
    +(p.variance||0)+(p.center||0)*0.5+0.25);
  const total=active.reduce((s,p)=>s+need(p),0);
  const raw=active.map(p=>budget*need(p)/total);
  const spp=raw.map(r=>Math.min(maxSpp,Math.floor(r)));
  let left=budget-spp.reduce((a,b)=>a+b,0);
  const order=raw.map((r,i)=>[r-Math.floor(r),i])
    .sort((a,b)=>b[0]-a[0]||a[1]-b[1]).map(x=>x[1]);
  for(const i of order){if(left<=0)break;
    if(spp[i]<maxSpp){spp[i]++;left--}}
  // capped surplus redistributes to uncapped by need, still exact
  while(left>0){let moved=false;
    for(const i of order){if(left<=0)break;
      if(spp[i]<maxSpp){spp[i]++;left--;moved=true}}
    if(!moved)break}
  const out=new Array(pixels.length).fill(0);let k=0;
  pixels.forEach((p,i)=>{if(p.active!==false)out[i]=spp[k++]});
  return{spp:out,budget,spent:out.reduce((a,b)=>a+b,0),
    zeroCount:out.filter((s,i)=>pixels[i].active!==false&&s===0).length}}

// 2. Temporal-gradient prepass: one deterministic sample per tile,
// gradient vs reprojected history; disocclusion is explicit, not
// inferred from brightness alone.
export function temporalGradient({curr,prev,valid,tile=8,width}){
  if(curr.length!==prev.length||curr.length!==valid.length)bad('len');
  if(!width||curr.length%width)bad('width');
  const grad=new Array(curr.length).fill(0);let sampled=0;
  for(let ty=0;ty<curr.length/width;ty+=tile)
   for(let tx=0;tx<width;tx+=tile){
    const h=((tx*73856093)^(ty*19349663))>>>0;
    const sx=tx+h%tile,sy=ty+((h>>8)%tile);
    if(sx>=width||sy>=curr.length/width)continue;
    const i=sy*width+sx;sampled++;
    grad[i]=valid[i]?Math.abs(curr[i]-prev[i]):1}
  return{gradient:grad,sampled,
    disoccluded:valid.map(v=>!v)}}

// 3. History accumulation: alpha from accumulated count (capped),
// disocclusion resets count to this frame's spp only. Variable spp
// this frame counts as that many samples, zero spp keeps history.
export function accumulateHistory({history,count,value,spp,
    disoccluded=false,cap=64}){
  fin(value,'value');if(spp<0)bad('spp');
  if(disoccluded||count<=0)
    return{value:spp>0?value:history,count:Math.min(cap,spp)};
  if(spp===0)return{value:history,count};
  const n=Math.min(cap,count+spp);
  const a=spp/(count+spp);
  return{value:history+(value-history)*a,count:n}}

// 4. Direction-coherent scheduling: group allocated rays by direction
// bin so a warp traces similar directions; stable order preserved.
export function groupByDirection(rays,bins=8){
  if(bins<1)bad('bins');const groups=new Map();
  rays.forEach((r,i)=>{const d=r.dir,l=Math.hypot(...d)||1;
    const az=Math.atan2(d[2]/l,d[0]/l);
    const bin=((Math.floor((az+Math.PI)/(2*Math.PI)*bins)%bins)+bins)%bins;
    if(!groups.has(bin))groups.set(bin,[]);
    groups.get(bin).push(i)});
  return[...groups.entries()].sort((a,b)=>a[0]-b[0])
    .map(([bin,indices])=>({bin,indices}))}

// 5. Relightable Gaussian pairing: Gaussians carry material, a triangle
// proxy answers ray queries; same transform, proxy must cover centers,
// classification says which representation owns the primary surface.
export function auditRelightablePair({gaussians,proxyBox,
    gaussianTransform,proxyTransform}){
  const same=JSON.stringify(gaussianTransform)
    ===JSON.stringify(proxyTransform);
  let inside=0;
  for(const g of gaussians){
    if(g.center.every((c,i)=>c>=proxyBox.min[i]&&c<=proxyBox.max[i]))
      inside++}
  const coverage=gaussians.length?inside/gaussians.length:0;
  const material=gaussians.every(g=>g.albedo&&g.normal
    &&Number.isFinite(g.roughness));
  return{sameTransform:same,coverage,materialComplete:material,
    relightable:same&&coverage===1&&material}}

// 6. Gaussian order reuse: reuse sorted order only while view moved
// little and scene static; any object motion forces resort.
export function orderReuse({viewAngleDeltaDeg,sceneMoved,
    maxDeltaDeg=2}){
  fin(viewAngleDeltaDeg,'angle');
  const reuse=!sceneMoved&&viewAngleDeltaDeg<=maxDeltaDeg;
  return{reuse,reason:sceneMoved?'scene moved'
    :reuse?'view stable':'view moved'}}

// 7. Radiance-cache eligibility: indirect diffuse-ish paths may query
// cache; mirror/glossy primary reflections trace for real.
export function cacheEligible({roughness,bounce,hitDistance}){
  fin(roughness,'roughness');
  if(bounce<1)return{eligible:false,reason:'primary'};
  if(roughness<0.25)return{eligible:false,reason:'glossy trace'};
  if(!(hitDistance>0))return{eligible:false,reason:'no hit'};
  return{eligible:true,reason:'indirect diffuse'}}

// 8. Variable-spp denoise input: zero-spp pixels are legal only with
// valid history; spp map must travel with the signal, not be assumed 1.
export function auditDenoiseInput(pixels){
  const holes=pixels.filter(p=>p.spp===0&&!p.historyValid).length;
  const total=pixels.reduce((s,p)=>s+p.spp,0);
  return{holes,totalSpp:total,
    avgSpp:pixels.length?total/pixels.length:0,ok:holes===0}}

// 9. Perf comparison honesty: median of runs after warmup, same assets
// and camera path; differing shading/sky means speedup is not pure
// sampling gain and must be declared.
export function perfComparison({a,b,sameAssets,samePath,
    shadingDiffers}){
  const med=x=>{const s=[...x].sort((p,q)=>p-q);
    return s[Math.floor(s.length/2)]};
  const ma=med(a),mb=med(b);
  return{medianA:ma,medianB:mb,speedup:mb/ma,
    comparable:sameAssets&&samePath,
    pureSamplingGain:sameAssets&&samePath&&!shadingDiffers}}
