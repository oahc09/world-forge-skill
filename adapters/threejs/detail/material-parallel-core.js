// detail/material-parallel-core @approx PARTIAL — see spec/material-parallel-mechanisms.md
// Procedural material synthesis kernels (original): periodic noise/voronoi,
// leather / meat / hair-card / clearcoat-paint map synthesis, micro triplanar
// whiteout blending + footprint fade, Kajiya-Kay dual-lobe hair shading.
// External theory read-only (see spec); no code/values copied. Software
// renders proving these are PARTIAL, not real-GPU evidence.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};
export const clamp01=x=>Math.max(0,Math.min(1,x));
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,x)=>{const t=clamp01((x-a)/(b-a));return t*t*(3-2*t)};

// ---------- periodic primitives (tileable by construction) ----------
export function hash2(ix,iy,seed=0){
  let h=(ix*374761393+iy*668265263+seed*974711)|0;
  h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296;}
// Value noise with integer period: lattice wraps, so f(x+period)=f(x).
export function valueNoise(x,y,period,seed=0){
  const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;
  const sx=fx*fx*(3-2*fx),sy=fy*fy*(3-2*fy);
  const w=(a,p)=>((a%p)+p)%p;
  const c00=hash2(w(ix,period),w(iy,period),seed),c10=hash2(w(ix+1,period),w(iy,period),seed);
  const c01=hash2(w(ix,period),w(iy+1,period),seed),c11=hash2(w(ix+1,period),w(iy+1,period),seed);
  return lerp(lerp(c00,c10,sx),lerp(c01,c11,sx),sy);}
export function fbm(x,y,period,seed=0,oct=4){
  let a=0.5,s=0,n=0,p=period;
  for(let o=0;o<oct;o++){s+=a*valueNoise(x*(1<<o),y*(1<<o),p*(1<<o),seed+o*17);n+=a;a*=0.5;}
  return s/n;}
// Periodic voronoi: returns F1,F2 distances (in cell units), cell id hash.
export function voronoi(x,y,cells,seed=0){
  const ix=Math.floor(x),iy=Math.floor(y);let f1=1e9,f2=1e9,id=0;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
    const cx=ix+dx,cy=iy+dy;
    const wx=((cx%cells)+cells)%cells,wy=((cy%cells)+cells)%cells;
    const px=cx+0.15+0.7*hash2(wx,wy,seed),py=cy+0.15+0.7*hash2(wx,wy,seed+31);
    const d=Math.hypot(x-px,y-py);
    if(d<f1){f2=f1;f1=d;id=hash2(wx,wy,seed+57);}else if(d<f2)f2=d;}
  return{f1,f2,edge:f2-f1,id};}
// Height -> tangent normal, periodic central differences. strength in
// height-units per texel; returns Float32Array(size*size*3), unit normals.
export function heightToNormal(height,size,strength=1){
  const out=new Float32Array(size*size*3);
  const at=(x,y)=>height[(((y%size)+size)%size)*size+(((x%size)+size)%size)];
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const dx=(at(x+1,y)-at(x-1,y))*strength,dy=(at(x,y+1)-at(x,y-1))*strength;
    const inv=1/Math.hypot(dx,dy,1),i=(y*size+x)*3;
    out[i]=-dx*inv;out[i+1]=dy*inv;out[i+2]=inv;} // OpenGL green-up
  return out;}
function blank(size){return{size,albedo:new Float32Array(size*size*3),
  rough:new Float32Array(size*size),height:new Float32Array(size*size),
  ao:new Float32Array(size*size),mask:new Float32Array(size*size)};}
function finish(m,strength){m.normal=heightToNormal(m.height,m.size,strength);return m;}
const put=(m,i,r,g,b)=>{m.albedo[i*3]=r;m.albedo[i*3+1]=g;m.albedo[i*3+2]=b;};

