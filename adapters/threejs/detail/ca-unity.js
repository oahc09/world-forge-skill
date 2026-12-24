// detail/ca-unity @approx PARTIAL — see spec/ca-unity-mechanisms.md
// Original audits distilled from gamemakers.jp report on CA.unity #12
// (read-only text, video not verified, 2026-12-24). Millisecond figures
// in the report are speaker-stated, not constants.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};
const clamp01=x=>Math.min(1,Math.max(0,x));

// 1. Particle route: CPU for mobile/few/readback, GPU for many particles
// or many instances of the same effect. GPU + many instances without
// instancing repeats fixed overhead per instance: known anti-pattern.
export function particleRoute({perEffect=100,instances=1,mobile=false,
  cpuReadback=false,instancing=false}={}){
  fin(perEffect,'perEffect');fin(instances,'instances');
  if(perEffect<0||instances<1)bad('counts');
  const total=perEffect*instances;
  let route='cpu';
  if(!cpuReadback&&(total>=20000||instances>=32))route='gpu';
  if(mobile&&total<5000&&!cpuReadback)route='cpu';
  const antiPattern=route==='gpu'&&instances>=8&&!instancing;
  return{route,total,instancingRequired:route==='gpu'&&instances>=8,
    verdict:antiPattern?'fail-no-instancing':'ok'}}
// Break-even: GPU fixed cost amortizes over instances; below break-even
// CPU wins even if per-particle GPU is cheaper. Costs are caller inputs.
export function particleBreakEven({cpuPerInstance,gpuFixed,gpuPerInstance}={}){
  fin(cpuPerInstance,'cpu');fin(gpuFixed,'fixed');fin(gpuPerInstance,'gpu');
  if(gpuPerInstance>=cpuPerInstance)return{breakEven:Infinity,
    verdict:'gpu-never-wins'};
  const n=gpuFixed/(cpuPerInstance-gpuPerInstance);
  return{breakEven:n,verdict:'ok'}}

// 2. Bake-only normal map: valid only with fixed lighting, no dynamic
// relight, no view-dependent highlight needing the normal at runtime.
// Net saving subtracts lightmap growth; gross saving is not reported.
export function bakeOnlyNormal({normalBytes,lightmapGrowthBytes=0,
  lightingFixed=true,dynamicRelight=false,viewHighlight=false,
  runtimeNormal=false}={}){
  fin(normalBytes,'normalBytes');fin(lightmapGrowthBytes,'growth');
  if(normalBytes<0||lightmapGrowthBytes<0)bad('bytes');
  const valid=lightingFixed&&!dynamicRelight&&!viewHighlight;
  const net=runtimeNormal?0:normalBytes-lightmapGrowthBytes;
  return{valid,netSavedBytes:valid?net:0,
    verdict:!valid?'invalid-conditions':runtimeNormal?'not-applied':
      net<=0?'no-net-saving':'ok'}}

// 3. Anime caustics: strong light collapses to exactly two tones, weak
// light keeps its gradient so streaks do not break. Monotone map.
export function animeCaustic(x,{threshold=0.6,hi=1,lo=0.75}={}){
  fin(x,'x');fin(threshold,'threshold');
  if(threshold<=0||threshold>=1)bad('threshold range');
  x=clamp01(x);
  if(x<threshold)return x;                 // weak: gradient preserved
  return x<(threshold+1)/2?lo:hi;         // strong: two tones only
}
export function causticAudit(samples=[],opts={}){
  if(!samples.length)bad('samples');
  const out=samples.map(x=>animeCaustic(x,opts));
  const th=opts.threshold??0.6;
  const strongTones=new Set(out.filter((_,i)=>samples[i]>=th));
  const weakKept=samples.every((x,i)=>x>=th||out[i]===clamp01(x));
  let monotone=true;
  const pairs=samples.map((x,i)=>[x,out[i]]).sort((a,b)=>a[0]-b[0]);
  for(let i=1;i<pairs.length;i++)
    if(pairs[i][1]<pairs[i-1][1]-1e-9)monotone=false;
  return{strongTones:strongTones.size,weakKept,monotone,
    verdict:strongTones.size<=2&&weakKept&&monotone?'ok':'fail'}}
// Hysteresis: near threshold, keep previous band to avoid flicker.
export function causticBand(x,prev,{threshold=0.6,band=0.05}={}){
  fin(x,'x');
  if(prev==='strong'&&x>=threshold-band)return'strong';
  if(prev==='weak'&&x<threshold+band)return'weak';
  return x>=threshold?'strong':'weak'}
