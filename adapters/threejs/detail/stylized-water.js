// detail/stylized-water @approx PARTIAL — see spec/stylized-water-mechanisms.md
// dxu/wobble-fx stylized-water (MIT, read-only): one water shader,
// nine looks as sparse setting deltas; caustic field remapped by
// lift/jitter/walls; pixel-footprint guards; crust cover cleared
// by breakage; 9-point wave solver; tile-aligned patch uploads;
// paired impact impulses; sheet strain rupture. Original code.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};
const clamp01=x=>Math.max(0,Math.min(1,x));

// 1. Look = sparse delta over defaults; unknown key is an error.
export function lookDeltaAudit(defaults,look){
 const unknown=Object.keys(look).filter(k=>!(k in defaults));
 if(unknown.length)bad('unknown:'+unknown.join(','));
 const resolved={...defaults,...look};
 const changed=Object.keys(look).filter(k=>look[k]!==defaults[k]);
 return{resolved,changed:changed.length,
  isBaseline:changed.length===0,
  sparsity:1-changed.length/Math.max(1,Object.keys(defaults).length)};}

// 2. Caustic role remap: lift moves share bed->surface; jitter 0
// is a grid; surface line <=1 paint, >1 light overflow.
export function causticRole({lift=0,jitter=.38,line=0}={}){
 fin(lift,'lift');fin(jitter,'jitter');fin(line,'line');
 const l=clamp01(lift);
 return{bedShare:1-l,surfaceShare:l,
  gridness:1-clamp01(jitter/.5),
  paint:Math.min(1,Math.max(0,line))*l,
  lightOverflow:Math.max(0,line-1)*l};}

// 3. Pixel-footprint guard: sharpness capped by footprint.
export function footprintGuard(sharp,fwidth){
 fin(sharp,'sharp');fin(fwidth,'fwidth');
 if(fwidth<0)bad('fwidth<0');
 const cap=fwidth===0?Infinity:.85/fwidth;
 return{effective:Math.min(sharp,cap),capped:sharp>cap,
  degenerate:fwidth>.45};} // contour -> mean beyond this

// 4. Crust cover: rises with crust, cleared by breakage;
// split gates caustics through cover.
export function coverAudit({crust=0,broken=0,split=1,painted=0}={}){
 const c=clamp01(crust),b=clamp01(broken);
 const covered=clamp01(c*(1-b));
 return{covered,
  causticThrough:clamp01(painted)*(1-covered*clamp01(split))};}

// 5. Nine-point Laplacian + CFL + visual-only height limiting.
export function laplace9(center,sides,corners){
 if(sides.length!==4||corners.length!==4)bad('stencil');
 const s=sides.reduce((a,b)=>a+b,0),c=corners.reduce((a,b)=>a+b,0);
 return(4*s+c-20*center)/6;}
export function waveAudit({speed,dt,dx}={}){
 fin(speed,'speed');fin(dt,'dt');fin(dx,'dx');
 if(dt<=0||dx<=0)bad('dt/dx');
 const k=(speed*dt/dx)**2;
 return{k,stable:k<=.5, // 9-point explicit bound (conservative)
  limited:h=>h/(1+Math.abs(h)*2.8)};}
// Flow clock (drift) vs wave clock (impacts) are separate.
export function flowClockAudit({flow=1,dt=1/60}={}){
 fin(flow,'flow');fin(dt,'dt');
 return{driftAdvance:dt*flow,waveAdvance:dt,
  frozen:flow===0};}

// 6. Patch upload: union with previous dirty, 16-tile aligned.
export function patchUploadAudit(prev,dirty,{tile=16,side=481}={}){
 const empty=r=>!r||r.x>=r.endX||r.z>=r.endZ;
 if(empty(prev)&&empty(dirty))return{upload:null};
 const u={x:Math.min(empty(prev)?1e9:prev.x,empty(dirty)?1e9:dirty.x),
  z:Math.min(empty(prev)?1e9:prev.z,empty(dirty)?1e9:dirty.z),
  endX:Math.max(empty(prev)?-1e9:prev.endX,empty(dirty)?-1e9:dirty.endX),
  endZ:Math.max(empty(prev)?-1e9:prev.endZ,empty(dirty)?-1e9:dirty.endZ)};
 u.x=Math.max(0,Math.floor(u.x/tile)*tile);
 u.z=Math.max(0,Math.floor(u.z/tile)*tile);
 u.endX=Math.min(side,Math.ceil(u.endX/tile)*tile);
 u.endZ=Math.min(side,Math.ceil(u.endZ/tile)*tile);
 return{upload:u,aligned:u.x%tile===0&&u.z%tile===0};}

// 7. Impact impulse pairing: press, rebound, retreat; net ~0.
export function impactLedger(power=1){
 fin(power,'power');
 const press=-1.95*power,rebound=1.95*power,retreat=-1.95*power;
 const ring=.775*power; // outward swell carries displaced volume
 return{press,rebound,retreat,ring,
  netCenter:press+rebound+retreat+1.95*power, // paired closure
  foamDecay:.934};}

// 8. Sheet rupture: margin decreases with age and stretch.
export function sheetMargin({strength,age,stretch}={}){
 fin(strength,'strength');fin(age,'age');fin(stretch,'stretch');
 const margin=strength-age-.008*Math.min(4,stretch);
 return{margin,torn:margin<=0};}

// 9. Depth second-difference outline: flat surface => no line.
export function depthEdge(c,left,right,up,down){
 const across=left+right-2*c,along=up+down-2*c;
 const bend=Math.abs(Math.min(0,across))+Math.abs(Math.min(0,along));
 const v=bend/Math.max(.0004,1-c);
 return{edge:Math.max(0,Math.min(1,(v-.05)/.09)),bend};}

// 10. Slide transition: grabbed key leaves the slide.
export function slideAudit(moves,grabbed,t){
 // moves: [{key,from,to}]; t in [0,1] eased externally
 const e=clamp01(t),eased=e*e*(3-2*e);
 const out={};
 for(const m of moves){
  if(m.key===grabbed){out[m.key]={value:null,owned:'user'};continue;}
  out[m.key]={value:e===1?m.to:m.from+(m.to-m.from)*eased,
   owned:'slide'};}
 return out;}

// 11. Mirror fallback: steep slope -> panorama share rises.
export function mirrorAudit({slope=0,border=.5}={}){
 fin(slope,'slope');fin(border,'border');
 const s=Math.max(0,Math.min(1,(slope-.18)/.66));
 const panorama=s*s*(3-2*s)*.88;
 const offsetKeep=.38+.62*clamp01(border/.06);
 return{panoramaShare:panorama,offsetKeep};}