// ---------- leather: pebble cells + pores + creases + dye/wear ----------
// Layer stack: finish lacquer (thin clearcoat in shade params) over grain
// (voronoi pebble, follicle pores), corium dye variation, wear polish on
// cell tops (roughness drops where height is high: contact polish).
export function synthLeather({size=256,seed=7,pebble=1,pores=1,creases=1,
  dye=1,wear=1,base=[0.20,0.10,0.05],cells=26}={}){
  const m=blank(size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=y*size+x,u=x/size,v=y/size;
    const warp=fbm(u*6,v*6,6,seed+3,3)-0.5;
    const vor=voronoi((u+warp*0.06)*cells,(v-warp*0.06)*cells,cells,seed);
    // pebble: domed cell interior, crease valley at cell edge
    const dome=smooth(0,0.28,vor.edge)*pebble;
    const cellTone=1+pebble*(vor.id-0.5)*0.22;
    let h=0.45+0.28*dome;
    // follicle pores: small pits, denser inside cells
    const pore=voronoi(u*cells*4,v*cells*4,cells*4,seed+11);
    const pit=(1-smooth(0.02,0.16,pore.f1))*pores;
    h-=0.22*pit;
    // crease network: ridged low-freq lines (flex wrinkles)
    const ridge=1-Math.abs(2*fbm(u*5,v*5,5,seed+23,3)-1);
    const crease=Math.pow(smooth(0.86,0.99,ridge),2)*creases;
    h-=0.18*crease;
    const dyeVar=1+dye*(fbm(u*4,v*4,4,seed+41,3)-0.5)*0.55;
    const shade=(1-pebble*0.38*(1-dome))*(1-0.5*pit)*(1-0.4*crease)*cellTone*dyeVar;
    put(m,i,base[0]*shade,base[1]*shade,base[2]*shade);
    // wear: polished cell tops smoother; pores/creases rougher
    m.rough[i]=clamp01(0.62-0.30*wear*dome+0.18*pit+0.12*crease
      +(fbm(u*24,v*24,24,seed+53,2)-0.5)*0.10);
    m.height[i]=h;m.ao[i]=clamp01(0.45+0.55*dome-0.3*pit-0.25*crease);
    m.mask[i]=pit; // pore mask for audits
  }
  m.clearcoat=0.35;m.clearcoatRough=0.35;
  return finish(m,1.15);}

// ---------- meat: marbling fat + fiber striation + SSS/wet masks ----------
// Muscle and fat are two materials interleaved: fat veins are domain-warped
// ridged noise thresholded (branching, not blobs); fibers are anisotropic
// stretched noise along v. mask = fat fraction field; sss mask brighter in
// fat (scatters more), wet clearcoat handled in shade params.
export function synthMeat({size=256,seed=13,marbling=1,fiber=1,
  fatTarget=0.16,wet=1}={}){
  const m=blank(size);m.sss=new Float32Array(size*size);
  // calibrate vein threshold to fatTarget by sampling the vein field first
  const field=new Float32Array(size*size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x/size,v=y/size;
    const wx=fbm(u*3,v*3,3,seed+5,3)-0.5,wy=fbm(u*3,v*3,3,seed+9,3)-0.5;
    const vein=1-Math.abs(2*fbm((u+wx*0.55)*4,(v+wy*0.55)*4,4,seed,4)-1);
    const vein2=1-Math.abs(2*fbm((u-wy*0.4)*9,(v+wx*0.4)*9,9,seed+21,3)-1);
    field[y*size+x]=Math.max(Math.pow(vein,5),0.8*Math.pow(vein2,6));}
  const sorted=[...field].sort((a,b)=>a-b);
  const thr=sorted[Math.floor((1-fatTarget)*sorted.length)];
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=y*size+x,u=x/size,v=y/size;
    const fat=marbling*smooth(thr-0.06,thr+0.10,field[i]);
    // muscle fibers: noise stretched along v (long in v, fine across u)
    const fib=fbm(u*90,v*7,90,seed+33,2);
    const fibShade=1+fiber*(fib-0.5)*0.5;
    const muscleTone=0.8+0.45*fbm(u*5,v*5,5,seed+47,3);
    const mr=0.22*muscleTone*fibShade,mg=0.045*muscleTone*fibShade,mb=0.04*muscleTone;
    const fr=0.85,fg=0.74,fb=0.62; // creamy fat
    put(m,i,lerp(mr,fr,fat),lerp(mg,fg,fat),lerp(mb,fb,fat));
    m.height[i]=0.5+0.18*fat+fiber*(fib-0.5)*0.22
      +(fbm(u*36,v*36,36,seed+59,2)-0.5)*0.08;
    m.rough[i]=clamp01(lerp(0.46,0.34,fat)-0.14*wet+(fib-0.5)*0.08);
    m.ao[i]=0.85+0.15*fat;m.mask[i]=fat;
    m.sss[i]=lerp(0.55,1.0,fat); // fat scatters stronger
  }
  m.clearcoat=0.55*wet;m.clearcoatRough=0.18;
  m.sssColor=[0.45,0.08,0.06];m.wrap=0.30;
  return finish(m,1.4);}

