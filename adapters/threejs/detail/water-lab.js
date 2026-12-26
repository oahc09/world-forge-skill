// detail/water-lab @approx PARTIAL — see spec/water-lab-mechanisms.md
// dxu/water-shader-lab (MIT, read-only README): layer-by-layer pond
// breakdown tour, parent/child switches with memory, sim/view
// separation, GPU+CPU dual solver parity, sheet->droplet spray.
// Water optics themselves live in water-body/heightfield/style.
// Original code, no source copied.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};

// 1. Layer DAG: hiding a parent disables children but remembers
// their settings; showing restores exactly. Unknown parent/cycle
// is a declaration error, not a silent no-op.
export function layerState(layers,settings){
 const byId=new Map(layers.map(l=>[l.id,l]));
 for(const l of layers){if(l.parent&&!byId.has(l.parent))bad('parent:'+l.id);
  let p=l,seen=new Set();while(p?.parent){if(seen.has(p.id))bad('cycle');
   seen.add(p.id);p=byId.get(p.parent);}}
 const eff={};
 const resolve=id=>{if(id in eff)return eff[id];const l=byId.get(id);
  const own=settings[id]!==false;
  return eff[id]=own&&(!l.parent||resolve(l.parent));};
 for(const l of layers)resolve(l.id);
 return{effective:eff,remembered:{...settings},
  disabledByParent:layers.filter(l=>settings[l.id]!==false&&!eff[l.id])
   .map(l=>l.id)};}

// 2. Breakdown tour: flat base, then exactly one new layer per
// step (bypass discipline as pedagogy). Manual toggle exits tour;
// pause freezes tour, not simulation; show-all restores full set;
// reduced motion => no fades, stationary start.
export function tourAudit({steps,manualToggleAt=null,paused=false,
 simAdvancedWhilePaused=false,reducedMotion=false,fades=true}={}){
 if(!Array.isArray(steps)||steps.length<2)bad('steps');
 for(let i=1;i<steps.length;i++){const prev=new Set(steps[i-1]),
  cur=new Set(steps[i]);const added=[...cur].filter(x=>!prev.has(x)),
  removed=[...prev].filter(x=>!cur.has(x));
  if(added.length!==1||removed.length)
   return{pass:false,verdict:'not-one-layer-step',at:i,added,removed};}
 if(paused&&!simAdvancedWhilePaused)
  return{pass:false,verdict:'pause-froze-simulation'};
 if(reducedMotion&&fades)return{pass:false,verdict:'fades-under-reduced-motion'};
 return{pass:true,verdict:'tour-ok',
  exitedTour:manualToggleAt!==null,steps:steps.length};}

// 3. Sim/view separation: hiding every visible layer must not stop
// or reset the simulation; toggling view must not change state hash.
export function simViewAudit({hashBefore,hashAfterHide,hashAfterTicks,
 ticksWhileHidden}){
 if(!(ticksWhileHidden>0))return{pass:false,verdict:'sim-stopped-when-hidden'};
 if(hashBefore!==hashAfterHide)
  return{pass:false,verdict:'view-toggle-mutated-state'};
 if(hashAfterTicks===hashAfterHide)
  return{pass:false,verdict:'state-frozen-while-hidden'};
 return{pass:true,verdict:'sim-view-separated'};}

// 4. Dual solver parity: GPU sim + CPU mirror share ONE parameter
// source (waveSpeed etc.); mirror exists to sample height for
// contacts without GPU readback. Divergence beyond budget or a
// second parameter copy fails; CPU-only fallback must be explicit.
export function dualSolverAudit({gpuParams,cpuParams,samples,
 budget=0.01,fallbackDeclared=false,gpuAvailable=true}){
 if(!gpuAvailable)return fallbackDeclared?
  {pass:true,verdict:'cpu-fallback-declared'}:
  {pass:false,verdict:'silent-cpu-fallback'};
 for(const k of Object.keys(gpuParams))
  if(gpuParams[k]!==cpuParams?.[k])
   return{pass:false,verdict:'param-source-split',key:k};
 let maxDiff=0;for(const s of samples)
  maxDiff=Math.max(maxDiff,Math.abs(fin(s.gpu,'gpu')-fin(s.cpu,'cpu')));
 return maxDiff<=budget?{pass:true,verdict:'parity-ok',maxDiff}:
  {pass:false,verdict:'mirror-diverged',maxDiff,budget};}

