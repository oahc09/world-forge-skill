// detail/cozywater @approx PARTIAL — see spec/cozywater-mechanisms.md
// LeanEntropy/cozywater (MIT, read-only): analytic surf train,
// carried foam map, lace rank field, ripple dispersion motion,
// fetch forcing, wake budget, dipole interactive patch. Original.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};
const clamp01=x=>Math.max(0,Math.min(1,x));

// 1. Surf phase: sqrt(offshore) shoaling crowds crests to shore.
export function surfPhase(sd,period=8){
 fin(sd,'sd');fin(period,'period');if(period<=0)bad('period');
 const d=Math.max(0,sd);
 return{phase:Math.sqrt(d)/period,
  // d(phase)/d(sd) grows as sd->0: crests crowd near shore
  density:sd>0?.5/(period*Math.sqrt(sd)):Infinity};}
// Bore front: ballistic run-up, backwash longer than uprush.
export function boreFront(age,{v0=2,g=1.2,backRatio=1.6}={}){
 fin(age,'age');fin(v0,'v0');fin(g,'g');
 const tUp=v0/g,xMax=v0*v0/(2*g);
 if(age<0)return{x:0,v:0,phase:'none'};
 if(age<=tUp)return{x:v0*age-.5*g*age*age,v:v0-g*age,phase:'up'};
 const tb=age-tUp,tBack=tUp*backRatio;
 if(tb>=tBack)return{x:0,v:0,phase:'done'};
 const u=tb/tBack; // ease-out return, slower than uprush
 return{x:xMax*(1-u*u*(3-2*u)),v:-xMax*6*u*(1-u)/tBack,phase:'back'};}
export function surfHeightCap(h,depth,ratio=.8){
 fin(h,'h');fin(depth,'depth');
 const cap=Math.max(0,depth)*ratio;
 return{height:Math.min(h,cap),breaking:h>cap,cap};}

// 2. Carried foam: fresh collapses to residual; residual dies
// faster stranded on sand than afloat; forcing gate closes pass.
export function foamCarryAudit({fresh=1,residual=0,dt=1/60,
 collapse=.9,keep=.7,lifeWater=8,lifeSand=2,onSand=0,
 forcing=1,gate=.15}={}){
 fin(dt,'dt');if(dt<0)bad('dt');
 if(forcing<gate)return{fresh,residual,pass:false};
 const moved=fresh*(1-Math.exp(-collapse*dt));
 const life=lifeWater+(lifeSand-lifeWater)*clamp01(onSand);
 const decay=Math.exp(-dt/Math.max(1e-6,life));
 return{fresh:fresh-moved,
  residual:(residual+moved*keep)*decay,pass:true,
  lost:moved*(1-keep)};} // mass ledger: lost is explicit

// 3. Lace rank field: threshold d == coverage share d (CDF).
export function laceRankAudit(samples,threshold){
 if(!samples?.length)bad('samples');fin(threshold,'threshold');
 const share=samples.filter(s=>s<=threshold).length/samples.length;
 return{share,error:Math.abs(share-clamp01(threshold)),
  pass:Math.abs(share-clamp01(threshold))<.02};}

// 5. Gravity-capillary phase speed, minimum at crossover.
export function rippleDispersion(k,{g=9.81,sigma=7.2e-5,rho=1}={}){
 fin(k,'k');if(k<=0)bad('k');
 const c=Math.sqrt(g/k+sigma*k/rho);
 const kCross=Math.sqrt(g*rho/sigma);
 return{speed:c,kCross,cMin:Math.sqrt(2*Math.sqrt(g*sigma/rho))};}
// Variance-preserving two-phase blend: midpoint does not darken.
export function phaseBlend(a,b,w){
 fin(a,'a');fin(b,'b');const t=clamp01(w);
 const norm=1/Math.sqrt((1-t)*(1-t)+t*t);
 return{value:((1-t)*a+t*b)*norm,norm};}

// 6. Fetch forcing: wind x fetch + swell floor; shelter half
// effect on geometry; sampling fade 5 -> 2.5 samples/wavelength.
export function fetchForcing({wind=0,fetch=0,swell=0,
 shelter=0,samplesPerWave=8}={}){
 fin(wind,'wind');fin(fetch,'fetch');
 const local=Math.pow(Math.max(0,wind),1.5)*Math.pow(Math.max(0,fetch),.25);
 const forcing=local+Math.max(0,swell);
 const geomShelter=1-.5*clamp01(shelter);
 const fade=clamp01((samplesPerWave-2.5)/2.5);
 return{forcing,geomShelter,sampleFade:fade,
  foamPass:forcing>.15};}

// 9. Wake budget: reserved slot always kept; rank by
// strength/(1+(d/scale)^2), order-independent with ids.
export function wakeBudgetAudit(sources,slots){
 if(!Array.isArray(sources)||slots<1)bad('args');
 const score=s=>s.reserved?Infinity:
  s.strength/(1+(s.distance/Math.max(1e-6,s.scale??1))**2);
 const ranked=[...sources].sort((a,b)=>
  score(b)-score(a)||String(a.id).localeCompare(String(b.id)));
 return{kept:ranked.slice(0,slots).map(s=>s.id),
  dropped:ranked.slice(slots).map(s=>s.id)};}

// 10. Dipole injection: stationary or teleported disk injects 0.
export function dipoleAudit(prev,next,radius=1){
 fin(prev,'prev');fin(next,'next');fin(radius,'radius');
 const move=next-prev;
 if(Math.abs(move)>radius*4)return{inject:0,reason:'teleport'};
 return{inject:move,front:Math.max(0,move),back:Math.min(0,move),
  net:0};} // front/back pair: no net volume pumped

// 7. Multi-water ownership: highest priority wet body owns point.
export function waterOwnership(bodies){
 const wet=bodies.filter(b=>b.wet);
 if(!wet.length)return{owner:null};
 return{owner:wet.reduce((a,b)=>b.priority>a.priority?b:a).id};}