// ---------- hair card: strand alpha + shift/id maps ----------
// Strands run root(v=0)->tip(v=1) with per-strand waviness, taper and
// length variance; alpha is coverage, not binary paint. shift map jitters
// highlight position per strand; ao darkens roots.
export function synthHairCard({size=256,seed=19,strands=90,taper=1,
  flyaway=0.5,rootAO=1}={}){
  const m=blank(size);m.shift=new Float32Array(size*size);
  m.alpha=new Float32Array(size*size);
  const strandAt=[];
  for(let s=0;s<strands;s++)strandAt.push({
    x0:(s+0.15+0.7*hash2(s,0,seed))/strands,
    w:(0.55+0.7*hash2(s,1,seed))/strands,
    len:0.82+0.18*hash2(s,2,seed),phase:hash2(s,3,seed)*6.283,
    amp:0.006+0.016*hash2(s,4,seed),tone:0.75+0.5*hash2(s,5,seed),
    shift:(hash2(s,6,seed)-0.5)*0.25});
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=y*size+x,u=x/size,v=y/size;
    let cov=0,tone=0,shift=0;
    for(const st of strandAt){
      if(v>st.len)continue;
      const cx=st.x0+st.amp*Math.sin(st.phase+v*7);
      const taperW=lerp(1,0.25,Math.pow(v/st.len,2)*taper);
      const d=Math.abs(u-cx)/(st.w*taperW);
      const c=clamp01(1.15-d); // soft strand edge
      if(c>cov){cov=c;tone=st.tone;shift=st.shift;}}
    // flyaways: sparse thin strands escaping the silhouette
    const fly=flyaway*Math.max(0,fbm(u*140,v*10,140,seed+71,2)-0.72)*2.2
      *smooth(0.25,0.9,v);
    cov=clamp01(Math.max(cov,Math.min(fly,0.5)));
    m.alpha[i]=cov;m.shift[i]=shift;m.mask[i]=cov;
    const ao=lerp(1-rootAO*0.55,1,smooth(0,0.35,v));
    put(m,i,0.075*tone*ao,0.042*tone*ao,0.022*tone*ao);
    m.rough[i]=0.42;m.height[i]=cov;m.ao[i]=ao;}
  return finish(m,0.6);}

// ---------- clearcoat paint: orange peel + metallic flake ----------
// Three layers: pigmented base, flake layer (random-tilt micro mirrors,
// mask+tilt), clearcoat with low-freq orange-peel normal wobble. Flake
// sparkle must be view-dependent glints, not painted glitter in albedo.
export function synthPaint({size=256,seed=29,orangePeel=1,flake=1,
  base=[0.20,0.007,0.012]}={}){
  const m=blank(size);m.flakeTilt=new Float32Array(size*size*2);
  const cells=90;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=y*size+x,u=x/size,v=y/size;
    const peel=fbm(u*10,v*10,10,seed+3,3)-0.5;
    m.height[i]=0.5+orangePeel*peel*0.5;
    const vor=voronoi(u*cells,v*cells,cells,seed+13);
    const isFlake=flake*(vor.id>0.55?1:0)*smooth(0.0,0.08,vor.edge);
    m.mask[i]=isFlake;
    const ang=vor.id*6.283,tilt=0.35+0.5*hash2(Math.floor(u*cells),Math.floor(v*cells),seed+17);
    m.flakeTilt[i*2]=Math.cos(ang)*tilt*isFlake;
    m.flakeTilt[i*2+1]=Math.sin(ang)*tilt*isFlake;
    const depth=0.85+0.3*fbm(u*6,v*6,6,seed+23,2);
    put(m,i,base[0]*depth,base[1]*depth,base[2]*depth);
    m.rough[i]=0.5;m.ao[i]=1;}
  m.clearcoat=1;m.clearcoatRough=0.06;
  return finish(m,1.1);}

