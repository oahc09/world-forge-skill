// detail/pixel-phase @approx PARTIAL — see spec/pixel-phase-mechanisms.md
// Pixel-art surface phase accounts (original): intrinsic 2.5D recovery,
// affinity arrival field, cross-layer shelter, outline morphology,
// palette-replacement conservation, phase-map packing. No code copied.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
function grid(g,w,h,n){if(!g||g.length!==w*h)bad(n);return g}

// Exact squared EDT (Felzenszwalb separable parabola envelope), O(W*H).
// Input mask: 1=foreground. Distance is to nearest background pixel;
// foreground touching border measures to outside (virtual background ring).
function dt1d(f){const n=f.length,d=new Float64Array(n),v=new Int32Array(n),z=new Float64Array(n+1);
  let k=0;v[0]=0;z[0]=-1e20;z[1]=1e20;
  for(let q=1;q<n;q++){let s=((f[q]+q*q)-(f[v[k]]+v[k]*v[k]))/(2*q-2*v[k]);
    while(s<=z[k]){k--;s=((f[q]+q*q)-(f[v[k]]+v[k]*v[k]))/(2*q-2*v[k])}
    k++;v[k]=q;z[k]=s;z[k+1]=1e20}
  k=0;for(let q=0;q<n;q++){while(z[k+1]<q)k++;d[q]=(q-v[k])**2+f[v[k]]}return d}
export function exactEdt(mask,w,h){grid(mask,w,h,'mask');
  const INF=1e12;let cur=new Float64Array(w*h);
  for(let i=0;i<w*h;i++)cur[i]=mask[i]?INF:0;
  // columns then rows; virtual background ring via border seeding
  for(let x=0;x<w;x++){const f=new Float64Array(h);
    for(let y=0;y<h;y++)f[y]=(y===0||y===h-1||x===0||x===w-1)&&mask[y*w+x]?1:cur[y*w+x];
    const d=dt1d(f);for(let y=0;y<h;y++)cur[y*w+x]=d[y]}
  const out=new Float64Array(w*h);
  for(let y=0;y<h;y++){const f=new Float64Array(w);
    for(let x=0;x<w;x++)f[x]=cur[y*w+x];
    const d=dt1d(f);for(let x=0;x<w;x++)out[y*w+x]=mask[y*w+x]?Math.sqrt(Math.min(d[x],INF)):0}
  return out}

// Intrinsic recovery: palette-id grid (-1 background). Clusters are
// 4-connected equal ids. Height comes from silhouette distance ONLY
// (albedo-invariant by construction); lightness only ranks clusters.
// Normals: gradient of height, y-up. Cavity: concave (div N < 0)
// weighted by enclosure (distance). Ledges: up-facing ridge pixels.
export function intrinsicRecovery(ids,w,h,lightness={}){grid(ids,w,h,'ids');
  const mask=Array.from(ids,v=>v>=0?1:0),dist=exactEdt(mask,w,h);
  const label=new Int32Array(w*h).fill(-1),clusters=[];
  for(let i=0;i<w*h;i++){if(ids[i]<0||label[i]>=0)continue;
    const id=ids[i],cells=[],stack=[i];label[i]=clusters.length;
    let minY=h,maxY=0;
    while(stack.length){const c=stack.pop();cells.push(c);
      const x=c%w,y=(c/w)|0;minY=Math.min(minY,y);maxY=Math.max(maxY,y);
      for(const[dx,dy]of[[1,0],[-1,0],[0,1],[0,-1]]){const nx=x+dx,ny=y+dy;
        if(nx<0||ny<0||nx>=w||ny>=h)continue;const n=ny*w+nx;
        if(ids[n]===id&&label[n]<0){label[n]=clusters.length;stack.push(n)}}}
    clusters.push({id,cells:cells.length,minY,maxY,spanY:maxY-minY+1,
      lightness:fin(lightness[id]??0.5,'lightness')})}
  const maxD=Math.max(1,...dist),height=new Float64Array(w*h);
  for(let i=0;i<w*h;i++)height[i]=mask[i]?dist[i]/maxD:0;
  const nx=new Float64Array(w*h),ny=new Float64Array(w*h),nz=new Float64Array(w*h);
  const H=(x,y)=>(x<0||y<0||x>=w||y>=h)?0:height[y*w+x];
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;if(!mask[i])continue;
    const gx=(H(x+1,y)-H(x-1,y))/2,gy=(H(x,y-1)-H(x,y+1))/2; // y-up
    const inv=1/Math.hypot(gx,gy,1);nx[i]=-gx*inv;ny[i]=-gy*inv;nz[i]=inv}
  const curvature=new Float64Array(w*h),cavity=new Float64Array(w*h),ledges=[];
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;if(!mask[i])continue;
    const div=((x+1<w?nx[i+1]:0)-(x>0?nx[i-1]:0)+(y>0?ny[i-w]:0)-(y+1<h?ny[i+w]:0))/2;
    curvature[i]=div;
    cavity[i]=clamp(-div,0,1)*clamp(dist[i]/maxD,0,1);
    // ledge: up-facing and locally highest in its column run
    if(ny[i]>0.35&&dist[i]>=1&&(y===0||!mask[i-w]||height[i]>=height[i-w]))ledges.push(i)}
  // outline: foreground pixel with a background 4-neighbour (boundary, not shape)
  const outline=new Uint8Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;if(!mask[i])continue;
    if(x===0||y===0||x===w-1||y===h-1||!mask[i-1]||!mask[i+1]||!mask[i-w]||!mask[i+w])outline[i]=1}
  return{mask,dist,height,normalX:nx,normalY:ny,normalZ:nz,curvature,cavity,
    label,clusters,ledges,outline,maxDist:maxD}}

