// detail/snow-trail @bound PARTIAL — see spec/gamedev-increment2-mechanisms.md
// Deformable snow imprint + cover-fidelity accounts (original).
// Registered GameDev-AI unity study item; evidence was title-level only,
// so this is the generic mechanism, not a claim about that demo.
const bad=(m)=>{throw new RangeError(m)};
function fin(x,n){if(!Number.isFinite(x))bad(n+' must be finite');return x}
export function makeSnowField(w,h,depth=1){
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1)bad('grid');
  fin(depth,'depth');if(depth<0)bad('depth');
  return{w,h,depth:new Float64Array(w*h).fill(depth)};
}
// Stamp a capsule segment: depress centre, raise a rim so displaced
// volume is conserved instead of vanishing.
export function stampTrail(field,x0,y0,x1,y1,radius,press){
  fin(x0,'x0');fin(y0,'y0');fin(x1,'x1');fin(y1,'y1');fin(radius,'r');fin(press,'press');
  if(radius<=0||press<0)bad('domain');
  const{w,h,depth}=field;let removed=0;const rimCells=[];
  const dx=x1-x0,dy=y1-y0,len2=dx*dx+dy*dy||1e-9;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const t=Math.max(0,Math.min(1,((x-x0)*dx+(y-y0)*dy)/len2));
    const d=Math.hypot(x-(x0+t*dx),y-(y0+t*dy));
    const i=y*w+x;
    if(d<radius){const cut=Math.min(depth[i],press*(1-d/radius));
      depth[i]-=cut;removed+=cut}
    else if(d<radius*1.6)rimCells.push(i)}
  if(rimCells.length&&removed>0)
    for(const i of rimCells)depth[i]+=removed/rimCells.length;
  return{removed,rimCells:rimCells.length,conserved:rimCells.length>0||removed===0};
}
export function trailAudit(before,after){
  if(before.length!==after.length)bad('length');
  let volB=0,volA=0,minA=Infinity;
  for(let i=0;i<before.length;i++){volB+=before[i];volA+=after[i];minA=Math.min(minA,after[i])}
  return{volumeBefore:volB,volumeAfter:volA,minDepth:minA,
    conserved:Math.abs(volA-volB)<1e-6};
}
export function coverFidelity(coverMean,frameMean,tol=4/255){
  if(coverMean.length!==frameMean.length||!coverMean.length)bad('means');
  const err=coverMean.map((v,i)=>Math.abs(fin(v,'cover')-fin(frameMean[i],'frame')));
  return{maxErr:Math.max(...err),ok:Math.max(...err)<=tol};
}