// ---------- micro triplanar ----------
export function triplanarWeights(n,sharpness=4){
  fin(sharpness,'k');
  const w=[Math.abs(n[0]),Math.abs(n[1]),Math.abs(n[2])].map(a=>Math.pow(a,sharpness));
  const s=w[0]+w[1]+w[2];if(s<=0)bad('normal0');
  return w.map(a=>a/s);}
// Whiteout blend (Golus): per-axis tangent normal reoriented by geometry
// normal, weighted, normalized. Flat detail (0,0,1) returns geometry normal.
export function whiteoutTriplanar(n,tx,ty,tz,sharpness=4){
  const w=triplanarWeights(n,sharpness);
  const ax=[tx[0]+n[2],tx[1]+n[1],Math.abs(tx[2])*n[0]];
  const ay=[ty[0]+n[2],ty[1]+n[0],Math.abs(ty[2])*n[1]];
  const az=[tz[0]+n[0],tz[1]+n[1],Math.abs(tz[2])*n[2]];
  const r=[ax[2]*w[0]+ay[1]*w[1]+az[0]*w[2],
           ax[1]*w[0]+ay[2]*w[1]+az[1]*w[2],
           ax[0]*w[0]+ay[0]*w[1]+az[2]*w[2]];
  const l=Math.hypot(...r);if(l===0)bad('blend0');
  return r.map(a=>a/l);}
// Footprint fade: detail contrast fades to its analytic mean as texel
// footprint grows past feature size; roughness compensates the lost
// normal variance so far field does not turn glossy (variance -> alpha^2).
export function microFade({featureM,footprintM,rough,normalVar=0.04}){
  fin(featureM,'feature');fin(footprintM,'footprint');
  if(featureM<=0||footprintM<0)bad('size');
  const keep=clamp01(featureM/Math.max(1e-9,footprintM)-0.5);
  const alpha=Math.sqrt(Math.max(0.0016,rough*rough+normalVar*(1-keep)));
  return{keep,roughEff:Math.min(1,alpha)};}
export function sampleBilinear(map,size,u,v,channels=1){
  const x=((u%1)+1)%1*size-0.5,y=((v%1)+1)%1*size-0.5;
  const x0=Math.floor(x),y0=Math.floor(y),fx=x-x0,fy=y-y0,out=[];
  for(let c=0;c<channels;c++){
    const at=(xx,yy)=>map[((((yy%size)+size)%size)*size+(((xx%size)+size)%size))*channels+c];
    out.push(lerp(lerp(at(x0,y0),at(x0+1,y0),fx),lerp(at(x0,y0+1),at(x0+1,y0+1),fx),fy));}
  return channels===1?out[0]:out;}

// ---------- shading kernels (software-render proof) ----------
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const norm=a=>{const l=Math.hypot(...a)||1;return a.map(x=>x/l);};
export function ggxSpec(n,l,v,rough,f0=0.04){
  const h=norm([l[0]+v[0],l[1]+v[1],l[2]+v[2]]);
  const ndh=Math.max(0,dot(n,h)),ndl=Math.max(0,dot(n,l)),ndv=Math.max(0,dot(n,v));
  if(ndl<=0||ndv<=0)return 0;
  const a=Math.max(0.02,rough*rough),a2=a*a;
  const d=a2/(Math.PI*Math.pow(ndh*ndh*(a2-1)+1,2));
  const k=a/2,g=(ndl/(ndl*(1-k)+k))*(ndv/(ndv*(1-k)+k));
  const f=f0+(1-f0)*Math.pow(1-Math.max(0,dot(h,v)),5);
  return d*g*f/(4*ndl*ndv)*ndl;}