// 5. Splash volume bookkeeping: pushed-down cells lift neighbours;
// net volume change must stay near zero or the pond gains/loses
// water per tap. 8-neighbour stencil weights sum to the centre.
export function splashAudit({centreDelta,neighbourDeltas,tol=1e-6}){
 if(!Array.isArray(neighbourDeltas)||neighbourDeltas.length!==8)
  bad('8 neighbours');
 const net=fin(centreDelta,'centre')+
  neighbourDeltas.reduce((a,b)=>a+fin(b,'n'),0);
 return Math.abs(net)<=tol?{pass:true,verdict:'volume-kept',net}:
  {pass:false,verdict:'volume-leak',net};}

// 6. Refraction sample shift: zero slope => zero shift; shift grows
// with slope and depth, clamped so grazing views cannot sample
// outside the underwater buffer. Sign follows slope direction.
export function refractionShift({slope,depth,maxShift=0.05,eta=0.75}){
 fin(slope,'slope');fin(depth,'depth');
 if(depth<0)bad('depth>=0');if(!(eta>0&&eta<1))bad('eta in (0,1)');
 const raw=slope*depth*(1-eta);
 return Math.max(-maxShift,Math.min(maxShift,raw));}

// 7. Caustics approximation declaration: warped-Voronoi edge glow
// is an approximation, must be labelled as such; brightness peaks
// near cell edges and decays away, never claimed ray-traced.
export function causticApprox({edgeDistance,claimedRayTraced=false,
 sharpness=8}){
 fin(edgeDistance,'edgeDistance');if(edgeDistance<0)bad('>=0');
 if(claimedRayTraced)return{pass:false,verdict:'approx-claimed-exact'};
 return{pass:true,verdict:'approx-declared',
  brightness:Math.exp(-edgeDistance*sharpness)};}

// 8. Foam aeration history: foam is state with injection+decay,
// not an instantaneous function of height; hiding foam layer does
// not clear aeration (see sim/view). Half-life must be positive.
export function foamStep(aeration,{inject=0,dt,halfLife=1.2}={}){
 fin(aeration,'aeration');fin(dt,'dt');
 if(dt<0||!(halfLife>0))bad('dt/halfLife');
 const decayed=aeration*Math.pow(0.5,dt/halfLife);
 return Math.min(1,Math.max(0,decayed+inject));}

// 9. Spray sheet->droplet: rising sheet stays a sheet while
// coherent; droplets separate only past breakup (stretch/velocity
// threshold), then ballistic. Droplets before breakup = noise.
export function sprayPhase({stretch,velocity,breakupStretch=2.5,
 minVelocity=0.5}){
 fin(stretch,'stretch');fin(velocity,'velocity');
 if(stretch<breakupStretch)return'coherent-sheet';
 return velocity>=minVelocity?'separated-droplets':'collapsing-sheet';}

// 10. Scale separation: fine ripples must be finer than the wave
// grid cell or they alias into the grid; contact waterline detail
// rides the fine scale, silhouette rides the grid.
export function scaleSeparation({gridCell,fineWavelength}){
 if(!(gridCell>0)||!(fineWavelength>0))bad('positive');
 return fineWavelength<gridCell?
  {pass:true,verdict:'scales-separated',ratio:gridCell/fineWavelength}:
  {pass:false,verdict:'fine-detail-aliases-grid'};}

// 11. Guided-view contrast: a breakdown claim (Fresnel stronger at
// grazing) must be checkable from two named views; overhead weight
// < shoreline weight, both in [0,1], difference declared not eyeballed.
export function viewContrastAudit({overhead,shoreline,minDiff=0.1}){
 for(const[v,n]of[[overhead,'overhead'],[shoreline,'shoreline']]){
  fin(v,n);if(v<0||v>1)bad(n+' in [0,1]');}
 return shoreline-overhead>=minDiff?
  {pass:true,verdict:'contrast-shown',diff:shoreline-overhead}:
  {pass:false,verdict:'views-do-not-show-effect',
   diff:shoreline-overhead};}