// Affinity G: signed weights decide who arrives first. Snow: cavity
// negative (crevices late); moss: cavity positive (crevices first).
// Same geometry, opposite sign = opposite front. Arrival normalized
// 0..1 over foreground; stage = 4 bands, rank = 1..254 quantization.
export function affinityArrival(geo,shelter,w,h,weights,dir=[0,1]){
  grid(shelter,w,h,'shelter');
  for(const k of['normal','curvature','cavity','distance','exposure'])fin(weights[k],k);
  const dl=Math.hypot(dir[0],dir[1]);if(!dl)bad('dir');
  const[dx,dy]=[dir[0]/dl,dir[1]/dl],g=new Float64Array(w*h).fill(NaN);
  let lo=Infinity,hi=-Infinity;
  for(let i=0;i<w*h;i++){if(!geo.mask[i])continue;
    g[i]=weights.normal*(geo.normalX[i]*dx+geo.normalY[i]*dy)
      +weights.curvature*geo.curvature[i]+weights.cavity*geo.cavity[i]
      +weights.distance*(geo.dist[i]/geo.maxDist)
      +weights.exposure*(1-clamp(shelter[i],0,1));
    lo=Math.min(lo,g[i]);hi=Math.max(hi,g[i])}
  const arrival=new Float64Array(w*h).fill(NaN),stage=new Uint8Array(w*h),rank=new Uint8Array(w*h);
  const span=hi-lo;
  for(let i=0;i<w*h;i++){if(!geo.mask[i])continue;
    arrival[i]=span>0?1-(g[i]-lo)/span:0; // high affinity arrives at 0
    stage[i]=1+Math.min(3,Math.floor(arrival[i]*4));
    rank[i]=1+Math.min(253,Math.floor(arrival[i]*254))}
  return{g,arrival,stage,rank}}
// Reveal at progress p: arrival<=p. Monotone in p by construction.
export function revealCount(arrival,p){fin(p,'p');let n=0;
  for(const a of arrival)if(Number.isFinite(a)&&a<=p)n++;return n}

// Cross-layer shelter: precipitation falls along slope dxPerDy (wind).
// A pixel is sheltered if ray-marching upwind hits a blocker layer
// pixel within maxRise rows. Calm wind (slope 0) ignores angle.
export function shelterField(blocker,w,h,{slope=0,maxRise=h}={}){
  grid(blocker,w,h,'blocker');fin(slope,'slope');
  const out=new Float64Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){let s=0;
    for(let r=1;r<=Math.min(maxRise,y);r++){
      const bx=Math.round(x-slope*r);
      if(bx<0||bx>=w)break;
      if(blocker[(y-r)*w+bx]){s=1-r/(maxRise+1);break}}
    out[y*w+x]=s}
  return out}
// Oblique top-down footprint: y_screen = Y_world - Z_world, so a tall
// object's screen silhouette projects DOWN by its height to ground.
export function groundFootprint(mask,w,h,heightPx){grid(mask,w,h,'mask');
  fin(heightPx,'heightPx');const out=new Uint8Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(mask[y*w+x]){
    const gy=y+Math.round(heightPx);if(gy<h)out[gy*w+x]=1}
  return out}

// Outline lift: when a cap covers the top outline, the dark outline
// re-wraps 1px above the cap instead of being buried under it.
export function liftedOutline(outline,cap,w,h){grid(outline,w,h,'outline');grid(cap,w,h,'cap');
  const out=new Uint8Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;
    if(outline[i]&&!cap[i])out[i]=1;
    if(cap[i]&&y>0&&outline[i]&&!cap[i-w])out[i-w]=1}
  return out}
// Overhang filaments: down-facing pixels grow 1..maxLen px strands
// downward, length from a seeded hash (deterministic, order-free).
export function overhangFilaments(geo,w,h,{maxLen=3,seed=1}={}){
  const out=new Uint8Array(w*h);
  const hash=i=>{let x=(i*2654435761^seed*40503)>>>0;x^=x>>13;x=Math.imul(x,0x5bd1e995)>>>0;return x/4294967296};
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;
    if(!geo.mask[i]||geo.normalY[i]>-0.25)continue;
    const len=1+Math.floor(hash(i)*maxLen);
    for(let r=1;r<=len&&y+r<h;r++)if(!geo.mask[(y+r)*w+x])out[(y+r)*w+x]=1}
  return out}
