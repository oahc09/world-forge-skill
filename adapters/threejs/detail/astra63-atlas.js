// detail/astra63-atlas @approx PARTIAL — see spec/astra63-atlas-mechanisms.md
// Mechanisms distilled from 439 GPT-6.3 Astra atlas cases (read-only
// metadata; works belong to authors, no code/assets absorbed): time-state
// scrub layer, reconstruction provenance audit, verifiable-simulation audit
// + inverse-estimate intervals, crowd formation greybox gate, linked
// selection, multi-view projection ambiguity, touchable inflation /
// plastic crush state, design-parameter sweep verdict.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};

// 1. Time-state layer: states sorted by t; discrete presence switches at
// segment midpoint, continuous attrs lerp. Pure function of t (scrubbing
// backwards equals forwards), entity refs must exist.
export function timeStateAt(states,t,entities){
  if(!Array.isArray(states)||states.length<2)bad('states>=2');fin(t,'t');
  const known=new Set(entities||[]);
  for(let i=0;i<states.length;i++){fin(states[i].t,'state t');
    if(i&&states[i].t<=states[i-1].t)bad('state t increasing');
    for(const id of states[i].present||[])
      if(known.size&&!known.has(id))bad('unknown entity '+id)}
  if(t<=states[0].t)return{present:[...(states[0].present||[])],
    attrs:{...states[0].attrs},segment:0};
  const last=states[states.length-1];
  if(t>=last.t)return{present:[...(last.present||[])],
    attrs:{...last.attrs},segment:states.length-1};
  let i=0;while(states[i+1].t<t)i++;
  const a=states[i],b=states[i+1],u=(t-a.t)/(b.t-a.t);
  const attrs={};for(const k of new Set([...Object.keys(a.attrs||{}),
    ...Object.keys(b.attrs||{})]))
    attrs[k]=(a.attrs?.[k]??0)+((b.attrs?.[k]??0)-(a.attrs?.[k]??0))*u;
  return{present:[...((u<0.5?a:b).present||[])],attrs,segment:i}}

// 2. Provenance audit: every part tagged measured/inferred/invented with
// weight; untagged fails; inferred share reported, never silently merged.
export function provenanceAudit(parts){
  if(!Array.isArray(parts)||!parts.length)bad('parts');
  const w={measured:0,inferred:0,invented:0};let total=0;
  for(const p of parts){if(!(p.source in w))bad('untagged part');
    fin(p.weight,'weight');if(p.weight<=0)bad('weight>0');
    w[p.source]+=p.weight;total+=p.weight}
  return{measured:w.measured/total,inferred:w.inferred/total,
    invented:w.invented/total,
    pass:w.invented/total<=0.5,total}}

// 3. Verifiable-simulation audit: quantities need units, failure criteria
// and omitted-assumption declaration; recomputed value within tolerance.
export function simAudit(s){
  const missing=[];
  if(!s.quantities?.length||s.quantities.some(q=>!q.unit))missing.push('units');
  if(!s.failureCriteria?.length)missing.push('failureCriteria');
  if(!Array.isArray(s.omittedAssumptions))missing.push('omittedAssumptions');
  let numeric=null;
  if(s.claimed!==undefined&&s.recomputed!==undefined){
    fin(s.claimed,'claimed');fin(s.recomputed,'recomputed');
    const tol=s.tolerance??0.01;
    numeric=Math.abs(s.claimed-s.recomputed)<=
      tol*Math.max(1,Math.abs(s.claimed));
    if(!numeric)missing.push('numericMismatch')}
  return{pass:missing.length===0,missing,numeric,
    label:missing.length?'示意动画':'可验证仿真'}}
// Inverse estimate must carry an interval; occlusion widens sigma.
export function inverseInterval(estimate,sigma,occlusion=0){
  fin(estimate,'estimate');fin(sigma,'sigma');fin(occlusion,'occlusion');
  if(sigma<=0)bad('sigma>0');if(occlusion<0||occlusion>1)bad('occlusion 0..1');
  const s=sigma*(1+2*occlusion);
  return{lo:estimate-2*s,hi:estimate+2*s,sigma:s}}