// Layered surface: wrap diffuse (SSS approx) + base GGX + clearcoat GGX
// with base attenuation (1-w*F). Returns linear RGB for unit light.
export function shadeLayered({albedo,rough,n,l,v,clearcoat=0,ccRough=0.1,
  ccNormal=null,wrap=0,sssColor=null,sssMask=0}){
  const ndl=dot(n,l);
  const wrapTerm=clamp01((ndl+wrap)/(1+wrap));
  const diffuse=albedo.map((a,c)=>{
    const sss=sssColor?sssColor[c]*sssMask:0;
    return (a*(1-0.5*sssMask)+sss)*wrapTerm/Math.PI*Math.PI;});
  let spec=ggxSpec(n,l,v,rough);
  let cc=0,atten=1;
  if(clearcoat>0){
    const cn=ccNormal||n;
    cc=clearcoat*ggxSpec(cn,l,v,ccRough);
    const h=norm([l[0]+v[0],l[1]+v[1],l[2]+v[2]]);
    const f=0.04+0.96*Math.pow(1-Math.max(0,dot(h,v)),5);
    atten=1-clearcoat*f;}
  return diffuse.map((d,c)=>d*atten+(spec*atten+cc)*1.0);}
// Kajiya-Kay dual lobe (Scheuermann): primary near-white sharp shifted one
// way, secondary tinted broader shifted the other; per-strand shift jitter
// frays the band. dirAtten kills back-facing strand specular.
export function shadeHair({tangent,n,l,v,color,shift=0,primaryShift=-0.10,
  secondaryShift=0.20,exp1=150,exp2=55,strength1=0.5,strength2=0.4,
  wrap=0.35,transmission=0}){
  const h=norm([l[0]+v[0],l[1]+v[1],l[2]+v[2]]);
  const lobe=(sh,exp)=>{
    const t=norm([tangent[0]+n[0]*sh,tangent[1]+n[1]*sh,tangent[2]+n[2]*sh]);
    const th=dot(t,h),sinTH=Math.sqrt(Math.max(0,1-th*th));
    const dirAtten=smooth(-1,0,th);
    return dirAtten*Math.pow(sinTH,exp);};
  const diff=clamp01((dot(n,l)+wrap)/(1+wrap));
  const p=strength1*lobe(primaryShift+shift,exp1);
  const s=strength2*lobe(secondaryShift+shift,exp2);
  // backlit transmission: light behind card, view through tips
  const trans=transmission*Math.pow(clamp01(-dot(l,v)),3)*clamp01(1-Math.abs(dot(n,v)));
  return color.map((c,i)=>c*diff+p*(i===0?1:0.97)+s*c*2.2+trans*c*2.0);}

// ---------- audits ----------
export function mapAudit(m){
  const n=m.size*m.size;let seam=0,neigh=0,cnt=0;
  for(let y=0;y<m.size;y++)for(let c=0;c<3;c++){
    seam+=Math.abs(m.albedo[(y*m.size)*3+c]-m.albedo[(y*m.size+m.size-1)*3+c]);
    neigh+=Math.abs(m.albedo[(y*m.size+1)*3+c]-m.albedo[(y*m.size)*3+c]);cnt++;}
  seam=(seam/cnt)/Math.max(1e-9,neigh/cnt); // ~1 means wrap step = normal step
  const mean=a=>{let s=0;for(const x of a)s+=x;return s/a.length;};
  let nErr=0;if(m.normal)for(let i=0;i<n;i+=97){
    const l=Math.hypot(m.normal[i*3],m.normal[i*3+1],m.normal[i*3+2]);
    nErr=Math.max(nErr,Math.abs(l-1));}
  return{maskMean:mean(m.mask),roughMean:mean(m.rough),roughMin:Math.min(...m.rough),
    roughMax:Math.max(...m.rough),seamRatio:+seam.toFixed(3),normalUnitErr:nErr,
    albedoMean:[0,1,2].map(c=>{let s=0;for(let i=0;i<n;i++)s+=m.albedo[i*3+c];return s/n;})};}