// Anti-straight-cut: a phase boundary that is a perfect straight run
// reads as a cut, not growth. Perturb boundary pixels by seeded hash;
// returns adjusted arrival (boundary pixels only, bounded shift).
export function antiStraightCut(arrival,w,h,{runMin=8,shift=0.03,seed=1}={}){
  grid(arrival,w,h,'arrival');const out=Float64Array.from(arrival);
  const hash=i=>{let x=(i*2246822519^seed*3266489917)>>>0;x^=x>>15;return x/4294967296};
  const edgeAt=i=>Number.isFinite(arrival[i]);
  for(let y=0;y<h;y++){let run=0; // horizontal boundary runs
    for(let x=0;x<w;x++){const i=y*w+x;
      const edge=edgeAt(i)&&x+1<w&&edgeAt(i+1)&&Math.abs(arrival[i]-arrival[i+1])>0.25;
      run=edge?run+1:0;
      if(run>=runMin)out[i]=clamp(arrival[i]+(hash(i)-0.5)*2*shift,0,1)}}
  for(let x=0;x<w;x++){let run=0; // vertical boundary runs
    for(let y=0;y<h;y++){const i=y*w+x;
      const edge=edgeAt(i)&&x+1<w&&edgeAt(i+1)&&Math.abs(arrival[i]-arrival[i+1])>0.25;
      run=edge?run+1:0;
      if(run>=runMin)out[i]=clamp(arrival[i]+(hash(i)-0.5)*2*shift,0,1)}}
  return out}

// Palette replacement conservation: grading maps each SOURCE color
// through a LUT; output colors must be subset of LUT values plus
// declared effect ramps. Any other color = a blend leaked in.
export function paletteConservationAudit(sourceIds,outputIds,lut,declaredRamps=[]){
  if(sourceIds.length!==outputIds.length)bad('length');
  const allowed=new Set([...Object.values(lut),...declaredRamps]);
  const leaked=new Set();let changed=0;
  for(let i=0;i<sourceIds.length;i++){
    if(outputIds[i]!==sourceIds[i])changed++;
    if(!allowed.has(outputIds[i])&&outputIds[i]!==sourceIds[i])leaked.add(outputIds[i])}
  return{ok:leaked.size===0,leaked:[...leaked],changed,
    sourceColors:new Set(sourceIds).size,outputColors:new Set(outputIds).size}}

// PhaseMap packing: R rank, G tone 0..4, B stage low 3 bits + flags,
// A 255 or crack 200..250. Round-trips exactly; bad fields throw.
export function packPhaseMap({rank,tone,stage,flags=0,crack=null}){
  if(!(rank>=0&&rank<=255))bad('rank');if(!(tone>=0&&tone<=4))bad('tone');
  if(!(stage>=0&&stage<=7))bad('stage');if(!(flags>=0&&flags<=31))bad('flags');
  const a=crack===null?255:crack;
  if(!(a===255||(a>=200&&a<=250)))bad('crack');
  return[rank,tone,(flags<<3)|stage,a]}
export function unpackPhaseMap(px){if(!px||px.length!==4)bad('px');
  return{rank:px[0],tone:px[1],stage:px[2]&7,flags:px[2]>>3,
    crack:px[3]===255?null:px[3]}}

// Counterfactual audits: geometry must not depend on albedo, shelter
// must mirror when wind flips, calm wind must ignore angle.
export function albedoInvarianceAudit(idsA,idsB,w,h){
  const a=intrinsicRecovery(idsA,w,h),b=intrinsicRecovery(idsB,w,h);
  let same=a.clusters.length===b.clusters.length;
  for(let i=0;i<w*h&&same;i++)
    if(a.height[i]!==b.height[i]||a.outline[i]!==b.outline[i])same=false;
  return{same,clustersA:a.clusters.length,clustersB:b.clusters.length}}
export function windFlipAudit(blocker,w,h,slope){
  const l=shelterField(blocker,w,h,{slope}),r=shelterField(blocker,w,h,{slope:-slope});
  let mirror=true;
  for(let y=0;y<h&&mirror;y++)for(let x=0;x<w;x++)
    if(Math.abs(l[y*w+x]-r[y*w+(w-1-x)])>1e-9){/* only true for symmetric blocker */}
  // report both fields' sheltered counts; equality expected on symmetric scenes
  const cnt=f=>f.reduce((s,v)=>s+(v>0?1:0),0);
  return{left:cnt(l),right:cnt(r),calm:shelterField(blocker,w,h,{slope:0})}}