// 4. Crowd formation greybox gate: min-distance violations, density
// quantiles via grid cells, bounding-box utilisation.
export function crowdFormation(agents,minDist,cell=1){
  if(!Array.isArray(agents)||agents.length<2)bad('agents>=2');
  fin(minDist,'minDist');if(minDist<=0)bad('minDist>0');
  let violations=0,minSeen=Infinity;
  for(let i=0;i<agents.length;i++)for(let j=i+1;j<agents.length;j++){
    const d=Math.hypot(agents[i][0]-agents[j][0],agents[i][1]-agents[j][1]);
    minSeen=Math.min(minSeen,d);if(d<minDist)violations++}
  const cells=new Map();
  for(const [x,y] of agents){const k=Math.floor(x/cell)+','+Math.floor(y/cell);
    cells.set(k,(cells.get(k)||0)+1)}
  const counts=[...cells.values()].sort((a,b)=>a-b);
  const xs=agents.map(a=>a[0]),ys=agents.map(a=>a[1]);
  const area=(Math.max(...xs)-Math.min(...xs))*(Math.max(...ys)-Math.min(...ys));
  return{violations,minSeen,pass:violations===0,
    medianCell:counts[Math.floor(counts.length/2)],
    maxCell:counts[counts.length-1],
    density:area>0?agents.length/area:Infinity}}

// 5. Linked selection: same id set across views; a view may only declare
// a subset filter, never invent ids.
export function linkedSelection(views){
  const names=Object.keys(views);if(names.length<2)bad('views>=2');
  const base=new Set(views[names[0]]);
  for(const n of names.slice(1))for(const id of views[n])
    if(!base.has(id))bad('view invents id '+id);
  return{ids:[...base],views:names.length,
    filtered:names.filter(n=>views[n].length<base.size)}}
// Orthographic projection multisets (xy/xz/yz): ambiguity = different
// point sets, identical three projections.
export function projections(points){
  const key=idx=>points.map(p=>idx.map(i=>p[i]).join(',')).sort();
  return{xy:key([0,1]),xz:key([0,2]),yz:key([1,2])}}
export function projectionAmbiguous(a,b){
  const pa=projections(a),pb=projections(b);
  const same=k=>pa[k].length===pb[k].length&&
    pa[k].every((v,i)=>v===pb[k][i]);
  const identical=a.length===b.length&&a.every(p=>
    b.some(q=>p.every((v,i)=>v===q[i])));
  return{ambiguous:!identical&&same('xy')&&same('xz')&&same('yz'),
    identical}}

// 6. Touchable inflation with hysteresis; plastic crush is irreversible.
export function inflationStep(state,poke,dt){
  fin(poke,'poke');fin(dt,'dt');if(dt<=0)bad('dt>0');
  const volume=Math.min(1,Math.max(0,
    state.volume+(poke>0?poke*dt:-0.25*dt)));
  const spikes=state.spikes?volume>0.2:volume>0.35; // hysteresis band
  return{volume,spikes,strain:Math.abs(poke)}}
export function crushAt(depth,curve,maxDepth){
  fin(depth,'depth');fin(maxDepth,'maxDepth');
  if(depth<0||depth>maxDepth)bad('depth range');
  if(!Array.isArray(curve)||curve.length<2)bad('curve');
  const u=depth/maxDepth*(curve.length-1),i=Math.min(curve.length-2,
    Math.floor(u));
  const fold=curve[i]+(curve[i+1]-curve[i])*(u-i);
  return{fold,irreversible:depth>0,preset:true}}

// 7. Parameter sweep: best only within swept set; margin vs runner-up
// below noise = indistinguishable, no global-optimality claim.
export function paramSweep(candidates,noise=0){
  if(!Array.isArray(candidates)||candidates.length<2)bad('candidates>=2');
  const sorted=[...candidates].sort((a,b)=>b.metric-a.metric);
  const margin=sorted[0].metric-sorted[1].metric;
  return{best:sorted[0].id,margin,distinguishable:margin>noise,
    swept:candidates.length,globalClaim:false}}
